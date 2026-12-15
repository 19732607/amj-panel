-- Entorno de pruebas, simulaciones separadas de documentos fiscales.
create table amj_igdrasil_qa.ajustes(
 id bigint generated always as identity primary key,origen text not null,version text not null,actor uuid not null,clase text not null check(clase in ('rectificar','anular','restaurar')),
 base_ct bigint not null check(base_ct>=0), total_ct bigint not null check(total_ct>=base_ct),motivo text not null check(length(trim(motivo)) between 5 and 300),creado timestamptz not null default now());
create view amj_igdrasil_qa.control_documento as
select d.clave,d.numero,d.base_ct,d.total_ct,d.cobrado_ct,
 md5(jsonb_build_array(d.clave,d.numero,d.base_ct,d.total_ct,d.cobrado_ct,d.cliente,d.ordenes,d.fecha_factura)::text) version,
 case when d.tipo='fijo' then f.iva_pct else x.iva_pct end iva,
 a.id previo,a.clase,a.base_ct nueva_base,a.total_ct nuevo_total,a.motivo,a.version anterior
from amj_igdrasil_qa.origenes d
left join amj_service_private.ingresos_fijos f on d.tipo='fijo' and f.id=d.id
left join amj_service_private.ingresos_extra x on d.tipo='extra' and x.id=d.id
left join lateral(select * from amj_igdrasil_qa.ajustes j where j.origen=d.clave order by id desc limit 1) a on true;
create function amj_igdrasil_qa.ajustar(u uuid,op text,k text,firma text,prev bigint,datos jsonb) returns void language plpgsql set search_path='' as $$
declare r record;b bigint; tot bigint;
begin
 perform pg_advisory_xact_lock(761743300);
 select * into strict r from amj_igdrasil_qa.control_documento where clave=k and nullif(trim(numero),'') is not null;
 if r.version is distinct from firma or r.previo is distinct from prev then raise exception 'STALE';end if;
 if op='rectificar' and datos->>'base'~'^[1-9][0-9]{0,8}$' then b:=(datos->>'base')::bigint;tot:=round(b*(1+r.iva/100.0));
 elsif op='anular' then b:=0;tot:=0;
 elsif op='restaurar' and prev is not null then b:=r.base_ct;tot:=r.total_ct;
 else raise exception 'AJUSTE_INVALIDO'; end if;
 if b=coalesce(r.nueva_base,r.base_ct) and r.anterior is not distinct from r.version then raise exception 'SIN_CAMBIOS';end if;
 insert into amj_igdrasil_qa.ajustes(origen,version,actor,clase,base_ct,total_ct,motivo) values(k,firma,u,op,b,tot,trim(datos->>'motivo'));
end$$;
create function amj_igdrasil_qa.resumen_cierre(p date) returns jsonb language sql stable set search_path='' as $$
with cuotas as (
select f.cliente,f.concepto,f.iva_pct,round(coalesce(m.importe,q.importe,f.importe_mensual)*100)::bigint base_ct,
case when c.dia_emision_factura is not null then least((p+interval '1 month')::date+c.dia_emision_factura-1,(p+interval '2 months -1 day')::date) end emision,
m.numero_factura numero,
array_remove(array[
case when not exists(select from amj_facturacion.emisor where nullif(trim(nif),'') is not null and nullif(trim(razon),'') is not null and nullif(trim(domicilio),'') is not null) then 'Datos fiscales de AMJ' end,
case when nullif(trim(c.nif),'') is null or nullif(trim(c.razon_social),'') is null or nullif(trim(c.domicilio_fiscal),'') is null then 'Ficha fiscal del cliente' end,
case when not exists(select from amj_facturacion.condiciones where cliente=f.cliente) then 'Condición de pago' end,
case when coalesce(c.dia_emision_factura,0)>0 and p+interval '1 month'>=date '2027-01-01' then 'Validación SIF' end],null) faltas
from amj_service_private.ingresos_fijos f join amj_service_private.amj_clientes c on c.codigo=f.cliente
left join amj_service_private.ingresos_fijos_meses m on m.fijo_id=f.id and m.mes=p
left join amj_facturacion.cuotas_prorrateadas q on q.fijo_id=f.id and q.mes=p
where f.anulado_en is null and f.desde<p+interval '1 month' and (f.hasta is null or f.hasta>=p) and (c.contrato_fin is null or c.contrato_fin>=p) and (c.contrato_inicio is null or c.contrato_inicio<p+interval '1 month')
)
select jsonb_build_object(
 'contratos',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('total_ct',round(c.base_ct*(1+c.iva_pct/100.0)))) from cuotas c),'[]'),
 'ajustes',coalesce((select jsonb_agg(to_jsonb(a)||jsonb_build_object('diferencia_ct',a.nuevo_total-a.total_ct,'saldo_ct',a.nuevo_total-a.cobrado_ct,'vigente',a.anterior=a.version)) from amj_igdrasil_qa.control_documento a where a.numero is not null),'[]'),
 'tarjeta',(select to_jsonb(l)-'hash' from amj_igdrasil_qa.lectura_tarjeta l order by inicio desc limit 1),
 'remesas',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('banco',coalesce(b.estado,'sin movimiento'))) from amj_igdrasil_qa.control_remesas r left join amj_igdrasil_qa.cruce b on b.clave='T:'||r.id),'[]'),
 'gastos',coalesce((select jsonb_agg(to_jsonb(g)) from (select categoria,sum(round(importe*100))::bigint ct,count(*) n from amj_service_private.gastos_extra where fecha_operacion>=p and fecha_operacion<p+interval '1 month' group by 1) g),'[]')
)
$$;
revoke all on all tables in schema amj_igdrasil_qa from public,anon,authenticated;
revoke all on all functions in schema amj_igdrasil_qa from public,anon,authenticated;
CREATE OR REPLACE FUNCTION amj_igdrasil_qa.circuito(mes date, orden uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with docs as materialized (select * from amj_igdrasil_qa.origenes),
banco as materialized(select * from amj_igdrasil_qa.cruce),
ap as materialized(select a.*,coalesce(b.estado,'sin movimiento') estado,b.movimiento from amj_igdrasil_qa.apuntes a left join banco b using(clave)),
trabajos as materialized (
select v.order_id id,v.referencia ref,v.cliente,c.ciudad,v.inmueble,v.es_prueba prueba,v.fotos,v.estado,so.customer_kind canal,
 coalesce((select jsonb_agg(jsonb_build_object('numero',mr.document_number,'fecha',mr.receipt_date,'estado',mr.status,'ct',round(mr.total*100),'evidencia',nullif(mr.object_path,'') is not null) order by mr.created_at) from amj_service_private.material_receipts mr where mr.order_id=v.order_id and mr.status<>'withdrawn'),'[]') justificantes,
 coalesce((select jsonb_agg(jsonb_build_object('numero',i.full_number,'estado',i.status,'vence',i.due_date,'emitida',i.issue_date,'rectificada',ir.issued_at,'sustituida',ir.replacement_id is not null)) from amj_service_private.technician_invoice_orders io join amj_service_private.technician_invoices i on i.id=io.invoice_id left join amj_service_private.technician_invoice_rectifications ir on ir.original_id=i.id where io.order_id=v.order_id and io.work_generation=so.work_generation),'[]') facturas_tecnico,
 coalesce((select jsonb_agg(jsonb_build_object('estado',r.estado,
 'facturas',(select string_agg(distinct f.numero,', ') from amj_pagos_private.facturas f where f.reserva_id=r.id),
 'neto_ct',(select coalesce(sum(cb.importe_cents-cb.devuelto_cents),0) from amj_pagos_private.cobros cb where cb.reserva_id=r.id and cb.estado in ('capturado','pagado')),
 'retencion_ct',(select coalesce(sum(cb.autorizado_cents),0) from amj_pagos_private.cobros cb where cb.reserva_id=r.id and cb.estado='autorizado'),
 'devuelto_ct',(select coalesce(sum(cb.devuelto_cents),0) from amj_pagos_private.cobros cb where cb.reserva_id=r.id))) from amj_pagos_private.reservas r where r.order_id=v.order_id and r.modo='test'),'[]'::jsonb) reservas,
(v.fin_at at time zone 'Europe/Madrid')::date dia,
amj_hilo_private.material_src(v.order_id) material,
amj_hilo_private.es_extra(v.order_id) extra,
round(amj_hilo_private.orden_generado(v.order_id)*100)::bigint generado,
round((amj_service_private.order_paid_gross(v.order_id,'labor')+amj_service_private.order_paid_gross(v.order_id,'materials'))*100)::bigint pagado,
l.coste,l.material_ct,
(select string_agg(distinct i.full_number,', ') from amj_service_private.technician_invoice_orders io join amj_service_private.technician_invoices i on io.invoice_id=i.id where io.order_id=v.order_id and io.work_generation=so.work_generation and i.status in ('issued','sent','paid') and i.kind<>'rectificative') factura_tecnico,
exists(select from amj_service_private.technician_external_invoice_orders ext where ext.order_id=v.order_id and ext.work_generation=so.work_generation) externa,
(select max(q.total_cents) from amj_service_private.order_quotes q where q.order_id=v.order_id and q.status='accepted') presupuesto
from amj_service_private.v_kpi_ordenes v join amj_service_private.amj_service_orders so on v.order_id=so.id left join amj_service_private.amj_clientes c on c.codigo=v.cliente
cross join lateral (select sum((li->>'base_cents')::bigint)::bigint coste,coalesce(sum((li->>'base_cents')::bigint) filter(where li->>'kind'='materials'),0)::bigint material_ct from jsonb_array_elements(amj_service_private.invoice_order_lines_gross(v.order_id)) li) l
where ($2 is null and v.estado='completed' and (v.fin_at at time zone 'Europe/Madrid')::date>=$1 and (v.fin_at at time zone 'Europe/Madrid')::date<$1+interval '1 month') or v.order_id=$2
), detalle as (
select t.*,d.base_directa,d.compartidas,d.cantidad,
case when not exists(select from jsonb_array_elements(t.justificantes) j where j->>'estado'='pending_review') and jsonb_array_length(t.reservas)=0 and d.cantidad>0 and d.compartidas=0 and d.borradores=0 and t.coste is not null and coalesce(t.material,'') not in ('ticket_pending','no_quote','exceeds_quote','declared_only') then d.base_directa-t.coste end margen,
array_remove(array[
case when exists(select from jsonb_array_elements(t.justificantes) j where j->>'estado'='pending_review') then 'Justificante por revisar' end,
case when t.cliente is null and t.canal<>'individual' then 'Falta cliente' end,
case when t.cliente is null and t.canal='individual' and jsonb_array_length(t.reservas)=0 and d.cantidad=0 then 'Particular sin reserva ni ingreso enlazado' end,
case when jsonb_array_length(t.reservas)>0 and d.cantidad>0 then 'Comprobar posible duplicado de tarjeta' end,
case when t.extra and d.cantidad=0 then 'Extra sin ingreso vinculado' end,
case when t.presupuesto is not null and d.cantidad=0 then 'Presupuesto sin ingreso vinculado' end,
case when d.borradores>0 then 'Sin facturar' end,
case when d.compartidas>0 then 'Importe compartido sin reparto' end,
case when t.material in ('ticket_pending','no_quote','exceeds_quote','declared_only') then 'Revisar materiales' end,
case when t.coste is null then 'Coste sin validar' end,
case when t.generado>t.pagado then 'Liquidación pendiente' end,
case when t.pagado>t.generado then 'Revisar exceso pagado' end,
case when t.pagado>0 and t.factura_tecnico is null and not t.externa then 'Pago sin factura vinculada' end],null) avisos
from trabajos t cross join lateral (select count(*) cantidad,count(*) filter(where cardinality(ordenes)>1) compartidas,count(*) filter(where nullif(trim(numero),'') is null) borradores,sum(base_ct) filter(where cardinality(ordenes)=1 and nullif(trim(numero),'') is not null) base_directa from docs where t.id=any(ordenes) and cliente=t.cliente) d
)
select jsonb_build_object('entorno','AMJ-Pruebas','fuente','Igdrasil Sandbox','mes',mes,'hoy',(now() at time zone 'Europe/Madrid')::date,
'cierre',amj_igdrasil_qa.resumen_cierre($1),'ultima',(select to_jsonb(l)-'actor' from amj_igdrasil_qa.lecturas l order by inicio desc limit 1),
'correcta',(select to_jsonb(l)-'actor' from amj_igdrasil_qa.lecturas l where estado='correcta' order by inicio desc limit 1),
'programada',coalesce((select active from cron.job where jobname='amj-igdrasil-qa-lectura'),false),
'movimientos',coalesce((select jsonb_agg((to_jsonb(b)-'cuenta'-'anterior')||jsonb_build_object('revision',(select jsonb_build_object('id',r.id,'nota',r.nota,'vigente',r.huella=b.huella) from amj_igdrasil_qa.revisiones r where r.movimiento=b.movimiento and r.cuenta=b.cuenta order by r.id desc limit 1)) order by fecha desc,referencia) from banco b),'[]'),
'apuntes',coalesce((select jsonb_agg(to_jsonb(a) order by fecha desc,clave) from ap a),'[]'),
'cuotas',coalesce((select jsonb_agg(jsonb_build_object('cliente',f.cliente,'base_ct',round(coalesce(q.importe,f.importe_mensual)*100),'concepto',f.concepto)) from amj_service_private.ingresos_fijos f left join amj_facturacion.cuotas_prorrateadas q on q.fijo_id=f.id and q.mes=mes_inicio.dia where f.anulado_en is null and f.desde<mes_inicio.dia+interval '1 month' and (f.hasta is null or f.hasta>=mes_inicio.dia) and not exists(select from docs d where d.tipo='fijo' and d.id=f.id and d.dia=mes_inicio.dia)),'[]'),
'documentos',coalesce((select jsonb_agg(to_jsonb(d)||jsonb_build_object('pendiente',total_ct-cobrado_ct,'contrastado',coalesce((select sum(ct) from ap where origen=d.clave and estado='conciliado'),0)) order by dia desc,clave) from docs d),'[]'),
'ordenes',coalesce((select jsonb_agg(to_jsonb(t) order by ref desc) from detalle t),'[]')) from (select $1 dia) mes_inicio
$function$
;
CREATE OR REPLACE FUNCTION public.amj_finance_circuito_qa(p_mes date, p_orden uuid DEFAULT NULL::uuid, accion text DEFAULT 'leer'::text, mov uuid DEFAULT NULL::uuid, clave text DEFAULT NULL::text, firma text DEFAULT NULL::text, prev bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=amj_service_private.ingresos_exigir_admin();
begin
 if p_mes is null or extract(day from p_mes)<>1 then raise exception 'Mes no válido';end if;
 if accion='sincronizar' then perform amj_igdrasil_qa.solicitar(u);
 elsif accion='tarjeta' then perform amj_igdrasil_qa.leer_tarjeta();
 elsif accion in ('rectificar','anular','restaurar') then perform amj_igdrasil_qa.ajustar(u,accion,clave,split_part(firma,'|',1),prev,substring(firma from 34)::jsonb);
 elsif accion='anotar' then perform amj_igdrasil_qa.anotar(u,mov,firma,clave,prev);
 elsif accion in ('conciliar','reabrir') then perform amj_igdrasil_qa.resolver(u,accion,mov,clave,firma,prev);
 elsif accion is distinct from 'leer' then raise exception 'INVALID_ACTION';end if;
 perform amj_igdrasil_qa.recoger();
 return amj_igdrasil_qa.circuito(p_mes,p_orden);
end$function$
;
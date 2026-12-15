create table amj_igdrasil_qa.revisiones(id bigint generated always as identity primary key,cuenta uuid not null,movimiento uuid not null,actor uuid not null,huella text not null,nota text not null check(length(trim(nota)) between 4 and 500),creado timestamptz not null default now(),foreign key(cuenta,movimiento) references amj_igdrasil_qa.movimientos);
revoke all on amj_igdrasil_qa.revisiones from public,anon,authenticated;
create function amj_igdrasil_qa.anotar(u uuid,m uuid,firma text,nota text,prev bigint) returns void language plpgsql set search_path='' as $$
declare b record;
begin
 perform pg_advisory_xact_lock(743109619);
 select * into strict b from amj_igdrasil_qa.cruce where movimiento=m;
 if firma is distinct from b.huella or b.estado<>'sin asignar' or prev is distinct from (select max(id) from amj_igdrasil_qa.revisiones where movimiento=m and cuenta=b.cuenta) then raise exception 'STALE';end if;
 insert into amj_igdrasil_qa.revisiones(cuenta,movimiento,actor,huella,nota) values(b.cuenta,m,u,firma,trim(nota));
end$$;
revoke all on function amj_igdrasil_qa.anotar(uuid,uuid,text,text,bigint) from public,anon,authenticated;
create or replace function amj_igdrasil_qa.circuito(mes date,orden uuid default null) returns jsonb language sql stable set search_path='' as $$
with docs as materialized (select * from amj_igdrasil_qa.origenes),
banco as materialized(select * from amj_igdrasil_qa.cruce),
ap as materialized(select a.*,coalesce(b.estado,'sin movimiento') estado,b.movimiento from amj_igdrasil_qa.apuntes a left join banco b using(clave)),
trabajos as materialized (
select v.order_id id,v.referencia ref,v.cliente,c.ciudad,v.inmueble,v.es_prueba prueba,v.fotos,v.estado,so.customer_kind canal,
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
(select string_agg(distinct i.full_number,', ') from amj_service_private.technician_invoice_orders io join amj_service_private.technician_invoices i on io.invoice_id=i.id where io.order_id=v.order_id and i.status in ('issued','sent','paid') and i.kind<>'rectificative') factura_tecnico,
exists(select from amj_service_private.technician_external_invoice_orders ext where ext.order_id=v.order_id) externa,
(select max(q.total_cents) from amj_service_private.order_quotes q where q.order_id=v.order_id and q.status='accepted') presupuesto
from amj_service_private.v_kpi_ordenes v join amj_service_private.amj_service_orders so on v.order_id=so.id left join amj_service_private.amj_clientes c on c.codigo=v.cliente
cross join lateral (select sum((li->>'base_cents')::bigint)::bigint coste,coalesce(sum((li->>'base_cents')::bigint) filter(where li->>'kind'='materials'),0)::bigint material_ct from jsonb_array_elements(amj_service_private.invoice_order_lines_gross(v.order_id)) li) l
where ($2 is null and v.estado='completed' and (v.fin_at at time zone 'Europe/Madrid')::date>=$1 and (v.fin_at at time zone 'Europe/Madrid')::date<$1+interval '1 month') or v.order_id=$2
), detalle as (
select t.*,d.base_directa,d.compartidas,d.cantidad,
case when jsonb_array_length(t.reservas)=0 and d.cantidad>0 and d.compartidas=0 and d.borradores=0 and t.coste is not null and coalesce(t.material,'') not in ('ticket_pending','no_quote','exceeds_quote','declared_only') then d.base_directa-t.coste end margen,
array_remove(array[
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
'ultima',(select to_jsonb(l)-'actor' from amj_igdrasil_qa.lecturas l order by inicio desc limit 1),
'correcta',(select to_jsonb(l)-'actor' from amj_igdrasil_qa.lecturas l where estado='correcta' order by inicio desc limit 1),
'programada',coalesce((select active from cron.job where jobname='amj-igdrasil-qa-lectura'),false),
'movimientos',coalesce((select jsonb_agg((to_jsonb(b)-'cuenta'-'anterior')||jsonb_build_object('revision',(select jsonb_build_object('id',r.id,'nota',r.nota,'vigente',r.huella=b.huella) from amj_igdrasil_qa.revisiones r where r.movimiento=b.movimiento and r.cuenta=b.cuenta order by r.id desc limit 1)) order by fecha desc,referencia) from banco b),'[]'),
'apuntes',coalesce((select jsonb_agg(to_jsonb(a) order by fecha desc,clave) from ap a),'[]'),
'cuotas',coalesce((select jsonb_agg(jsonb_build_object('cliente',f.cliente,'base_ct',round(coalesce(q.importe,f.importe_mensual)*100),'concepto',f.concepto)) from amj_service_private.ingresos_fijos f left join amj_facturacion.cuotas_prorrateadas q on q.fijo_id=f.id and q.mes=mes_inicio.dia where f.anulado_en is null and f.desde<mes_inicio.dia+interval '1 month' and (f.hasta is null or f.hasta>=mes_inicio.dia) and not exists(select from docs d where d.tipo='fijo' and d.id=f.id and d.dia=mes_inicio.dia)),'[]'),
'documentos',coalesce((select jsonb_agg(to_jsonb(d)||jsonb_build_object('pendiente',total_ct-cobrado_ct,'contrastado',coalesce((select sum(ct) from ap where origen=d.clave and estado='conciliado'),0)) order by dia desc,clave) from docs d),'[]'),
'ordenes',coalesce((select jsonb_agg(to_jsonb(t) order by ref desc) from detalle t),'[]')) from (select $1 dia) mes_inicio
$$;
create or replace function public.amj_finance_circuito_qa(p_mes date,p_orden uuid default null,accion text default 'leer',mov uuid default null,clave text default null,firma text default null,prev bigint default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=amj_service_private.ingresos_exigir_admin();
begin
 if p_mes is null or extract(day from p_mes)<>1 then raise exception 'Mes no válido';end if;
 if accion='sincronizar' then perform amj_igdrasil_qa.solicitar(u);
 elsif accion='anotar' then perform amj_igdrasil_qa.anotar(u,mov,firma,clave,prev);
 elsif accion in ('conciliar','reabrir') then perform amj_igdrasil_qa.resolver(u,accion,mov,clave,firma,prev);
 elsif accion is distinct from 'leer' then raise exception 'INVALID_ACTION';end if;
 perform amj_igdrasil_qa.recoger();
 return amj_igdrasil_qa.circuito(p_mes,p_orden);
end$$;

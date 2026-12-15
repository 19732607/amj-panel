-- Exclusivo AMJ-Pruebas. Los movimientos bancarios no crean ingresos ni pagos.
do $$begin if not exists(select from amj_igdrasil_qa.config where account is not null) then raise exception 'Sin sandbox';end if;end$$;
create view amj_igdrasil_qa.origenes as
with enlaces as (
 select id extra,order_id orden from amj_service_private.ingresos_extra where order_id is not null
 union select extra,orden from amj_facturacion.cargos_contrato where orden is not null
 union select cf.extra_id,l.order_id from amj_hilo_private.cierre_facturas cf join amj_hilo_private.cierres h on h.id=cf.cierre_id and h.anulado_at is null join amj_hilo_private.cierre_lineas l on l.cierre_id=h.id
), bases as (
 select 'extra' tipo,e.id,e.cliente,e.fecha dia,e.fecha_factura,e.numero_factura numero,e.importe base,
 array(select orden from enlaces where extra=e.id order by orden) ordenes,e.concepto
 from amj_service_private.ingresos_extra e where e.anulado_en is null
 union all select 'fijo',f.id,f.cliente,m.mes,m.fecha_factura,m.numero_factura,coalesce(m.importe,f.importe_mensual),'{}'::uuid[],f.concepto
 from amj_service_private.ingresos_fijos f join amj_service_private.ingresos_fijos_meses m on f.id=m.fijo_id where f.anulado_en is null
)
select b.*,b.tipo||':'||b.id||':'||b.dia clave,
 round(base*100)::bigint base_ct,round(amj_service_private.ingreso_total_con_iva(b.tipo,b.id,b.dia)*100)::bigint total_ct,
 coalesce((select sum(round(c.importe*100)) from amj_service_private.ingresos_cobros c where c.anulado_en is null and (c.extra_id=b.id and b.tipo='extra' or c.fijo_id=b.id and c.mes=b.dia and b.tipo='fijo')),0)::bigint cobrado_ct,
 (d.datos->>'vencimiento')::date vence
 from bases b left join amj_facturacion.vinculos v on v.tipo=b.tipo and v.origen=b.id and v.mes=case when b.tipo='extra' then date '2000-01-01' else b.dia end
 left join amj_facturacion.documentos d on d.id=v.factura and d.numero=b.numero;
create view amj_igdrasil_qa.apuntes as
select 'C:'||c.id clave,'Cobro' tipo,c.fecha,c.referencia,round(c.importe*100)::bigint ct,b.numero documento,b.cliente,b.ordenes,b.clave origen
from amj_service_private.ingresos_cobros c left join amj_igdrasil_qa.origenes b on (b.tipo='extra' and b.id=c.extra_id or b.tipo='fijo' and b.id=c.fijo_id and c.mes=b.dia)
where c.anulado_en is null
union all select 'G:'||g.id,'Gasto',g.fecha_operacion,g.referencia,-round(abs(g.importe)*100)::bigint,g.proveedor||' · '||g.categoria,null,'{}',null
from amj_service_private.gastos_extra g
union all select 'A:'||g.ref,'Pago agrupado',g.paid,g.original,-g.cents,g.ref,null,
array(select distinct p.order_id from amj_service_private.finance_batches b join amj_service_private.finance_links l on l.batch=b.id join amj_service_private.technician_settlement_payments p on p.id=l.payment where b.ref=g.ref order by p.order_id),null
from amj_service_private.finance_groups g
union all select 'P:'||md5(string_agg(p.id::text,',' order by p.id)),'Pago técnico',(p.paid_at at time zone 'Europe/Madrid')::date,p.reference,-sum(round(p.amount*100))::bigint,
'AMJ-'||o.reference,x.cliente,array[p.order_id],null
from amj_service_private.technician_settlement_payments p join amj_service_private.amj_service_orders o on o.id=p.order_id
left join amj_service_private.amj_orden_operacion x on x.order_id=p.order_id
where not exists(select from amj_service_private.finance_links l where l.payment=p.id)
group by p.order_id,p.technician_id,p.paid_at,p.reference,p.work_generation,o.reference,x.cliente;
create table amj_igdrasil_qa.cotejos (
 id bigint generated always as identity primary key,cuenta uuid not null,movimiento uuid not null,clave text not null,huella text not null,actor uuid not null,creado timestamptz not null default now(),reabierto timestamptz,reabre uuid,
 foreign key(cuenta,movimiento) references amj_igdrasil_qa.movimientos);
create unique index cotejo_origen on amj_igdrasil_qa.cotejos(clave) where reabierto is null;
create unique index cotejo_banco on amj_igdrasil_qa.cotejos(cuenta,movimiento) where reabierto is null;
create view amj_igdrasil_qa.cruce as
with candidatos as (
 select m.cuenta,m.movimiento,a.clave,count(*) over(partition by m.cuenta,m.movimiento) nm,count(*) over(partition by a.clave) na
 from amj_igdrasil_qa.movimientos m join amj_igdrasil_qa.apuntes a on m.moneda='EUR' and m.fecha=a.fecha and m.centimos=a.ct and a.ct<>0
 and amj_service_private.bank_reference_key(m.referencia)=amj_service_private.bank_reference_key(a.referencia)
 and amj_service_private.bank_reference_key(m.referencia)<>'' and nullif(trim(a.documento),'') is not null
), pares as (
 select m.*,c.id decision,c.huella anterior,a.clave,a.tipo,a.documento,a.ordenes,a.origen,a.cliente,
 md5(to_jsonb(m)::text||coalesce(to_jsonb(a)::text,'')) huella,k.clave candidato
 from amj_igdrasil_qa.movimientos m
 left join candidatos k on k.cuenta=m.cuenta and k.movimiento=m.movimiento and k.na=1 and k.nm=1
 left join amj_igdrasil_qa.cotejos c on c.movimiento=m.movimiento and c.cuenta=m.cuenta and c.reabierto is null
 left join amj_igdrasil_qa.apuntes a on a.clave=coalesce(c.clave,k.clave) and (c.id is not null or not exists(select from amj_igdrasil_qa.cotejos y where y.clave=k.clave and y.reabierto is null))
)
select *,case when decision is not null then case when anterior=huella and candidato=clave then 'conciliado' else 'revisar' end when clave is not null then 'propuesto' else 'sin asignar' end estado from pares;
create function amj_igdrasil_qa.resolver(u uuid,accion text,m uuid,k text,firma text,prev bigint) returns void language plpgsql set search_path='' as $$
declare r record;
begin
 perform pg_advisory_xact_lock(743109619);
 perform 1 from amj_igdrasil_qa.movimientos where movimiento=m for update;
 select * into strict r from amj_igdrasil_qa.cruce where movimiento=m;
 if r.huella is distinct from firma or r.decision is distinct from prev or r.clave is distinct from k then raise exception 'STALE';end if;
 if accion='conciliar' and r.estado='propuesto' then
 insert into amj_igdrasil_qa.cotejos(cuenta,movimiento,clave,huella,actor) values(r.cuenta,m,k,r.huella,u);
 elsif accion='reabrir' and r.decision is not null then
 update amj_igdrasil_qa.cotejos set reabierto=now(),reabre=u where id=prev and reabierto is null;
 else raise exception 'NOT_MATCHED';end if;
end$$;
create function amj_igdrasil_qa.circuito(mes date,orden uuid default null) returns jsonb language sql stable set search_path='' as $$
with docs as materialized (select * from amj_igdrasil_qa.origenes),
banco as materialized(select * from amj_igdrasil_qa.cruce),
ap as materialized(select a.*,coalesce(b.estado,'sin movimiento') estado,b.movimiento from amj_igdrasil_qa.apuntes a left join banco b using(clave)),
trabajos as materialized (
select v.order_id id,v.referencia ref,v.cliente,c.ciudad,v.inmueble,v.es_prueba prueba,v.fotos,v.estado,
(v.fin_at at time zone 'Europe/Madrid')::date dia,
amj_hilo_private.material_src(v.order_id) material,
amj_hilo_private.es_extra(v.order_id) extra,
round(amj_hilo_private.orden_generado(v.order_id)*100)::bigint generado,
round((amj_service_private.order_paid_gross(v.order_id,'labor')+amj_service_private.order_paid_gross(v.order_id,'materials'))*100)::bigint pagado,
l.coste,l.material_ct,
(select string_agg(distinct i.full_number,', ') from amj_service_private.technician_invoice_orders io join amj_service_private.technician_invoices i on io.invoice_id=i.id where io.order_id=v.order_id and i.status in ('issued','sent','paid') and i.kind<>'rectificative') factura_tecnico,
exists(select from amj_service_private.technician_external_invoice_orders ext where ext.order_id=v.order_id) externa,
(select max(q.total_cents) from amj_service_private.order_quotes q where q.order_id=v.order_id and q.status='accepted') presupuesto
from amj_service_private.v_kpi_ordenes v left join amj_service_private.amj_clientes c on c.codigo=v.cliente
cross join lateral (select sum((li->>'base_cents')::bigint)::bigint coste,coalesce(sum((li->>'base_cents')::bigint) filter(where li->>'kind'='materials'),0)::bigint material_ct from jsonb_array_elements(amj_service_private.invoice_order_lines_gross(v.order_id)) li) l
where (orden is null and v.estado='completed' and (v.fin_at at time zone 'Europe/Madrid')::date>=mes and (v.fin_at at time zone 'Europe/Madrid')::date<mes+interval '1 month') or v.order_id=orden
), detalle as (
select t.*,d.base_directa,d.compartidas,d.cantidad,
case when d.cantidad>0 and d.compartidas=0 and d.borradores=0 and t.coste is not null and coalesce(t.material,'') not in ('ticket_pending','no_quote','exceeds_quote','declared_only') then d.base_directa-t.coste end margen,
array_remove(array[
case when t.cliente is null then 'Falta cliente' end,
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
'movimientos',coalesce((select jsonb_agg(to_jsonb(b)-'cuenta'-'anterior' order by fecha desc,referencia) from banco b),'[]'),
'apuntes',coalesce((select jsonb_agg(to_jsonb(a) order by fecha desc,clave) from ap a),'[]'),
'cuotas',coalesce((select jsonb_agg(jsonb_build_object('cliente',f.cliente,'base_ct',round(coalesce(q.importe,f.importe_mensual)*100),'concepto',f.concepto)) from amj_service_private.ingresos_fijos f left join amj_facturacion.cuotas_prorrateadas q on q.fijo_id=f.id and q.mes=mes_inicio.dia where f.anulado_en is null and f.desde<mes_inicio.dia+interval '1 month' and (f.hasta is null or f.hasta>=mes_inicio.dia) and not exists(select from docs d where d.tipo='fijo' and d.id=f.id and d.dia=mes_inicio.dia)),'[]'),
'documentos',coalesce((select jsonb_agg(to_jsonb(d)||jsonb_build_object('pendiente',total_ct-cobrado_ct,'contrastado',coalesce((select sum(ct) from ap where origen=d.clave and estado='conciliado'),0)) order by dia desc,clave) from docs d),'[]'),
'ordenes',coalesce((select jsonb_agg(to_jsonb(t) order by ref desc) from detalle t),'[]')) from (select $1 dia) mes_inicio
$$;
create function public.amj_finance_circuito_qa(p_mes date,p_orden uuid default null,accion text default 'leer',mov uuid default null,clave text default null,firma text default null,prev bigint default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=amj_service_private.ingresos_exigir_admin();
begin
 if p_mes is null or extract(day from p_mes)<>1 then raise exception 'Mes no válido';end if;
 if accion='sincronizar' then perform amj_igdrasil_qa.solicitar(u);
 elsif accion in ('conciliar','reabrir') then perform amj_igdrasil_qa.resolver(u,accion,mov,clave,firma,prev);
 elsif accion is distinct from 'leer' then raise exception 'INVALID_ACTION';end if;
 perform amj_igdrasil_qa.recoger();
 return amj_igdrasil_qa.circuito(p_mes,p_orden);
end$$;
revoke all on all functions in schema amj_igdrasil_qa from public,anon,authenticated;
revoke all on all tables in schema amj_igdrasil_qa from public,anon,authenticated;
revoke all on function public.amj_finance_circuito_qa(date,uuid,text,uuid,text,text,bigint) from public,anon;
grant execute on function public.amj_finance_circuito_qa(date,uuid,text,uuid,text,text,bigint) to authenticated;
revoke execute on function public.amj_finance_igdrasil_panel_qa(text,uuid,text,text,bigint) from authenticated;
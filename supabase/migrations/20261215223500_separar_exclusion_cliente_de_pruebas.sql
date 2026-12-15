create or replace function public.amj_admin_control_pagos_tecnicos()
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, pg_temp
as $fn$
declare documentos jsonb; banco jsonb;
begin
 perform amj_service_private.ingresos_exigir_admin();
 select t.facturas into documentos from (with fact as (
 select i.*, (i.paid_at at time zone 'Europe/Madrid')::date dia
 from amj_service_private.technician_invoices i
 where i.status='paid' and i.kind='maintenance' and not i.prueba
), detalle as (
 select f.id, l->>'order_id' oid, l->>'kind' tipo,
 sum(coalesce((l->>'gross_cents')::bigint,round((l->>'base_cents')::numeric*(100+f.vat_percent)/100))) importe,
 count(*) n
 from fact f cross join lateral jsonb_array_elements(f.lines) l group by 1,2,3
), ordenes as (
 select f.id, io.order_id, v.referencia,
 (v.estado='completed' and not amj_service_private.es_prueba(io.order_id) and v.tecnico_id=f.technician_id) valida,
 amj_service_private.es_prueba(io.order_id) es_prueba, amj_service_private.fuera_de_cliente(io.order_id) fuera, f.paid_ref, io.work_generation, f.technician_id, f.paid_at
 from fact f join amj_service_private.technician_invoice_orders io on io.invoice_id=f.id
 left join amj_service_private.v_kpi_ordenes v on v.order_id=io.order_id
), control as (
 select coalesce(o.id,d.id) id, o.referencia, o.order_id, o.es_prueba, o.fuera, d.n, d.importe, p.abonado,
 (o.valida and p.n=1 and d.importe=p.abonado) ok
 from detalle d full join ordenes o on o.id=d.id and o.order_id::text=d.oid
 left join lateral (
 select count(*) n,sum(round(s.amount*100)) abonado
 from amj_service_private.technician_settlement_payments s
 where s.order_id=o.order_id and s.work_generation=o.work_generation
 and s.technician_id=o.technician_id and s.component::text=d.tipo and (s.paid_at=o.paid_at or (nullif(trim(o.paid_ref),'') is not null and s.reference=o.paid_ref and (s.paid_at at time zone 'Europe/Madrid')::date=(o.paid_at at time zone 'Europe/Madrid')::date))
 ) p on true
), resumen as (
 select f.full_number numero,f.dia,f.total_cents total,
 coalesce(sum(c.n),0) lineas, sum(c.abonado) registrado,
 coalesce(bool_and(c.ok is true) and sum(c.importe)=f.total_cents and sum(c.abonado)=f.total_cents
 and f.irpf_percent=0 and sum(c.n)=jsonb_array_length(f.lines),false) cuadra,
 coalesce(jsonb_agg(distinct jsonb_build_object('id',c.order_id,'ref',c.referencia,'prueba',c.es_prueba,'fuera',c.fuera)) filter(where c.order_id is not null),'[]') ordenes,
 exists(select 1 from amj_service_private.tesoreria_extractos e where f.dia between e.desde and e.hasta) cubierto
 from fact f left join control c on c.id=f.id group by f.id,f.full_number,f.dia,f.total_cents,f.irpf_percent,f.lines
)
select coalesce(jsonb_agg(to_jsonb(r) order by dia desc),'[]'::jsonb) as facturas from resumen r) t;
 if to_regclass('amj_service_private.tesoreria_salidas_conciliadas') is not null then
   execute $sql$select coalesce(jsonb_agg(jsonb_build_object('numero',s.factura,'dia',s.fecha_operacion,'importe',s.importe_ct,'extra',s.extra_ct)),'[]'::jsonb) as cargos from amj_service_private.tesoreria_salidas_conciliadas s where exists (select 1 from amj_service_private.technician_invoices i where not i.prueba and i.status='paid' and i.kind='maintenance' and i.full_number=s.factura)$sql$ into banco;
 end if;
 return jsonb_build_object('facturas',documentos,'cargos',banco);
end;
$fn$;
revoke all on function public.amj_admin_control_pagos_tecnicos() from public, anon, authenticated;
grant execute on function public.amj_admin_control_pagos_tecnicos() to authenticated;
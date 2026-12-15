create or replace function public.amj_admin_contraste_extra(p_extra uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,pg_temp as $func$
declare resultado jsonb;
begin
 perform amj_service_private.ingresos_exigir_admin();
 select x.datos into resultado from (with extra as (select id,cliente,importe,order_id from amj_service_private.ingresos_extra where id=p_extra and anulado_en is null),
lineas as (
 select c.id,c.desde,c.hasta,c.total_base,l.order_id,l.referencia,l.base,
 (select string_agg(distinct otra.numero_factura || ' · ' || left(otra.concepto,80),', ') from amj_service_private.ingresos_extra otra
 where otra.order_id=l.order_id and otra.id<>e.id and otra.anulado_en is null and otra.cliente=e.cliente) otra
 from extra e join amj_hilo_private.cierre_facturas f on f.extra_id=e.id
 join amj_hilo_private.cierres c on c.id=f.cierre_id and c.anulado_at is null and c.cliente=e.cliente
 join amj_hilo_private.cierre_lineas l on l.cierre_id=c.id
)
select jsonb_build_object('base',e.importe,'directa',e.order_id,
 'cierres',coalesce((select jsonb_agg(to_jsonb(a)) from (
 select id,desde,hasta,total_base,sum(base) suma,jsonb_agg(jsonb_build_object('id',order_id,'ref',referencia,'base',base,'otra',otra) order by referencia) ordenes from lineas group by id,desde,hasta,total_base
 ) a),'[]'::jsonb)) as datos from extra e) x;
 return resultado;
end;
$func$;
revoke all on function public.amj_admin_contraste_extra(uuid) from public,anon,authenticated;
grant execute on function public.amj_admin_contraste_extra(uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.amj_admin_expediente_integral(p_ref bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=amj_service_private.require_admin();
begin
 return jsonb_build_object('ordenes',coalesce((select jsonb_agg(to_jsonb(x) order by x.referencia desc) from
  (select * from amj_control_private.v_expedientes_integrales v
    where case when p_ref is not null then v.referencia=p_ref
     else (v.estado_operativo not in ('completed','cancelled','rejected') or v.creada_at>now()-interval '30 days') end
    order by v.referencia desc limit 500)x),'[]'::jsonb),
  'solicitudes_sp',coalesce((select jsonb_agg(to_jsonb(s) order by s.solicitud_at desc) from amj_control_private.v_expedientes_sp s
   where case when p_ref is not null then s.referencia=p_ref else s.solicitud_at>now()-interval '30 days' end),'[]'::jsonb),
  'finance',public.amj_admin_finance_expedientes(p_ref),
  'eventos',coalesce((select jsonb_agg(jsonb_build_object('accion',e.action,'revision',e.revision,'fecha',e.happened_at,'actor',e.actor_id) order by e.revision,e.happened_at)
    from public.amj_service_events e join amj_service_private.amj_service_orders o on o.id=e.order_id
    where p_ref is not null and o.reference=p_ref and not amj_service_private.es_prueba(o.id)),'[]'::jsonb));
end $function$
;
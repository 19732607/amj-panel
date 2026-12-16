create view amj_pagos_private.sp_finance_piloto with (security_invoker=true) as
with tarifas as (
 select min(r.tarifa_hora_cents) hora,min(r.tarifa_cuarto_cents) cuarto,min(r.tope_cents) garantia
 from amj_pagos_private.reservas r join amj_service_private.finance_sp_ensayo f on f.reserva=r.id and f.orden=r.order_id
 where r.modo='test' and r.utm_source='spotahome_test' and r.condiciones_version='AMJ-SP-20261216-01' and f.fase=5
 having count(*)>0 and bool_and(coalesce(r.tarifa_hora_cents=6000 and r.tarifa_cuarto_cents=1500 and r.tope_cents=14520 and f.total_ct=round(f.base_ct*1.21),false))
)
select v.autor,'SP-'||left(v.mensaje,16) ref,a.estado,a.actualizada,a.clase,t.display_name tecnico,
 v.datos->>'fecha' fecha,v.datos->>'franja' franja,
 case when a.estado='terminada' and a.clase='maintenance' then 60 end minutos_simulados,
 case when a.estado='terminada' and a.clase='maintenance' then tarifas.hora end base_ct,
 case when a.estado='terminada' and a.clase='maintenance' then round(tarifas.hora*1.21)::integer end total_ct,
 tarifas.garantia garantia_referencia_ct
from amj_pagos_private.sp_asignacion_piloto a join amj_pagos_private.sp_visita v using(mensaje)
join public.amj_accounts t on t.user_id=a.tecnico and t.account_type='technician' and t.status='approved'
left join tarifas on true
where v.orden is null and v.reserva is null and v.revision is null and v.pi is null
and not exists(select from public.amj_account_blocks where user_id=a.tecnico);
revoke all on amj_pagos_private.sp_finance_piloto from public,anon,authenticated,service_role;

create function public.amj_sp_finance_piloto() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=amj_service_private.ingresos_exigir_admin();
begin
 return (select coalesce(jsonb_agg(to_jsonb(p)-'autor' order by actualizada desc),'[]'::jsonb) from amj_pagos_private.sp_finance_piloto p where autor=u);
end $$;
revoke all on function public.amj_sp_finance_piloto() from public,anon,service_role;
grant execute on function public.amj_sp_finance_piloto() to authenticated;
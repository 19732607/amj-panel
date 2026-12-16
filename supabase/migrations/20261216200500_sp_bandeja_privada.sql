alter table amj_pagos_private.sp_visita add column etiqueta_interna text;
-- Las etiquetas internas se asignan por separado y nunca se publican en el repositorio.
create function public.amj_sp_bandeja(p jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=amj_service_private.ingresos_exigir_admin();
begin
 return (select jsonb_build_object('prueba',true,'avisos',coalesce(jsonb_agg(jsonb_build_object(
 'ref','SP-'||left(v.mensaje,16),'nombre',coalesce(v.etiqueta_interna,v.detalle->>'nombre'),
 'direccion',v.detalle->>'direccion','trabajo',v.detalle->>'trabajo','datos',v.datos,'expira',v.expira,
 'clave',case when v.expira>now() then v.clave end,'orden',o.reference,'revision',v.revision,
 'autorizada',v.autorizada,'fase',f.fase,'total',f.total_ct,'devuelto',c.devuelto_cents
 ) order by v.expira desc),'[]'::jsonb))
 from amj_pagos_private.sp_visita v left join amj_service_private.amj_service_orders o on o.id=v.orden
 left join amj_service_private.finance_sp_ensayo f on f.orden=v.orden and f.reserva=v.reserva
 left join amj_pagos_private.cobros c on c.reserva_id=v.reserva and c.rol='base'
 where v.autor=u);
end $$;
revoke all on function public.amj_sp_bandeja(jsonb) from public,anon;
grant execute on function public.amj_sp_bandeja(jsonb) to authenticated;
notify pgrst,'reload schema';
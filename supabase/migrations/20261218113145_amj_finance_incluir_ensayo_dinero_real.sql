create or replace function public.amj_admin_finance_expedientes(p_ref bigint default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare u uuid:=amj_service_private.require_admin();
begin
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.referencia desc) from
  (select o.reference referencia,case when r.utm_source='spotahome' then r.utm_campaign end expediente_sp,
   o.status estado_operativo,o.revision,o.confirmed_time cita_confirmada,o.finished_at cierre_at,
   amj_service_private.es_prueba(o.id) orden_prueba,r.tope_cents garantia_inicial_ct,
   (select count(*) from amj_pagos_private.cobros c where c.reserva_id=r.id and c.estado='autorizado') garantias_abiertas,
   i.numero factura_web,i.estado estado_factura_web,i.pdf_url is not null pdf_factura_web,f.*
   from amj_service_private.v_finance_stripe_expedientes f join amj_pagos_private.reservas r on r.id=f.reserva_id
   join amj_service_private.amj_service_orders o on o.id=r.order_id
   left join amj_pagos_private.facturas i on i.reserva_id=r.id
   where (p_ref is null or o.reference=p_ref)
    and (not amj_service_private.es_prueba(o.id) or f.cobros_capturados>0 or f.devuelto_ct>0)
   order by o.reference desc limit 500)x),'[]'::jsonb);
end $$;
revoke all on function public.amj_admin_finance_expedientes(bigint) from public,anon;
grant execute on function public.amj_admin_finance_expedientes(bigint) to authenticated;
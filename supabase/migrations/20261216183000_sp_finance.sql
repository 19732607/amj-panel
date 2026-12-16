-- Piloto de Spotahome. La reserva y la orden originales son las únicas fuentes.
create function amj_pagos_private.sp_bloqueo_tecnico() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.technician_id is not null and exists(
 select from amj_pagos_private.reservas r where r.order_id=new.id and r.modo='test' and r.utm_source='spotahome_test'
 union all select from amj_pagos_private.sp_visita v where v.orden=new.id
 ) then raise exception 'SP_PRUEBA_SIN_TECNICO'; end if;
 return new;
end $$;
revoke all on function amj_pagos_private.sp_bloqueo_tecnico() from public,anon,authenticated;
create trigger sp_bloqueo_tecnico before update of technician_id on amj_service_private.amj_service_orders
for each row when (new.technician_id is not null and old.technician_id is distinct from new.technician_id)
execute function amj_pagos_private.sp_bloqueo_tecnico();

create table amj_service_private.finance_sp_ensayo(
 orden uuid primary key references amj_pagos_private.sp_visita(orden),
 reserva uuid unique not null references amj_pagos_private.sp_visita(reserva),
 pi text unique not null, minutos integer not null check(minutos between 1 and 120),
 coste_ct integer not null check(coste_ct between 0 and 999999),
 base_ct integer not null check(base_ct between 6000 and 12000),
 total_ct integer not null check(total_ct=round(base_ct*1.21) and total_ct<=14520),
 documento jsonb not null, historial jsonb not null, fase integer not null check(fase between 1 and 5),
 cargo text unique, movimiento text unique, comision_ct integer, neto_ct integer,
 check(fase<5 or (cargo is not null and movimiento is not null and comision_ct is not null and neto_ct is not null and neto_ct+comision_ct=total_ct))
);
alter table amj_service_private.finance_sp_ensayo enable row level security;
revoke all on amj_service_private.finance_sp_ensayo from public,anon,authenticated;

create function public.amj_admin_finance_sp(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=amj_service_private.ingresos_exigir_admin(); a text:=coalesce(p->>'accion','lista');
 x record; f amj_service_private.finance_sp_ensayo; m integer; b integer; paso integer; ev jsonb; resultado jsonb;
begin
 if a<>'lista' then
 select v.orden,v.reserva,v.pi,v.detalle,v.datos,v.version,v.revision,r.utm_campaign,r.capture_before,
 o.reference,r.tarifa_hora_cents hora,r.tarifa_cuarto_cents cuarto,c.estado,r.tope_cents into strict x
 from amj_pagos_private.sp_visita v join amj_pagos_private.reservas r on r.id=v.reserva and r.order_id=v.orden
 join amj_service_private.amj_service_orders o on o.id=v.orden and o.customer_id=r.customer_id and o.address=r.direccion
 join amj_pagos_private.cobros c on c.reserva_id=r.id and c.rol='base' and c.stripe_payment_intent=v.pi
 where v.orden=(p->>'orden')::uuid and r.modo='test' and r.utm_source='spotahome_test' and v.pi=r.stripe_payment_intent
 and r.utm_campaign='SP-'||left(v.mensaje,16) and v.revision is not null and v.autorizada is not null
 and r.estado='retenida' and r.tope_cents=c.autorizado_cents and r.tope_cents=14520
 and o.technician_id is null and o.status='pending_review' and amj_service_private.es_prueba(o.id)
 and not exists(select from amj_pagos_private.facturas where reserva_id=r.id)
 and not exists(select from amj_service_private.ingresos_extra where order_id=o.id)
 and not exists(select from amj_service_private.presupuestos_comerciales where orden=o.id)
 for update of v;
 select * into f from amj_service_private.finance_sp_ensayo where orden=x.orden for update;
 paso:=case a when 'presupuesto' then 1 when 'aceptacion_simulada' then 2 when 'ejecucion_simulada' then 3 when 'proforma' then 4 else 0 end;
 if paso=0 or coalesce(f.fase,0)<>paso-1 or x.estado<>'autorizado' or x.capture_before<=now()
 or (paso>1 and (f.pi<>x.pi or f.reserva<>x.reserva or f.documento->'detalle' is distinct from x.detalle or f.total_ct is distinct from (p->>'total')::integer)) then raise exception 'SP_REVISAR'; end if;
 ev:=jsonb_build_array(jsonb_build_object('accion',a,'fecha',now(),'autor',u));
 if paso=1 then
 m:=(p->>'minutos')::integer;
 b:=x.hora+((greatest(0,m-60)+14)/15)*x.cuarto;
 insert into amj_service_private.finance_sp_ensayo(orden,reserva,pi,minutos,coste_ct,base_ct,total_ct,documento,historial,fase)
 values(x.orden,x.reserva,x.pi,m,(p->>'coste')::integer,b,round(b*1.21),
 jsonb_build_object('detalle',x.detalle,'datos',x.datos,'origen',x.utm_campaign,'condiciones',x.version,'revision',x.revision,'numero','TEST-SP-'||x.reference),ev,1);
 else
 update amj_service_private.finance_sp_ensayo set fase=paso,historial=historial||ev where orden=x.orden;
 end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('orden',o.id,'ref',o.reference,'solicitud',r.utm_campaign,'reserva',r.id,
 'detalle',v.detalle,'fecha',v.datos->>'fecha','revision',v.revision,'autorizada',v.autorizada,'vence',r.capture_before,
 'garantia',c.autorizado_cents,'estado',c.estado,'fase',coalesce(f.fase,0),'doc',f.documento,'minutos',f.minutos,
 'base',f.base_ct,'total',f.total_ct,'coste',f.coste_ct,'historial',f.historial,'comision',f.comision_ct,
 'neto',f.neto_ct,'margen',f.base_ct-f.coste_ct-f.comision_ct,'movimiento',f.movimiento,'cargo',f.cargo,
 'devuelto',coalesce(c.devuelto_cents,0),'coherente',r.order_id=v.orden and r.customer_id=o.customer_id and r.direccion=o.address and c.stripe_payment_intent=v.pi and o.technician_id is null and amj_service_private.es_prueba(o.id))
 order by v.autorizada desc),'[]'::jsonb) into resultado
 from amj_pagos_private.sp_visita v join amj_service_private.amj_service_orders o on o.id=v.orden
 join amj_pagos_private.reservas r on r.id=v.reserva and r.modo='test' and r.utm_source='spotahome_test'
 left join amj_pagos_private.cobros c on c.reserva_id=r.id and c.rol='base'
 left join amj_service_private.finance_sp_ensayo f on f.orden=o.id;
 return resultado;
end $$;
revoke all on function public.amj_admin_finance_sp(jsonb) from public,anon;
grant execute on function public.amj_admin_finance_sp(jsonb) to authenticated;
create function public.amj_sp_cierre_test(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare f amj_service_private.finance_sp_ensayo; u uuid:=(p->>'autor')::uuid; t text:=p->>'movimiento'; fee int:=(p->>'comision')::int; net int:=(p->>'neto')::int;
begin
 if not exists(select from public.amj_account_admins where user_id=u and active) or exists(select from public.amj_account_blocks where user_id=u) then raise exception 'DENEGADO'; end if;
 select * into strict f from amj_service_private.finance_sp_ensayo where orden=(p->>'orden')::uuid and fase in (4,5) and total_ct=(p->>'total')::int for update;
 if f.fase=5 then return '{"ok":true}'::jsonb;end if;
 perform 1 from amj_pagos_private.sp_visita v join amj_pagos_private.reservas r on r.id=v.reserva and r.order_id=v.orden
 join amj_service_private.amj_service_orders o on o.id=v.orden and o.technician_id is null and o.status='pending_review' and o.customer_id=r.customer_id and o.address=r.direccion
 join amj_pagos_private.cobros c on c.reserva_id=r.id and c.rol='base' and c.stripe_payment_intent=v.pi
 where v.orden=f.orden and v.reserva=f.reserva and v.pi=f.pi and r.stripe_payment_intent=f.pi and r.modo='test' and r.utm_source='spotahome_test'
 and r.estado='retenida' and r.utm_campaign=f.documento->>'origen' and v.detalle=f.documento->'detalle'
 and c.autorizado_cents=14520 and c.estado in ('autorizado','capturado') and coalesce(c.devuelto_cents,0)=0
 and amj_service_private.es_prueba(o.id) and not exists(select from amj_pagos_private.facturas where reserva_id=r.id)
 for update of r,c;
 if not found then raise exception 'SP_REVISAR'; end if;
 if p->>'accion'='consultar' then return jsonb_build_object('pi',f.pi,'reserva',f.reserva,'total',f.total_ct,'key',public.amj_pagos_config()->>'stripe_test_key'); end if;
 if (p->>'accion'='conciliar' and p->>'pi'=f.pi and t ~ '^txn_[a-zA-Z0-9]+$' and p->>'cargo' ~ '^ch_[a-zA-Z0-9]+$' and fee>=0 and net+fee=f.total_ct) is not true then raise exception 'SP_DESCUADRE'; end if;
 update amj_pagos_private.cobros set estado='capturado',importe_cents=f.total_ct,actualizado_en=now() where reserva_id=f.reserva and rol='base';
 update amj_pagos_private.reservas set estado='pagada',total_tiempo_cents=f.total_ct,total_materiales_cents=0,minutos_facturables=60+15*((f.base_ct-6000)/1500),actualizado_en=now() where id=f.reserva;
 update amj_service_private.finance_sp_ensayo set fase=5,cargo=p->>'cargo',movimiento=t,comision_ct=fee,neto_ct=net,
 historial=historial||jsonb_build_array(jsonb_build_object('accion','conciliacion_stripe_test','autor',u,'fecha',now())) where orden=f.orden;
 return '{"ok":true}'::jsonb;
end $$;
revoke all on function public.amj_sp_cierre_test(jsonb) from public,anon,authenticated;
grant execute on function public.amj_sp_cierre_test(jsonb) to service_role;
notify pgrst,'reload schema';
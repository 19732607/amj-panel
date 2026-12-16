create or replace function public.amj_admin_finance_sp(p jsonb default '{}') returns jsonb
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
 paso:=case a when 'presupuesto' then 1 when 'ejecucion_simulada' then 3 when 'proforma' then 4 else 0 end;
 if paso=0 or (paso=1 and not exists(select from amj_pagos_private.sp_visita where orden=x.orden and expira>now())) or coalesce(f.fase,0)<>paso-1 or x.estado<>'autorizado' or x.capture_before<=now()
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
 'garantia',c.autorizado_cents,'estado',c.estado,'fase',coalesce(expte.fase,0),'doc',expte.documento,'minutos',expte.minutos,
 'base',expte.base_ct,'total',expte.total_ct,'coste',expte.coste_ct,'historial',expte.historial,'comision',expte.comision_ct,
 'neto',expte.neto_ct,'margen',expte.base_ct-expte.coste_ct-expte.comision_ct,'movimiento',expte.movimiento,'cargo',expte.cargo,
 'devuelto',coalesce(c.devuelto_cents,0),'coherente',r.order_id=v.orden and r.customer_id=o.customer_id and r.direccion=o.address and c.stripe_payment_intent=v.pi and o.technician_id is null and amj_service_private.es_prueba(o.id))
 order by v.autorizada desc),'[]'::jsonb) into resultado
 from amj_pagos_private.sp_visita v join amj_service_private.amj_service_orders o on o.id=v.orden
 join amj_pagos_private.reservas r on r.id=v.reserva and r.modo='test' and r.utm_source='spotahome_test'
 left join amj_pagos_private.cobros c on c.reserva_id=r.id and c.rol='base'
 left join amj_service_private.finance_sp_ensayo expte on expte.orden=o.id;
 return resultado;
end $$;
revoke all on function public.amj_admin_finance_sp(jsonb) from public,anon;
grant execute on function public.amj_admin_finance_sp(jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.amj_sp_visita(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v amj_pagos_private.sp_visita; op text:=p->>'op'; d jsonb; r jsonb; u uuid; o uuid; ref text; h text;
begin
 if op='confirmar' and not (p ? 'clave') then
   -- Solo para el webhook firmado y verificado por amj-pagos.
   select * into v from amj_pagos_private.sp_visita where reserva=(p->>'reserva')::uuid and revision is not null for update;
 else
   select * into v from amj_pagos_private.sp_visita where clave=p->>'clave' and expira>now() for update;
 end if;
 if not found then raise exception 'ENLACE'; end if;
 d:=v.datos;ref:='SP-'||left(v.mensaje,16);
 if op is null or op not in ('abrir','aceptar','preparar','confirmar') then raise exception 'OPERACION';end if;
 if op='confirmar' and v.pi is not null and v.pi is distinct from p->>'pi' then raise exception 'GARANTIA';end if;
 if v.orden is null and op<>'abrir' and (d->>'fecha')::date <= (now() at time zone 'Europe/Madrid')::date then raise exception 'FECHA'; end if;
 if op='aceptar' and left(p->>'version',8)='TEST-SP-' then
   if v.orden is null or p->'acepta' is distinct from '{"presupuesto":true}'::jsonb then raise exception 'REVISION';end if;
   update amj_service_private.finance_sp_ensayo f set fase=2,historial=f.historial||jsonb_build_array(jsonb_build_object('accion','aceptacion_web_test','fecha',now(),'version',p->>'version'))
   where f.orden=v.orden and f.reserva=v.reserva and f.pi=v.pi and f.fase=1 and f.documento->'detalle'=v.detalle
   and p->>'version'=(f.documento->>'numero')||'-'||f.total_ct
   and exists(select from amj_pagos_private.reservas r where r.id=v.reserva and r.order_id=v.orden and r.modo='test' and r.utm_source='spotahome_test' and r.estado='retenida' and r.capture_before>now());
   if not found then raise exception 'REVISION'; end if;
 elsif op='aceptar' then
   if p->>'version' is distinct from 'AMJ-SP-20261216-01' or p->'acepta' is distinct from '{"titular":true,"tarifas":true,"cancelacion":true}'::jsonb then raise exception 'REVISION'; end if;
   if v.revision is null then
     update amj_pagos_private.sp_visita set revision=now(),version=p->>'version',acepta=p->'acepta' where mensaje=v.mensaje returning * into v;
   end if;
 end if;
 if op in ('preparar','confirmar') and v.orden is null then
   if v.revision is null then raise exception 'REVISION';end if;
     select x.id into strict u from auth.users x join public.amj_accounts ac on ac.user_id=x.id where email = 'pago-pruebas@amj-pruebas.invalid' and ac.account_type='individual' and ac.status='approved' and deleted_at is null and not exists(select from public.amj_account_admins adm where adm.user_id=x.id) and not exists(select from public.amj_account_blocks bl where bl.user_id=x.id);
   if v.reserva is null then
     if op<>'preparar' then raise exception 'REVISION';end if;
     h:=case when d->>'franja'='am' then '11:00' else '15:00' end;
     r:=public.amj_pagos_reserva_guardar(null,jsonb_build_object('modo','test','nombre','Propietario PRUEBA','email','pago-pruebas@amj-pruebas.invalid','telefono','600000000',
     'ciudad',d->>'ciudad','direccion',v.detalle->>'direccion','descripcion','[PRUEBA SPOTAHOME '||ref||'] '||(v.detalle->>'trabajo'),
     'fecha',d->>'fecha','franja',h,'fact_nombre','Piloto ficticio','fact_nif','00000000T','fact_direccion',v.detalle->>'direccion','fact_cp',d->>'cp','fact_ciudad',d->>'ciudad',
     'utm_source','spotahome_test','utm_campaign',ref,'condiciones_version',v.version,'minimo_cents',6655,'tope_cents',14520,'tarifa_hora_cents',6000,'tarifa_cuarto_cents',1500));
     update amj_pagos_private.sp_visita set reserva=(r->>'id')::uuid where mensaje=v.mensaje returning * into v;
   end if;
   if not exists(select from amj_pagos_private.reservas where id=v.reserva and modo='test' and estado in ('iniciada','retenida') and tope_cents=14520 and minimo_cents=6655 and utm_source='spotahome_test' and order_id is null) then raise exception 'RESERVA';end if;
   if op='confirmar' then
     if p->>'reserva' is distinct from v.reserva::text or coalesce(p->>'pi','')!~'^pi_[a-zA-Z0-9]+$' or p->>'importe' is distinct from '14520' or coalesce(to_timestamp((p->>'hasta')::bigint)>now(),false)=false then raise exception 'GARANTIA';end if;

     perform public.amj_pagos_confirmar_garantia(v.reserva,'base',p->>'pi',14520,to_timestamp((p->>'hasta')::bigint));
     r:=public.amj_pagos_crear_orden(v.reserva,u);o:=(r->>'order_id')::uuid;
     if o is null or not exists(select from amj_pagos_private.reservas where id=v.reserva and fecha=(d->>'fecha')::date and order_id=o and modo='test') then raise exception 'ORDEN';end if;
     insert into amj_service_private.ordenes_prueba(order_id,motivo) values(o,'Piloto Spotahome · sin intervención real') on conflict do nothing;
     if not amj_service_private.es_prueba(o) or not exists(select from amj_service_private.amj_service_orders where id=o and technician_id is null)
        or exists(select from amj_pagos_private.facturas where reserva_id=v.reserva) then raise exception 'ORDEN';end if;
     update amj_pagos_private.sp_visita set orden=o,autorizada=now(),pi=p->>'pi' where mensaje=v.mensaje returning * into v;
   end if;
 end if;
 return jsonb_build_object('finance',(select jsonb_build_object('fase',f.fase,'numero',f.documento->>'numero','minutos',f.minutos,'base',f.base_ct,'total',f.total_ct,'devuelto',coalesce(c.devuelto_cents,0))
 from amj_service_private.finance_sp_ensayo f join amj_pagos_private.cobros c on c.reserva_id=f.reserva and c.rol='base'
 where f.orden=v.orden and f.reserva=v.reserva and f.pi=v.pi),'referencia',ref,'prueba',true,'datos',d,'detalle',v.detalle,'expira',v.expira,'version',v.version,'revision',v.revision,'reserva',v.reserva,'autorizada',v.autorizada,'orden',(select 'AMJ-'||reference from amj_service_private.amj_service_orders where id=v.orden));
end $function$
;
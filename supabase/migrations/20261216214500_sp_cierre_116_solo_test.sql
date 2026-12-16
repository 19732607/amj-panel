alter table amj_pagos_private.sp_asignacion_piloto
 add column stripe_estado_test text,
 add column capturado_test_ct integer,
 add column comision_test_ct integer,
 add column neto_test_ct integer,
 add column movimiento_test text unique,
 add column comprobado_test timestamptz;
create function amj_pagos_private.sp_verificar_stripe_test(cerrar boolean default false) returns text
language plpgsql security invoker set search_path='' as $$
declare a amj_pagos_private.sp_asignacion_piloto; f record; k text; url text; datos jsonb; mov jsonb; resp amj_stripe_http.http_response;
 headers amj_stripe_http.http_header[]; etapa text; recibido int; saldo int; comision int; movimiento text;
begin
 select s.* into strict a from amj_pagos_private.sp_asignacion_piloto s join amj_pagos_private.sp_visita v using(mensaje)
 where left(s.mensaje,16)='13b4cfceef8c42f8' and v.orden is null and v.reserva is null and v.pi is null
 and s.pi_test ~ '^pi_[a-zA-Z0-9]+$' and s.reserva_test is not null and s.autorizada_test is not null for update of s;
 if a.movimiento_test is not null then return 'conciliada'; end if;
 select * into strict f from amj_pagos_private.sp_finance_piloto where ref='SP-'||left(a.mensaje,16);
 k:=public.amj_pagos_config()->>'stripe_test_key';
 if coalesce(k,'') !~ '^(sk|rk)_test_' then raise exception 'TEST_ONLY';end if;
 url:='https://api.stripe.com/v1/payment_intents/'||a.pi_test;
 headers:=array[amj_stripe_http.http_header('Authorization','Bearer '||k),amj_stripe_http.http_header('Stripe-Version','2026-08-26.dahlia')];
 select * into strict resp from amj_stripe_http.http(('GET',url||'?expand%5B%5D=latest_charge.balance_transaction',headers,null,null)::amj_stripe_http.http_request);
 if resp.status<>200 then raise exception 'TEST_HTTP %',resp.status;end if;
 datos:=resp.content::jsonb;
 if (datos->'livemode'='false'::jsonb and datos->>'id'=a.pi_test and datos->>'currency'='eur' and datos->>'amount'='14520'
 and datos->>'capture_method'='manual' and datos#>>'{metadata,sp_test}'=a.reserva_test::text and datos->>'receipt_email' is null
 and datos->>'customer' is null) is not true then raise exception 'TEST_INCOHERENTE';end if;
 etapa:=datos->>'status';
 if cerrar and etapa='requires_capture' and a.estado='terminada' then
  if (f.total_ct between 1 and 14520 and f.proforma is not null and a.fin_test>=a.inicio_test and a.caduca_test>now()
   and datos->>'amount_capturable'='14520' and datos->>'amount_received'='0') is not true then raise exception 'TEST_REVISAR';end if;
  select * into strict resp from amj_stripe_http.http(('POST',url||'/capture',headers||array[amj_stripe_http.http_header('Idempotency-Key','amj-sp-test-'||a.reserva_test::text)],'application/x-www-form-urlencoded','amount_to_capture='||f.total_ct)::amj_stripe_http.http_request);
  if resp.status<>200 then raise exception 'TEST_CAPTURE %',resp.status;end if;
  return amj_pagos_private.sp_verificar_stripe_test(false);
 end if;
 if etapa='succeeded' then
  recibido:=(datos->>'amount_received')::int;
  if (a.estado='terminada' and recibido=f.total_ct and datos#>>'{latest_charge,refunded}'='false' and datos#>>'{latest_charge,amount_refunded}'='0') is not true then raise exception 'TEST_IMPORTE';end if;
  mov:=datos#>'{latest_charge,balance_transaction}';
  if jsonb_typeof(mov)='object' then
   comision:=(mov->>'fee')::int;saldo:=(mov->>'net')::int;movimiento:=mov->>'id';
   if (movimiento ~ '^txn_[a-zA-Z0-9]+$' and mov->>'currency'='eur' and (mov->>'amount')::int=recibido and mov->>'source'=datos#>>'{latest_charge,id}' and saldo+comision=recibido) is not true then raise exception 'TEST_CONCILIACION';end if;
   etapa:='conciliada';
  end if;
 end if;
 update amj_pagos_private.sp_asignacion_piloto set stripe_estado_test=etapa,capturado_test_ct=recibido,neto_test_ct=saldo,comision_test_ct=comision,movimiento_test=movimiento,comprobado_test=now() where mensaje=a.mensaje;
 return etapa;
exception when others then raise exception 'SP_TEST_VALIDACION %',case when sqlstate='P0001' and sqlerrm like 'TEST_%' then left(sqlerrm,44) else sqlstate end;
end $$;
revoke all on function amj_pagos_private.sp_verificar_stripe_test(boolean) from public,anon,authenticated,service_role;
create or replace view amj_pagos_private.sp_finance_piloto with (security_invoker=true) as
with tarifas as (
 select min(r.tarifa_hora_cents) hora,min(r.tarifa_cuarto_cents) cuarto,min(r.tope_cents) garantia
 from amj_pagos_private.reservas r join amj_service_private.finance_sp_ensayo f on f.reserva=r.id and f.orden=r.order_id
 where r.modo='test' and r.utm_source='spotahome_test' and r.condiciones_version='AMJ-SP-20261216-01' and f.fase=5
 having count(*)>0 and bool_and(coalesce(r.tarifa_hora_cents=6000 and r.tarifa_cuarto_cents=1500 and r.tope_cents=14520 and f.total_ct=round(f.base_ct*1.21),false))
)
select v.autor,'SP-'||left(v.mensaje,16) ref,a.estado,a.actualizada,a.clase,t.display_name tecnico,
 v.datos->>'fecha' fecha,v.datos->>'franja' franja,
 case when a.estado='terminada' and a.clase='maintenance' then m.minutos end minutos_simulados,
 case when a.estado='terminada' and a.clase='maintenance' then precio.base end base_ct,
 case when a.estado='terminada' and a.clase='maintenance' then round(precio.base*1.21)::integer end total_ct,
 tarifas.garantia garantia_referencia_ct,a.aceptada_web_test,a.autorizada_test,a.caduca_test,a.inicio_test,a.fin_test,
 case when a.estado='terminada' and precio.base is not null then 'SIM-SP-'||left(a.mensaje,16) end proforma,a.stripe_estado_test,a.capturado_test_ct,a.comision_test_ct,a.neto_test_ct,a.comprobado_test
from amj_pagos_private.sp_asignacion_piloto a join amj_pagos_private.sp_visita v using(mensaje)
join public.amj_accounts t on t.user_id=a.tecnico and t.account_type='technician' and t.status='approved'
left join tarifas on true
cross join lateral (select case when a.fin_test>=a.inicio_test then greatest(60,15*ceil(extract(epoch from (a.fin_test-a.inicio_test))/900)::int) end minutos) m
cross join lateral (select case when m.minutos<=120 then tarifas.hora+((m.minutos-60)/15)*tarifas.cuarto end base) precio
where v.orden is null and v.reserva is null and v.revision is null and v.pi is null
and not exists(select from public.amj_account_blocks where user_id=a.tecnico);

select amj_pagos_private.sp_verificar_stripe_test(false);
alter table amj_pagos_private.sp_asignacion_piloto add column intentos_test int not null default 0;
create function amj_pagos_private.sp_cierre_116() returns void language plpgsql security invoker set search_path='' as $$
declare a amj_pagos_private.sp_asignacion_piloto;
begin
 if not pg_try_advisory_xact_lock(161226,116) then return;end if;
 select * into a from amj_pagos_private.sp_asignacion_piloto where left(mensaje,16)='13b4cfceef8c42f8';
 if not found or a.caduca_test is null or now()>a.caduca_test+interval '1 hour' or a.movimiento_test is not null or a.estado='cancelada' or a.intentos_test>=8 then
  perform cron.unschedule('amj-sp-test-116-cierre');return;
 end if;
 if a.estado<>'terminada' then return; end if;
 update amj_pagos_private.sp_asignacion_piloto set intentos_test=intentos_test+1 where mensaje=a.mensaje;
 begin
   perform amj_pagos_private.sp_verificar_stripe_test(true);
 exception when others then
   update amj_pagos_private.sp_asignacion_piloto set stripe_estado_test='revisar' where mensaje=a.mensaje;
 end;
end $$;
revoke all on function amj_pagos_private.sp_cierre_116() from public,anon,authenticated,service_role;
select cron.schedule('amj-sp-test-116-cierre','* * * * *','select amj_pagos_private.sp_cierre_116()');
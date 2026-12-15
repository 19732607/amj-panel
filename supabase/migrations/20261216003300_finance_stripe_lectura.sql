-- Ejecutar como propietario de la base. No se exponen credenciales ni datos de clientes.
create schema amj_stripe_http;
revoke all on schema amj_stripe_http from public,anon,authenticated,service_role;
create extension http with schema amj_stripe_http;
revoke execute on all functions in schema amj_stripe_http from public,anon,authenticated,service_role;
create table amj_service_private.finance_stripe_lineas (
 tipo text not null, referencia text not null, fecha timestamptz not null, clase text not null,
 importe bigint not null, comision bigint not null, neto bigint not null, estado text not null, llegada date,
 primary key(tipo,referencia), check(tipo in ('payouts','balance_transactions')),check(neto=importe-comision)
);
alter table amj_service_private.finance_stripe_lineas enable row level security;
revoke all on amj_service_private.finance_stripe_lineas from public,anon,authenticated,service_role;
alter table amj_service_private.finance_stripe_cortes add column automatico boolean not null default false,add column pendientes int,add column incidencias int,add column abonado_ct bigint,add column movimientos int;
create function amj_service_private.finance_stripe_actualizar() returns void language plpgsql security invoker set search_path='' as $$
declare
 inicio constant date:='2026-11-01';
 corte bigint:=floor(extract(epoch from statement_timestamp()));
 pagina jsonb; item jsonb; ruta text; ultimo text; url text; resp record; n int; revisados int; k text;
begin
 if not pg_try_advisory_xact_lock(hashtext('amj.finance.stripe.lectura')) then return;end if;
 k:=public.amj_pagos_config()->>'stripe_live_key';
 if k is null or left(k,8)<>'rk_live_' then raise exception 'Se requiere una clave restringida de producción';end if;
 foreach ruta in array array['payouts','balance_transactions'] loop
  ultimo:='';n:=0;revisados:=0;
  loop
   n:=n+1;
   if n>100 then raise exception 'Revisar paginación Stripe'; end if;
   url:='https://api.stripe.com/v1/'||ruta||'?limit=100&created%5Bgte%5D='||extract(epoch from (inicio::timestamp at time zone 'Europe/Madrid'))::bigint||'&created%5Blt%5D='||corte;
   if ultimo<>'' then url:=url||'&starting_after='||ultimo;end if;
   begin
    select * into strict resp from amj_stripe_http.http(('GET',url,array[amj_stripe_http.http_header('Authorization','Bearer '||k),amj_stripe_http.http_header('Stripe-Version','2026-08-26.dahlia')],null,null)::amj_stripe_http.http_request);
   exception when others then raise exception 'Fallo de red al leer Stripe';end;
   if resp.status is distinct from 200 then raise exception 'Stripe % HTTP %',ruta,resp.status;end if;
   pagina:=resp.content::jsonb;
   if jsonb_typeof(pagina->'data') is distinct from 'array' or jsonb_typeof(pagina->'has_more') is distinct from 'boolean' then raise exception 'Respuesta no válida';end if;
   for item in select value from jsonb_array_elements(pagina->'data') loop
    if item->>'currency' is distinct from 'eur' or coalesce(item->>'id','') !~ '^[A-Za-z0-9_]+$' or (item->>'created')::bigint>=corte or (to_timestamp((item->>'created')::bigint) at time zone 'Europe/Madrid')::date<inicio then raise exception 'Revisar divisa, referencia o fecha';end if;
    ultimo:=item->>'id';revisados:=revisados+1;
    insert into amj_service_private.finance_stripe_lineas(tipo,referencia,fecha,clase,importe,comision,neto,estado,llegada)
    values(ruta,ultimo,to_timestamp((item->>'created')::bigint),item->>'type',(item->>'amount')::bigint,
     case when ruta='payouts' then 0 else (item->>'fee')::bigint end,
     (case when ruta='payouts' then item->>'amount' else item->>'net' end)::bigint,item->>'status',
     (to_timestamp((item->>'arrival_date')::bigint) at time zone 'Europe/Madrid')::date)
    on conflict(tipo,referencia) do update set importe=excluded.importe,comision=excluded.comision,neto=excluded.neto,estado=excluded.estado,llegada=excluded.llegada;
   end loop;
   exit when not (pagina->>'has_more')::boolean;
   if jsonb_array_length(pagina->'data')=0 then raise exception 'Respuesta incompleta';end if;
  end loop;
  if revisados<>(select count(*) from amj_service_private.finance_stripe_lineas where tipo=ruta) then raise exception 'Faltan registros o hay duplicados';end if;
 end loop;
 insert into amj_service_private.finance_stripe_cortes(instante,desde,cobros,devoluciones,costes,neto,remesas,automatico,pendientes,incidencias,abonado_ct,movimientos)
 select to_timestamp(corte),inicio,
 coalesce(sum(importe) filter(where tipo='balance_transactions' and clase in ('charge','payment')),0),
 coalesce(-sum(importe) filter(where tipo='balance_transactions' and clase in ('refund','payment_refund')),0),
 coalesce(sum(comision-case when clase in ('stripe_fee','stripe_fx_fee','tax_fee') then importe else 0 end) filter(where tipo='balance_transactions' and clase in ('charge','payment','refund','payment_refund','stripe_fee','stripe_fx_fee','tax_fee')),0),
 coalesce(sum(neto) filter(where tipo='balance_transactions' and clase in ('charge','payment','refund','payment_refund','stripe_fee','stripe_fx_fee','tax_fee')),0),
 count(*) filter(where tipo='payouts' and estado='paid'),true,
 count(*) filter(where tipo='payouts' and estado in ('pending','in_transit')),
 count(*) filter(where (tipo='payouts' and estado not in ('paid','pending','in_transit')) or (tipo='balance_transactions' and clase not in ('charge','payment','refund','payment_refund','stripe_fee','stripe_fx_fee','tax_fee','payout','payout_failure','payout_cancel'))),
 coalesce(sum(importe) filter(where tipo='payouts' and estado='paid'),0),
 count(*) filter(where tipo='balance_transactions') from amj_service_private.finance_stripe_lineas
 on conflict(instante) do nothing;
end;$$;
revoke all on function amj_service_private.finance_stripe_actualizar() from public,anon,authenticated,service_role;
select cron.schedule('amj-finance-stripe-lectura','34 * * * *','select amj_service_private.finance_stripe_actualizar()');

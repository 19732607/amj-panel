create or replace function amj_service_private.finance_stripe_validar(p_pi text,p_bruto bigint,p_devuelto bigint,p_intent jsonb,p_refunds jsonb)
returns table(referencia text,cargo text,origen text,tipo text,importe_ct bigint)
language plpgsql immutable set search_path to '' as $$
declare ch jsonb:=p_intent->'latest_charge'; bt jsonb:=ch->'balance_transaction'; re jsonb; acumulado bigint:=0; ids text[]:='{}';
begin
 if p_pi is null or p_pi !~ '^pi_[A-Za-z0-9]+$' or p_bruto is null or p_bruto<=0 or p_devuelto is null or p_devuelto<0 then raise exception 'datos_locales_invalidos'; end if;
 if p_intent->>'id' is distinct from p_pi or p_intent->>'status' is distinct from 'succeeded' or p_intent->>'currency' is distinct from 'eur' or p_intent->'livemode' is distinct from 'true'::jsonb then raise exception 'payment_intent_no_confirmado'; end if;
 if coalesce(ch->>'id','') !~ '^ch_[A-Za-z0-9]+$' or ch->>'payment_intent' is distinct from p_pi or ch->'livemode' is distinct from 'true'::jsonb or ch->'captured' is distinct from 'true'::jsonb or ch->>'currency' is distinct from 'eur' or (p_intent->>'amount_received')::bigint is distinct from p_bruto or (ch->>'amount_captured')::bigint is distinct from p_bruto then raise exception 'cargo_o_importe_no_coincide'; end if;
 if coalesce(bt->>'id','') !~ '^txn_[A-Za-z0-9]+$' or bt->>'source' is distinct from ch->>'id' or bt->>'currency' is distinct from 'eur' or (bt->>'amount')::bigint is distinct from p_bruto then raise exception 'movimiento_captura_no_disponible_o_no_coincide'; end if;
 if jsonb_typeof(p_refunds->'data') is distinct from 'array' or p_refunds->'has_more' is distinct from 'false'::jsonb then raise exception 'devoluciones_incompletas';end if;
 referencia:=bt->>'id'; cargo:=ch->>'id'; origen:=cargo; tipo:='captura'; importe_ct:=p_bruto; ids:=array[referencia]; return next;
 for re in select value from jsonb_array_elements(p_refunds->'data') loop
  if re->>'status' in ('failed','canceled') then continue; end if;
  if re->>'status' is distinct from 'succeeded' or re->>'payment_intent' is distinct from p_pi or re->>'charge' is distinct from cargo or re->>'currency' is distinct from 'eur' or (re->'livemode' is not null and re->'livemode' is distinct from 'true'::jsonb) or coalesce(re->>'id','') !~ '^re_[A-Za-z0-9]+$' or coalesce(re->>'balance_transaction','') !~ '^txn_[A-Za-z0-9]+$' or re->>'balance_transaction'=any(ids) or coalesce((re->>'amount')::bigint,0)<=0 then raise exception 'devolucion_no_confirmada_o_no_coincide'; end if;
  referencia:=re->>'balance_transaction'; origen:=re->>'id'; tipo:='devolucion'; importe_ct:=-(re->>'amount')::bigint; acumulado:=acumulado-importe_ct; ids:=array_append(ids,referencia);return next;
 end loop;
 if acumulado is distinct from p_devuelto or (ch->>'amount_refunded')::bigint is distinct from acumulado or acumulado>p_bruto then raise exception 'devolucion_importe_no_coincide'; end if;
end $$;
revoke all on function amj_service_private.finance_stripe_validar(text,bigint,bigint,jsonb,jsonb) from public,anon,authenticated;


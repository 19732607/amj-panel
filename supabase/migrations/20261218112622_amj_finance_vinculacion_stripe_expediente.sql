-- AMJ Plan Director: identificación exacta de operaciones Stripe, sin escrituras a Stripe.
create table if not exists amj_service_private.finance_stripe_comprobaciones (
 cobro_id uuid primary key references amj_pagos_private.cobros(id),
 revisado_at timestamptz not null default now(), cobro_actualizado_at timestamptz not null,
 estado text not null check(estado in ('verificado','pendiente')),
 motivo text, bruto_ct bigint, devuelto_ct bigint
);
create table if not exists amj_service_private.finance_stripe_enlaces (
 referencia text primary key check(referencia ~ '^txn_[A-Za-z0-9]+$'),
 cobro_id uuid not null references amj_pagos_private.cobros(id),
 payment_intent text not null check(payment_intent ~ '^pi_[A-Za-z0-9]+$'),
 cargo text not null check(cargo ~ '^ch_[A-Za-z0-9]+$'),
 origen text not null, tipo text not null check(tipo in ('captura','devolucion')),
 verificado_at timestamptz not null default now(),
 check((tipo='captura' and origen=cargo) or (tipo='devolucion' and origen ~ '^re_[A-Za-z0-9]+$')),
 unique(cobro_id,origen)
);
create table if not exists amj_service_private.finance_stripe_remesas_control (
 payout_id text primary key check(payout_id ~ '^po_[A-Za-z0-9]+$'),
 revisado_at timestamptz not null default now(), estado text not null check(estado in ('verificada','manual','pendiente')),
 motivo text
);
create table if not exists amj_service_private.finance_stripe_remesa_lineas (
 payout_id text not null references amj_service_private.finance_stripe_remesas_control(payout_id),
 referencia text not null check(referencia ~ '^txn_[A-Za-z0-9]+$'),
 primary key(payout_id,referencia)
);
create table if not exists amj_service_private.finance_stripe_integracion_control (
 singleton boolean primary key default true check(singleton),
 ultima_ejecucion timestamptz not null, error text
);
alter table amj_service_private.finance_stripe_comprobaciones enable row level security;
alter table amj_service_private.finance_stripe_enlaces enable row level security;
alter table amj_service_private.finance_stripe_remesas_control enable row level security;
alter table amj_service_private.finance_stripe_remesa_lineas enable row level security;
alter table amj_service_private.finance_stripe_integracion_control enable row level security;
revoke all on amj_service_private.finance_stripe_comprobaciones,amj_service_private.finance_stripe_enlaces,amj_service_private.finance_stripe_remesas_control,amj_service_private.finance_stripe_remesa_lineas,amj_service_private.finance_stripe_integracion_control from public,anon,authenticated;

-- Función pura: no basta la coincidencia del importe. Comprobar toda la cadena de IDs y divisa.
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
  if re->>'status' is distinct from 'succeeded' or re->>'payment_intent' is distinct from p_pi or re->>'charge' is distinct from cargo or re->>'currency' is distinct from 'eur' or re->'livemode' is distinct from 'true'::jsonb or coalesce(re->>'id','') !~ '^re_[A-Za-z0-9]+$' or coalesce(re->>'balance_transaction','') !~ '^txn_[A-Za-z0-9]+$' or re->>'balance_transaction'=any(ids) or coalesce((re->>'amount')::bigint,0)<=0 then raise exception 'devolucion_no_confirmada_o_no_coincide'; end if;
  referencia:=re->>'balance_transaction'; origen:=re->>'id'; tipo:='devolucion'; importe_ct:=-(re->>'amount')::bigint; acumulado:=acumulado-importe_ct; ids:=array_append(ids,referencia);return next;
 end loop;
 if acumulado is distinct from p_devuelto or (ch->>'amount_refunded')::bigint is distinct from acumulado or acumulado>p_bruto then raise exception 'devolucion_importe_no_coincide'; end if;
end $$;
revoke all on function amj_service_private.finance_stripe_validar(text,bigint,bigint,jsonb,jsonb) from public,anon,authenticated;

-- Solo rutas GET concretas, misma clave restringida ya utilizada por el importador.
create or replace function amj_service_private.finance_stripe_get(p_ruta text)
returns jsonb language plpgsql set search_path to '' as $$
declare k text; resp record;
begin
 if p_ruta !~ '^(payment_intents/pi_[A-Za-z0-9]+\?expand%5B%5D=latest_charge\.balance_transaction|refunds\?payment_intent=pi_[A-Za-z0-9]+&limit=100|payouts/po_[A-Za-z0-9]+|balance_transactions\?payout=po_[A-Za-z0-9]+&limit=100(&starting_after=txn_[A-Za-z0-9]+)?)$' then raise exception 'ruta_no_permitida'; end if;
 k:=public.amj_pagos_config()->>'stripe_live_key';
 if k is null or left(k,8)<>'rk_live_' then raise exception 'credencial_lectura_no_disponible'; end if;
 begin
  select * into strict resp from amj_stripe_http.http(('GET','https://api.stripe.com/v1/'||p_ruta,array[amj_stripe_http.http_header('Authorization','Bearer '||k),amj_stripe_http.http_header('Stripe-Version','2026-08-26.dahlia')],null,null)::amj_stripe_http.http_request);
 exception when others then raise exception 'error_red_stripe';end;
 if resp.status is distinct from 200 then raise exception 'stripe_http_%',resp.status;end if;
 return resp.content::jsonb;
end $$;
revoke all on function amj_service_private.finance_stripe_get(text) from public,anon,authenticated;

create or replace function amj_service_private.finance_stripe_vincular()
returns void language plpgsql set search_path to '' as $$
declare c record; t record; p record; obj jsonb; refs jsonb; page jsonb; item jsonb; ultimo text; paginas int; motivo text; nt int;
begin
 if not pg_try_advisory_xact_lock(hashtext('amj.finance.stripe.vinculos')) then return;end if;
 -- Reservas reales capturadas, no autorizaciones; los cambios locales reabren la comprobación.
 for c in select co.*,r.creado_en reserva_creada from amj_pagos_private.cobros co
  join amj_pagos_private.reservas r on r.id=co.reserva_id and r.modo='live'
  left join amj_service_private.finance_stripe_comprobaciones q on q.cobro_id=co.id
  where co.estado in('capturado','pagado') and co.importe_cents>0
   and (q.cobro_id is null or q.cobro_actualizado_at is distinct from co.actualizado_en or q.estado<>'verificado' or (co.actualizado_en>now()-interval '30 days' and q.revisado_at<now()-interval '24 hours'))
  order by coalesce(q.revisado_at,'-infinity'::timestamptz),co.id limit 100
 loop
  begin
   if c.stripe_payment_intent is null or c.stripe_payment_intent !~ '^pi_[A-Za-z0-9]+$' then raise exception 'payment_intent_ausente';end if;
   obj:=amj_service_private.finance_stripe_get('payment_intents/'||c.stripe_payment_intent||'?expand%5B%5D=latest_charge.balance_transaction');
   refs:=amj_service_private.finance_stripe_get('refunds?payment_intent='||c.stripe_payment_intent||'&limit=100');
   nt:=0;
   for t in select * from amj_service_private.finance_stripe_validar(c.stripe_payment_intent,c.importe_cents,coalesce(c.devuelto_cents,0),obj,refs) loop
    if not exists(select 1 from amj_service_private.finance_stripe_lineas f where f.tipo='balance_transactions' and f.referencia=t.referencia and f.importe=t.importe_ct and f.neto=f.importe-f.comision and ((t.tipo='captura' and f.clase in ('charge','payment')) or (t.tipo='devolucion' and f.clase in ('refund','payment_refund')))) then raise exception 'movimiento_pendiente_en_finance_o_no_coincide';end if;
    insert into amj_service_private.finance_stripe_enlaces(referencia,cobro_id,payment_intent,cargo,origen,tipo) values(t.referencia,c.id,c.stripe_payment_intent,t.cargo,t.origen,t.tipo)
     on conflict(referencia) do update set verificado_at=now() where finance_stripe_enlaces.cobro_id=excluded.cobro_id and finance_stripe_enlaces.payment_intent=excluded.payment_intent and finance_stripe_enlaces.cargo=excluded.cargo and finance_stripe_enlaces.origen=excluded.origen and finance_stripe_enlaces.tipo=excluded.tipo;
    if not found then raise exception 'movimiento_ya_vinculado_a_otro_cobro';end if;
    nt:=nt+1;
   end loop;
   if nt=0 or nt<>(select count(*) from amj_service_private.finance_stripe_enlaces where cobro_id=c.id) then raise exception 'vinculos_historicos_no_coinciden';end if;
   insert into amj_service_private.finance_stripe_comprobaciones(cobro_id,cobro_actualizado_at,estado,bruto_ct,devuelto_ct)
    values(c.id,c.actualizado_en,'verificado',c.importe_cents,coalesce(c.devuelto_cents,0))
    on conflict(cobro_id) do update set revisado_at=now(),cobro_actualizado_at=excluded.cobro_actualizado_at,estado='verificado',motivo=null,bruto_ct=excluded.bruto_ct,devuelto_ct=excluded.devuelto_ct;
  exception when others then
   motivo:=case when sqlstate='P0001' then left(sqlerrm,100) else 'error_interno_'||sqlstate end;
   insert into amj_service_private.finance_stripe_comprobaciones(cobro_id,cobro_actualizado_at,estado,motivo)
    values(c.id,c.actualizado_en,'pendiente',motivo)
    on conflict(cobro_id) do update set revisado_at=now(),cobro_actualizado_at=excluded.cobro_actualizado_at,estado='pendiente',motivo=excluded.motivo;
  end;
 end loop;
 -- Las remesas automáticas se vinculan únicamente mediante la lista oficial de transacciones.
 -- Las manuales quedan explícitamente pendientes de un desglose independiente.
 for p in select f.referencia,f.estado from amj_service_private.finance_stripe_lineas f
  left join amj_service_private.finance_stripe_remesas_control q on q.payout_id=f.referencia
  where f.tipo='payouts' and f.estado='paid' and (q.payout_id is null or q.estado='pendiente')
  order by coalesce(q.revisado_at,'-infinity'::timestamptz),f.fecha limit 20
 loop
  begin
   obj:=amj_service_private.finance_stripe_get('payouts/'||p.referencia);
   if obj->>'id' is distinct from p.referencia or obj->>'currency' is distinct from 'eur' or obj->'livemode' is distinct from 'true'::jsonb or obj->>'status' is distinct from 'paid' then raise exception 'remesa_no_confirmada';end if;
   if obj->'automatic' is distinct from 'true'::jsonb then
    insert into amj_service_private.finance_stripe_remesas_control(payout_id,estado,motivo) values(p.referencia,'manual','desglose_no_disponible_en_api') on conflict(payout_id) do update set revisado_at=now(),estado='manual',motivo=excluded.motivo;
    continue;
   end if;
   insert into amj_service_private.finance_stripe_remesas_control(payout_id,estado) values(p.referencia,'pendiente') on conflict(payout_id) do update set revisado_at=now();
   ultimo:='';paginas:=0;
   loop
    paginas:=paginas+1; if paginas>100 then raise exception 'paginacion_remesa_incompleta';end if;
    page:=amj_service_private.finance_stripe_get('balance_transactions?payout='||p.referencia||'&limit=100'||case when ultimo<>'' then '&starting_after='||ultimo else '' end);
    if jsonb_typeof(page->'data') is distinct from 'array' or jsonb_typeof(page->'has_more') is distinct from 'boolean' then raise exception 'respuesta_remesa_invalida';end if;
    for item in select value from jsonb_array_elements(page->'data') loop
      if coalesce(item->>'id','') !~ '^txn_[A-Za-z0-9]+$' or item->>'currency' is distinct from 'eur' then raise exception 'movimiento_remesa_invalido';end if;
      ultimo:=item->>'id';
      insert into amj_service_private.finance_stripe_remesa_lineas(payout_id,referencia) values(p.referencia,ultimo) on conflict do nothing;
    end loop;
    exit when page->'has_more'='false'::jsonb;
    if jsonb_array_length(page->'data')=0 then raise exception 'paginacion_remesa_incompleta';end if;
   end loop;
   if not exists(select 1 from amj_service_private.finance_stripe_remesa_lineas where payout_id=p.referencia) then raise exception 'remesa_sin_desglose';end if;
   update amj_service_private.finance_stripe_remesas_control set estado='verificada',motivo=null,revisado_at=now() where payout_id=p.referencia;
  exception when others then
   motivo:=case when sqlstate='P0001' then left(sqlerrm,100) else 'error_interno_'||sqlstate end;
   insert into amj_service_private.finance_stripe_remesas_control(payout_id,estado,motivo) values(p.referencia,'pendiente',motivo) on conflict(payout_id) do update set revisado_at=now(),estado='pendiente',motivo=excluded.motivo;
  end;
 end loop;
 insert into amj_service_private.finance_stripe_integracion_control(singleton,ultima_ejecucion,error) values(true,now(),null) on conflict(singleton) do update set ultima_ejecucion=excluded.ultima_ejecucion,error=null;
end $$;
revoke all on function amj_service_private.finance_stripe_vincular() from public,anon,authenticated;

-- Una remesa 'paid' de Stripe no es un abono bancario. Vincular solo apunte positivo,
-- con ID de remesa exacto en datos del extracto, importe exacto y sin ambigüedad.
create or replace view amj_service_private.v_finance_stripe_remesas as
select p.referencia payout_id,p.estado estado_stripe,p.importe importe_ct,p.llegada,
 coalesce(q.estado,'pendiente') estado_desglose,
 case when q.estado='manual' then 'remesa_manual_requiere_desglose'
      when p.estado<>'paid' then 'remesa_no_pagada'
      when b.n=1 then 'abono_bancario_identificado'
      when b.n>1 then 'referencia_bancaria_ambigua'
      else 'pendiente_abono_bancario_verificable' end estado_banco,
 case when p.estado='paid' and b.n=1 then b.movimiento end movimiento_banco
from amj_service_private.finance_stripe_lineas p
left join amj_service_private.finance_stripe_remesas_control q on q.payout_id=p.referencia
left join lateral(select count(*) n,min(a.movimiento::text) movimiento from amj_service_private.finance_apuntes_banco a
  where a.centimos=p.importe and a.centimos>0 and p.referencia=any(regexp_split_to_array(concat_ws(' ',a.movimiento::text,a.concepto),'[^A-Za-z0-9_]+'))) b on true
where p.tipo='payouts';
revoke all on amj_service_private.v_finance_stripe_remesas from public,anon,authenticated;

create or replace view amj_service_private.v_finance_stripe_expedientes as
select r.order_id,r.id reserva_id,r.utm_source canal,r.estado estado_reserva,
 coalesce(x.capturados,0) cobros_capturados,coalesce(x.verificados,0) cobros_verificados,
 coalesce(x.bruto,0) bruto_ct,coalesce(x.devuelto,0) devuelto_ct,
 coalesce(x.bruto,0)-coalesce(x.devuelto,0) cobrado_neto_ct,
 case when coalesce(x.capturados,0)=0 then 'sin_captura'
      when x.capturados=x.verificados and m.n_captura=x.capturados and m.bruto=x.bruto and m.devuelto=coalesce(x.devuelto,0) then 'movimientos_finance_verificados'
      else 'pendiente_vinculacion_finance' end estado_finance,
 coalesce(m.movimientos,'[]'::jsonb) movimientos,
 case when coalesce(x.capturados,0)>0 and x.capturados=x.verificados and m.n_captura=x.capturados and m.bruto=x.bruto and m.devuelto=coalesce(x.devuelto,0) then m.comision end comision_vinculada_ct,
 case when coalesce(x.capturados,0)>0 and x.capturados=x.verificados and m.n_captura=x.capturados and m.bruto=x.bruto and m.devuelto=coalesce(x.devuelto,0) then m.neto end neto_stripe_vinculado_ct,
 coalesce(x.comprobaciones,'[]'::jsonb) comprobaciones
from amj_pagos_private.reservas r
left join lateral(select count(*) filter(where c.estado in ('capturado','pagado') and c.importe_cents>0) capturados,
 count(*) filter(where c.estado in ('capturado','pagado') and c.importe_cents>0 and q.estado='verificado' and q.cobro_actualizado_at=c.actualizado_en and q.bruto_ct=c.importe_cents and q.devuelto_ct=coalesce(c.devuelto_cents,0)) verificados,
 sum(c.importe_cents) filter(where c.estado in ('capturado','pagado')) bruto,
 sum(coalesce(c.devuelto_cents,0)) devuelto,
 jsonb_agg(jsonb_build_object('cobro',c.id,'estado',c.estado,'garantia_ct',c.autorizado_cents,'comprobacion',q.estado,'motivo',q.motivo,'revisado_at',q.revisado_at) order by c.creado_en) comprobaciones
 from amj_pagos_private.cobros c left join amj_service_private.finance_stripe_comprobaciones q on q.cobro_id=c.id where c.reserva_id=r.id)x on true
left join lateral(select sum(f.comision) comision,sum(f.neto) neto,count(*) filter(where e.tipo='captura') n_captura,coalesce(sum(f.importe) filter(where e.tipo='captura'),0) bruto,coalesce(-sum(f.importe) filter(where e.tipo='devolucion'),0) devuelto,
 jsonb_agg(jsonb_build_object('txn',f.referencia,'tipo',e.tipo,'pi',e.payment_intent,'cargo',e.cargo,'origen',e.origen,'fecha',f.fecha,'importe_ct',f.importe,'comision_ct',f.comision,'neto_ct',f.neto,'disponibilidad',f.estado,'remesas',coalesce(z.remesas,'[]'::jsonb)) order by f.fecha,f.referencia) movimientos
 from amj_pagos_private.cobros c join amj_service_private.finance_stripe_enlaces e on e.cobro_id=c.id
 join amj_service_private.finance_stripe_lineas f on f.tipo='balance_transactions' and f.referencia=e.referencia
 left join lateral(select jsonb_agg(to_jsonb(p) order by p.payout_id) remesas from amj_service_private.finance_stripe_remesa_lineas l join amj_service_private.v_finance_stripe_remesas p on p.payout_id=l.payout_id where l.referencia=e.referencia and p.estado_desglose='verificada' and p.estado_stripe='paid') z on true
 where c.reserva_id=r.id)m on true
where r.modo='live';
revoke all on amj_service_private.v_finance_stripe_expedientes from public,anon,authenticated;

-- RPC real para FINANCE y ficha del expediente: validación administrativa existente.
create or replace function public.amj_admin_finance_expedientes(p_ref bigint default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare u uuid:=amj_service_private.require_admin();
begin
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.referencia desc) from
  (select v.referencia,v.expediente_sp,v.estado_operativo,v.revision,v.cita_confirmada,v.cierre_at,
    v.garantia_inicial_ct,v.garantias_abiertas,v.factura_web,v.estado_factura_web,v.pdf_factura_web,
    f.* from amj_control_private.v_expedientes_integrales v join amj_service_private.v_finance_stripe_expedientes f on f.reserva_id=v.reserva_id
   where p_ref is null or v.referencia=p_ref order by v.referencia desc limit 500)x),'[]'::jsonb);
end $$;
revoke all on function public.amj_admin_finance_expedientes(bigint) from public,anon;
grant execute on function public.amj_admin_finance_expedientes(bigint) to authenticated;

create or replace view amj_control_private.v_alertas_expedientes_finance as
select 'pagos_expediente_finance_sin_vinculo:AMJ-'||o.reference key,
 'AMJ-'||o.reference||': captura real sin vínculo Stripe–FINANCE completo dos horas después de la actualización del cobro. FINANCE: revisar identificadores; no repetir cobro.' detail
from amj_service_private.v_finance_stripe_expedientes f
join amj_pagos_private.reservas r on r.id=f.reserva_id
join amj_service_private.amj_service_orders o on o.id=r.order_id
where f.estado_finance='pendiente_vinculacion_finance' and r.creado_en>='2026-12-18 00:00:00+01'::timestamptz
 and (select max(c.actualizado_en) from amj_pagos_private.cobros c where c.reserva_id=r.id and c.estado in('capturado','pagado') and c.importe_cents>0)<now()-interval '2 hours';
revoke all on amj_control_private.v_alertas_expedientes_finance from public,anon,authenticated;

CREATE OR REPLACE FUNCTION amj_service_private.finance_stripe_actualizar()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
 begin
  perform amj_service_private.finance_stripe_vincular();
 exception when others then
  insert into amj_service_private.finance_stripe_integracion_control(singleton,ultima_ejecucion,error)
   values(true,now(),'error_interno_'||sqlstate)
  on conflict(singleton) do update set ultima_ejecucion=excluded.ultima_ejecucion,error=excluded.error;
 end;
end;$function$;

create or replace view amj_pagos_private.v_alertas as
SELECT 'pagos_cola_agotada:'::text || c.reserva_id::text AS key,
    (((('Tarea de pagos «'::text || c.motivo) || '» agotada tras '::text) || c.intentos) || ' intentos: '::text) || "left"(COALESCE(c.ultimo_error, ''::text), 160) AS detail
   FROM amj_pagos_private.cola c
  WHERE c.intentos >= 8
UNION ALL
 SELECT 'pagos_liquidando:'::text || r.id::text AS key,
    ('Reserva '::text || r.id) || ' lleva más de 30 min liquidándose'::text AS detail
   FROM amj_pagos_private.reservas r
  WHERE r.estado = 'liquidando'::text AND r.actualizado_en < (now() - '00:30:00'::interval)
UNION ALL
 SELECT 'pagos_atencion:'::text || r.id::text AS key,
    (('Reserva '::text || r.id) || ' en «atención» desde hace más de 24 h: '::text) || COALESCE(r.nota, ''::text) AS detail
   FROM amj_pagos_private.reservas r
  WHERE r.estado = 'atencion'::text AND r.actualizado_en < (now() - '24:00:00'::interval)
UNION ALL
 SELECT 'pagos_evento_error:'::text || e.id AS key,
    (('Evento de Stripe '::text || e.tipo) || ' con error: '::text) || "left"(COALESCE(e.error, ''::text), 160) AS detail
   FROM amj_pagos_private.stripe_eventos e
  WHERE e.error IS NOT NULL AND e.procesado_en IS NULL AND e.recibido_en > (now() - '06:00:00'::interval)
UNION ALL
 SELECT 'pagos_cobertura_fallida:AMJ-'::text || o.reference AS key,
    ((('AMJ-'::text || o.reference) || ': cobertura de pago fallida desde '::text) || to_char((r.cobertura_fallida_en AT TIME ZONE 'Europe/Madrid'::text), 'HH24:MI'::text)) || ' sin decisión de AMJ'::text AS detail
   FROM amj_pagos_private.reservas r
     JOIN amj_service_private.amj_service_orders o ON o.id = r.order_id
  WHERE r.cobertura_fallida_en IS NOT NULL AND r.parar_solicitado_en IS NULL AND r.ampliacion_cliente_cents IS NULL AND (o.status <> ALL (ARRAY['completed'::text, 'cancelled'::text, 'rejected'::text]))
UNION ALL
 SELECT v_retenciones_sin_orden.key,
    v_retenciones_sin_orden.detail
   FROM amj_pagos_private.v_retenciones_sin_orden
UNION ALL
 SELECT v_alertas_expedientes_web.key,
    v_alertas_expedientes_web.detail
   FROM amj_control_private.v_alertas_expedientes_web
UNION ALL SELECT key,detail FROM amj_control_private.v_alertas_expedientes_finance
UNION ALL SELECT 'pagos_expediente_finance_integracion', 'FINANCE: la comprobación de vínculos Stripe no está al día o falló. Revisar la lectura, no ejecutar nuevos cobros.' FROM amj_service_private.finance_stripe_integracion_control WHERE ultima_ejecucion<now()-interval '2 hours' OR error IS NOT NULL;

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
  'eventos',coalesce((select jsonb_agg(jsonb_build_object('accion',e.action,'revision',e.revision,'fecha',e.happened_at) order by e.revision,e.happened_at)
    from public.amj_service_events e join amj_service_private.amj_service_orders o on o.id=e.order_id
    where p_ref is not null and o.reference=p_ref and not amj_service_private.es_prueba(o.id)),'[]'::jsonb));
end $function$;

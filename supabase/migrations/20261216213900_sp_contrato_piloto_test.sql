do $$ begin
 if (select md5(prosrc) from pg_proc where oid='public.amj_sp_visita(jsonb)'::regprocedure) is distinct from '33ef39a31a97ad0fbad467c8a8baa775' then raise exception 'VERSION';end if;
end $$;
alter table amj_pagos_private.sp_asignacion_piloto
 add column reserva_test uuid unique,
 add column aceptada_web_test timestamptz,
 add column version_test text,
 add column autorizada_test timestamptz,
 add column pi_test text unique,
 add column caduca_test timestamptz,
 add column inicio_test timestamptz,
 add column fin_test timestamptz;

create function amj_pagos_private.sp_contrato_piloto(p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare
 a amj_pagos_private.sp_asignacion_piloto; v amj_pagos_private.sp_visita;
 op text:=p->>'op'; llave text:=p->>'clave'; ref text;
begin
 if op='confirmar' and not (p ? 'clave') then
  select * into a from amj_pagos_private.sp_asignacion_piloto where reserva_test=(p->>'reserva')::uuid for update;
 else
  select s.* into a from amj_pagos_private.sp_asignacion_piloto s join amj_pagos_private.sp_visita x using(mensaje)
  where x.clave=llave for update of s;
 end if;
 if not found then return null;end if;
 select * into strict v from amj_pagos_private.sp_visita where mensaje=a.mensaje for share;
 if v.orden is not null or v.reserva is not null or v.revision is not null or v.pi is not null
 or (v.expira<=now() and (op<>'confirmar' or p ? 'clave')) then raise exception 'ENLACE'; end if;
 if op is null or op not in ('abrir','aceptar','preparar','confirmar') or a.estado='cancelada' then raise exception 'OPERACION';end if;
 if op<>'abrir' and (v.datos->>'fecha')::date<=(now() at time zone 'Europe/Madrid')::date then raise exception 'FECHA';end if;
 ref:='SP-'||left(v.mensaje,16);
 if op='aceptar' then
  if p->>'version' is distinct from 'AMJ-SP-20261216-01' or p->'acepta' is distinct from '{"titular":true,"tarifas":true,"cancelacion":true}'::jsonb then raise exception 'REVISION';end if;
  update amj_pagos_private.sp_asignacion_piloto set aceptada_web_test=coalesce(aceptada_web_test,now()),version_test=p->>'version'
  where mensaje=a.mensaje returning * into a;
 elsif op='preparar' then
  if a.aceptada_web_test is null then raise exception 'REVISION';end if;
  update amj_pagos_private.sp_asignacion_piloto set reserva_test=coalesce(reserva_test,gen_random_uuid()) where mensaje=a.mensaje returning * into a;
 elsif op='confirmar' then
  if a.aceptada_web_test is null or a.reserva_test is null or p->>'reserva' is distinct from a.reserva_test::text
  or coalesce(p->>'pi','') !~ '^pi_[A-Za-z0-9]+$' or p->>'importe' is distinct from '14520'
  or coalesce(to_timestamp((p->>'hasta')::bigint)>now(),false)=false
  or (a.pi_test is not null and a.pi_test<>p->>'pi') then raise exception 'GARANTIA';end if;
  update amj_pagos_private.sp_asignacion_piloto set autorizada_test=coalesce(autorizada_test,now()),pi_test=p->>'pi',caduca_test=to_timestamp((p->>'hasta')::bigint)
  where mensaje=a.mensaje returning * into a;
 end if;
 return jsonb_build_object('referencia',ref,'prueba',true,'datos',v.datos,'detalle',v.detalle,'expira',v.expira,
 'revision',a.aceptada_web_test,'version',a.version_test,'autorizada',a.autorizada_test,'reserva',a.reserva_test,
 'orden',case when a.pi_test is not null then 'PILOTO-'||ref end);
end $$;
revoke all on function amj_pagos_private.sp_contrato_piloto(jsonb) from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.amj_sp_visita(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v amj_pagos_private.sp_visita; op text:=p->>'op'; d jsonb; r jsonb; u uuid; o uuid; ref text; h text;
begin
 r:=amj_pagos_private.sp_contrato_piloto(p);
 if r is not null then return r; end if;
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
create or replace function public.amj_sp_mi_piloto(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); a amj_pagos_private.sp_asignacion_piloto;
 v amj_pagos_private.sp_visita; nombre text; op text:=coalesce(p->>'op','leer'); destino text;
begin
 if u is null or exists(select from public.amj_account_blocks where user_id=u) then raise exception 'ACCESS_DENIED';end if;
 select s.* into a from amj_pagos_private.sp_asignacion_piloto s
 join amj_pagos_private.sp_visita x on s.mensaje=x.mensaje
 where (s.tecnico=u or (x.autor=u and exists(select from public.amj_account_admins where user_id=u and active)))
 and x.orden is null and x.reserva is null and x.revision is null
 and 'SP-'||left(s.mensaje,16)=p->>'ref' for update of s;
 if not found then return '{}'::jsonb;end if;
 select * into strict v from amj_pagos_private.sp_visita where mensaje=a.mensaje for share;
 if v.orden is not null or v.reserva is not null or v.revision is not null then return '{}'::jsonb;end if;
 select display_name into strict nombre from public.amj_accounts where user_id=a.tecnico and account_type='technician'
 and status='approved' and not exists(select from public.amj_account_blocks where user_id=a.tecnico);
 if op<>'leer' then
  if u<>a.tecnico or p->'simulacion' is distinct from 'true'::jsonb then raise exception 'ACCESS_DENIED'; end if;
  destino:=case op when 'aceptar' then 'aceptada' when 'iniciar' then 'iniciada' when 'terminar' then 'terminada' when 'cancelar' then 'cancelada' end;
  if destino is null then raise exception 'OPERACION';end if;
  if a.estado<>destino then
   if not ((a.estado='asignada' and op='aceptar') or (a.estado='aceptada' and op='iniciar') or
   (a.estado='iniciada' and op='terminar') or (a.estado in ('asignada','aceptada','iniciada') and op='cancelar')) then raise exception 'ESTADO'; end if;
   if op<>'cancelar' and (a.aceptada_web_test is null or a.autorizada_test is null or a.pi_test is null or a.caduca_test is null or a.caduca_test<=now()) then raise exception 'FALTA_GARANTIA_TEST';end if;
   update amj_pagos_private.sp_asignacion_piloto set estado=destino,actualizada=now(),
    inicio_test=case when op='iniciar' then now() else inicio_test end,
    fin_test=case when op='terminar' then now() else fin_test end where mensaje=a.mensaje returning * into a;
  end if;
 end if;
 return jsonb_build_object('ref',p->>'ref','piloto',true,'tecnico',nombre,'estado',a.estado,'clase',a.clase,
 'revisada_test',a.aceptada_web_test is not null,'garantia_test',a.autorizada_test is not null and a.caduca_test>now(),'fecha',v.datos->>'fecha','franja',v.datos->>'franja','es_tecnico',u=a.tecnico);
end $$;
revoke all on function public.amj_sp_mi_piloto(jsonb) from public,anon,service_role;
grant execute on function public.amj_sp_mi_piloto(jsonb) to authenticated;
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
 case when a.estado='terminada' and precio.base is not null then 'SIM-SP-'||left(a.mensaje,16) end proforma
from amj_pagos_private.sp_asignacion_piloto a join amj_pagos_private.sp_visita v using(mensaje)
join public.amj_accounts t on t.user_id=a.tecnico and t.account_type='technician' and t.status='approved'
left join tarifas on true
cross join lateral (select case when a.fin_test>=a.inicio_test then greatest(60,15*ceil(extract(epoch from (a.fin_test-a.inicio_test))/900)::int) end minutos) m
cross join lateral (select case when m.minutos<=120 then tarifas.hora+((m.minutos-60)/15)*tarifas.cuarto end base) precio
where v.orden is null and v.reserva is null and v.revision is null and v.pi is null
and not exists(select from public.amj_account_blocks where user_id=a.tecnico);

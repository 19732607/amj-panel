-- Lista vacía por defecto. Solo se habilita en la transacción de AMJ-Pruebas.
create table amj_pagos_private.sp_entorno_qa (proyecto text primary key check(proyecto='gktignfhalpwhewhkzya'));
alter table amj_pagos_private.sp_entorno_qa enable row level security;
revoke all on amj_pagos_private.sp_entorno_qa from public,anon,authenticated;
-- La planificación es interna. No envía mensajes ni crea órdenes ni pagos.
create table amj_pagos_private.sp_plan (
 mensaje text primary key check(mensaje ~ '^[0-9a-f]{64}$'),
 tecnico uuid not null references auth.users(id),
 clase text not null check(clase in ('maintenance','specialized')),
 fecha date not null, franja text not null check(franja in ('am','pm')),
 piloto boolean not null, revision int not null default 1,
 actualizado timestamptz not null default now(), autor uuid not null,
 orden uuid unique, evento uuid unique default gen_random_uuid(),
 unique(tecnico,fecha,franja,piloto)
);
alter table amj_pagos_private.sp_plan enable row level security;
revoke all on amj_pagos_private.sp_plan from public,anon,authenticated;

create function amj_pagos_private.asignar_sp_ensayo(h text) returns uuid language plpgsql set search_path='' as $$
declare v amj_pagos_private.sp_visita; a amj_pagos_private.sp_plan; o amj_service_private.amj_service_orders;
begin
 select * into strict v from amj_pagos_private.sp_visita where mensaje=h for update;
 select * into strict a from amj_pagos_private.sp_plan where mensaje=h for update;
 if a.autor<>amj_service_private.ingresos_exigir_admin() or not a.piloto or v.autor<>a.autor
 or not exists(select from auth.users where id=a.tecnico and email like '%.invalid') then raise exception 'ACCESS_DENIED'; end if;
 if a.orden is not null then return a.orden; end if;
 if not exists(select from amj_pagos_private.sp_entorno_qa) or exists(select from pg_trigger where tgrelid='amj_service_private.amj_service_orders'::regclass and tgname='sp_bloqueo_tecnico') then raise exception 'SP_PRUEBA_SIN_TECNICO'; end if;
 if v.revision is null or v.acepta is distinct from '{"titular":true,"tarifas":true,"cancelacion":true}'::jsonb
 or v.version is distinct from 'AMJ-SP-20261216-01' then raise exception 'CONDICIONES'; end if;
 perform 1 from amj_pagos_private.reservas r join amj_pagos_private.cobros c on c.reserva_id=r.id and c.rol='base'
 where r.id=v.reserva and r.order_id=v.orden and r.fecha=a.fecha and r.utm_source='spotahome_test' and r.utm_campaign='SP-'||left(h,16)
 and r.modo='test' and r.estado='retenida'
 and v.autorizada is not null and r.stripe_payment_intent=v.pi and c.stripe_payment_intent=v.pi
 and c.estado='autorizado' and c.autorizado_cents=14520 and r.tope_cents=14520
 and c.capture_before>((a.fecha+case a.franja when 'am' then time '13:00' else time '18:00' end) at time zone 'Europe/Madrid')
 and r.capture_before=c.capture_before and coalesce(c.devuelto_cents,0)=0 for update of r,c;
 if not found then raise exception 'GARANTIA'; end if;
 select * into strict o from amj_service_private.amj_service_orders where id=v.orden for update;
 if o.technician_id is not null or o.preferred_date is distinct from a.fecha
 or o.preferred_time::time is distinct from (case a.franja when 'am' then time '11:00' else time '15:00' end)
 or not amj_service_private.es_prueba(o.id) then raise exception 'ORDEN'; end if;
 perform pg_advisory_xact_lock(hashtextextended(a.tecnico::text,0));
 if not exists(select from jsonb_array_elements(public.amj_admin_technicians()) x where x->>'id'=a.tecnico::text and x->>'open_orders'='0' and x->>'available'='true') then raise exception 'TECNICO'; end if;
 perform public.amj_service_admin_assign_with_class(o.id,o.revision,a.evento,a.tecnico,a.clase);
 update amj_pagos_private.sp_plan set orden=o.id where mensaje=h;
 return o.id;
end $$;
revoke all on function amj_pagos_private.asignar_sp_ensayo(text) from public,anon,authenticated;

create or replace function public.amj_sp_plan(p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=amj_service_private.ingresos_exigir_admin();
 h text; d jsonb; f date; tramo text; prueba boolean;
 v amj_pagos_private.sp_visita; e amj_pagos_private.sp_entrada_gmail;
 a amj_pagos_private.sp_plan; opciones jsonb; t uuid; estado text; vistas jsonb; cita text;
begin
 if coalesce(p->>'ref','') !~ '^SP-[0-9a-f]{16}$' or coalesce(p->>'op','') not in ('leer','guardar','asignar_ensayo') then
   raise exception 'DATOS';
 end if;
 if p->>'op'<>'leer' then perform pg_advisory_xact_lock(161226,702); end if;
 select mensaje into strict h from (
  select mensaje from amj_pagos_private.sp_visita where autor=u
  union select mensaje from amj_pagos_private.sp_entrada_gmail
 ) s where 'SP-'||left(mensaje,16)=p->>'ref';
 select * into e from amj_pagos_private.sp_entrada_gmail where mensaje=h;
 select * into v from amj_pagos_private.sp_visita where mensaje=h for update;
 if v.autor is not null and v.autor<>u then raise exception 'ACCESS_DENIED'; end if;
 if v.mensaje is not null and e.piloto is false then raise exception 'CONFLICTO_PILOTO';end if;
 d:=coalesce(v.datos,e.datos); prueba:=v.mensaje is not null or e.piloto;
 f:=nullif(d->>'fecha','')::date; tramo:=d->>'franja';
 select * into a from amj_pagos_private.sp_plan where mensaje=h for update;
 if p->>'op'='asignar_ensayo' then
   if (p->>'revision')::int is distinct from a.revision then raise exception 'STALE_REVISION';end if;
   perform amj_pagos_private.asignar_sp_ensayo(h);
   select * into a from amj_pagos_private.sp_plan where mensaje=h;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'nombre',x.name) order by x.name),'[]') into opciones
 from jsonb_to_recordset(public.amj_admin_technicians()) x(id uuid,name text,available boolean,open_orders int,email text)
 where exists(select from storage.objects so where so.bucket_id='amj-technician-photos' and so.name=x.id::text||'/profile.jpg')
 and x.available and x.open_orders=0 and (not prueba or x.email like '%.invalid')
 and not exists(select from amj_pagos_private.sp_plan b where b.tecnico=x.id and b.fecha=f and b.franja=tramo and b.piloto=prueba and b.mensaje<>h);
 if p->>'op'='guardar' then
   if coalesce(p->>'clase','') not in ('maintenance','specialized') then raise exception 'DATOS'; end if;
   if a.orden is not null or v.orden is not null then raise exception 'ORDEN_EXISTENTE'; end if;
   if v.expira<=now() then raise exception 'ENLACE_CADUCADO'; end if;
   if (f>(now() at time zone 'Europe/Madrid')::date and extract(isodow from f)<=5 and tramo in ('am','pm')) is not true then raise exception 'FECHA'; end if;
   if (p->>'revision')::int is distinct from coalesce(a.revision,0) then raise exception 'STALE_REVISION'; end if;
   t:=(p->>'tecnico')::uuid;
   if not exists(select from jsonb_array_elements(opciones) j where j->>'id'=t::text) then raise exception 'TECNICO'; end if;
   if p->'ficticio'='true'::jsonb and v.mensaje is null then
     if not e.piloto then raise exception 'DATOS'; end if;
     perform public.amj_sp_visita_admin(jsonb_build_object('mensaje',h,'ficticio',true,
       'datos',d||jsonb_build_object('oficio','varios'),
       'detalle',jsonb_build_object('nombre',e.nombre,'direccion',e.direccion,'trabajo',e.trabajo)));
     select * into strict v from amj_pagos_private.sp_visita where mensaje=h;
   end if;
   insert into amj_pagos_private.sp_plan(mensaje,tecnico,clase,fecha,franja,piloto,autor)
   values(h,t,p->>'clase',f,tramo,prueba,u)
   on conflict(mensaje) do update set tecnico=t,clase=excluded.clase,fecha=f,franja=tramo,
    revision=sp_plan.revision+1,autor=u,actualizado=now()
   returning * into a;
 end if;
 estado:=case when a.orden is not null then 'asignada'
   when v.orden is not null then 'orden'
   when a.mensaje is null then 'pendiente'
   when v.clave is null then 'canal'
   when v.expira<=now() then 'caducada'
   when v.revision is null then 'condiciones' else 'garantia' end;
 if a.orden is not null then
   select to_char(o.confirmed_time at time zone 'Europe/Madrid','DD/MM/YYYY "a las" HH24:MI')
   into cita from amj_service_private.amj_service_orders o
   join amj_pagos_private.reservas r on r.order_id=o.id and r.id=v.reserva
   where o.id=a.orden and o.technician_id=a.tecnico and o.status='scheduled'
   and o.confirmed_time>now() and r.estado='retenida' and r.capture_before>o.confirmed_time
   and r.modo='test' and r.stripe_payment_intent=v.pi;
   if cita is not null then
     estado:='programada';
     vistas:=jsonb_build_object(
       'propietario','[PRUEBA] AMJ ha programado tu visita para el '||cita||' (hora peninsular). Referencia '||(p->>'ref')||'.',
       'spotahome','[PRUEBA] AMJ ha programado la solicitud '||(p->>'ref')||' para el '||cita||' (hora peninsular).');
   end if;
 end if;
 return jsonb_build_object('borradores',vistas,'estado',estado,'revision',coalesce(a.revision,0),'clase',a.clase,
 'ensayo_disponible',prueba and a.mensaje is not null and exists(select from amj_pagos_private.sp_entorno_qa) and not exists(select from pg_trigger where tgrelid='amj_service_private.amj_service_orders'::regclass and tgname='sp_bloqueo_tecnico'),
 'tecnico',a.tecnico,'opciones',opciones,'piloto',prueba);
end $$;
revoke all on function public.amj_sp_plan(jsonb) from public,anon;
grant execute on function public.amj_sp_plan(jsonb) to authenticated;

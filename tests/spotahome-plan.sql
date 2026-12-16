\set ON_ERROR_STOP on
begin;
alter table amj_pagos_private.sp_visita add column if not exists gmail_id text,add column if not exists recibido_en timestamptz;
-- Entrada privada de avisos de visita. No crea enlaces, órdenes ni movimientos.
create table amj_pagos_private.sp_entrada_gmail(
 mensaje text primary key check(mensaje ~ '^[0-9a-f]{64}$'),
 gmail_id text not null unique check(gmail_id ~ '^[0-9a-f]{12,32}$'),
 recibido_en timestamptz not null, alta timestamptz not null default now(),
 nombre text not null, direccion text not null, trabajo text not null, datos jsonb not null, piloto boolean not null
);
alter table amj_pagos_private.sp_entrada_gmail enable row level security;
revoke all on amj_pagos_private.sp_entrada_gmail from public,anon,authenticated;
create function amj_pagos_private.registrar_aviso_sp(p jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 g text:=p->>'gmail'; mid text:=btrim(p->>'message_id',E' <>\n\r\t'); h text;
 v amj_pagos_private.sp_visita; i amj_pagos_private.sp_entrada_gmail;
 fecha timestamptz:=to_timestamp((p->>'ms')::bigint/1000.0);
 resultado text;
begin
 if (g ~ '^[0-9a-f]{12,32}$' and mid ~ '^[^<>[:space:]@]+@[^<>[:space:]@]+$' and length(mid)<=500
 and fecha between '2026-12-16'::date and now()+interval '10 minutes'
 and p->>'origen'='servicios.propietarios@spotahome.com' and p->>'destino'='amjfacility@gmail.com'
 and p->'autenticado'='true'::jsonb) is not true then raise exception 'ORIGEN_INVALIDO'; end if;
 h:=encode(sha256(convert_to(mid,'UTF8')),'hex');
 perform pg_advisory_xact_lock(161226,702);
 select * into v from amj_pagos_private.sp_visita where mensaje=h or gmail_id=g order by (gmail_id=g) desc nulls last limit 1 for update;
 select * into i from amj_pagos_private.sp_entrada_gmail where mensaje=h or gmail_id=g limit 1;
 if exists(select from amj_pagos_private.sp_visita where gmail_id=g and mensaje<>h)
 or exists(select from amj_pagos_private.sp_entrada_gmail where gmail_id=g and mensaje<>h) then raise exception 'CONFLICTO_IDS';end if;
 if v.mensaje is not null then
   if v.gmail_id is null then
     update amj_pagos_private.sp_visita set gmail_id=g,recibido_en=fecha where mensaje=h and gmail_id is null;
     resultado:='vinculada';
   else resultado:='existente';end if;
 elsif i.mensaje is not null then resultado:='existente';
 else
   if (jsonb_typeof(p->'piloto')='boolean' and length(trim(p->>'nombre')) between 1 and 150
     and length(trim(p->>'direccion')) between 1 and 300 and length(trim(p->>'trabajo')) between 1 and 2500
     and length(p->>'ciudad') between 1 and 100 and length(p->>'cp')<=12
     and (p->>'franja') in ('am','pm','pendiente')
     and ((p->>'fecha')='' or ((p->>'fecha') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and (p->>'fecha')::date is not null))) is not true then raise exception 'DATOS_INVALIDOS'; end if;
   insert into amj_pagos_private.sp_entrada_gmail(mensaje,gmail_id,recibido_en,nombre,direccion,trabajo,datos,piloto)
   values(h,g,fecha,p->>'nombre',p->>'direccion',p->>'trabajo',
     jsonb_build_object('cp',p->>'cp','ciudad',p->>'ciudad','fecha',p->>'fecha','franja',p->>'franja'),(p->>'piloto')::boolean);
   resultado:='nueva';
 end if;
 return jsonb_build_object('resultado',resultado,'ref','SP-'||left(h,16));
end $$;
revoke all on function amj_pagos_private.registrar_aviso_sp(jsonb) from public,anon,authenticated;

\ir ../supabase/migrations/20261216210000_sp_plan.sql
do $test$
declare u uuid; t uuid; h text:=encode(sha256(convert_to('qa-sp@amj.invalid','UTF8')),'hex');
 f date:=(now() at time zone 'Europe/Madrid')::date+7; r jsonb; p jsonb; b jsonb; k text; id_orden uuid;
begin
 if extract(isodow from f)>5 then f:=f+8-extract(isodow from f)::int; end if;
 select a.user_id into strict u from public.amj_account_admins a join auth.users x on x.id=a.user_id where a.active and x.email like '%.invalid' and not exists(select from public.amj_account_blocks where user_id=x.id) limit 1;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 b:=jsonb_build_object('gmail','abcdef0123456789','message_id','qa-sp@amj.invalid','ms',floor(extract(epoch from now())*1000),
 'origen','servicios.propietarios@spotahome.com','destino','amjfacility@gmail.com','autenticado',true,'piloto',true,'nombre','QA Prueba','direccion','Calle de ensayo','trabajo','Ventana, enchufe y puerta','ciudad','Madrid','cp','28004','fecha',f,'franja','am');
 r:=amj_pagos_private.registrar_aviso_sp(b);
 if r->>'resultado'<>'nueva' or amj_pagos_private.registrar_aviso_sp(b)->>'resultado'<>'existente' then raise exception 'DUPLICADO'; end if;
 p:=jsonb_build_object('ref',r->>'ref','op','leer');
 perform set_config('request.jwt.claims','{}',true);
 begin perform public.amj_sp_plan(p);raise exception 'SIN PERMISOS';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 r:=public.amj_sp_plan(p); t:=(r#>>'{opciones,0,id}')::uuid;
 p:=p||jsonb_build_object('op','guardar','tecnico',t,'clase','maintenance','revision',0);
 r:=public.amj_sp_plan(p);
 if r->>'estado'<>'canal' then raise exception 'CANAL'; end if;
 begin perform public.amj_sp_plan(p); raise exception 'REPETIDO'; exception when others then if sqlerrm<>'STALE_REVISION' then raise; end if; end;
 r:=public.amj_sp_plan(p||'{"revision":1,"ficticio":true}'::jsonb);
 if r->>'estado'<>'condiciones' then raise exception 'FALTA CONTRATACION';end if;
 select clave into strict k from amj_pagos_private.sp_visita where mensaje=h;
 p:=p||'{"revision":2,"op":"asignar_ensayo"}'::jsonb;
 begin perform amj_pagos_private.asignar_sp_ensayo(h);raise exception 'ENTORNO';exception when others then if sqlerrm<>'SP_PRUEBA_SIN_TECNICO' then raise;end if;end;
 insert into amj_pagos_private.sp_entorno_qa values ('gktignfhalpwhewhkzya');
 begin perform amj_pagos_private.asignar_sp_ensayo(h);raise exception 'SIN ACEPTAR';exception when others then if sqlerrm<>'CONDICIONES' then raise;end if;end;
 perform public.amj_sp_visita(jsonb_build_object('op','aceptar','clave',k,'version','AMJ-SP-20261216-01','acepta','{"titular":true,"tarifas":true,"cancelacion":true}'::jsonb));
 r:=public.amj_sp_visita(jsonb_build_object('op','preparar','clave',k));
 begin perform amj_pagos_private.asignar_sp_ensayo(h);raise exception 'SIN GARANTIA';exception when others then if sqlerrm<>'GARANTIA' then raise;end if;end;
 -- Simulación local de la respuesta de Stripe. No se llama al proveedor.
 b:=jsonb_build_object('op','confirmar','clave',k,'reserva',r->>'reserva','importe',14520,'pi','pi_QASpotahomeFixture','hasta',floor(extract(epoch from now()+interval '11 days')));
 r:=public.amj_sp_visita(b);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 perform public.amj_sp_visita(b);
 begin
  update amj_pagos_private.cobros set capture_before=now()+interval '1 minute' where reserva_id=(b->>'reserva')::uuid;
  update amj_pagos_private.reservas set capture_before=now()+interval '1 minute' where id=(b->>'reserva')::uuid;
  perform amj_pagos_private.asignar_sp_ensayo(h);raise exception 'CADUCADA';
 exception when others then if sqlerrm<>'GARANTIA' then raise;end if;end;
 set local role authenticated;
 r:=public.amj_sp_plan(p);
 if r->>'borradores' is not null or r->>'estado'<>'asignada' or public.amj_sp_plan(p)->>'estado'<>'asignada' then raise exception 'ASIGNACION';end if;
 reset role;
 select orden into strict id_orden from amj_pagos_private.sp_plan where mensaje=h;
 if amj_pagos_private.asignar_sp_ensayo(h) is distinct from id_orden then raise exception 'DUPLICADA';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',t,'role','authenticated')::text,true);
 set local role authenticated;
 if not exists(select from public.amj_service_orders where id=id_orden and status='awaiting_technician') then raise exception 'NO VISIBLE EN APP';end if;
 perform public.amj_service_action(id_orden,(select revision from public.amj_service_orders where id=id_orden),gen_random_uuid(),'accept','{}');
 reset role;
 if not exists(select from amj_service_private.amj_service_orders where id=id_orden and status='scheduled' and technician_id=t and confirmed_time=(f+time '11:00') at time zone 'Europe/Madrid') then raise exception 'CITA';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 r:=public.amj_sp_plan(p||'{"op":"leer"}'::jsonb);
 if r->>'estado' is distinct from 'programada' or (r->'borradores' ?& array['spotahome','propietario']) is not true then raise exception 'CONFIRMACIONES';end if;
end $test$;
select o.status,a.clase,a.fecha,a.franja, count(*) over() total from amj_pagos_private.sp_plan a join amj_service_private.amj_service_orders o on o.id=a.orden;
rollback;
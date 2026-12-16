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
CREATE OR REPLACE FUNCTION public.amj_sp_bandeja(p jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=amj_service_private.ingresos_exigir_admin();
begin
 return (select jsonb_build_object('prueba',true,'avisos',coalesce((select jsonb_agg(jsonb_build_object(
 'ref','SP-'||left(e.mensaje,16),'nombre',e.nombre,'gmail',e.gmail_id,'recibido',e.recibido_en,
 'direccion',e.direccion,'trabajo',e.trabajo,'datos',e.datos,'entrada',true,'piloto',e.piloto)
 order by e.recibido_en desc) from amj_pagos_private.sp_entrada_gmail e
 where not exists(select from amj_pagos_private.sp_visita z where (z.mensaje=e.mensaje or z.gmail_id=e.gmail_id) and z.autor=u)),'[]'::jsonb)||coalesce(jsonb_agg(jsonb_build_object(
 'ref','SP-'||left(v.mensaje,16),'nombre',coalesce(v.etiqueta_interna,v.detalle->>'nombre'),
 'gmail',coalesce(v.gmail_id,mail.gmail_id),'recibido',coalesce(v.recibido_en,mail.recibido_en),'direccion',v.detalle->>'direccion','trabajo',v.detalle->>'trabajo','datos',v.datos,'expira',v.expira,
 'clave',case when coalesce(p->>'vista','')<>'portada' and v.expira>now() then v.clave end,'orden',o.reference,'revision',v.revision,
 'autorizada',v.autorizada,'fase',f.fase,'total',f.total_ct,'devuelto',c.devuelto_cents
 ) order by v.expira desc),'[]'::jsonb))
 from amj_pagos_private.sp_visita v left join amj_pagos_private.sp_entrada_gmail mail on mail.mensaje=v.mensaje left join amj_service_private.amj_service_orders o on o.id=v.orden
 left join amj_service_private.finance_sp_ensayo f on f.orden=v.orden and f.reserva=v.reserva
 left join amj_pagos_private.cobros c on c.reserva_id=v.reserva and c.rol='base'
 where v.autor=u);
end $function$
;
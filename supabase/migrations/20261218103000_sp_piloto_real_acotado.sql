-- Habilitación nominal y temporal de un aviso auténtico para el piloto real.
-- No modifica la marca piloto ni permite convertir sp_visita (simulación) en una venta.
create table amj_pagos_private.sp_pilotos_reales (
 mensaje text primary key references amj_pagos_private.sp_entrada_gmail(mensaje),
 email text not null check (length(email) between 5 and 254 and email=lower(trim(email))),
 autorizada_en timestamptz not null default now(),
 caduca timestamptz not null,
 motivo text not null check (length(trim(motivo))>0),
 revocada_en timestamptz,
 check(caduca>autorizada_en and caduca<=autorizada_en+interval '72 hours')
);
alter table amj_pagos_private.sp_pilotos_reales enable row level security;
revoke all on amj_pagos_private.sp_pilotos_reales from public,anon,authenticated,service_role;
create function amj_pagos_private.sp_piloto_real_autorizado(p_solicitud text,p_email text default null)
 returns boolean language sql stable set search_path='' as $$
 select exists(select from amj_pagos_private.sp_pilotos_reales a
 join amj_pagos_private.sp_entrada_gmail e on e.mensaje=a.mensaje
 where a.mensaje=p_solicitud and a.revocada_en is null and a.caduca>now() and e.piloto
 and (p_email is null or a.email=lower(trim(p_email)))
 and not exists(select from amj_pagos_private.sp_visita v where v.mensaje=e.mensaje or v.gmail_id=e.gmail_id))
 $$;
revoke all on function amj_pagos_private.sp_piloto_real_autorizado(text,text) from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.amj_sp_emitir_enlace(p_ref text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=amj_service_private.ingresos_exigir_admin(); e amj_pagos_private.sp_entrada_gmail; t text; f timestamptz; n integer;
begin
 if not amj_pagos_private.sp_contratacion_abierta() then raise exception 'CANAL_CERRADO'; end if;
 if (p_ref ~ '^SP-[0-9a-f]{16}$') is not true then raise exception 'REFERENCIA'; end if;
 select count(*) into n from amj_pagos_private.sp_entrada_gmail where left(mensaje,16)=substr(p_ref,4);
 if n<>1 then raise exception 'SOLICITUD'; end if;
 select * into strict e from amj_pagos_private.sp_entrada_gmail where left(mensaje,16)=substr(p_ref,4) for update;
 -- Un expediente de prueba nunca se convierte en una venta.
 if (e.piloto and not amj_pagos_private.sp_piloto_real_autorizado(e.mensaje)) or exists(select from amj_pagos_private.sp_visita v where v.mensaje=e.mensaje or v.gmail_id=e.gmail_id) then raise exception 'SOLICITUD_DE_PRUEBA'; end if;
 if amj_pagos_private.sp_reserva_activa(e.mensaje) then raise exception 'RESERVA_ACTIVA'; end if;
 update amj_pagos_private.sp_contratacion set estado='revocado' where solicitud=e.mensaje and estado='emitido';
 t:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 f:=now()+interval '72 hours';
 if e.piloto then f:=least(f,(select a.caduca from amj_pagos_private.sp_pilotos_reales a where a.mensaje=e.mensaje));end if;
 insert into amj_pagos_private.sp_contratacion(solicitud,token_hash,creado_por,caduca)
  values(e.mensaje,encode(sha256(convert_to(t,'UTF8')),'hex'),u,f);
 -- En el fragmento (#) para que el token no llegue a los registros del servidor web.
 return jsonb_build_object('ref',p_ref,'url','https://amjmaintenance.es/contratar.html#sp='||t,'caduca',f);
end $function$;
CREATE OR REPLACE FUNCTION public.amj_sp_contratar(p_token text, p_cambios jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c amj_pagos_private.sp_contratacion; e amj_pagos_private.sp_entrada_gmail; r amj_pagos_private.reservas; j jsonb; h text;
begin
 if not amj_pagos_private.sp_contratacion_abierta() then raise exception 'CANAL_CERRADO'; end if;
 h:=encode(sha256(convert_to(coalesce(p_token,''),'UTF8')),'hex');
 select * into c from amj_pagos_private.sp_contratacion where token_hash=h;
 if not found then raise exception 'ENLACE'; end if;
 select * into strict e from amj_pagos_private.sp_entrada_gmail where mensaje=c.solicitud for update;
 select * into strict c from amj_pagos_private.sp_contratacion where id=c.id for update;
 if c.estado='revocado' or c.caduca<=now() then raise exception 'ENLACE'; end if;
 if c.estado='usado' then
  select * into strict r from amj_pagos_private.reservas where id=c.reserva_id;
  if r.estado in ('expirada','cancelada') or lower(r.email) is distinct from lower(p_cambios->>'email') then raise exception 'ENLACE'; end if;
  if r.estado<>'iniciada' then return to_jsonb(r)||jsonb_build_object('ya_reservada',true); end if;
  return to_jsonb(r);
 end if;
 if (e.piloto and (nullif(trim(p_cambios->>'email'),'') is null or not amj_pagos_private.sp_piloto_real_autorizado(e.mensaje,p_cambios->>'email'))) or exists(select from amj_pagos_private.sp_visita v where v.mensaje=e.mensaje or v.gmail_id=e.gmail_id) then raise exception 'ENLACE'; end if;
 if amj_pagos_private.sp_reserva_activa(e.mensaje) then raise exception 'ENLACE'; end if;
 if p_cambios->>'modo' is distinct from 'live' then raise exception 'MODO'; end if;
 j:=public.amj_pagos_reserva_guardar(null,p_cambios||jsonb_build_object('utm_source','spotahome','utm_campaign','SP-'||left(e.mensaje,16)));
 -- Acuerdo, Anexos 1 y 2: diagnóstico 55 € + IVA, segunda preautorización de 145,20 € a los 90 min, techo 4 h.
 update amj_pagos_private.reservas set minimo_cents=6655, cancelacion_tarifa_cents=6655, ampliacion_cents=14520, techo_minutos=240, actualizado_en=now()
  where id=(j->>'id')::uuid returning * into r;
 update amj_pagos_private.sp_contratacion set estado='usado',usado_en=now(),reserva_id=r.id where id=c.id;
 return to_jsonb(r);
end $function$;
CREATE OR REPLACE FUNCTION public.amj_sp_bandeja(p jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=amj_service_private.ingresos_exigir_admin();
begin
 return (select jsonb_build_object('prueba',true,'avisos',coalesce((select jsonb_agg(jsonb_build_object(
 'ref','SP-'||left(e.mensaje,16),'nombre',e.nombre,'tipo_cliente',e.tipo_cliente,'canal_origen',e.canal_origen,'cliente_crm',e.cliente_crm,'gmail',e.gmail_id,'recibido',e.recibido_en,
 'direccion',e.direccion,'trabajo',e.trabajo,'datos',e.datos,'entrada',true,'piloto',e.piloto,'piloto_real',e.piloto and amj_pagos_private.sp_piloto_real_autorizado(e.mensaje))
 order by e.recibido_en desc) from amj_pagos_private.sp_entrada_gmail e
 where not exists(select from amj_pagos_private.sp_visita z where (z.mensaje=e.mensaje or z.gmail_id=e.gmail_id) and z.autor=u)),'[]'::jsonb)||coalesce(jsonb_agg(jsonb_build_object(
 'ref','SP-'||left(v.mensaje,16),'tipo_cliente',v.tipo_cliente,'canal_origen',v.canal_origen,'cliente_crm',v.cliente_crm,'conciliada',coalesce(z.conciliada,false),'proforma',z.proforma,'neto_ct',z.neto_test_ct,'comision_ct',z.comision_test_ct,'nombre',coalesce(v.titular,v.etiqueta_interna,v.detalle->>'nombre'),
 'gmail',coalesce(v.gmail_id,mail.gmail_id),'recibido',coalesce(v.recibido_en,mail.recibido_en),'direccion',v.detalle->>'direccion','trabajo',v.detalle->>'trabajo','datos',v.datos,'expira',v.expira,
 'clave',case when coalesce(p->>'vista','')<>'portada' and v.expira>now() and z.conciliada is not true then v.clave end,'orden',o.reference,'revision',v.revision,
 'autorizada',v.autorizada,'fase',f.fase,'total',coalesce(z.total_ct,f.total_ct),'devuelto',c.devuelto_cents
 ) order by v.expira desc),'[]'::jsonb))
 from amj_pagos_private.sp_visita v left join amj_pagos_private.sp_titular_expediente z on z.mensaje=v.mensaje left join amj_pagos_private.sp_entrada_gmail mail on mail.mensaje=v.mensaje left join amj_service_private.amj_service_orders o on o.id=v.orden
 left join amj_service_private.finance_sp_ensayo f on f.orden=v.orden and f.reserva=v.reserva
 left join amj_pagos_private.cobros c on c.reserva_id=v.reserva and c.rol='base'
 where v.autor=u);
end $function$;
CREATE OR REPLACE FUNCTION public.amj_sp_enlace_estado(p_token text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c amj_pagos_private.sp_contratacion;
begin
 if not amj_pagos_private.sp_contratacion_abierta() then return 'cerrado'; end if;
 select * into c from amj_pagos_private.sp_contratacion where token_hash=encode(sha256(convert_to(coalesce(p_token,''),'UTF8')),'hex');
 if c.id is null or c.estado='revocado' or c.caduca<=now() then return 'enlace'; end if;
 if c.estado='emitido' and exists(select from amj_pagos_private.sp_entrada_gmail e where e.mensaje=c.solicitud and e.piloto and not amj_pagos_private.sp_piloto_real_autorizado(e.mensaje)) then return 'enlace';end if;
 if c.estado='usado' and not exists(select from amj_pagos_private.reservas where id=c.reserva_id and estado not in ('expirada','cancelada')) then return 'enlace'; end if;
 return 'listo';
end $function$;

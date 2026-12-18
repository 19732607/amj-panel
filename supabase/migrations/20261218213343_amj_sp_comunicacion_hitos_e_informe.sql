CREATE OR REPLACE FUNCTION amj_control_private.sp_informe_preflight(p_order uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO '' AS $$
WITH o AS (
  select s.id,s.report,s.technician_id,s.finished_at from amj_service_private.amj_service_orders s
  where s.id=p_order and s.status='completed' and not amj_service_private.es_prueba(s.id)
), i AS (
  select i.* from amj_service_private.informe_cliente i join o on i.order_id=o.id
  where i.error is null and nullif(btrim(i.texto),'') is not null and i.hash_informe=md5(o.report)
), f AS (
  select count(*) as fotos, count(*) filter(where m.uploader_id=o.technician_id and m.content_type in ('image/jpeg','image/png')
    and s.id is not null and s.metadata->>'size'=m.byte_count::text and m.sha256~'^[a-f0-9]{64}$') as compatibles,
    count(distinct m.sha256) as distintas, coalesce(sum(m.byte_count),0) as bytes
  from o join public.amj_service_media m on m.order_id=o.id and m.state='verified' and m.content_type like 'image/%'
  left join storage.objects s on s.bucket_id='amj-service-media' and s.name=m.object_path
), chk as (
 select exists(select 1 from o join public.amj_service_events e on e.order_id=o.id and e.action='finish'
    where e.actor_id=o.technician_id and e.payload->'input'->>'report'=o.report and (e.payload->>'finished_at')::timestamptz=o.finished_at) as cierre,
 exists(select 1 from i) as informe
)
select jsonb_build_object('listo',c.cierre and c.informe and f.fotos>=2 and f.fotos=f.compatibles and f.distintas>=2 and f.fotos<=40 and f.bytes<=30*1024*1024,
 'cierre_acreditado',c.cierre,'informe_vigente',c.informe,'fotos',f.fotos,'compatibles',f.compatibles,'huellas_distintas',f.distintas,'bytes',f.bytes,
 'motivo',case when not c.cierre then 'cierre_no_acreditado' when not c.informe then 'informe_cliente_no_disponible_o_desactualizado'
 when f.fotos<2 then 'fotografias_insuficientes' when f.fotos<>f.compatibles then 'fotografias_incompatibles_o_sin_objeto_verificado'
 when f.distintas<2 then 'fotografias_no_distintas' when f.fotos>40 or f.bytes>30*1024*1024 then 'limite_pdf_superado' else 'listo' end)
from chk c cross join f
$$;
revoke all on function amj_control_private.sp_informe_preflight(uuid) from public,anon,authenticated;


CREATE OR REPLACE FUNCTION amj_control_private.preparar_correo_operacion()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n int;
begin
 insert into amj_control_private.comunicacion_correo(evento_id,reserva_id,rol,roles,tema,destino,asunto,cuerpo,origen,estado,motivo)
 select e.id,r.reserva_id,x.rol,x.roles,e.action,coalesce(x.destino,''),'AMJ · AMJ-'||o.reference||' · '||t.titulo,
     'Referencia: AMJ-'||o.reference||E'\nHito registrado: '||t.titulo||E'\nFecha y hora de Madrid: '||
     to_char(e.happened_at at time zone 'Europe/Madrid','DD/MM/YYYY HH24:MI')||
     case when e.action in ('accept','confirm_time','admin_reschedule') and o.confirmed_time is not null and not exists(select 1 from public.amj_service_events later where later.order_id=o.id and later.revision>e.revision and later.action in ('assign','accept','confirm_time','propose_time','admin_reschedule','cancel')) then
        E'\nCita registrada: '||to_char(o.confirmed_time at time zone 'Europe/Madrid','DD/MM/YYYY HH24:MI') else '' end||
     E'\n\n'||case when e.action='assign' then 'AMJ ha asignado un técnico. La visita queda pendiente de su aceptación; la asignación no significa que el técnico haya confirmado la cita.'
          when e.action='accept' then 'El técnico asignado ha aceptado la orden.'||case when e.payload->>'to'='scheduled' then ' La cita ha quedado confirmada.' else '' end
          when e.action='on_way' then 'El técnico ha registrado su desplazamiento hacia el servicio; todavía no ha iniciado la intervención.'
          when e.action='start' then 'El técnico ha registrado el inicio efectivo de la intervención.'
          when e.action='finish' then 'La intervención se ha cerrado técnicamente. El informe y las fotografías se comunicarán mediante enlace independiente cuando estén disponibles. El cobro y la factura se gestionan por separado.'
          when e.action='propose_time' then 'La propuesta de cita requiere confirmación por el canal habitual de AMJ.'
          when e.action='submit_materials' then 'Hay una solicitud de materiales pendiente de revisión; no equivale a autorización de gasto.'
          else 'Esta comunicación acredita el hito de la orden en la fecha indicada.' end||
     E'\n\nPara cualquier consulta, responde a este mensaje.\nAMJ Maintenance Services',
     'operacion',case when r.piloto or x.destino is null or x.destino !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then 'retenido' else 'pendiente' end,
     case when r.piloto then 'piloto_sin_envios_nuevos' when x.destino is null or x.destino !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then 'destinatario_no_validado' end
 from amj_control_private.v_rutas_correo_sp r
 join amj_service_private.amj_service_orders o on o.id=r.order_id
 join public.amj_service_events e on e.order_id=o.id and e.happened_at>=r.desde
 cross join lateral (select case e.action when 'assign' then 'Técnico asignado · pendiente de aceptación' when 'submit' then 'Solicitud registrada' when 'approve' then 'Solicitud aceptada'
   when 'accept' then case when e.payload->>'to'='scheduled' then 'Técnico ha aceptado la orden · cita confirmada' else 'Técnico ha aceptado la orden' end
   when 'decline' then 'Técnico no disponible; AMJ coordinará la visita' when 'confirm_time' then 'Cita confirmada'
   when 'propose_time' then 'Propuesta de cita' when 'on_way' then 'Técnico en camino' when 'start' then 'Intervención iniciada'
   when 'submit_materials' then 'Materiales pendientes de revisión' when 'finish' then 'Cierre técnico registrado'
   when 'cancel' then 'Orden cancelada' when 'admin_reschedule' then 'Cambio de cita' end titulo) t
 cross join lateral (
   select min(rol) rol,array_agg(rol order by rol) roles,destino
   from (
     select 'cliente'::text rol,r.correo_cliente destino
     where e.action in ('approve','assign','accept','confirm_time','propose_time','on_way','start','finish','cancel','admin_reschedule')
       or (e.action='submit_materials' and exists(select 1 from public.amj_service_outbox b where b.event_id=e.id and b.channel='notification' and b.payload->>'topic'='customer_materials_submitted'))
     union all select 'spotahome',r.correo_spotahome
     where e.action in ('submit','assign','accept','decline','confirm_time','propose_time','on_way','start','finish','cancel','admin_reschedule')
       and not (e.action='submit' and r.correo_spotahome=r.correo_cliente)
   ) destinos group by destino
 ) x
 where r.habilitado and not amj_service_private.es_prueba(o.id)
 and (e.action<>'assign' or (not r.piloto and e.happened_at>='2026-12-18T21:30:53.569572+00:00'::timestamptz))
 on conflict(evento_id,rol,tema) do nothing;
 get diagnostics n=row_count;
 return n;
end $function$
;

CREATE OR REPLACE FUNCTION amj_control_private.preparar_informes_correo()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare x record; token text; qid uuid; n int:=0;
begin
 for x in
 select r.reserva_id,r.order_id,e.id evento_id,e.happened_at,o.reference,d.rol,d.roles,d.destino,
   i.texto,(pf.control->>'fotos')::int fotos
 from amj_control_private.v_rutas_correo_sp r join amj_service_private.amj_service_orders o on o.id=r.order_id
 join public.amj_service_events e on e.order_id=o.id and e.action='finish' and e.happened_at>=r.desde
 join amj_service_private.informe_cliente i on i.order_id=o.id and nullif(btrim(i.texto),'') is not null and i.error is null
 cross join lateral (select amj_control_private.sp_informe_preflight(o.id) control) pf
 cross join lateral (select min(rol) rol,array_agg(rol order by rol) roles,destino from
   (select 'cliente'::text rol,r.correo_cliente destino union all select 'spotahome',r.correo_spotahome) a group by destino) d
 where r.habilitado and not r.piloto and (pf.control->>'listo')::boolean and not amj_service_private.es_prueba(o.id) and d.destino ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
 and not exists(select 1 from amj_control_private.comunicacion_correo q where q.evento_id=e.id and q.rol=d.rol and q.tema='informe_tecnico')
 loop
 token:=encode(extensions.gen_random_bytes(32),'hex'); qid:=null;
 insert into amj_control_private.comunicacion_correo(evento_id,reserva_id,rol,roles,tema,destino,asunto,cuerpo,origen,estado)
 values(x.evento_id,x.reserva_id,x.rol,x.roles,'informe_tecnico',x.destino,'AMJ · AMJ-'||x.reference||' · Informe técnico y fotografías',
 'La intervención AMJ-'||x.reference||E' dispone del informe técnico completo para el cliente y de las fotografías de la intervención.\nCierre registrado (Madrid): '||to_char(x.happened_at at time zone 'Europe/Madrid','DD/MM/YYYY HH24:MI')||E'\nFotografías verificadas: '||x.fotos||
 E'\nDescarga el PDF con el informe técnico y todas las fotografías mediante este enlace individual (válido 30 días):\n'||
 'https://biwjrbcfupmbpoxnrolt.supabase.co/functions/v1/amj-informe-expediente?t='||token||
 E'\nNo compartas el enlace con personas ajenas al expediente.\nAMJ Maintenance Services','operacion','pendiente')
 on conflict(evento_id,rol,tema) do nothing returning id into qid;
 if qid is not null then
 insert into amj_control_private.informe_acceso(token_hash,cola_id) values(encode(extensions.digest(token,'sha256'),'hex'),qid);
 n:=n+1;end if;
 end loop; return n;
end $function$
;

CREATE OR REPLACE FUNCTION public.amj_informe_acceso(p_token text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('referencia',o.reference,'texto',i.texto||case when nullif(btrim(i.pendiente),'') is not null then E'\n\nPendiente de seguimiento: '||i.pendiente else '' end,'cierre',o.finished_at,'fotos',
 coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'path',m.object_path,'tipo',m.content_type) order by m.created_at,m.id)
  from public.amj_service_media m where m.order_id=o.id and m.state='verified' and m.content_type like 'image/%' and m.uploader_id=o.technician_id),'[]'::jsonb))
 from amj_control_private.informe_acceso a
 join amj_control_private.comunicacion_correo q on q.id=a.cola_id
 join amj_control_private.v_rutas_correo_sp r on r.reserva_id=q.reserva_id and r.habilitado and not r.piloto
 join amj_service_private.amj_service_orders o on o.id=r.order_id
 join amj_service_private.informe_cliente i on i.order_id=o.id and i.error is null
 where p_token ~ '^[a-f0-9]{64}$' and a.token_hash=encode(extensions.digest(p_token,'sha256'),'hex')
  and a.caduca_at>now() and a.revocado_at is null and q.estado in ('aceptado','enviado','entregado')
  and ('cliente'<>all(q.roles) or r.correo_cliente=q.destino) and ('spotahome'<>all(q.roles) or r.correo_spotahome=q.destino)
  and o.status='completed' and not amj_service_private.es_prueba(o.id)
  and q.tema='informe_tecnico' and (amj_control_private.sp_informe_preflight(o.id)->>'listo')::boolean
  and exists(select 1 from public.amj_service_events e where e.id=q.evento_id and e.order_id=o.id and e.action='finish' and (e.payload->>'finished_at')::timestamptz=o.finished_at)
 limit 1
$function$
;

CREATE OR REPLACE VIEW amj_control_private.v_comunicaciones_hitos AS WITH reglas(accion, rol) AS (
         VALUES ('submit'::text,'amj'::text), ('submit'::text,'cliente'::text), ('submit'::text,'spotahome'::text), ('approve'::text,'cliente'::text), ('assign'::text,'tecnico'::text), ('assign'::text,'cliente'::text), ('assign'::text,'spotahome'::text), ('accept'::text,'cliente'::text), ('accept'::text,'amj'::text), ('accept'::text,'spotahome'::text), ('decline'::text,'amj'::text), ('decline'::text,'spotahome'::text), ('propose_time'::text,'cliente'::text), ('propose_time'::text,'amj'::text), ('propose_time'::text,'spotahome'::text), ('confirm_time'::text,'tecnico'::text), ('confirm_time'::text,'cliente'::text), ('confirm_time'::text,'spotahome'::text), ('on_way'::text,'cliente'::text), ('on_way'::text,'amj'::text), ('on_way'::text,'spotahome'::text), ('start'::text,'cliente'::text), ('start'::text,'amj'::text), ('start'::text,'spotahome'::text), ('submit_materials'::text,'cliente'::text), ('submit_materials'::text,'amj'::text), ('approve_materials'::text,'tecnico'::text), ('reject_materials'::text,'tecnico'::text), ('finish'::text,'cliente'::text), ('finish'::text,'amj'::text), ('finish'::text,'spotahome'::text), ('cancel'::text,'cliente'::text), ('cancel'::text,'tecnico'::text), ('cancel'::text,'spotahome'::text), ('admin_reschedule'::text,'cliente'::text), ('admin_reschedule'::text,'tecnico'::text), ('admin_reschedule'::text,'spotahome'::text)
        ), base AS (
         SELECT o.id AS orden_id,
            o.reference AS referencia,
            e.id AS evento_id,
            e.revision,
            e.action AS accion,
            e.happened_at AS fecha,
            r.rol
           FROM ((amj_service_events e
             JOIN amj_service_private.amj_service_orders o ON ((o.id = e.order_id)))
             JOIN reglas r ON ((r.accion = e.action)))
          WHERE ((e.happened_at >= '2026-12-17 23:00:00+00'::timestamp with time zone) AND (NOT amj_service_private.es_prueba(o.id)) AND ((r.rol <> 'spotahome'::text AND NOT (r.accion='assign' AND r.rol='cliente')) OR (EXISTS ( SELECT 1
                   FROM amj_control_private.v_expedientes_sp sp
                  WHERE (sp.order_id = o.id)))))
        )
 SELECT b.orden_id,
    b.referencia,
    b.evento_id,
    b.revision,
    b.accion,
    b.fecha,
    b.rol,
    COALESCE(a.registros, (0)::bigint) AS registros,
        CASE
            WHEN a.lectura THEN 'lectura_confirmada'::text
            WHEN a.correo THEN 'entrega_servidor_correo'::text
            WHEN a.fallo THEN 'fallo_comunicacion'::text
            WHEN a.aceptacion THEN 'aceptada_proveedor_no_entrega'::text
            WHEN a.cola THEN 'intento_o_cola_sin_aceptacion'::text
            WHEN a.retirada THEN 'retirada_sin_lectura_confirmada'::text
            WHEN a.legado THEN 'marca_legado_no_acreditada'::text
            WHEN (COALESCE(a.registros, (0)::bigint) > 0) THEN 'sin_prueba_envio_externo'::text
            ELSE 'sin_comunicacion_acreditada'::text
        END AS estado_evidencia,
    COALESCE(a.incoherencias, (0)::bigint) AS incoherencias
   FROM (base b
     LEFT JOIN LATERAL ( SELECT count(*) FILTER (WHERE (c.estado_evidencia <> 'enrutamiento_incoherente'::text)) AS registros,
            bool_or((c.estado_evidencia = 'lectura_confirmada'::text)) AS lectura,
            bool_or((c.estado_evidencia = 'entrega_servidor_correo'::text)) AS correo,
            bool_or((c.estado_evidencia = 'aceptada_proveedor_no_entrega'::text)) AS aceptacion,
            bool_or((c.estado_evidencia = 'fallo_comunicacion'::text)) AS fallo,
            bool_or((c.estado_evidencia = 'intento_o_cola_sin_aceptacion'::text)) AS cola,
            bool_or((c.estado_evidencia = 'retirada_sin_lectura_confirmada'::text)) AS retirada,
            bool_or((c.estado_evidencia = 'marca_legado_no_acreditada'::text)) AS legado,
            count(*) FILTER (WHERE (c.estado_evidencia = 'enrutamiento_incoherente'::text)) AS incoherencias
           FROM amj_control_private.v_comunicaciones_registradas c
          WHERE ((c.evento_id = b.evento_id) AND (c.rol = b.rol))) a ON (true))
UNION ALL
 SELECT e.order_id, o.reference, e.id, e.revision, t.hito, e.happened_at, rr.rol, coalesce(x.registros,0)::bigint,
 CASE WHEN q.estado='fallido' THEN 'fallo_comunicacion'
 WHEN x.lectura THEN 'lectura_confirmada' WHEN x.entrega THEN 'entrega_servidor_correo'
 WHEN x.fallo THEN 'fallo_comunicacion' WHEN x.aceptacion THEN 'aceptada_proveedor_no_entrega'
 WHEN q.id IS NOT NULL THEN 'intento_o_cola_sin_aceptacion' ELSE 'sin_comunicacion_acreditada' END,
 0::bigint
 FROM public.amj_service_events e JOIN amj_service_private.amj_service_orders o ON o.id=e.order_id
 CROSS JOIN (VALUES('informe_tecnico'::text,'informe_tecnico'::text),('cierre_tecnico'::text,'finish'::text)) t(hito,tema)
 CROSS JOIN (VALUES('cliente'::text),('spotahome'::text)) rr(rol)
 LEFT JOIN LATERAL (select count(*) registros,
   bool_or(v.fase='lectura_confirmada') lectura,
   bool_or(v.fase in ('entregada_servidor','entrega_servidor_observada')) entrega,
   bool_or(v.fase in ('rebote','fallo')) fallo,
   bool_or(v.fase='aceptada_proveedor') aceptacion
   from amj_control_private.evidencias_comunicacion v where v.evento_id=e.id and v.rol=rr.rol and v.tema=t.tema and v.canal='email') x on true
 LEFT JOIN LATERAL (select z.id,z.estado from amj_control_private.comunicacion_correo z where z.evento_id=e.id and z.tema=t.tema and rr.rol=any(z.roles) order by z.creado_at desc limit 1) q on true
 WHERE e.action='finish' and e.happened_at>='2026-12-17 23:00:00+00'::timestamptz and not amj_service_private.es_prueba(o.id)
 AND exists(select 1 from amj_control_private.v_expedientes_sp sp where sp.order_id=o.id);


CREATE OR REPLACE VIEW amj_control_private.v_alertas_validacion_sp AS  SELECT ((('aviso_integridad_sp:AMJ-'::text || o.reference) || ':R'::text) || o.revision) AS key,
    (((('AMJ-'::text || o.reference) || ' · cierre con evidencia técnica no acreditada: '::text) || string_agg((c.value ->> 'hito'::text), ', '::text ORDER BY (c.value ->> 'hito'::text))) || '. Revisar Expediente integral; no reabrir ni repetir cobros.'::text) AS detail
   FROM ((amj_control_private.v_rutas_correo_sp r
     JOIN amj_service_private.amj_service_orders o ON ((o.id = r.order_id)))
     CROSS JOIN LATERAL jsonb_array_elements((amj_control_private.validacion_sp_orden(o.id) -> 'controles'::text)) c(value))
  WHERE (r.habilitado AND (NOT r.piloto) AND (NOT amj_service_private.es_prueba(o.id)) AND (o.status = 'completed'::text) AND (o.finished_at >= r.desde) AND (o.finished_at < (now() - '00:15:00'::interval)) AND ((c.value ->> 'estado'::text) = 'no_acreditado'::text) AND ((c.value ->> 'hito'::text) = ANY (ARRAY['asignacion'::text, 'recepcion_y_aceptacion'::text, 'en_camino'::text, 'inicio'::text, 'fotos_almacenadas'::text, 'informe'::text, 'cierre'::text])))
  GROUP BY o.reference, o.revision
UNION ALL
 SELECT ((('aviso_cola_sp:AMJ-'::text || o.reference) || ':R'::text) || e.revision) AS key,
    (((((((('AMJ-'::text || o.reference) || ' R'::text) || e.revision) || ' · no consta cola ni acreditación del aviso de '::text) || e.action) || ' para: '::text) || string_agg(x.rol, ', '::text ORDER BY x.rol)) || '. Revisar el enrutamiento; no duplicar envíos.'::text) AS detail
   FROM (((amj_control_private.v_rutas_correo_sp r
     JOIN amj_service_private.amj_service_orders o ON ((o.id = r.order_id)))
     JOIN amj_service_events e ON (((e.order_id = o.id) AND (e.happened_at >= r.desde))))
     CROSS JOIN LATERAL ( SELECT 'cliente'::text AS rol
          WHERE ((e.action = ANY (ARRAY['approve'::text, 'assign'::text, 'accept'::text, 'confirm_time'::text, 'propose_time'::text, 'on_way'::text, 'start'::text, 'finish'::text, 'cancel'::text, 'admin_reschedule'::text])) OR ((e.action = 'submit_materials'::text) AND (EXISTS ( SELECT 1
                   FROM amj_service_outbox b
                  WHERE ((b.event_id = e.id) AND (b.channel = 'notification'::text) AND ((b.payload ->> 'topic'::text) = 'customer_materials_submitted'::text))))))
        UNION ALL
         SELECT 'spotahome'::text
          WHERE ((e.action = ANY (ARRAY['submit'::text, 'assign'::text, 'accept'::text, 'decline'::text, 'confirm_time'::text, 'propose_time'::text, 'on_way'::text, 'start'::text, 'finish'::text, 'cancel'::text, 'admin_reschedule'::text])) AND (NOT ((e.action = 'submit'::text) AND (r.correo_spotahome = r.correo_cliente))))) x)
  WHERE (r.habilitado AND (NOT r.piloto) AND (NOT amj_service_private.es_prueba(o.id)) AND (e.action<>'assign' OR e.happened_at>='2026-12-18T21:30:53.569572+00:00'::timestamptz) AND (e.happened_at < (now() - '00:15:00'::interval)) AND (NOT (EXISTS ( SELECT 1
           FROM amj_control_private.comunicacion_correo q
          WHERE ((q.evento_id = e.id) AND (q.tema = e.action) AND (x.rol = ANY (q.roles)))))) AND (NOT (EXISTS ( SELECT 1
           FROM amj_control_private.evidencias_comunicacion v
          WHERE ((v.evento_id = e.id) AND (v.rol = x.rol) AND (v.tema = e.action) AND (v.canal = 'email'::text) AND (v.fase = ANY (ARRAY['entregada_servidor'::text, 'entrega_servidor_observada'::text, 'lectura_confirmada'::text])))))))
  GROUP BY o.reference, e.revision, e.action
UNION ALL
 SELECT ('aviso_ruta_sp:AMJ-'::text || o.reference) AS key,
    (('AMJ-'::text || o.reference) || ' · reserva real Spotahome sin ruta validada de comunicaciones. Revisar vínculo de solicitud, reserva y canal; no adivinar destinatarios.'::text) AS detail
   FROM ((amj_pagos_private.reservas p
     JOIN amj_service_private.amj_service_orders o ON ((o.id = p.order_id)))
     CROSS JOIN amj_control_private.comunicacion_config cfg)
  WHERE (cfg.habilitado AND (p.modo = 'live'::text) AND (p.utm_source = 'spotahome'::text) AND (p.creado_en >= cfg.desde) AND (p.creado_en < (now() - '00:15:00'::interval)) AND (NOT amj_service_private.es_prueba(o.id)) AND (NOT (EXISTS ( SELECT 1
           FROM amj_control_private.v_rutas_correo_sp r
          WHERE (r.reserva_id = p.id)))))
UNION ALL
 SELECT ((('aviso_pago_comunicacion:AMJ-'::text || o.reference) || ':'::text) || t.tema) AS key,
    (((('AMJ-'::text || o.reference) || ' · no consta acreditación ni cola de '::text) || t.tema) || ' para el solicitante. Revisar trazabilidad Resend; no duplicar el pago ni la factura.'::text) AS detail
   FROM (((amj_control_private.v_rutas_correo_sp r
     JOIN amj_pagos_private.reservas p ON ((p.id = r.reserva_id)))
     JOIN amj_service_private.amj_service_orders o ON ((o.id = r.order_id)))
     CROSS JOIN LATERAL ( SELECT 'pago_acuse'::text AS tema,
            p.retenida_en AS momento
          WHERE (p.retenida_en IS NOT NULL)
        UNION ALL
         SELECT 'pago_factura'::text,
            f.creado_en
           FROM amj_pagos_private.facturas f
          WHERE ((f.reserva_id = p.id) AND (p.estado = 'pagada'::text) AND (f.estado = 'paid'::text))) t)
  WHERE (r.habilitado AND (NOT r.piloto) AND (NOT amj_service_private.es_prueba(o.id)) AND (t.momento >= r.desde) AND (t.momento < (now() - '00:15:00'::interval)) AND (NOT (EXISTS ( SELECT 1
           FROM amj_control_private.comunicacion_correo q
          WHERE ((q.reserva_id = p.id) AND (q.tema = t.tema) AND (q.rol = 'cliente'::text))))) AND (NOT (EXISTS ( SELECT 1
           FROM amj_control_private.evidencias_comunicacion e
          WHERE ((e.orden_id = o.id) AND (e.rol = 'cliente'::text) AND (e.tema = t.tema) AND (e.canal = 'email'::text) AND (e.fase = ANY (ARRAY['aceptada_proveedor'::text, 'entregada_servidor'::text, 'entrega_servidor_observada'::text, 'lectura_confirmada'::text])))))));

CREATE OR REPLACE VIEW amj_control_private.v_alertas_comunicaciones AS  SELECT ((((((('aviso_comunicacion:'::text || o.reference) || ':'::text) || q.rol) || ':'::text) || q.tema) || ':R'::text) || e.revision) AS key,
    (((((((((((('AMJ-'::text || o.reference) || ' R'::text) || e.revision) || ' · '::text) || array_to_string(q.roles, ' + '::text)) || ' · '::text) || q.tema) || ' · '::text) || q.estado) || ' ('::text) || COALESCE(q.motivo, 'sin entrega acreditada'::text)) || ')'::text) AS detail
   FROM ((amj_control_private.comunicacion_correo q
     JOIN amj_service_events e ON ((e.id = q.evento_id)))
     JOIN amj_service_private.amj_service_orders o ON ((o.id = e.order_id)))
  WHERE ((q.estado = ANY (ARRAY['fallido'::text, 'cancelado'::text])) OR ((q.estado = 'retenido'::text) AND (q.motivo <> 'piloto_sin_envios_nuevos'::text)) OR ((q.estado = ANY (ARRAY['pendiente'::text, 'reintento'::text, 'aceptado'::text, 'enviado'::text])) AND (q.creado_at < (now() - '00:15:00'::interval))))
UNION ALL
 SELECT ((('aviso_informe:'::text || o.reference) || ':R'::text) || e.revision) AS key,
    (('AMJ-'::text || o.reference) || ' · informe técnico y fotografías aún no disponibles para comunicación; '::text || (amj_control_private.sp_informe_preflight(o.id)->>'motivo') || ' · falta cola por actor') AS detail
   FROM ((amj_control_private.v_rutas_correo_sp r
     JOIN amj_service_private.amj_service_orders o ON ((o.id = r.order_id)))
     JOIN amj_service_events e ON (((e.order_id = o.id) AND (e.action = 'finish'::text) AND (e.happened_at >= r.desde))))
  WHERE (r.habilitado AND (NOT r.piloto) AND (NOT amj_service_private.es_prueba(o.id)) AND (e.happened_at < (now() - '00:15:00'::interval)) AND (EXISTS (SELECT 1 FROM (VALUES ('cliente'::text),('spotahome'::text)) roles(rol) WHERE NOT EXISTS (SELECT 1 FROM amj_control_private.comunicacion_correo q WHERE q.evento_id=e.id AND q.tema='informe_tecnico' AND roles.rol=any(q.roles)))))
UNION ALL
 SELECT 'aviso_comunicaciones_worker'::text AS key,
    'Comunicaciones integrales AMJ: no consta actividad del proceso de envío en 5 minutos'::text AS detail
   FROM amj_control_private.comunicacion_config c
  WHERE (c.habilitado AND (COALESCE(c.ultimo_worker_at, c.desde) < (now() - '00:05:00'::interval)));
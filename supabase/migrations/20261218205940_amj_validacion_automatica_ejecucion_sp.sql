
-- Plan Director: auditoría automática de ejecución y comunicación de reservas web Spotahome reales.
-- No modifica órdenes, fotografías, cobros ni destinos; no envía comunicaciones.
create or replace function amj_control_private.validacion_sp_orden(p_orden uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
with o as (
 select s.* from public.amj_service_orders s
 where s.id=p_orden and not amj_service_private.es_prueba(s.id)
   and exists(select 1 from amj_pagos_private.reservas r where r.order_id=s.id and r.modo='live' and r.utm_source='spotahome')
), asignacion as (
 select e.* from public.amj_service_events e join o on o.id=e.order_id
 where e.payload->>'to'='awaiting_technician'
 order by e.revision desc,e.happened_at desc limit 1
), e as (
 select distinct on (ev.action) ev.* from public.amj_service_events ev join o on o.id=ev.order_id
 where ev.action in ('accept','propose_time','confirm_time','on_way','start','finish')
   and ev.revision>coalesce((select revision from asignacion),0)
 order by ev.action,ev.revision desc,ev.happened_at desc
), fotos as (
 select count(*) filter(where m.state='verified' and m.content_type in ('image/jpeg','image/png','image/heic','image/heif','image/webp')
   and m.uploader_id=o.technician_id) as declaradas,
 count(*) filter(where m.state='verified' and m.content_type in ('image/jpeg','image/png','image/heic','image/heif','image/webp')
   and m.uploader_id=o.technician_id and s.id is not null and s.metadata->>'size'=m.byte_count::text and m.sha256~'^[a-f0-9]{64}$') as verificadas,
 count(distinct m.sha256) filter(where m.state='verified' and m.uploader_id=o.technician_id and s.id is not null and s.metadata->>'size'=m.byte_count::text
   and m.content_type in ('image/jpeg','image/png','image/heic','image/heif','image/webp')) as distintas,
 count(*) filter(where m.state='verified' and m.uploader_id=o.technician_id and s.id is not null and s.metadata->>'size'=m.byte_count::text
   and m.content_type in ('image/jpeg','image/png','image/heic','image/heif','image/webp') and m.caption ~* '^\s*antes([[:space:]:.-]|$)') as antes_declaradas,
 count(*) filter(where m.state='verified' and m.uploader_id=o.technician_id and s.id is not null and s.metadata->>'size'=m.byte_count::text
   and m.content_type in ('image/jpeg','image/png','image/heic','image/heif','image/webp') and m.caption ~* '^\s*despu[eé]s([[:space:]:.-]|$)') as despues_declaradas,
 min(m.created_at) filter(where m.state='verified' and m.uploader_id=o.technician_id) as primera,
 max(m.created_at) filter(where m.state='verified' and m.uploader_id=o.technician_id) as ultima
 from o left join public.amj_service_media m on m.order_id=o.id and m.created_at>=coalesce((select happened_at from asignacion),o.created_at)
 left join storage.objects s on s.bucket_id='amj-service-media' and s.name=m.object_path
), controles as (
 select o.*,
 a.revision as r_asignacion,a.happened_at as t_asignacion,
 ac.revision as r_aceptacion,ac.happened_at as t_aceptacion,
 aw.revision as r_camino,aw.happened_at as t_camino,
 st.revision as r_inicio,st.happened_at as t_inicio,
 fi.revision as r_cierre,fi.happened_at as t_cierre,
 coalesce(a.id is not null and (a.payload->'input'->>'technicianId')=o.technician_id::text,false) as asignacion_ok,
 coalesce(ac.actor_id=o.technician_id and ac.payload->>'from'='awaiting_technician' and ac.payload->>'to'='scheduled',false) as aceptacion_ok,
 coalesce(pr.actor_id=o.technician_id and pr.payload->>'to'='coordinating' and cf.revision>pr.revision and cf.actor_id=o.customer_id and cf.payload->>'to'='scheduled',false) as cita_alternativa_ok,
 coalesce(aw.actor_id=o.technician_id and aw.payload->>'from'='scheduled' and aw.payload->>'to'='on_way' and abs(extract(epoch from (o.departed_at-aw.happened_at)))<2,false) as camino_ok,
 coalesce(st.actor_id=o.technician_id and st.payload->>'from' in ('scheduled','on_way') and st.payload->>'to'='in_progress' and abs(extract(epoch from (o.started_at-st.happened_at)))<2,false) as inicio_ok,
 coalesce(fi.actor_id=o.technician_id and fi.payload->>'to'='completed' and o.status='completed' and fi.revision>st.revision and o.finished_at>=o.started_at
   and (fi.payload->>'started_at')::timestamptz=o.started_at and (fi.payload->>'finished_at')::timestamptz=o.finished_at
   and (fi.payload->>'work_seconds')::bigint=o.work_seconds,false) as cierre_ok,
 coalesce(fi.actor_id=o.technician_id and fi.payload->'input'->>'report'=o.report and amj_control_private.caption_words(o.report)>=25,false) as informe_ok
 from o left join asignacion a on true
 left join e ac on ac.action='accept' left join e pr on pr.action='propose_time' left join e cf on cf.action='confirm_time'
 left join e aw on aw.action='on_way' left join e st on st.action='start' left join e fi on fi.action='finish'
)
select jsonb_build_object('version',1,'ref',c.reference,'revision',c.revision,'estado',c.status,'tecnico_id',c.technician_id,
 'controles',jsonb_build_array(
  jsonb_build_object('hito','asignacion','estado',case when c.asignacion_ok then 'verificado' when c.technician_id is null then 'pendiente' else 'no_acreditado' end,'revision',c.r_asignacion,'fecha',c.t_asignacion),
  jsonb_build_object('hito','recepcion_y_aceptacion','estado',case when c.asignacion_ok and c.aceptacion_ok then 'verificado' when c.cita_alternativa_ok then 'cita_confirmada_por_via_alternativa' when c.status in ('completed','in_progress','on_way','scheduled') then 'no_acreditado' else 'pendiente' end,'revision',c.r_aceptacion,'fecha',c.t_aceptacion),
  jsonb_build_object('hito','en_camino','estado',case when c.camino_ok then 'verificado' when c.departed_at is not null then 'no_acreditado' when c.started_at is not null then 'no_ejercitado' else 'pendiente' end,'revision',c.r_camino,'fecha',c.t_camino),
  jsonb_build_object('hito','inicio','estado',case when c.inicio_ok then 'verificado' when c.started_at is not null then 'no_acreditado' else 'pendiente' end,'revision',c.r_inicio,'fecha',c.t_inicio),
  jsonb_build_object('hito','fotos_almacenadas','estado',case when f.verificadas>=2 and f.declaradas=f.verificadas and f.distintas>=2 then 'verificado' when c.status='completed' then 'no_acreditado' else 'pendiente' end,
   'registradas',f.declaradas,'verificadas',f.verificadas,'huellas_distintas',f.distintas,'primera',f.primera,'ultima',f.ultima),
  jsonb_build_object('hito','fotos_antes_despues','estado',case when f.antes_declaradas>0 and f.despues_declaradas>0 then 'clasificacion_declarada_no_validacion_visual' when c.status='completed' then 'no_acreditado' else 'pendiente' end,
   'antes_declaradas',f.antes_declaradas,'despues_declaradas',f.despues_declaradas,'nota','La aplicación no conserva una fase estructurada ni verificación visual independiente; no se infiere por orden de subida.'),
  jsonb_build_object('hito','informe','estado',case when c.informe_ok then 'verificado' when c.status='completed' then 'no_acreditado' else 'pendiente' end,
   'palabras',coalesce(amj_control_private.caption_words(c.report),0),'revision',c.r_cierre,'fecha',c.t_cierre),
  jsonb_build_object('hito','cierre','estado',case when c.cierre_ok then 'verificado' when c.status='completed' then 'no_acreditado' else 'pendiente' end,
   'revision',c.r_cierre,'fecha',c.t_cierre,'segundos',c.work_seconds)
 ),
 'comunicaciones',coalesce((select jsonb_agg(jsonb_build_object('revision',h.revision,'accion',h.accion,'rol',h.rol,'fecha',h.fecha,'estado',h.estado_evidencia,'registros',h.registros,'incoherencias',h.incoherencias) order by h.revision,h.rol)
 from amj_control_private.v_comunicaciones_hitos h where h.orden_id=c.id),'[]'::jsonb),
 'nota','Validación por registros del servidor; aceptación del proveedor no equivale a entrega o lectura. Las fotografías se contrastan con metadatos de almacenamiento, no se recalcula la huella de sus bytes.')
from controles c cross join fotos f
$$;
revoke all on function amj_control_private.validacion_sp_orden(uuid) from public, anon, authenticated;
create table if not exists amj_control_private.validacion_sp_historial(
 id bigint generated always as identity primary key,
 orden_id uuid not null,
 revision integer not null,
 estado_hash text not null,
 evidencia jsonb not null,
 comprobado_at timestamptz not null default clock_timestamp()
);
alter table amj_control_private.validacion_sp_historial enable row level security;
revoke all on table amj_control_private.validacion_sp_historial from public,anon,authenticated;
create index if not exists validacion_sp_historial_orden_idx on amj_control_private.validacion_sp_historial(orden_id,id desc);
create or replace function amj_control_private.registrar_validacion_sp()
returns integer language plpgsql security invoker set search_path='' as $$
declare r record; n int:=0; v jsonb; h text;
begin
 if not pg_catalog.pg_try_advisory_xact_lock(181220262137::bigint) then return 0;end if;
 for r in select distinct o.id from amj_pagos_private.reservas p join amj_service_private.amj_service_orders o on o.id=p.order_id
   where p.modo='live' and p.utm_source='spotahome' and not amj_service_private.es_prueba(o.id)
     and (o.status not in ('completed','cancelled','rejected') or p.creado_en>now()-interval '30 days')
 loop
  v:=amj_control_private.validacion_sp_orden(r.id);
  if v is not null then
   h:=md5(v::text);
   if h is distinct from (select a.estado_hash from amj_control_private.validacion_sp_historial a where a.orden_id=r.id order by a.id desc limit 1) then
    insert into amj_control_private.validacion_sp_historial(orden_id,revision,estado_hash,evidencia) values(r.id,(v->>'revision')::int,h,v);
    n:=n+1;
   end if;
  end if;
 end loop;
 return n;
end $$;
revoke all on function amj_control_private.registrar_validacion_sp() from public,anon,authenticated;
-- Detectar ausencia de una fila de envío, no solo fallos de filas ya existentes.
create or replace view amj_control_private.v_alertas_validacion_sp as
 select 'aviso_integridad_sp:AMJ-'||o.reference||':R'||o.revision as key,
   'AMJ-'||o.reference||' · cierre con evidencia técnica no acreditada: '||
     string_agg(c->>'hito',', ' order by c->>'hito')||'. Revisar Expediente integral; no reabrir ni repetir cobros.' as detail
 from amj_control_private.v_rutas_correo_sp r
 join amj_service_private.amj_service_orders o on o.id=r.order_id
 cross join lateral jsonb_array_elements(amj_control_private.validacion_sp_orden(o.id)->'controles') c
 where r.habilitado and not r.piloto and not amj_service_private.es_prueba(o.id)
   and o.status='completed' and o.finished_at>=r.desde and o.finished_at<now()-interval '15 minutes'
   and c->>'estado'='no_acreditado' and c->>'hito' in ('asignacion','recepcion_y_aceptacion','en_camino','inicio','fotos_almacenadas','informe','cierre')
 group by o.reference,o.revision
 union all
 select 'aviso_cola_sp:AMJ-'||o.reference||':R'||e.revision as key,
   'AMJ-'||o.reference||' R'||e.revision||' · no consta cola ni acreditación del aviso de '||e.action||' para: '||string_agg(x.rol,', ' order by x.rol)||'. Revisar el enrutamiento del trabajador; no duplicar envíos.' as detail
 from amj_control_private.v_rutas_correo_sp r join amj_service_private.amj_service_orders o on o.id=r.order_id
 join public.amj_service_events e on e.order_id=o.id and e.happened_at>=r.desde
 cross join lateral (values ('cliente'::text),('spotahome'::text)) x(rol)
 where r.habilitado and not r.piloto and not amj_service_private.es_prueba(o.id)
  and e.action in ('accept','on_way','start','finish','confirm_time','admin_reschedule')
  and e.happened_at<now()-interval '15 minutes'
  and not exists(select 1 from amj_control_private.comunicacion_correo q where q.evento_id=e.id and q.tema=e.action and x.rol=any(q.roles))
  and not exists(select 1 from amj_control_private.evidencias_comunicacion v where v.evento_id=e.id and v.rol=x.rol and v.tema=e.action and v.canal='email' and v.fase in ('entregada_servidor','entrega_servidor_observada','lectura_confirmada'))
 group by o.reference,e.revision,e.action;
revoke all on amj_control_private.v_alertas_validacion_sp from public,anon,authenticated;

create or replace view amj_control_private.v_alertas_auto as
SELECT 'aviso_sp_nuevo:'::text || e.ref_externa AS key,
    (((((((('Nueva solicitud de Spotahome: '::text || COALESCE(e.resultado ->> 'nombre'::text, ''::text)) || ' · '::text) || COALESCE(e.resultado ->> 'direccion'::text, ''::text)) || ', '::text) || COALESCE(e.resultado ->> 'ciudad'::text, ''::text)) || COALESCE(' · fecha preferida '::text || to_char(NULLIF(e.resultado ->> 'fecha'::text, ''::text)::date::timestamp with time zone, 'DD/MM'::text), ''::text)) || ' · '::text) || "left"(COALESCE(e.resultado ->> 'trabajo'::text, ''::text), 160)) || '. Crea el enlace de contratación en el Panel (Spotahome) y envíaselo.'::text AS detail
   FROM amj_control_private.auto_eventos e
  WHERE e.tarea = 'sp_avisos'::text AND e.estado = 'hecho'::text AND (e.resultado ->> 'resultado'::text) = 'nueva'::text AND COALESCE((e.resultado ->> 'piloto'::text)::boolean, false) = false AND e.procesado > (now() - '00:55:00'::interval)
UNION ALL
 SELECT 'aviso_auto_revisar:'::text || e.id AS key,
    (((((
        CASE e.tarea
            WHEN 'sp_avisos'::text THEN 'Aviso de Spotahome sin registrar'::text
            ELSE 'Automatización '::text || e.tarea
        END || ' ('::text) || e.estado) || '): '::text) || "left"(COALESCE(e.resultado ->> 'motivo'::text, e.resultado ->> 'error'::text, e.resultado ->> 'revisar'::text, ''::text), 200)) || '. Correo: https://mail.google.com/mail/u/0/#all/'::text) || e.evento_id AS detail
   FROM amj_control_private.auto_eventos e
  WHERE e.tarea = 'sp_avisos'::text AND (e.estado = ANY (ARRAY['revisar'::text, 'error'::text])) AND e.procesado > (now() - '00:55:00'::interval) AND (e.estado = 'revisar'::text OR e.intentos >= 3)
UNION ALL
 SELECT 'auto_gmail_parado'::text AS key,
    ('El lector de Gmail (amj-auto-gmail) no completa una lectura desde '::text || to_char((g.actualizado AT TIME ZONE 'Europe/Madrid'::text), 'DD/MM HH24:MI'::text)) || '. No entran avisos de Spotahome ni facturas automáticas hasta que se arregle.'::text AS detail
   FROM amj_control_private.auto_gmail g
  WHERE g.actualizado < (now() - '00:30:00'::interval) AND (EXISTS ( SELECT
           FROM amj_control_private.auto_tareas t
          WHERE t.modo <> 'pausa'::text))
UNION ALL
 SELECT v_alertas_comunicaciones.key,
    v_alertas_comunicaciones.detail
   FROM amj_control_private.v_alertas_comunicaciones
union all select key,detail from amj_control_private.v_alertas_validacion_sp;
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
  'validacion_automatica',(select amj_control_private.validacion_sp_orden(v.order_id) from amj_control_private.v_expedientes_integrales v where p_ref is not null and v.referencia=p_ref limit 1),
  'eventos',coalesce((select jsonb_agg(jsonb_build_object('accion',e.action,'revision',e.revision,'fecha',e.happened_at,'actor',e.actor_id) order by e.revision,e.happened_at)
    from public.amj_service_events e join amj_service_private.amj_service_orders o on o.id=e.order_id
    where p_ref is not null and o.reference=p_ref and not amj_service_private.es_prueba(o.id)),'[]'::jsonb));
end $function$

;

-- Trabajo permanente de auditoría independiente del proceso de ejecución.
select cron.schedule('amj-validacion-sp','*/5 * * * *','select amj_control_private.registrar_validacion_sp()');

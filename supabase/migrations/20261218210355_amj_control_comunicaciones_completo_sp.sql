-- Acreditación por rol cuando dos roles comparten el mismo destinatario. No reenvía mensajes.
CREATE OR REPLACE FUNCTION public.amj_comunicaciones_pago_aceptado(p_reserva uuid, p_tipo text, p_proveedor text, p_asunto text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r amj_pagos_private.reservas; ev public.amj_service_events; qid uuid; ref bigint; roles_e text[]:=array['cliente']; rr text;
begin
 if p_proveedor !~ '^[0-9a-fA-F-]{36}$' or p_tipo !~ '^[a-z0-9_-]{1,60}$' then raise exception 'CORREO_INVALIDO'; end if;
 select * into r from amj_pagos_private.reservas where id=p_reserva and utm_source='spotahome' and modo='live' and order_id is not null;
 if not found then return false; end if;
 select * into ev from public.amj_service_events where order_id=r.order_id
 and action=case when p_tipo in ('acuse','confirmacion') then 'submit' when p_tipo='factura' then 'finish' when p_tipo='cancelacion_cargo' then 'cancel' else '*' end
 order by revision desc limit 1;
 if ev.id is null then select * into ev from public.amj_service_events where order_id=r.order_id order by revision desc limit 1; end if;
 if ev.id is null then return false; end if;
 if exists(select 1 from amj_control_private.v_rutas_correo_sp x where x.reserva_id=r.id and x.correo_cliente=x.correo_spotahome and x.correo_cliente=lower(btrim(r.email)) and x.habilitado and not x.piloto) then roles_e:=array['cliente','spotahome']; end if;
 insert into amj_control_private.comunicacion_correo(evento_id,reserva_id,rol,roles,tema,destino,asunto,cuerpo,origen,estado,proveedor_id,aceptado_at)
 values(ev.id,r.id,'cliente',roles_e,'pago_'||p_tipo,lower(btrim(r.email)),left(p_asunto,250),'Contenido remitido por amj-pagos','pagos','aceptado',p_proveedor,now())
 on conflict(evento_id,rol,tema) do nothing returning id into qid;
 if qid is null then return exists(select 1 from amj_control_private.comunicacion_correo where proveedor_id=p_proveedor); end if;
 select reference into ref from amj_service_private.amj_service_orders where id=r.order_id;
 foreach rr in array roles_e loop
 insert into amj_control_private.evidencias_comunicacion(clave,evento_id,orden_id,referencia,revision,accion,rol,tipo_destino,tema,canal,fase,referencia_canal,ocurrido_at,fuente,contenido_generado)
 values('correo:'||qid||':aceptada_proveedor:'||p_proveedor||':'||rr,ev.id,ev.order_id,ref,ev.revision,ev.action,rr,'email','pago_'||p_tipo,'email','aceptada_proveedor',p_proveedor,now(),jsonb_build_object('origen','amj-pagos','hora','observación'),left(p_asunto,250))
 on conflict(clave) do nothing;
 end loop;
 return true;
end $function$

;
create or replace view amj_control_private.v_alertas_validacion_sp as
SELECT (('aviso_integridad_sp:AMJ-'::text || o.reference) || ':R'::text) || o.revision AS key,
    ((('AMJ-'::text || o.reference) || ' · cierre con evidencia técnica no acreditada: '::text) || string_agg(c.value ->> 'hito'::text, ', '::text ORDER BY (c.value ->> 'hito'::text))) || '. Revisar Expediente integral; no reabrir ni repetir cobros.'::text AS detail
   FROM amj_control_private.v_rutas_correo_sp r
     JOIN amj_service_private.amj_service_orders o ON o.id = r.order_id
     CROSS JOIN LATERAL jsonb_array_elements(amj_control_private.validacion_sp_orden(o.id) -> 'controles'::text) c(value)
  WHERE r.habilitado AND NOT r.piloto AND NOT amj_service_private.es_prueba(o.id) AND o.status = 'completed'::text AND o.finished_at >= r.desde AND o.finished_at < (now() - '00:15:00'::interval) AND (c.value ->> 'estado'::text) = 'no_acreditado'::text AND ((c.value ->> 'hito'::text) = ANY (ARRAY['asignacion'::text, 'recepcion_y_aceptacion'::text, 'en_camino'::text, 'inicio'::text, 'fotos_almacenadas'::text, 'informe'::text, 'cierre'::text]))
  GROUP BY o.reference, o.revision
union all
select 'aviso_cola_sp:AMJ-'||o.reference||':R'||e.revision as key,
   'AMJ-'||o.reference||' R'||e.revision||' · no consta cola ni acreditación del aviso de '||e.action||' para: '||string_agg(x.rol,', ' order by x.rol)||'. Revisar el enrutamiento; no duplicar envíos.' as detail
 from amj_control_private.v_rutas_correo_sp r join amj_service_private.amj_service_orders o on o.id=r.order_id
 join public.amj_service_events e on e.order_id=o.id and e.happened_at>=r.desde
 cross join lateral (
  select 'cliente'::text as rol where e.action in ('approve','accept','confirm_time','propose_time','on_way','start','finish','cancel','admin_reschedule')
   or (e.action='submit_materials' and exists(select 1 from public.amj_service_outbox b where b.event_id=e.id and b.channel='notification' and b.payload->>'topic'='customer_materials_submitted'))
  union all
  select 'spotahome' where e.action in ('submit','accept','decline','confirm_time','propose_time','on_way','start','finish','cancel','admin_reschedule')
    and not (e.action='submit' and r.correo_spotahome=r.correo_cliente)
 ) x
 where r.habilitado and not r.piloto and not amj_service_private.es_prueba(o.id)
  and e.happened_at<now()-interval '15 minutes'
  and not exists(select 1 from amj_control_private.comunicacion_correo q where q.evento_id=e.id and q.tema=e.action and x.rol=any(q.roles))
  and not exists(select 1 from amj_control_private.evidencias_comunicacion v where v.evento_id=e.id and v.rol=x.rol and v.tema=e.action and v.canal='email' and v.fase in ('entregada_servidor','entrega_servidor_observada','lectura_confirmada'))
 group by o.reference,e.revision,e.action
union all
select 'aviso_ruta_sp:AMJ-'||o.reference,
 'AMJ-'||o.reference||' · reserva real Spotahome sin ruta validada de comunicaciones. Revisar vínculo de solicitud, reserva y canal; no adivinar destinatarios.'
 from amj_pagos_private.reservas p join amj_service_private.amj_service_orders o on o.id=p.order_id
 cross join amj_control_private.comunicacion_config cfg
 where cfg.habilitado and p.modo='live' and p.utm_source='spotahome'
  and p.creado_en>=cfg.desde and p.creado_en<now()-interval '15 minutes'
  and not amj_service_private.es_prueba(o.id)
  and not exists(select 1 from amj_control_private.v_rutas_correo_sp r where r.reserva_id=p.id)
union all
select 'aviso_pago_comunicacion:AMJ-'||o.reference||':'||t.tema,
 'AMJ-'||o.reference||' · no consta acreditación ni cola de '||t.tema||' para el solicitante. Revisar trazabilidad Resend; no duplicar el pago ni la factura.'
 from amj_control_private.v_rutas_correo_sp r join amj_pagos_private.reservas p on p.id=r.reserva_id
 join amj_service_private.amj_service_orders o on o.id=r.order_id
 cross join lateral (
 select 'pago_acuse'::text tema,p.retenida_en momento where p.retenida_en is not null
 union all select 'pago_factura',f.creado_en from amj_pagos_private.facturas f where f.reserva_id=p.id and p.estado='pagada' and f.estado='paid'
 ) t
 where r.habilitado and not r.piloto and not amj_service_private.es_prueba(o.id) and t.momento>=r.desde and t.momento<now()-interval '15 minutes'
 and not exists(select 1 from amj_control_private.comunicacion_correo q where q.reserva_id=p.id and q.tema=t.tema and q.rol='cliente')
 and not exists(select 1 from amj_control_private.evidencias_comunicacion e where e.orden_id=o.id and e.rol='cliente' and e.tema=t.tema and e.canal='email' and e.fase in ('aceptada_proveedor','entregada_servidor','entrega_servidor_observada','lectura_confirmada'))
;

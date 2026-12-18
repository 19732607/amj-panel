-- Plan Director 2027, bloque 6 + 8. Lectura, sin crear nuevos cobros ni órdenes.
create or replace view amj_control_private.v_expedientes_integrales as
select o.id order_id,o.reference referencia,o.customer_kind tipo_cliente,
 case when r.id is not null then coalesce(nullif(r.utm_source,''),'web_directa')
      when v.cliente is not null then coalesce(nullif(v.origen,''),'contrato')
      else coalesce(nullif(v.origen,''),'origen_no_documentado') end canal,
 v.cliente cliente_contractual, v.en_kpi, v.es_prueba excluido_informes,
 case when r.utm_source='spotahome' then r.utm_campaign end expediente_sp,
 o.status estado_operativo,o.revision,o.technician_id tecnico_id,o.created_at creada_at,
 o.preferred_date fecha_solicitada,o.preferred_time hora_solicitada,o.confirmed_time cita_confirmada,
 o.departed_at salida_at,o.started_at llegada_at,o.finished_at cierre_at,
 e.action ultima_accion,e.happened_at ultima_accion_at,coalesce(v.fotos,0) fotos_verificadas,
 nullif(btrim(o.report),'') is not null parte_registrado,coalesce(v.materiales,0) materiales_registrados,
 r.id reserva_id,r.estado estado_reserva,r.modo,r.retenida_en,r.capture_before,
 coalesce(r.tope_cents,0) garantia_inicial_ct,
 coalesce(c.capturado,0) cobrado_bruto_ct,coalesce(c.devuelto,0) devuelto_ct,
 coalesce(c.abiertas,0) garantias_abiertas,coalesce(c.capturado,0)-coalesce(c.devuelto,0) cobrado_neto_ct,
 case when r.total_tiempo_cents is not null then r.total_tiempo_cents+coalesce(r.total_materiales_cents,0) end total_servicio_ct,
 f.numero factura_web,f.estado estado_factura_web,coalesce(f.pdf_url is not null,false) pdf_factura_web,
 coalesce(h.cierres,0) cierres_contractuales,coalesce(h.facturas,0) enlaces_facturas_cierre,
 coalesce(x.facturas,0) facturas_extra_vinculadas,
 coalesce(t.honorarios,0) honorarios_tecnico,coalesce(t.derechos,0) derechos_tecnico,
 coalesce(ti.facturas,0) facturas_tecnico,coalesce(ti.pagadas,0) facturas_tecnico_pagadas,
 case when o.status in ('cancelled','rejected') then 'cierre_cancelado_revisar_si_cobro'
      when o.status='completed' then case when r.id is not null then
        case when r.estado='pagada' and f.estado='paid' and f.pdf_url is not null then 'factura_web_verificada_pendiente_conciliacion_individual'
             when r.estado='pagada' then 'verificar_factura_web'
             else 'esperar_o_revisar_liquidacion_web' end
        when v.cliente is not null then 'seguir_cierre_contractual_segun_calendario'
        else 'revisar_origen_y_destino_economico' end
      when o.status='pending_review' then 'revisar_y_asignar'
      when o.status='pending_assignment' then 'asignar_tecnico'
      when o.status='awaiting_technician' then 'esperar_aceptacion_tecnico'
      when o.status='coordinating' then 'confirmar_cita'
      when o.status='scheduled' then 'ejecutar_cita'
      when o.status='on_way' then 'registrar_llegada'
      when o.status='in_progress' then 'registrar_ejecucion_y_cierre'
      when o.status='materials_pending_approval' then 'decision_materiales'
      else 'continuar_flujo_operativo' end siguiente_accion
from amj_service_private.amj_service_orders o
left join amj_service_private.v_kpi_ordenes v on v.order_id=o.id
left join lateral (select rr.* from amj_pagos_private.reservas rr where rr.order_id=o.id and rr.modo='live' order by rr.creado_en desc limit 1) r on true
left join amj_pagos_private.facturas f on f.reserva_id=r.id
left join lateral (select action,happened_at from public.amj_service_events se where se.order_id=o.id order by se.revision desc,se.happened_at desc limit 1) e on true
left join lateral (select sum(c.importe_cents) filter(where c.estado in ('capturado','pagado')) capturado,
 sum(coalesce(c.devuelto_cents,0)) devuelto,count(*) filter(where c.estado='autorizado') abiertas
 from amj_pagos_private.cobros c where c.reserva_id=r.id) c on true
left join lateral (select count(distinct h.id) cierres,count(distinct cf.extra_id) facturas
 from amj_hilo_private.cierre_lineas l join amj_hilo_private.cierres h on h.id=l.cierre_id and h.anulado_at is null
 left join amj_hilo_private.cierre_facturas cf on cf.cierre_id=h.id where l.order_id=o.id) h on true
left join lateral (select count(*) filter(where x.numero_factura is not null) facturas from amj_service_private.ingresos_extra x where x.anulado_en is null and (x.order_id=o.id or x.orden_ref=o.reference)) x on true
left join lateral (select sum(t.estimated_gross) honorarios,count(*) derechos from amj_service_private.technician_earnings t where t.order_id=o.id) t on true
left join lateral (select count(distinct i.id) facturas,count(distinct i.id) filter(where i.status='paid') pagadas
 from amj_service_private.technician_invoice_orders io join amj_service_private.technician_invoices i on i.id=io.invoice_id
 where io.order_id=o.id and i.kind<>'rectificative' and i.status in ('draft','issued','sent','paid')) ti on true
where not amj_service_private.es_prueba(o.id) and o.status<>'draft';
revoke all on amj_control_private.v_expedientes_integrales from public,anon,authenticated;

create or replace view amj_control_private.v_expedientes_sp as
select 'SP-'||left(e.mensaje,16) expediente,e.recibido_en solicitud_at,e.alta registrada_at,
 c.estado estado_enlace,c.creado_en enlace_at,c.usado_en enlace_usado_at,c.caduca,
 r.id reserva_id,r.estado estado_reserva,r.retenida_en,r.utm_campaign,r.order_id,
 o.reference referencia,o.status estado_operativo,
 case when r.order_id is not null then 'orden_creada'
      when r.retenida_en is not null then 'garantia_sin_orden'
      when r.id is not null then 'reserva_pendiente_garantia'
      when c.estado='emitido' and c.caduca>now() then 'espera_contratacion'
      else 'pendiente_enlace_o_revision' end etapa
from amj_pagos_private.sp_entrada_gmail e
left join lateral(select * from amj_pagos_private.sp_contratacion cc where cc.solicitud=e.mensaje order by (cc.estado='usado') desc,cc.creado_en desc limit 1)c on true
left join amj_pagos_private.reservas r on r.id=c.reserva_id and r.modo='live'
left join amj_service_private.amj_service_orders o on o.id=r.order_id
where not e.piloto or r.id is not null;
revoke all on amj_control_private.v_expedientes_sp from public,anon,authenticated;

-- Consola de Dirección: usa exactamente el control de permisos existente.
create or replace function public.amj_admin_expediente_integral(p_ref bigint default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare u uuid:=amj_service_private.require_admin();
begin
 return jsonb_build_object('ordenes',coalesce((select jsonb_agg(to_jsonb(x) order by x.referencia desc) from
  (select * from amj_control_private.v_expedientes_integrales v
    where case when p_ref is not null then v.referencia=p_ref
     else (v.estado_operativo not in ('completed','cancelled','rejected') or v.creada_at>now()-interval '30 days') end
    order by v.referencia desc limit 500)x),'[]'::jsonb),
  'solicitudes_sp',coalesce((select jsonb_agg(to_jsonb(s) order by s.solicitud_at desc) from amj_control_private.v_expedientes_sp s
   where case when p_ref is not null then s.referencia=p_ref else s.solicitud_at>now()-interval '30 days' end),'[]'::jsonb),
  'eventos',coalesce((select jsonb_agg(jsonb_build_object('accion',e.action,'revision',e.revision,'fecha',e.happened_at) order by e.revision,e.happened_at)
    from public.amj_service_events e join amj_service_private.amj_service_orders o on o.id=e.order_id
    where p_ref is not null and o.reference=p_ref and not amj_service_private.es_prueba(o.id)),'[]'::jsonb));
end $$;
revoke all on function public.amj_admin_expediente_integral(bigint) from public,anon;
grant execute on function public.amj_admin_expediente_integral(bigint) to authenticated;

-- Comprobaciones puras: solo anomalías demostrables y con margen de liquidación.
create or replace function amj_control_private.expediente_pago_incidentes(p_orden text,p_fin timestamptz,p_reserva text,p_actualizada timestamptz,p_cobrado bigint,p_total bigint,p_devuelto bigint,p_garantias bigint,p_factura_ok boolean,p_ahora timestamptz)
returns table(codigo text,detalle text) language sql immutable set search_path to '' as $$
 select 'cierre_sin_liquidar','Orden terminada hace más de 30 minutos, sigue con garantía retenida; revisar liquidación.'
 where p_orden='completed' and p_fin<=p_ahora-interval '30 minutes' and p_reserva='retenida'
 union all
 select 'factura_sin_confirmar','Servicio marcado pagado, sin factura pagada con PDF; revisar facturación.'
 where p_orden='completed' and p_reserva='pagada' and p_actualizada<=p_ahora-interval '30 minutes' and p_cobrado>0 and coalesce(p_devuelto,0)=0 and not coalesce(p_factura_ok,false)
 union all
 select 'importe_no_cuadra','Servicio marcado pagado pero total capturado no coincide con tiempo y materiales; revisar cobros, no repetir.'
 where p_orden='completed' and p_reserva='pagada' and p_actualizada<=p_ahora-interval '30 minutes' and p_total is not null and p_cobrado<>p_total and coalesce(p_devuelto,0)=0
 union all
 select 'garantia_no_cerrada','Servicio marcado pagado con autorización de tarjeta todavía registrada como abierta; revisar garantía en Stripe.'
 where p_orden='completed' and p_reserva='pagada' and p_actualizada<=p_ahora-interval '30 minutes' and p_garantias>0
$$;
revoke all on function amj_control_private.expediente_pago_incidentes(text,timestamptz,text,timestamptz,bigint,bigint,bigint,bigint,boolean,timestamptz) from public,anon,authenticated;

create or replace view amj_control_private.v_alertas_expedientes_web as
select 'pagos_expediente_'||a.codigo||':AMJ-'||v.referencia as key,
 'AMJ-'||v.referencia||': '||a.detalle as detail
from amj_control_private.v_expedientes_integrales v
join amj_pagos_private.reservas r on r.id=v.reserva_id
cross join lateral amj_control_private.expediente_pago_incidentes(v.estado_operativo,v.cierre_at,r.estado,r.actualizado_en,v.cobrado_bruto_ct,v.total_servicio_ct,v.devuelto_ct,v.garantias_abiertas,v.estado_factura_web='paid' and v.pdf_factura_web,now()) a
where r.modo='live' and r.creado_en >= '2026-12-18 00:00:00+01'::timestamptz;
revoke all on amj_control_private.v_alertas_expedientes_web from public,anon,authenticated;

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
UNION ALL SELECT key, detail FROM amj_control_private.v_alertas_expedientes_web;

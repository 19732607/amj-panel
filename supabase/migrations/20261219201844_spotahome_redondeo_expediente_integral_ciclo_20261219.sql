-- Keep the new-SPOT invoice allocation consistent in the integral dossier and payment-cycle reads.
CREATE OR REPLACE VIEW amj_control_private.v_expedientes_integrales AS  SELECT o.id AS order_id,
    o.reference AS referencia,
    o.customer_kind AS tipo_cliente,
        CASE
            WHEN r.id IS NOT NULL THEN COALESCE(NULLIF(r.utm_source, ''::text), 'web_directa'::text)
            WHEN v.cliente IS NOT NULL THEN COALESCE(NULLIF(v.origen, ''::text), 'contrato'::text)
            ELSE COALESCE(NULLIF(v.origen, ''::text), 'origen_no_documentado'::text)
        END AS canal,
    v.cliente AS cliente_contractual,
    v.en_kpi,
    v.es_prueba AS excluido_informes,
        CASE
            WHEN r.utm_source = 'spotahome'::text THEN r.utm_campaign
            ELSE NULL::text
        END AS expediente_sp,
    o.status AS estado_operativo,
    o.revision,
    o.technician_id AS tecnico_id,
    o.created_at AS creada_at,
    o.preferred_date AS fecha_solicitada,
    o.preferred_time AS hora_solicitada,
    o.confirmed_time AS cita_confirmada,
    o.departed_at AS salida_at,
    o.started_at AS llegada_at,
    o.finished_at AS cierre_at,
    e.action AS ultima_accion,
    e.happened_at AS ultima_accion_at,
    COALESCE(v.fotos, 0::bigint) AS fotos_verificadas,
    NULLIF(btrim(o.report), ''::text) IS NOT NULL AS parte_registrado,
    COALESCE(v.materiales, 0::numeric) AS materiales_registrados,
    r.id AS reserva_id,
    r.estado AS estado_reserva,
    r.modo,
    r.retenida_en,
    r.capture_before,
    COALESCE(r.tope_cents, 0) AS garantia_inicial_ct,
    COALESCE(c.capturado, 0::bigint) AS cobrado_bruto_ct,
    COALESCE(c.devuelto, 0::bigint) AS devuelto_ct,
    COALESCE(c.abiertas, 0::bigint) AS garantias_abiertas,
    COALESCE(c.capturado, 0::bigint) - COALESCE(c.devuelto, 0::bigint) AS cobrado_neto_ct,
        CASE
            WHEN r.total_tiempo_cents IS NOT NULL THEN r.total_tiempo_cents + COALESCE(r.total_materiales_cents, 0)
            ELSE NULL::integer
        END AS total_servicio_ct,
    f.numero AS factura_web,
    f.estado AS estado_factura_web,
    COALESCE(f.pdf_url IS NOT NULL, false) AS pdf_factura_web,
    COALESCE(h.cierres, 0::bigint) AS cierres_contractuales,
    COALESCE(h.facturas, 0::bigint) AS enlaces_facturas_cierre,
    COALESCE(x.facturas, 0::bigint) AS facturas_extra_vinculadas,
    COALESCE((amj_service_private.sp_future_labor_accounting(o.id)->>'total_ct')::numeric/100,t.honorarios,0::numeric) AS honorarios_tecnico,
    COALESCE(t.derechos, 0::bigint) AS derechos_tecnico,
    COALESCE(ti.facturas, 0::bigint) AS facturas_tecnico,
    COALESCE(ti.pagadas, 0::bigint) AS facturas_tecnico_pagadas,
        CASE
            WHEN o.status = ANY (ARRAY['cancelled'::text, 'rejected'::text]) THEN 'cierre_cancelado_revisar_si_cobro'::text
            WHEN o.status = 'completed'::text THEN
            CASE
                WHEN r.id IS NOT NULL THEN
                CASE
                    WHEN r.estado = 'pagada'::text AND f.estado = 'paid'::text AND f.pdf_url IS NOT NULL THEN 'factura_web_verificada_pendiente_conciliacion_individual'::text
                    WHEN r.estado = 'pagada'::text THEN 'verificar_factura_web'::text
                    ELSE 'esperar_o_revisar_liquidacion_web'::text
                END
                WHEN v.cliente IS NOT NULL THEN 'seguir_cierre_contractual_segun_calendario'::text
                ELSE 'revisar_origen_y_destino_economico'::text
            END
            WHEN o.status = 'pending_review'::text THEN 'revisar_y_asignar'::text
            WHEN o.status = 'pending_assignment'::text THEN 'asignar_tecnico'::text
            WHEN o.status = 'awaiting_technician'::text THEN 'esperar_aceptacion_tecnico'::text
            WHEN o.status = 'coordinating'::text THEN 'confirmar_cita'::text
            WHEN o.status = 'scheduled'::text THEN 'ejecutar_cita'::text
            WHEN o.status = 'on_way'::text THEN 'registrar_llegada'::text
            WHEN o.status = 'in_progress'::text THEN 'registrar_ejecucion_y_cierre'::text
            WHEN o.status = 'materials_pending_approval'::text THEN 'decision_materiales'::text
            ELSE 'continuar_flujo_operativo'::text
        END AS siguiente_accion
   FROM amj_service_private.amj_service_orders o
     LEFT JOIN amj_service_private.v_kpi_ordenes v ON v.order_id = o.id
     LEFT JOIN LATERAL ( SELECT rr.id,
            rr.modo,
            rr.estado,
            rr.order_id,
            rr.customer_id,
            rr.nombre,
            rr.email,
            rr.telefono,
            rr.ciudad,
            rr.direccion,
            rr.descripcion,
            rr.fecha,
            rr.franja,
            rr.fact_nombre,
            rr.fact_nif,
            rr.fact_direccion,
            rr.fact_cp,
            rr.fact_ciudad,
            rr.utm_source,
            rr.utm_campaign,
            rr.condiciones_version,
            rr.aceptado_en,
            rr.ip,
            rr.minimo_cents,
            rr.stripe_customer,
            rr.stripe_payment_method,
            rr.stripe_session,
            rr.stripe_payment_intent,
            rr.capture_before,
            rr.retenida_en,
            rr.total_tiempo_cents,
            rr.total_materiales_cents,
            rr.minutos_facturables,
            rr.nota,
            rr.creado_en,
            rr.actualizado_en,
            rr.tope_cents,
            rr.tarifa_hora_cents,
            rr.tarifa_cuarto_cents,
            rr.ampliacion_solicitada_en,
            rr.aviso_cliente,
            rr.correos,
            rr.ampliacion_cents,
            rr.techo_minutos,
            rr.aviso_techo_minutos,
            rr.cobertura_fallida_en,
            rr.ampliacion_cliente_cents,
            rr.parar_solicitado_en,
            rr.devuelto_cents,
            rr.devuelto_en,
            rr.cancelacion_cargo_cents,
            rr.cancelacion_tarifa_cents
           FROM amj_pagos_private.reservas rr
          WHERE rr.order_id = o.id AND rr.modo = 'live'::text
          ORDER BY rr.creado_en DESC
         LIMIT 1) r ON true
     LEFT JOIN amj_pagos_private.facturas f ON f.reserva_id = r.id
     LEFT JOIN LATERAL ( SELECT se.action,
            se.happened_at
           FROM amj_service_events se
          WHERE se.order_id = o.id
          ORDER BY se.revision DESC, se.happened_at DESC
         LIMIT 1) e ON true
     LEFT JOIN LATERAL ( SELECT sum(c_1.importe_cents) FILTER (WHERE c_1.estado = ANY (ARRAY['capturado'::text, 'pagado'::text])) AS capturado,
            sum(COALESCE(c_1.devuelto_cents, 0)) AS devuelto,
            count(*) FILTER (WHERE c_1.estado = 'autorizado'::text) AS abiertas
           FROM amj_pagos_private.cobros c_1
          WHERE c_1.reserva_id = r.id) c ON true
     LEFT JOIN LATERAL ( SELECT count(DISTINCT h_1.id) AS cierres,
            count(DISTINCT cf.extra_id) AS facturas
           FROM amj_hilo_private.cierre_lineas l
             JOIN amj_hilo_private.cierres h_1 ON h_1.id = l.cierre_id AND h_1.anulado_at IS NULL
             LEFT JOIN amj_hilo_private.cierre_facturas cf ON cf.cierre_id = h_1.id
          WHERE l.order_id = o.id) h ON true
     LEFT JOIN LATERAL ( SELECT count(*) FILTER (WHERE x_1.numero_factura IS NOT NULL) AS facturas
           FROM amj_service_private.ingresos_extra x_1
          WHERE x_1.anulado_en IS NULL AND (x_1.order_id = o.id OR x_1.orden_ref = o.reference)) x ON true
     LEFT JOIN LATERAL ( SELECT sum(t_1.estimated_gross) AS honorarios,
            count(*) AS derechos
           FROM amj_service_private.technician_earnings t_1
          WHERE t_1.order_id = o.id) t ON true
     LEFT JOIN LATERAL ( SELECT count(DISTINCT i.id) AS facturas,
            count(DISTINCT i.id) FILTER (WHERE i.status = 'paid'::text) AS pagadas
           FROM amj_service_private.technician_invoice_orders io
             JOIN amj_service_private.technician_invoices i ON i.id = io.invoice_id
          WHERE io.order_id = o.id AND i.kind <> 'rectificative'::text AND (i.status = ANY (ARRAY['draft'::text, 'issued'::text, 'sent'::text, 'paid'::text]))) ti ON true
  WHERE NOT amj_service_private.es_prueba(o.id) AND o.status <> 'draft'::text;
CREATE OR REPLACE FUNCTION amj_service_private.order_paid_gross(p_order uuid, p_component text)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select case when amj_service_private.sin_coste_tecnico(p_order) then 0
    when p_component='labor' and (sp.accounting->>'paid_ct') is not null then (sp.accounting->>'paid_ct')::numeric/100
    else greatest(
    coalesce((select sum(p.amount)
                from amj_service_private.technician_settlement_payments p
                join amj_service_private.amj_service_orders o on o.id = p.order_id
               where p.order_id = p_order and p.component = p_component
                 and coalesce(p.work_generation, o.work_generation) = o.work_generation), 0),
    coalesce((select case when p_component = 'materials' then s.materials_gross else s.labor_gross end
                from amj_service_private.amj_service_orders o2
                cross join lateral amj_service_private.invoice_order_settlement(o2.id, o2.technician_id) s
               where o2.id = p_order and s.invoice_status = 'paid' limit 1), 0)) end
    from (select case when p_component='labor' then amj_service_private.sp_future_labor_accounting(p_order) end accounting) sp
$function$;

CREATE OR REPLACE FUNCTION amj_hilo_private.orden_generado(p_order uuid)
RETURNS numeric LANGUAGE sql STABLE SET search_path TO '' AS $$
 WITH s AS (SELECT amj_service_private.sp_future_labor_accounting(p_order) accounting),
 lines AS (
 SELECT x->>'kind' kind,case when coalesce((x->>'vat_included')::boolean,false)
    then (x->>'gross_cents')::numeric else (x->>'base_cents')::numeric
    * (1+coalesce((select f.vat_percent from amj_service_private.technician_fiscal f
    join amj_service_private.amj_service_orders o on o.id=p_order and o.technician_id=f.technician_id),21)/100.0)
    end cents
 FROM jsonb_array_elements(amj_service_private.invoice_order_lines_gross(p_order)) x
 )
 SELECT CASE WHEN s.accounting->>'total_ct' IS NOT NULL
 THEN (s.accounting->>'total_ct')::numeric/100+round(coalesce((select sum(cents) from lines where kind='materials'),0)/100,2)
 ELSE round(coalesce((select sum(cents) from lines),0)/100,2) END FROM s
$$;

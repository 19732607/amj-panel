
-- New SPOT orders only. Each monetary quantity is an integer number of cents.
CREATE OR REPLACE FUNCTION amj_service_private.sp_future_labor_cents(
 p_base bigint,p_accrued bigint,p_invoice bigint,p_prior bigint,p_ledger bigint,p_invoice_paid boolean)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
 WITH x AS (
  SELECT p_base base_ct,
    CASE WHEN p_invoice IS NOT NULL THEN p_invoice+coalesce(p_prior,0) ELSE p_accrued END total_ct,
    coalesce(p_ledger,0) ledger_ct
 ), y AS (
  SELECT *,CASE WHEN p_invoice IS NOT NULL AND p_invoice_paid IS TRUE
    THEN greatest(ledger_ct,total_ct) ELSE ledger_ct END paid_ct FROM x
 )
 SELECT jsonb_build_object('base_ct',base_ct,'total_ct',total_ct,'paid_ct',paid_ct,
   'pending_ct',CASE WHEN total_ct IS NOT NULL THEN greatest(total_ct-paid_ct,0) END) FROM y
$$;

CREATE OR REPLACE FUNCTION amj_service_private.sp_future_labor_accounting(p_order uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO '' AS $$
DECLARE o amj_service_private.amj_service_orders; v amj_service_private.technician_rate_versions;
 lines jsonb; i amj_service_private.technician_invoices; b bigint; gross bigint;
 invoice_ct bigint; prior_ct bigint:=0; ledger_ct bigint:=0; partial_invoice boolean:=false;
 invoice_base bigint; paid boolean:=false;
BEGIN
 IF NOT amj_service_private.sp_future_technician_order(p_order)
    OR NOT amj_service_private.sp_technician_order_verified(p_order)
    OR amj_service_private.sin_coste_tecnico(p_order) THEN RETURN NULL; END IF;
 SELECT * INTO o FROM amj_service_private.amj_service_orders WHERE id=p_order;
 IF NOT FOUND OR o.status<>'completed' THEN RETURN NULL; END IF;
 SELECT r.* INTO v FROM amj_service_private.technician_earnings e
 JOIN amj_service_private.technician_assignment_rates a ON a.assignment_event_id=e.assignment_event_id
 JOIN amj_service_private.technician_rate_versions r ON r.id=a.rate_version_id
 WHERE e.order_id=o.id AND e.technician_id=o.technician_id AND r.client_scope='SPOTAHOME'
 ORDER BY e.created_at DESC LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 -- Source for the full accrued taxable base: the original lines before subtracting any advances.
 SELECT coalesce(jsonb_agg(x ORDER BY ord),'[]'::jsonb) INTO lines
 FROM jsonb_array_elements(amj_service_private.invoice_order_lines_gross(o.id)) WITH ORDINALITY t(x,ord)
 WHERE x->>'kind'<>'materials';
 SELECT sum(a.base_cents)::bigint,sum(a.gross_cents)::bigint INTO b,gross
 FROM amj_service_private.invoice_allocated_lines(lines,v.vat_percent,0) a;
 SELECT coalesce(round(sum(s.amount)*100),0)::bigint INTO ledger_ct
 FROM amj_service_private.technician_settlement_payments s WHERE s.order_id=o.id AND s.technician_id=o.technician_id
 AND s.work_generation=o.work_generation AND s.component='labor';
 -- Allocate VAT across the ENTIRE issued invoice, then pick the lines belonging to this order.
 SELECT ti.* INTO i FROM amj_service_private.invoice_order_settlement(o.id,o.technician_id) s
 JOIN amj_service_private.technician_invoices ti ON ti.id=s.invoice_id
 ORDER BY ti.created_at DESC,ti.id LIMIT 1;
 IF FOUND THEN
  SELECT sum(a.gross_cents)::bigint,sum(a.base_cents)::bigint,
    coalesce(bool_or(coalesce((a.line->>'partially_paid')::boolean,false)),false)
    INTO invoice_ct,invoice_base,partial_invoice
  FROM amj_service_private.invoice_allocated_lines(i.lines,i.vat_percent,i.irpf_percent) a
  WHERE a.line->>'order_id'=o.id::text AND a.line->>'kind'<>'materials';
  IF invoice_ct IS NOT NULL THEN
   IF partial_invoice THEN
    -- A partial invoice explicitly excludes advances already recorded when the draft was made.
    SELECT coalesce(round(sum(s.amount)*100),0)::bigint INTO prior_ct
    FROM amj_service_private.technician_settlement_payments s
    WHERE s.order_id=o.id AND s.technician_id=o.technician_id AND s.work_generation=o.work_generation
      AND s.component='labor' AND s.recorded_at<=i.created_at;
   ELSE
    -- Full invoice: its base is authoritative and no separate advance is added.
    b:=invoice_base;
   END IF;
   paid:=i.status='paid';
  END IF;
 END IF;
 RETURN amj_service_private.sp_future_labor_cents(b,gross,invoice_ct,prior_ct,ledger_ct,paid);
END
$$;
REVOKE ALL ON FUNCTION amj_service_private.sp_future_labor_cents(bigint,bigint,bigint,bigint,bigint,boolean) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION amj_service_private.sp_future_labor_accounting(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION amj_service_private.sp_technician_compensation(p_order uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT jsonb_build_object('origin','SPOTAHOME','client_scope',v.client_scope,'rate_version_id',v.id,
  'hourly_net',v.hourly_net,'hourly_gross',a.hourly_gross,'vat_percent',v.vat_percent,
  'minimum_minutes',a.minimum_minutes,'increment_minutes',a.increment_minutes,
  'diagnostic_net',case when v.client_scope='SPOTAHOME' then v.hourly_net end,
  'billable_minutes',e.billable_minutes,
  'labor_gross',case when amj_service_private.sin_coste_tecnico(o.id) then 0 else coalesce((sp.accounting->>'total_ct')::numeric/100,e.estimated_gross) end,
  'labor_net',case when amj_service_private.sin_coste_tecnico(o.id) then 0 when e.billable_minutes is not null then coalesce((sp.accounting->>'base_ct')::numeric/100,round(v.hourly_net*e.billable_minutes/60,2)) end,
  'no_external_technician_cost',amj_service_private.sin_coste_tecnico(o.id))
 FROM amj_service_private.amj_service_orders o
 CROSS JOIN LATERAL (SELECT amj_service_private.sp_future_labor_accounting(o.id) accounting) sp
 LEFT JOIN LATERAL (SELECT ar.* FROM amj_service_private.technician_assignment_rates ar WHERE ar.order_id=o.id AND ar.technician_id=o.technician_id ORDER BY ar.assignment_revision DESC LIMIT 1) a ON true
 LEFT JOIN amj_service_private.technician_rate_versions v ON v.id=a.rate_version_id
 LEFT JOIN amj_service_private.technician_earnings e ON e.order_id=o.id AND e.assignment_event_id=a.assignment_event_id AND e.technician_id=o.technician_id
 WHERE o.id=p_order AND amj_service_private.sp_technician_order_verified(o.id)
 $function$;

CREATE OR REPLACE FUNCTION public.amj_admin_payouts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid := auth.uid();
begin
  if u is null or exists(select 1 from public.amj_account_blocks where user_id = u)
     or not exists(select 1 from public.amj_account_admins where user_id = u and active) then raise exception 'ACCESS_DENIED'; end if;
  return coalesce((
    select jsonb_agg(x order by (x->>'finished_at') desc) from (
      select jsonb_build_object(
        'reference', o.reference, 'finished_at', o.finished_at,
        'service', case when amj_service_private.sp_technician_order_verified(o.id) then 'Spotahome · '||o.service else o.service end,
        'spotahome_compensation', amj_service_private.sp_technician_compensation(o.id),
        'technician_id', o.technician_id,
        'technician', (select a.display_name from public.amj_accounts a where a.user_id = o.technician_id and a.account_type = 'technician'),
        'billable_minutes', e.billable_minutes, 'hourly_gross', e.hourly_gross,
        'labor_total', coalesce((sp.accounting->>'total_ct')::numeric/100,e.estimated_gross,inv.labor_gross),
        'adjusted', exists(select 1 from amj_service_private.technician_hour_adjustments h where h.order_id = o.id and h.superseded_at is null),
        'external_invoice', ext.external_invoice,
        'materials_total', case when ext.external_invoice then entitlement.amount when inv.invoice_id is not null then inv.materials_gross when (ms->>'needs_amj')::boolean is false then entitlement.amount end,
        'materials_reason', ms->>'reason', 'materials_needs_amj', (ms->>'needs_amj')::boolean,
        'labor_paid', coalesce((sp.accounting->>'paid_ct')::numeric/100,greatest(coalesce(p.labor_paid,0),case when inv.invoice_status='paid' then inv.labor_gross else 0 end)),
        'materials_paid', greatest(coalesce(p.materials_paid,0),case when inv.invoice_status='paid' then inv.materials_gross else 0 end),
        'pending_gross', case when ext.external_invoice then 0 else
          coalesce((sp.accounting->>'pending_ct')::numeric/100,greatest(coalesce(e.estimated_gross,inv.labor_gross,0) -
            greatest(coalesce(p.labor_paid,0),case when inv.invoice_status='paid' then inv.labor_gross else 0 end),0)) +
          greatest(coalesce(case when inv.invoice_id is not null then inv.materials_gross
            when (ms->>'needs_amj')::boolean is false then entitlement.amount end,0) -
            greatest(coalesce(p.materials_paid,0),case when inv.invoice_status='paid' then inv.materials_gross else 0 end),0)
          end,
        'withholding_settled', case when inv.invoice_status='paid' then inv.labor_withheld+inv.materials_withheld else 0 end,
        'cycle_start', cy.ciclo_inicio, 'cycle_due', cy.vence, 'tech_left_at', amj_service_private.tecnico_baja(o.technician_id), 'last_paid_at', greatest(p.last_paid_at,inv.paid_at), 'payment_refs', p.refs,
        'invoiced', ext.external_invoice or exists(select 1 from amj_service_private.technician_invoice_orders io join amj_service_private.technician_invoices i on i.id = io.invoice_id
                           where io.order_id = o.id and io.work_generation = o.work_generation and i.status not in ('void','rejected'))) || CASE WHEN sp.accounting IS NOT NULL THEN jsonb_build_object('labor_base_ct',(sp.accounting->>'base_ct')::bigint,'labor_accounting',sp.accounting) ELSE '{}'::jsonb END x
      from amj_service_private.amj_service_orders o
      cross join lateral (select amj_service_private.sp_future_labor_accounting(o.id) accounting) sp
      left join amj_service_private.technician_earnings e on e.order_id = o.id and e.technician_id = o.technician_id
      LEFT JOIN amj_service_private.technician_material_entitlements entitlement ON entitlement.order_id=o.id AND entitlement.technician_id=o.technician_id
      cross join lateral (select amj_service_private.has_external_invoice(o.id,o.technician_id,o.work_generation) external_invoice) ext
      left join lateral amj_service_private.invoice_order_settlement(o.id,o.technician_id) inv on true
      left join amj_service_private.ciclos_pago_tecnicos() cy on cy.order_id = o.id
      cross join lateral (select amj_service_private.order_materials_state(o.id) ms) m
      left join lateral (
        select sum(amount) filter (where component = 'labor') labor_paid,
               sum(amount) filter (where component = 'materials') materials_paid,
               max(paid_at) last_paid_at,
               string_agg(distinct nullif(btrim(reference), ''), ', ') refs
          from amj_service_private.technician_settlement_payments
         where order_id = o.id and technician_id = o.technician_id and work_generation = o.work_generation) p on true
      where o.status = 'completed' and not amj_service_private.sin_coste_tecnico(o.id)
    ) s), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.amj_admin_control_pagos_tecnicos()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare documentos jsonb; banco jsonb;
begin
 perform amj_service_private.ingresos_exigir_admin();
 select t.facturas into documentos from (with fact as (
 select i.*, (i.paid_at at time zone 'Europe/Madrid')::date dia,
 exists(select 1 from amj_service_private.technician_invoice_orders io where io.invoice_id=i.id and amj_service_private.sp_future_technician_order(io.order_id)) future_spot
 from amj_service_private.technician_invoices i
 where i.status='paid' and i.kind='maintenance' and not i.prueba
), detalle as (
 select f.id, a.line->>'order_id' oid, case when f.future_spot and a.line->>'kind'<>'materials' then 'labor' else a.line->>'kind' end tipo,
 sum(case when f.future_spot then a.gross_cents else coalesce((a.line->>'gross_cents')::bigint,round((a.line->>'base_cents')::numeric*(100+f.vat_percent)/100)) end) importe,
 count(*) n
 from fact f cross join lateral amj_service_private.invoice_allocated_lines(f.lines,f.vat_percent,f.irpf_percent) a group by 1,2,3
), ordenes as (
 select f.id, io.order_id, v.referencia,
 (v.estado='completed' and not amj_service_private.es_prueba(io.order_id) and v.tecnico_id=f.technician_id) valida,
 amj_service_private.es_prueba(io.order_id) es_prueba, amj_service_private.fuera_de_cliente(io.order_id) fuera, f.paid_ref, io.work_generation, f.technician_id, f.paid_at
 from fact f join amj_service_private.technician_invoice_orders io on io.invoice_id=f.id
 left join amj_service_private.v_kpi_ordenes v on v.order_id=io.order_id
), control as (
 select coalesce(o.id,d.id) id, o.referencia, o.order_id, o.es_prueba, o.fuera, d.n, d.importe, p.abonado,
 (o.valida and p.n=1 and d.importe=p.abonado) ok
 from detalle d full join ordenes o on o.id=d.id and o.order_id::text=d.oid
 left join lateral (
 select count(*) n,sum(round(s.amount*100)) abonado
 from amj_service_private.technician_settlement_payments s
 where s.order_id=o.order_id and s.work_generation=o.work_generation
 and s.technician_id=o.technician_id and s.component::text=d.tipo and (s.paid_at=o.paid_at or (nullif(trim(o.paid_ref),'') is not null and s.reference=o.paid_ref and (s.paid_at at time zone 'Europe/Madrid')::date=(o.paid_at at time zone 'Europe/Madrid')::date))
 ) p on true
), resumen as (
 select f.full_number numero,f.dia,f.total_cents total,
 coalesce(sum(c.n),0) lineas, sum(c.abonado) registrado,
 coalesce(bool_and(c.ok is true) and sum(c.importe)=f.total_cents and sum(c.abonado)=f.total_cents
 and f.irpf_percent=0 and sum(c.n)=jsonb_array_length(f.lines),false) cuadra,
 coalesce(jsonb_agg(distinct jsonb_build_object('id',c.order_id,'ref',c.referencia,'prueba',c.es_prueba,'fuera',c.fuera)) filter(where c.order_id is not null),'[]') ordenes,
 exists(select 1 from amj_service_private.tesoreria_extractos e where f.dia between e.desde and e.hasta) cubierto
 from fact f left join control c on c.id=f.id group by f.id,f.full_number,f.dia,f.total_cents,f.irpf_percent,f.lines
)
select coalesce(jsonb_agg(to_jsonb(r) order by dia desc),'[]'::jsonb) as facturas from resumen r) t;
 if to_regclass('amj_service_private.tesoreria_salidas_conciliadas') is not null then
   execute $sql$select coalesce(jsonb_agg(jsonb_build_object('numero',s.factura,'dia',s.fecha_operacion,'importe',s.importe_ct,'extra',s.extra_ct)),'[]'::jsonb) as cargos from amj_service_private.tesoreria_salidas_conciliadas s where exists (select 1 from amj_service_private.technician_invoices i where not i.prueba and i.status='paid' and i.kind='maintenance' and i.full_number=s.factura)$sql$ into banco;
 end if;
 select coalesce(banco,'[]'::jsonb)||coalesce(jsonb_agg(jsonb_build_object('numero',i.full_number,'dia',b.fecha,'importe',-b.centimos,'extra',0,'verificado',true)),'[]'::jsonb) into banco
 from amj_service_private.finance_apuntes_banco b join amj_service_private.technician_invoices i on i.id=b.factura_id
 where i.status='paid' and not i.prueba and b.centimos=-i.total_cents and b.documento=i.full_number;
 return jsonb_build_object('facturas',documentos,'cargos',banco);
end;
$function$;

CREATE OR REPLACE FUNCTION amj_service_private.my_compensation(p_month date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE u uuid:=auth.uid(); start_at timestamptz; end_at timestamptz; result jsonb; active_materials jsonb;
BEGIN
 IF u IS NULL OR EXISTS(SELECT 1 FROM public.amj_account_blocks WHERE user_id=u)
 OR NOT EXISTS(SELECT 1 FROM public.amj_accounts WHERE user_id=u AND account_type='technician' AND status='approved')
 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='ACCESS_DENIED'; END IF;
 IF p_month IS NULL OR NOT isfinite(p_month) OR extract(day FROM p_month)<>1 OR p_month<date '2000-01-01' OR p_month>date '2100-12-01' THEN RAISE EXCEPTION 'INVALID_MONTH'; END IF;
 start_at:=p_month::timestamp AT TIME ZONE 'Europe/Madrid';end_at:=(p_month+interval '1 month')::timestamp AT TIME ZONE 'Europe/Madrid';
 WITH details AS (
 SELECT o.id,o.reference,o.finished_at,e.hourly_gross,e.billable_minutes,
 amj_service_private.sp_technician_compensation(o.id) AS spotahome_compensation,coalesce((sp.accounting->>'total_ct')::numeric/100,inv.labor_gross,e.estimated_gross) AS estimated_gross,case when ext.external_invoice then m.amount when inv.invoice_id is not null then inv.materials_gross when (amj_service_private.order_materials_state(o.id)->>'needs_amj')::boolean is false then m.amount end AS materials_gross,m.items, ext.external_invoice,
 coalesce((sp.accounting->>'paid_ct')::numeric/100,greatest(coalesce(p.labor_paid,0),case when inv.invoice_status='paid' then inv.labor_gross else 0 end)) AS labor_paid,greatest(coalesce(p.materials_paid,0),case when inv.invoice_status='paid' then inv.materials_gross else 0 end) AS materials_paid,coalesce(p.payments,'[]'::jsonb) AS payments,inv.invoice_id,inv.invoice_number,inv.invoice_status,case when inv.invoice_status='paid' then inv.labor_withheld+inv.materials_withheld else 0 end AS withholding_settled
 FROM amj_service_private.amj_service_orders o
 CROSS JOIN LATERAL (SELECT amj_service_private.sp_future_labor_accounting(o.id) accounting) sp
 CROSS JOIN LATERAL (SELECT amj_service_private.has_external_invoice(o.id,o.technician_id,o.work_generation) external_invoice) ext
 LEFT JOIN amj_service_private.technician_earnings e ON e.order_id=o.id AND e.technician_id=u
 LEFT JOIN amj_service_private.technician_material_entitlements m ON m.order_id=o.id AND m.technician_id=u
 LEFT JOIN LATERAL amj_service_private.invoice_order_settlement(o.id,u) inv ON true
 LEFT JOIN LATERAL(SELECT sum(amount) FILTER(WHERE component='labor') labor_paid,sum(amount) FILTER(WHERE component='materials') materials_paid,
 jsonb_agg(jsonb_build_object('id',id,'component',component,'amount',amount,'paid_at',paid_at,'reference',reference) ORDER BY paid_at,id) payments
 FROM amj_service_private.technician_settlement_payments WHERE order_id=o.id AND work_generation=o.work_generation AND technician_id=u) p ON true
 WHERE o.technician_id=u AND not amj_service_private.es_prueba(o.id) AND o.status='completed' AND o.finished_at>=start_at AND o.finished_at<end_at)
 SELECT jsonb_build_object('month',p_month,'currency','EUR','is_trial',true,
 'estimated_gross',coalesce(sum(estimated_gross),0),'materials_gross',coalesce(sum(materials_gross),0),
 'total_gross',coalesce(sum(estimated_gross),0)+coalesce(sum(materials_gross),0),
 'labor_paid',coalesce(sum(labor_paid),0),'materials_paid',coalesce(sum(materials_paid),0),
 'pending_gross',coalesce(sum(estimated_gross-labor_paid) filter (where not external_invoice),0)+coalesce(sum(materials_gross-materials_paid) filter (where not external_invoice),0),
 'priced_count',count(estimated_gross),'unpriced_count',count(*) FILTER(WHERE estimated_gross IS NULL),
 'unknown_materials_count',count(*) FILTER(WHERE materials_gross IS NULL),
 'orders',coalesce(jsonb_agg(to_jsonb(details) ORDER BY finished_at DESC,id),'[]'::jsonb)) INTO result FROM details;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'reference',reference,'materials_gross',amount,'estimate',true,'declared_with_21',declared) ORDER BY reference DESC),'[]'::jsonb) INTO active_materials
 FROM(SELECT o.id,o.reference,sum(m.subtotal) amount,sum(m.total) declared FROM amj_service_private.amj_service_orders o
 JOIN amj_service_private.amj_order_materials m ON m.order_id=o.id
 WHERE o.technician_id=u AND not amj_service_private.es_prueba(o.id) AND o.status='materials_approved' GROUP BY o.id,o.reference) a;
 RETURN result||jsonb_build_object('active_materials',active_materials);
END;
$function$;

CREATE OR REPLACE FUNCTION amj_service_private.record_technician_payment(p_id uuid, p_order uuid, p_component text, p_amount numeric, p_paid_at timestamp with time zone, p_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE o amj_service_private.amj_service_orders; previous amj_service_private.technician_settlement_payments; cap numeric; paid numeric;
BEGIN
 IF auth.uid() IS NULL OR EXISTS(SELECT 1 FROM public.amj_account_blocks WHERE user_id=auth.uid())
 OR NOT EXISTS(SELECT 1 FROM public.amj_account_admins WHERE user_id=auth.uid() AND active)
 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='ACCESS_DENIED'; END IF;
 IF p_id IS NULL OR p_component IS NULL OR p_component NOT IN ('labor','materials') OR p_amount IS NULL
 OR p_amount<=0 OR p_amount>=100000000000000 OR p_amount<>round(p_amount,2)
 OR p_paid_at IS NULL OR NOT isfinite(p_paid_at) OR p_paid_at>clock_timestamp()
 OR p_reference IS NULL OR amj_service_private.bank_reference_key(p_reference)='' OR length(btrim(p_reference)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'INVALID_PAYMENT_RECORD'; END IF;
 SELECT * INTO o FROM amj_service_private.amj_service_orders WHERE id=p_order FOR UPDATE;
 IF NOT FOUND OR o.status<>'completed' OR p_paid_at<o.finished_at THEN RAISE EXCEPTION 'INVALID_PAYMENT_ORDER'; END IF;
 SELECT * INTO previous FROM amj_service_private.technician_settlement_payments WHERE id=p_id;
 IF FOUND THEN
  IF previous.order_id<>p_order OR previous.technician_id IS DISTINCT FROM o.technician_id
  OR previous.work_generation IS DISTINCT FROM o.work_generation OR previous.component<>p_component OR previous.amount<>p_amount
  OR previous.paid_at<>p_paid_at OR amj_service_private.bank_reference_key(previous.reference)<>amj_service_private.bank_reference_key(p_reference) OR previous.recorded_by<>auth.uid()
  THEN RAISE EXCEPTION 'PAYMENT_RECORD_CONFLICT'; END IF;
  RETURN to_jsonb(previous)||jsonb_build_object('duplicate',true,'existing_payment_id',previous.id);
 END IF;
 SELECT * INTO previous FROM amj_service_private.technician_settlement_payments
 WHERE order_id=o.id AND technician_id=o.technician_id AND work_generation=o.work_generation
 AND component=p_component AND amj_service_private.bank_reference_key(reference)=amj_service_private.bank_reference_key(p_reference);
 IF FOUND THEN
  IF previous.amount<>p_amount THEN RAISE EXCEPTION 'PAYMENT_RECORD_CONFLICT'; END IF;
  RETURN to_jsonb(previous)||jsonb_build_object('duplicate',true,'existing_payment_id',previous.id);
 END IF;
 IF amj_service_private.has_external_invoice(o.id,o.technician_id,o.work_generation) THEN
  RAISE EXCEPTION 'ORDER_EXTERNALLY_INVOICED';
 END IF;
 IF EXISTS (
  SELECT 1 FROM amj_service_private.technician_invoice_orders io
  JOIN amj_service_private.technician_invoices i ON i.id=io.invoice_id
  JOIN amj_service_private.technician_invoice_holds h ON h.invoice_id=i.id AND h.released_at IS NULL
  WHERE io.order_id=o.id AND io.work_generation=o.work_generation AND i.technician_id=o.technician_id
    AND i.status IN ('issued','sent') AND i.kind<>'rectificative'
 ) THEN RAISE EXCEPTION 'INVOICE_ON_HOLD'; END IF;
 IF EXISTS(SELECT 1 FROM amj_service_private.invoice_order_settlement(o.id,o.technician_id) WHERE invoice_status='paid') THEN RAISE EXCEPTION 'ORDER_ALREADY_SETTLED_BY_INVOICE'; END IF;
 IF p_component='labor' THEN
 SELECT coalesce((amj_service_private.sp_future_labor_accounting(o.id)->>'total_ct')::numeric/100,estimated_gross) INTO cap FROM amj_service_private.technician_earnings WHERE order_id=o.id AND technician_id=o.technician_id;
 ELSE
  IF coalesce((amj_service_private.order_materials_state(o.id)->>'needs_amj')::boolean,true) THEN RAISE EXCEPTION 'MATERIALS_PENDING_REVIEW'; END IF;
  SELECT amount INTO cap FROM amj_service_private.technician_material_entitlements WHERE order_id=o.id AND technician_id=o.technician_id;
 END IF;
 SELECT coalesce(sum(amount),0) INTO paid FROM amj_service_private.technician_settlement_payments WHERE order_id=o.id AND work_generation=o.work_generation AND technician_id=o.technician_id AND component=p_component;
 IF cap IS NULL OR paid+p_amount>cap THEN RAISE EXCEPTION 'PAYMENT_EXCEEDS_RECORDED_AMOUNT'; END IF;
 INSERT INTO amj_service_private.technician_settlement_payments(id,order_id,technician_id,component,amount,paid_at,reference,recorded_by,recorded_at,work_generation) VALUES(p_id,o.id,o.technician_id,p_component,p_amount,p_paid_at,btrim(p_reference),auth.uid(),clock_timestamp(),o.work_generation) RETURNING * INTO previous;
 RETURN to_jsonb(previous)||jsonb_build_object('duplicate',false);
END;
$function$;

-- Executable read-only contract tests using the active production tariff and the production invoice allocator.
DO $$
DECLARE v amj_service_private.technician_rate_versions; base bigint; gross bigint; a record; total bigint:=0; x jsonb; hist uuid;
BEGIN
 SELECT * INTO STRICT v FROM amj_service_private.technician_rate_versions WHERE client_scope='SPOTAHOME' AND technician_id IS NULL ORDER BY id DESC LIMIT 1;
 base:=round(v.hourly_net*90/60*100); gross:=round(base*(1+v.vat_percent/100));
 IF base<>3750 OR gross<>4538 THEN RAISE EXCEPTION 'SPOT_RATE_TEST_FAILED'; END IF;
 FOR a IN SELECT * FROM amj_service_private.invoice_allocated_lines(
  jsonb_build_array(jsonb_build_object('base_cents',base,'kind','labor'),jsonb_build_object('base_cents',base,'kind','labor')),v.vat_percent,0)
 LOOP
  x:=amj_service_private.sp_future_labor_cents(base,gross,a.gross_cents::bigint,0,0,true);
  IF (x->>'pending_ct')::bigint<>0 OR (x->>'total_ct')::bigint<>a.gross_cents OR (x->>'base_ct')::bigint<>base
    THEN RAISE EXCEPTION 'SPOT_GROUPED_INVOICE_TEST_FAILED'; END IF;
  total:=total+(x->>'total_ct')::bigint;
 END LOOP;
 IF total<>9075 THEN RAISE EXCEPTION 'SPOT_GROUPED_INVOICE_SUM_FAILED'; END IF;
 x:=amj_service_private.sp_future_labor_cents(base,gross,2537,2000,2000,false);
 IF (x->>'pending_ct')::bigint<>2537 OR (x->>'total_ct')::bigint<>4537 THEN RAISE EXCEPTION 'SPOT_PARTIAL_INVOICE_TEST_FAILED'; END IF;
 x:=amj_service_private.sp_future_labor_cents(base,gross,2537,2000,2000,true);
 IF (x->>'pending_ct')::bigint<>0 OR (x->>'paid_ct')::bigint<>4537 THEN RAISE EXCEPTION 'SPOT_PARTIAL_SETTLEMENT_TEST_FAILED'; END IF;
 SELECT id INTO STRICT hist FROM amj_service_private.amj_service_orders WHERE reference=628;
 IF amj_service_private.sp_future_labor_accounting(hist) IS NOT NULL THEN RAISE EXCEPTION 'HISTORICAL_ORDER_OUT_OF_SCOPE'; END IF;
END $$;

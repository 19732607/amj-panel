alter table amj_facturacion.partidas_externas add column materiales_incluidos boolean not null default false;
CREATE OR REPLACE FUNCTION amj_service_private.amj_informe_materiales(p_order uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select case when t.n > 0 then jsonb_build_object('total', t.total, 'base', t.base, 'iva', t.iva, 'fuente', 'ticket')
              when a.amount is not null then jsonb_build_object('total', a.amount, 'fuente', 'autorizado')
              when coalesce(q.quote, 0) = 0 then jsonb_build_object('total', 0, 'fuente', 'sin_materiales')
              else jsonb_build_object('total', null, 'fuente', 'pendiente') end
         || jsonb_build_object('base_cobro', case when incluido.si then 0::numeric else amj_service_private.order_material_customer_base(p_order) end,'incluido_en_factura',incluido.si)
    from (select count(*) n, sum(accepted_total) total,
                 case when bool_and(accepted_total = total and base is not null and vat is not null) then sum(base) end base,
                 case when bool_and(accepted_total = total and base is not null and vat is not null) then sum(vat) end iva
            from amj_service_private.material_receipts where order_id = p_order and status in ('validated', 'approved')) t,
         (select (select amount from amj_service_private.material_authorizations where order_id = p_order) amount) a,
         (select sum(total) quote from amj_service_private.amj_order_materials where order_id = p_order) q,
         (select exists(select from amj_facturacion.partidas_externas p join amj_service_private.ingresos_extra e on e.id=p.extra where p.materiales_incluidos and e.order_id=p_order and e.anulado_en is null and e.numero_factura is not null) si) incluido
$function$
;

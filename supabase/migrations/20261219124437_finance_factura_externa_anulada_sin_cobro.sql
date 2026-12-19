CREATE OR REPLACE FUNCTION public.amj_admin_facturas_externas(p_cliente text, p_desde date, p_hasta date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 perform amj_service_private.ingresos_exigir_admin();
 return (select coalesce(jsonb_agg(to_jsonb(d)||jsonb_build_object(
 'por_integrar',d.numero_pdf is not null and not exists(select from amj_facturacion.partidas_externas p where p.documento=d.numero), 'numero',coalesce(d.numero_pdf,d.numero),'vinculada',v.n>0 and v.coincide,'base_enlazada_ct',v.suma,
 'cobrado_ct',case when a.anulada then 0 when (v.n>0 and v.coincide or d.numero_pdf is not null) then v.cobrado end,
 'pendiente_ct',case when a.anulada then 0 when (v.n>0 and v.coincide or d.numero_pdf is not null) then d.total_ct-v.cobrado end,
 'anulada_en_finance',a.anulada,
 'estado',case when a.anulada then 'Anulada en FINANCE · rectificación externa pendiente' when d.numero_pdf is null and (v.n<>1 or not v.coincide) then 'Revisar vínculo'
 when v.cobrado=0 then 'Emitida · pendiente de cobro'
 when v.cobrado>0 and v.cobrado<d.total_ct then 'Cobro parcial'
 when v.cobrado=d.total_ct then 'Cobrada' else 'Revisar cobros' end)
 order by d.fecha desc),'[]'::jsonb)
 from amj_facturacion.emitidas_externas d
 cross join lateral (
 select count(*) n, coalesce(sum(round(e.importe*100)),0) suma,coalesce(bool_and(e.fecha_factura=d.fecha) and sum(round(e.importe*100))=d.base_ct and sum(round(e.importe*e.iva_pct))=d.iva_ct,false) coincide,
 coalesce(sum((select sum(round(c.importe*100)) from amj_service_private.ingresos_cobros c where c.extra_id=e.id and c.tipo='extra' and c.anulado_en is null)),0)::bigint cobrado
 from amj_service_private.ingresos_extra e where (e.numero_factura=d.numero or exists(select from amj_facturacion.partidas_externas p where p.documento=d.numero and p.extra=e.id)) and e.cliente=d.cliente and e.anulado_en is null
 ) v
 cross join lateral (
   select d.numero_pdf is null and v.n=0 and exists (
     select 1 from amj_service_private.ingresos_extra e
     where e.cliente=d.cliente and e.numero_factura=d.numero and e.fecha_factura=d.fecha
       and e.anulado_en is not null and e.anulado_motivo is not null
       and round(e.importe*100)=d.base_ct and round(e.importe*e.iva_pct)=d.iva_ct
       and not exists(select 1 from amj_service_private.ingresos_cobros c where c.extra_id=e.id and c.anulado_en is null)
   ) as anulada
 ) a where d.cliente=p_cliente and d.fecha between p_desde and p_hasta);
end;$function$


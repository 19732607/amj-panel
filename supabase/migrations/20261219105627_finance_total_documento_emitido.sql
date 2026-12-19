CREATE OR REPLACE FUNCTION amj_service_private.ingreso_total_con_iva(p_tipo text, p_ref uuid, p_mes date)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select case when p_tipo = 'fijo' then
      (select round(coalesce(m.importe, f.importe_mensual) * (1 + f.iva_pct / 100), 2)
         from amj_service_private.ingresos_fijos f
         left join amj_service_private.ingresos_fijos_meses m on m.fijo_id = f.id and m.mes = p_mes
        where f.id = p_ref)
    else
      (select coalesce(doc.total, round(x.importe * (1 + x.iva_pct / 100), 2))
         from amj_service_private.ingresos_extra x
         left join lateral (
           -- Only use a document total if exactly one complete issued invoice belongs to this extra.
           -- Never allocate an entire multi-origin invoice to each linked line.
           select case when count(*) = 1 then max(
             (d.datos->>'total')::numeric +
             coalesce((select sum(r.variacion_base+r.variacion_iva)
                         from amj_facturacion.rectificativas_clientes r where r.original=d.id),0)
           ) end as total
           from amj_facturacion.vinculos v
           join amj_facturacion.documentos d on d.id=v.factura
           where v.tipo='extra' and v.origen=x.id
             and d.cliente=x.cliente and d.numero=x.numero_factura
             and (select count(*) from amj_facturacion.vinculos v2 where v2.factura=d.id)=1
             and coalesce(d.datos->>'total','') ~ '^[0-9]+([.][0-9]{1,2})?$'
         ) doc on true
         where x.id=p_ref)
    end;
$function$;

CREATE OR REPLACE FUNCTION public.amj_admin_ingresos()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare datos jsonb;
begin
  perform amj_service_private.ingresos_exigir_admin();
  datos:=amj_control_private.informes_contabilidad();
 if jsonb_typeof(datos->'extras')='array' then
 datos:=jsonb_set(datos,'{extras}',(select coalesce(jsonb_agg((case when p.extra is not null then x||jsonb_build_object('numero_factura',d.numero_pdf,'partida_externa',p.linea,'concepto',d.partidas->(p.linea-1)->>'concepto')
 when d.partidas is not null then x||jsonb_build_object('concepto',d.detalle) else x end)||coalesce(z.asignacion,'{}'::jsonb)||jsonb_build_object('total_con_iva',amj_service_private.ingreso_total_con_iva('extra',(x->>'id')::uuid,null)) order by pos),'[]'::jsonb)
 from jsonb_array_elements(datos->'extras') with ordinality as a(x,pos)
 left join lateral (
 select jsonb_build_object('reparto_verificado',jsonb_agg(jsonb_build_object('ciudad',a.ciudad,'inmueble',a.inmueble,'base_ct',a.base_ct) order by a.linea)) asignacion
 from amj_facturacion.distribucion_extra a where a.extra=(x->>'id')::uuid and a.cliente=x->>'cliente' and a.concepto_origen=x->>'concepto'
 having sum(a.base_ct)=round((x->>'importe')::numeric*100)
 ) z on true
 left join amj_facturacion.partidas_externas p on p.extra=(x->>'id')::uuid
 left join amj_facturacion.emitidas_externas d on d.numero=coalesce(p.documento,x->>'numero_factura') and d.cliente=x->>'cliente' and d.fecha::text=x->>'fecha_factura'));
 end if;
 return datos;
end $function$;

COMMENT ON FUNCTION amj_service_private.ingreso_total_con_iva(text,uuid,date) IS 'FINANCE: total de factura emitida unívoca y sus variaciones rectificativas; en otros casos conserva el cálculo de base e IVA. El importe bancario no altera la factura.';

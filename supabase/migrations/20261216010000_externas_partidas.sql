alter table amj_facturacion.emitidas_externas add column razon_cliente text, add column nif_cliente text, add column forma_pago text, add column partidas jsonb, add column archivo_verificado text;
alter table amj_facturacion.emitidas_externas add column numero_pdf text, add column revision text;
create table amj_facturacion.partidas_externas (
 documento text not null references amj_facturacion.emitidas_externas(numero), linea integer not null check(linea>0),
 extra uuid unique references amj_service_private.ingresos_extra(id), motivo_revision text,
 primary key(documento,linea),check(extra is not null or motivo_revision is not null));
alter table amj_facturacion.partidas_externas enable row level security;
revoke all on amj_facturacion.partidas_externas from public,anon,authenticated;
create or replace function public.amj_admin_facturas_externas(p_cliente text,p_desde date,p_hasta date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform amj_service_private.ingresos_exigir_admin();
 return (select coalesce(jsonb_agg(to_jsonb(d)||jsonb_build_object(
 'por_integrar',d.numero_pdf is not null and not exists(select from amj_facturacion.partidas_externas p where p.documento=d.numero), 'numero',coalesce(d.numero_pdf,d.numero),'vinculada',v.n>0 and v.coincide,'base_enlazada_ct',v.suma,
 'cobrado_ct',case when (v.n>0 and v.coincide or d.numero_pdf is not null) then v.cobrado end,
 'pendiente_ct',case when (v.n>0 and v.coincide or d.numero_pdf is not null) then d.total_ct-v.cobrado end,
 'estado',case when d.numero_pdf is null and (v.n<>1 or not v.coincide) then 'Revisar vínculo'
 when v.cobrado=0 then 'Emitida · pendiente de cobro'
 when v.cobrado>0 and v.cobrado<d.total_ct then 'Cobro parcial'
 when v.cobrado=d.total_ct then 'Cobrada' else 'Revisar cobros' end)
 order by d.fecha desc),'[]'::jsonb)
 from amj_facturacion.emitidas_externas d
 cross join lateral (
 select count(*) n, coalesce(sum(round(e.importe*100)),0) suma,coalesce(bool_and(e.fecha_factura=d.fecha) and sum(round(e.importe*100))=d.base_ct and sum(round(e.importe*e.iva_pct))=d.iva_ct,false) coincide,
 coalesce(sum((select sum(round(c.importe*100)) from amj_service_private.ingresos_cobros c where c.extra_id=e.id and c.tipo='extra' and c.anulado_en is null)),0)::bigint cobrado
 from amj_service_private.ingresos_extra e where (e.numero_factura=d.numero or exists(select from amj_facturacion.partidas_externas p where p.documento=d.numero and p.extra=e.id)) and e.cliente=d.cliente and e.anulado_en is null
 ) v where d.cliente=p_cliente and d.fecha between p_desde and p_hasta);
end;$$;
revoke all on function public.amj_admin_facturas_externas(text,date,date) from public,anon;
grant execute on function public.amj_admin_facturas_externas(text,date,date) to authenticated;
-- Cada línea contable tiene un identificador de enlace único. Mostrar siempre el número del PDF.
create function public.amj_admin_integrar_externa(p_cliente text,p_numero text,p_fecha date,p_total integer)
returns integer language plpgsql security definer set search_path='' as $$
declare d amj_facturacion.emitidas_externas; j jsonb; e amj_service_private.ingresos_extra; eid uuid;
 n int:=0; base numeric; ref text; ord bigint; ln int;
begin
 perform amj_service_private.ingresos_exigir_admin();
 select * into strict d from amj_facturacion.emitidas_externas where cliente=p_cliente and numero_pdf=p_numero and fecha=p_fecha and total_ct=p_total for update;
 if exists(select from amj_facturacion.partidas_externas where documento=d.numero) then return 0;end if;
 if d.partidas is null or d.base_ct is distinct from (select sum((v->>'base_ct')::int) from jsonb_array_elements(d.partidas)v) or d.iva_ct<>round(d.base_ct*0.21) then raise exception 'REVISAR_TOTALES';end if;
 for j in select value from jsonb_array_elements(d.partidas) loop
   ln:=(j->>'linea')::int;
   if j->>'revision' is not null then
     insert into amj_facturacion.partidas_externas(documento,linea,motivo_revision) values(d.numero,ln,j->>'revision');
     continue;
   end if;
   base:=(j->>'base_ct')::numeric/100;
   ord:=(j->>'orden')::bigint;
   ref:=d.numero||'-L'||ln;
   if j->>'origen' is not null then
    select * into strict e from amj_service_private.ingresos_extra where cliente=d.cliente and fecha=(j->>'origen')::date and importe=base and iva_pct=21 and orden_ref is not distinct from ord and anulado_en is null and numero_factura is null and split_part(concepto,' · ',1)=split_part(j->>'concepto',' · ',1) for update;
    eid:=e.id;
    if exists(select from amj_service_private.ingresos_cobros where extra_id=eid and anulado_en is null) then raise exception 'REVISAR_COBROS';end if;
   else
    if exists(select from amj_service_private.ingresos_extra where cliente=d.cliente and anulado_en is null and (orden_ref=ord or (importe=base and fecha between d.fecha-30 and d.fecha and split_part(concepto,' · ',1)=split_part(j->>'concepto',' · ',1)))) then raise exception 'REVISAR_DUPLICADO';end if;
    eid:=gen_random_uuid();
    perform public.amj_admin_ingreso_extra_guardar(eid,d.cliente,d.fecha,j->>'concepto',base,21,ord,null,'Factura externa '||d.numero_pdf||' de '||d.fecha||' · Partida '||ln);
   end if;
   perform public.amj_admin_ingreso_facturar('extra',eid,null,ref,d.fecha);
   insert into amj_facturacion.partidas_externas(documento,linea,extra) values(d.numero,ln,eid);
   n:=n+1;
 end loop;
 return n;
end;$$;
revoke all on function public.amj_admin_integrar_externa(text,text,date,integer) from public,anon;
grant execute on function public.amj_admin_integrar_externa(text,text,date,integer) to authenticated;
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
 datos:=jsonb_set(datos,'{extras}',(select coalesce(jsonb_agg(case when p.extra is not null then x||jsonb_build_object('numero_factura',d.numero_pdf,'partida_externa',p.linea,'concepto',d.partidas->(p.linea-1)->>'concepto')
 when d.partidas is not null then x||jsonb_build_object('concepto',d.detalle) else x end order by pos),'[]'::jsonb)
 from jsonb_array_elements(datos->'extras') with ordinality as a(x,pos)
 left join amj_facturacion.partidas_externas p on p.extra=(x->>'id')::uuid
 left join amj_facturacion.emitidas_externas d on d.numero=coalesce(p.documento,x->>'numero_factura') and d.cliente=x->>'cliente' and d.fecha::text=x->>'fecha_factura'));
 end if;
 return datos;
end $function$
;

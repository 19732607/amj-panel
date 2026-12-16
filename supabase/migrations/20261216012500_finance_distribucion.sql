create table amj_facturacion.distribucion_extra(
 extra uuid references amj_service_private.ingresos_extra(id), linea int not null check(linea>0),cliente text not null,ciudad text not null,inmueble text not null,base_ct bigint not null check(base_ct>0),origen text not null,concepto_origen text not null, primary key(extra,linea));
alter table amj_facturacion.distribucion_extra enable row level security;
revoke all on amj_facturacion.distribucion_extra from public,anon,authenticated;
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
 when d.partidas is not null then x||jsonb_build_object('concepto',d.detalle) else x end)||coalesce(z.asignacion,'{}'::jsonb) order by pos),'[]'::jsonb)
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
end $function$
;

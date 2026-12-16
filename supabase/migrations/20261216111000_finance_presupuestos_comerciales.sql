create table amj_service_private.presupuestos_comerciales(
 id uuid primary key default gen_random_uuid(), numero text unique not null, cliente text not null,
 fecha date not null, hasta date not null, estado text not null check(estado in ('borrador','preparado','enviado','aceptado','rechazado','convertido')),
 orden uuid references amj_service_private.amj_service_orders(id), extra uuid unique references amj_service_private.ingresos_extra(id),
 documento jsonb not null, interno jsonb not null, revision int not null default 1, historial jsonb not null default '[]',
 creado timestamptz not null default now(), autor uuid not null);
create unique index presupuesto_aceptado_orden on amj_service_private.presupuestos_comerciales(orden) where estado in ('aceptado','convertido');
alter table amj_service_private.presupuestos_comerciales enable row level security;
revoke all on amj_service_private.presupuestos_comerciales from public,anon,authenticated;

create function public.amj_admin_presupuestos(p_cliente text,p_accion text,p_datos jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=amj_service_private.ingresos_exigir_admin(); hoy date:=(now() at time zone 'Europe/Madrid')::date;
 c amj_service_private.amj_clientes; q amj_service_private.presupuestos_comerciales; v amj_service_private.v_kpi_ordenes;
 j jsonb; doc jsonb; ls jsonb:='[]'; internos jsonb:='[]'; total numeric:=0; coste numeric:=0; precio numeric; cantidad numeric; unit numeric; importe numeric; iva numeric; tipo int:=21;
 codigo text; ref bigint; prueba text:=btrim(coalesce(p_datos->>'evidencia','')); ev jsonb; dia date; clave uuid:=(p_datos->>'id')::uuid; pagador text; actual text;
begin
 select * into strict c from amj_service_private.amj_clientes where amj_clientes.codigo=p_cliente;
 if p_accion='listar' then
 return jsonb_build_object('hoy',hoy,'cliente',c.razon_social,'nif',c.nif,
 'sociedades',public.amj_finance_pagadores(p_cliente),
 'pisos',coalesce((select jsonb_agg(jsonb_build_object('codigo',a.code,'direccion',a.address,'nif',a.billing_tax_id) order by a.code) from amj_service_private.client_assets a where a.client_code=p_cliente),'[]'),
 'ordenes',coalesce((select jsonb_agg(jsonb_build_object('ref',k.referencia,'direccion',k.direccion,'piso',k.inmueble,'estado',k.estado,'nif',o.billing_tax_id) order by k.referencia desc) from amj_service_private.v_kpi_ordenes k left join amj_service_private.amj_orden_operacion o on o.order_id=k.order_id where k.cliente=p_cliente and not k.es_prueba and k.estado<>'cancelled' and k.creada_at>now()-interval '365 days'),'[]'),
 'lista',coalesce((select jsonb_agg(t.documento||jsonb_build_object('id',t.id,'numero',t.numero,'estado',t.estado,'revision',t.revision,'interno',t.interno,'historial',t.historial,'orden',o.reference,'factura',g.numero_factura,'operacion',g.fecha) order by t.creado desc) from amj_service_private.presupuestos_comerciales t left join amj_service_private.amj_service_orders o on o.id=t.orden left join amj_service_private.ingresos_extra g on g.id=t.extra where t.cliente=p_cliente),'[]'));
 end if;
 if clave is not null then
 select * into strict q from amj_service_private.presupuestos_comerciales where id=clave and cliente=p_cliente for update;
 if q.revision is distinct from (p_datos->>'revision')::int then raise exception 'ACTUALIZA';end if;
 if p_accion='pdf' then return q.documento||jsonb_build_object('numero',q.numero,'estado',q.estado);end if;
 end if;
 if p_accion in ('guardar','vista') then
 if clave is not null and q.estado<>'borrador' then raise exception 'BLOQUEADO';end if;
 pagador:=coalesce(nullif(p_datos->>'nif',''),c.nif);
 if pagador<>c.nif and not exists(select from amj_service_private.client_assets a where a.client_code=p_cliente and a.billing_tax_id=pagador) then raise exception 'SOCIEDAD';end if;
 select razon_social into actual from amj_service_private.amj_clientes where nif=pagador order by (amj_clientes.codigo=p_cliente) desc limit 1;
 if nullif(actual,'') is null or nullif(pagador,'') is null then raise exception 'SOCIEDAD';end if;
 if octet_length(p_datos::text)>50000 or jsonb_typeof(p_datos->'lineas') is distinct from 'array' or jsonb_array_length(p_datos->'lineas') not between 1 and 40 then raise exception 'PARTIDAS';end if;
 foreach codigo in array array['titulo','inmueble','resultado','plazo','condiciones','pago'] loop
 if length(btrim(coalesce(p_datos->>codigo,''))) not between 1 and (case codigo when 'titulo' then 70 when 'inmueble' then 95 when 'plazo' then 36 when 'resultado' then 380 when 'pago' then 120 else 390 end) then raise exception 'CAMPOS';end if;end loop;
 for j in select value from jsonb_array_elements(p_datos->'lineas') loop
 cantidad:=(j->>'cantidad')::numeric;precio:=(j->>'precio')::numeric;unit:=(j->>'coste')::numeric;
 if length(coalesce(btrim(j->>'nombre'),'')) not between 1 and 85 or length(coalesce(j->>'detalle',''))>350 or
 coalesce(cantidad,0)<=0 or cantidad>9999 or coalesce(precio,-1)<0 or precio>999999 or unit<0 or unit>999999 or cantidad<>round(cantidad,2) or precio<>round(precio,2) or unit<>round(unit,2) then raise exception 'PARTIDAS';end if;
 importe:=round(cantidad*precio,2);total:=total+importe;coste:=coste+round(cantidad*unit,2);
 ls:=ls||jsonb_build_array(jsonb_build_object('nombre',j->>'nombre','detalle',j->>'detalle','cantidad',cantidad,'precio',precio,'base',importe));
 internos:=internos||jsonb_build_array(unit);
 end loop;
 if total<=0 or total>=10000000 then raise exception 'TOTAL';end if;
 iva:=round(total*tipo/100,2);dia:=(p_datos->>'hasta')::date;
 if dia is null or dia<hoy or dia>hoy+365 then raise exception 'VALIDEZ';end if;
 doc:=jsonb_build_object('nombre',actual,'nif',pagador,'fecha',hoy,'hasta',dia,'titulo',p_datos->>'titulo','inmueble',p_datos->>'inmueble','resultado',p_datos->>'resultado','plazo',p_datos->>'plazo','condiciones',p_datos->>'condiciones','pago',p_datos->>'pago','lineas',ls,'base',total,'tipo',tipo,'iva',iva,'total',total+iva);
 if p_accion='vista' then return doc;end if;
 q.interno:=jsonb_build_object('costes',internos,'coste',coste,'margen',total-coste,'email',left(p_datos->>'email',200));
 q.documento:=doc;q.fecha:=hoy;q.hasta:=dia;q.estado:='borrador';
 elsif clave is null then raise exception 'SIN_DOCUMENTO';
 end if;
 if p_accion in ('guardar','vincular') then
 if p_accion='vincular' and (q.estado<>'aceptado' or q.orden is not null) then raise exception 'BLOQUEADO';end if;
 ref:=nullif(p_datos->>'orden','')::bigint;
 if ref is not null then
 select * into v from amj_service_private.v_kpi_ordenes k where k.referencia=ref and k.cliente=p_cliente and not k.es_prueba and k.estado<>'cancelled';
 if not found or exists(select from amj_service_private.ingresos_extra g where g.order_id=v.order_id and g.anulado_en is null) then raise exception 'ORDEN';end if;
 if exists(select from amj_service_private.amj_orden_operacion op where op.order_id=v.order_id and op.billing_tax_id<>q.documento->>'nif') then raise exception 'SOCIEDAD';end if;
 q.orden:=v.order_id;
 elsif p_accion='vincular' then raise exception 'ORDEN';else q.orden:=null;end if;
 elsif p_accion='preparado' then
 if q.estado<>'borrador' or q.hasta<hoy then raise exception 'CADUCADO';end if;q.estado:='preparado';
 elsif p_accion in ('enviado','aceptado','rechazado') then
 if (p_accion='enviado' and q.estado<>'preparado') or (p_accion<>'enviado' and q.estado<>'enviado') or length(prueba) not between 3 and 300 then raise exception 'EVIDENCIA';end if;
 if p_accion<>'rechazado' and hoy>q.hasta then raise exception 'CADUCADO';end if;
 q.estado:=p_accion;
 elsif p_accion='convertir' then
 if q.estado<>'aceptado' or q.extra is not null then raise exception 'BLOQUEADO';end if;
 perform pg_advisory_xact_lock(68403114916);
 select * into v from amj_service_private.v_kpi_ordenes k where k.order_id=q.orden and k.cliente=p_cliente and not k.es_prueba and k.estado='completed' and k.fin_at is not null;
 if not found then raise exception 'FINALIZAR_ORDEN';end if;
 if exists(select from amj_service_private.ingresos_extra g where g.order_id=v.order_id and g.anulado_en is null) or exists(select from amj_facturacion.cargos_contrato t where t.orden=v.order_id) or exists(select from amj_service_private.amj_orden_operacion op where op.order_id=q.orden and op.presupuesto_estado='aceptado' and op.presupuesto_importe>0) then raise exception 'YA_REGISTRADO';end if;
 if c.materiales_por_sociedad and not exists(select from amj_service_private.amj_orden_operacion op where op.order_id=q.orden and op.billing_tax_id=q.documento->>'nif') or not coalesce(c.materiales_por_sociedad,false) and c.nif is distinct from (q.documento->>'nif') then raise exception 'SOCIEDAD';end if;
 q.extra:=gen_random_uuid();
 perform public.amj_admin_ingreso_extra_guardar(q.extra,p_cliente,(v.fin_at at time zone 'Europe/Madrid')::date,q.numero||' · '||(q.documento->>'titulo')||' · '||(q.documento->>'inmueble'),(q.documento->>'base')::numeric,21,v.referencia,null,'Presupuesto aceptado · '||q.numero);
 q.estado:='convertido';
 else raise exception 'ACCION';end if;
 ev:=jsonb_build_array(jsonb_build_object('accion',p_accion,'fecha',now(),'autor',u,'evidencia',prueba));
 if clave is null then
 perform pg_advisory_xact_lock(68403114922);
 codigo:='PRE-'||extract(year from hoy)::int||'-';
 select codigo||to_char(count(*)+1,'FM00000') into codigo from amj_service_private.presupuestos_comerciales t where t.numero like codigo||'%';
 insert into amj_service_private.presupuestos_comerciales(numero,cliente,fecha,hasta,estado,orden,documento,interno,historial,autor)
 values(codigo,p_cliente,q.fecha,q.hasta,q.estado,q.orden,q.documento,q.interno,ev,u) returning id into clave;
 else
 update amj_service_private.presupuestos_comerciales set estado=q.estado,orden=q.orden,extra=q.extra,fecha=q.fecha,hasta=q.hasta,documento=q.documento,interno=q.interno,historial=q.historial||ev,revision=q.revision+1 where id=clave;
 end if;
 return jsonb_build_object('id',clave,'estado',q.estado);
end $$;
revoke all on function public.amj_admin_presupuestos(text,text,jsonb) from public,anon;
grant execute on function public.amj_admin_presupuestos(text,text,jsonb) to authenticated;
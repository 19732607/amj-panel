-- Vista previa reservada a AMJ-Pruebas. No escribe en series, facturas, fichas ni ingresos.
do $$begin if to_regclass('amj_igdrasil_qa.config') is null then raise exception 'Solo ensayo'; end if;end$$;
CREATE FUNCTION amj_igdrasil_qa.propuesta(codigo text, mes date, fuente text, dia date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 c amj_service_private.amj_clientes; destinatario amj_service_private.amj_clientes;
 f record; extra amj_service_private.ingresos_extra; cargo amj_facturacion.cargos_contrato; ord record; mat record;
 em jsonb; lineas jsonb:='[]'; enlaces jsonb:='[]'; p0 date; p1 date; fin_mes date;
 niff text; base numeric; iva numeric; tipo numeric; bsum numeric; isum numeric; nota text;
 tag text; refs text[]:='{}'; marca text; venc date; operacion date; es_dividido boolean;
begin
 if mes is null or mes<>date_trunc('month',mes)::date or fuente is null or dia is null then raise exception 'SELECCION_INVALIDA'; end if;
 select * into strict c from amj_service_private.amj_clientes where amj_clientes.codigo=propuesta.codigo;
 em:=jsonb_build_object('nombre','AMJ · ENSAYO SIN VALIDEZ FISCAL','nif','PENDIENTE','domicilio','Datos fiscales pendientes','registro','SOLO AMJ-PRUEBAS · No emitir, enviar ni contabilizar');
 fin_mes:=(mes+interval '1 month - 1 day')::date;
 p1:=case when c.dia_cierre is null then fin_mes else least(fin_mes,mes+c.dia_cierre-1) end;
 p0:=case when c.dia_cierre is null then mes else least(mes-1,(mes-interval '1 month')::date+c.dia_cierre-1)+1 end;
 niff:=c.nif; es_dividido:=coalesce(c.materiales_por_sociedad,false);
 if fuente='cuota' then
   if exists(select from amj_facturacion.condiciones k where k.cliente=propuesta.codigo and k.cuota_mes_natural) then
     p0:=mes; p1:=fin_mes;
   end if;
   if c.contrato_fin<p0 or c.contrato_inicio>p1 then raise exception 'FUERA_DE_CONTRATO'; end if;
   for f in select f0.id,f0.concepto,f0.iva_pct,coalesce(m.importe,q.importe,f0.importe_mensual) as importe,f0.desde,f0.hasta,
     (m.fijo_id is not null or q.fijo_id is not null) as ajustado,m.numero_factura from amj_service_private.ingresos_fijos f0
     left join amj_service_private.ingresos_fijos_meses m on m.fijo_id=f0.id and m.mes=propuesta.mes
     left join amj_facturacion.cuotas_prorrateadas q on q.fijo_id=f0.id and q.mes=propuesta.mes
     where f0.cliente=codigo and f0.anulado_en is null and f0.desde<=fin_mes and (f0.hasta is null or f0.hasta>=propuesta.mes)
     order by f0.concepto,f0.id loop
     if nullif(trim(f.numero_factura),'') is not null or f.importe=0 then continue; end if;
     if not f.ajustado and (f.desde>mes or f.hasta<fin_mes or c.contrato_fin between p0 and p1-1 or c.contrato_inicio between p0+1 and p1) then raise exception 'FALTA_PRORRATEO'; end if;
     base:=round(f.importe,2); tipo:=f.iva_pct; iva:=round(base*tipo/100,2);
     lineas:=lineas||jsonb_build_array(jsonb_build_object('concepto',f.concepto,'base',base,'tipo',tipo,'iva',iva,
       'desde',greatest(p0,c.contrato_inicio,f.desde),'hasta',least(p1,c.contrato_fin,f.hasta)));
     enlaces:=enlaces||jsonb_build_array(jsonb_build_object('tipo','fijo','id',f.id));
   end loop;
   operacion:=least(p1,coalesce(c.contrato_fin,p1));
 elsif fuente like 'extra:%' then
   select * into extra from amj_service_private.ingresos_extra x where x.id=split_part(substring(fuente from 7),'@',1)::uuid and x.cliente=codigo and x.anulado_en is null;
   if not found or extra.fecha not between p0 and p1 or extra.numero_factura is not null then raise exception 'CONCEPTO_NO_DISPONIBLE'; end if;
   if extra.order_id is not null and amj_service_private.es_prueba(extra.order_id) then raise exception 'ORDEN_DE_PRUEBA'; end if;
   select * into cargo from amj_facturacion.cargos_contrato cc where cc.extra=extra.id;
   if cargo.extra is not null then
     if cargo.cliente<>codigo or cargo.mes<>mes or cargo.base<>extra.importe or extra.iva_pct<>21 or extra.order_id is not null then raise exception 'CARGO_MODIFICADO'; end if;
     niff:=cargo.pagador;
   elsif es_dividido then
     if extra.order_id is not null and not exists(select 1 from amj_service_private.v_kpi_ordenes v where v.order_id=extra.order_id and v.cliente=codigo and v.estado='completed' and not v.es_prueba) then raise exception 'CARGO_ORDEN'; end if;
     select op.billing_tax_id into niff from amj_service_private.amj_orden_operacion op where op.order_id=extra.order_id;
     if niff is null and extra.notas like ('materiales:'||propuesta.codigo||':%') then niff:=nullif(split_part(split_part(extra.notas,' · ',1),':',4),''); end if;
     if niff is null and extra.order_id is null then raise exception 'EXTRA_SIN_TRAZABILIDAD'; end if;
   end if;
   base:=extra.importe; tipo:=extra.iva_pct; iva:=round(base*tipo/100,2); operacion:=extra.fecha;
   lineas:=jsonb_build_array(jsonb_build_object('concepto',extra.concepto,'orden',extra.orden_ref,'base',base,'tipo',tipo,'iva',iva));
   if cargo.extra is not null then
     select jsonb_agg(l||coalesce(amj_facturacion.detalle_orden(cargo.orden,false),'{}'::jsonb) order by n)
       into lineas from jsonb_array_elements(cargo.lineas) with ordinality as x(l,n);
   elsif extra.order_id is not null then
     lineas:=jsonb_build_array(lineas->0||amj_facturacion.detalle_orden(extra.order_id,false));
   end if;
   enlaces:=jsonb_build_array(jsonb_build_object('tipo','extra','id',extra.id));
 elsif fuente like 'orden:%' then
   select v.order_id,v.referencia,v.trabajo,v.fin_at,op.presupuesto_importe as importe,op.billing_tax_id into ord
     from amj_service_private.v_kpi_ordenes v join amj_service_private.amj_orden_operacion op on op.order_id=v.order_id
     where v.referencia=substring(fuente from 7)::bigint and v.cliente=codigo and not v.es_prueba and v.estado='completed'
       and op.presupuesto_estado='aceptado' and op.presupuesto_importe>0 and (v.fin_at at time zone 'Europe/Madrid')::date between p0 and p1
       and not exists(select 1 from amj_service_private.ingresos_extra x where x.anulado_en is null and x.order_id=v.order_id);
   if not found then raise exception 'CONCEPTO_NO_DISPONIBLE'; end if;
   if es_dividido then niff:=ord.billing_tax_id; end if;
   base:=ord.importe; tipo:=21; iva:=round(base*tipo/100,2); operacion:=(ord.fin_at at time zone 'Europe/Madrid')::date;
   lineas:=jsonb_build_array(jsonb_build_object('concepto',ord.trabajo,'orden',ord.referencia,'base',base,'tipo',tipo,'iva',iva)||amj_facturacion.detalle_orden(ord.order_id,false));
   enlaces:=jsonb_build_array(jsonb_build_object('tipo','orden','ref',ord.referencia));
 elsif fuente like 'materiales:%' then
   marca:='materiales:'||codigo||':'||to_char(mes,'YYYY-MM');
   if es_dividido then niff:=nullif(substring(fuente from 12),''); end if;
   if (not es_dividido and fuente<>'materiales:-') or niff is null then raise exception 'FALTA_PAGADOR'; end if;
   tag:=marca||case when es_dividido then ':'||niff else '' end;
   if exists(select 1 from amj_service_private.ingresos_extra x where x.cliente=codigo and x.anulado_en is null and split_part(x.notas,' · ',1) in(marca,tag)) then raise exception 'CONCEPTO_NO_DISPONIBLE'; end if;
   for mat in select v.order_id,v.referencia,v.inmueble,m.j,
     (select string_agg(mm.description, ', ' order by mm.position,mm.id) from amj_service_private.amj_order_materials mm
      where mm.order_id=v.order_id and nullif(trim(mm.description),'') is not null) as detalle from amj_service_private.v_kpi_ordenes v
     left join amj_service_private.amj_orden_operacion op on op.order_id=v.order_id
     cross join lateral (select amj_hilo_private.material_informe_cliente(v.order_id) as j) m
     where v.cliente=codigo and not v.es_prueba and v.estado='completed' and (v.fin_at at time zone 'Europe/Madrid')::date between p0 and p1
       and (not es_dividido or op.billing_tax_id=niff) and (m.j->>'base')::numeric>0 order by v.referencia loop
     base:=(mat.j->>'base')::numeric; iva:=(mat.j->>'iva')::numeric;
     if es_dividido then perform amj_facturacion.verificar_material(mat.order_id,base); end if;
     lineas:=lineas||jsonb_build_array(jsonb_build_object('concepto',concat_ws(' · ','Materiales a precio de compra',mat.detalle),'orden',mat.referencia,'base',base,'tipo',21,'iva',iva)||amj_facturacion.detalle_orden(mat.order_id,true));
     refs:=array_append(refs,'AMJ-'||mat.referencia);
   end loop;
   operacion:=least(p1,coalesce(c.contrato_fin,p1));
   enlaces:=jsonb_build_array(jsonb_build_object('tipo','materiales','tag',tag,'refs',array_to_string(refs,', ')));
 else raise exception 'SELECCION_INVALIDA'; end if;
 if jsonb_array_length(lineas)=0 then raise exception 'CONCEPTO_NO_DISPONIBLE'; end if;
 niff:='PENDIENTE';
 destinatario.razon_social:=codigo||' · ENSAYO';
 destinatario.domicilio_fiscal:='Ficha fiscal sin validar';
 select sum((j->>'base')::numeric),sum((j->>'iva')::numeric) into bsum,isum from jsonb_array_elements(lineas) j;
 select pago,case when vence_fin_mes then (date_trunc('month',dia)+interval '1 month - 1 day')::date else dia end into nota,venc from amj_facturacion.condiciones where cliente=codigo;
 if nota is null or venc is null then nota:='Condición de pago pendiente de validar'; venc:=null;end if;
 if fuente='cuota' then select min((j->>'desde')::date),max((j->>'hasta')::date) into p0,p1 from jsonb_array_elements(lineas) j; end if;
 return jsonb_build_object('pago',nota,'vencimiento',venc,'cliente',codigo,'mes',mes,'fuente',fuente,'fecha',dia,'operacion',operacion,
   'periodo_desde',p0,'periodo_hasta',p1,'emisor',em,'destinatario',jsonb_build_object('nombre',destinatario.razon_social,'nif',niff,'domicilio',destinatario.domicilio_fiscal),
   'lineas',lineas,'base',bsum,'iva',isum,'total',bsum+isum,'enlaces',enlaces);
end $function$
;
revoke all on function amj_igdrasil_qa.propuesta(text,date,text,date) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.amj_finance_factura(p_cliente text, p_mes date, p_fuente text, p_emitir boolean DEFAULT false, p_revision text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 actor uuid:=amj_service_private.ingresos_exigir_admin(); hoy date:=(now() at time zone 'Europe/Madrid')::date;
 ejercicio int:=extract(year from hoy); ordinal int; usado int; etiqueta text; revision text;
 propuesta jsonb; material jsonb; doc amj_facturacion.documentos; l jsonb; nuevo uuid;
 origen uuid; clase text; concepto text; cuota_op date; fecha_apta date; ficha amj_service_private.amj_clientes; inicio date;
begin
 if p_emitir and left(p_revision,3)='QA-' then raise exception 'BORRADOR_NO_FISCAL'; end if;
 if p_cliente is null or p_mes is null or p_fuente is null or p_emitir is null then raise exception 'SELECCION_INVALIDA'; end if;
 if p_emitir then
   -- All writers of a legacy reference and issuers acquire the same transaction lock before numbering.
   perform pg_advisory_xact_lock(68403114916);
   lock table amj_service_private.ingresos_extra, amj_service_private.ingresos_fijos_meses, amj_service_private.ingresos_fijos in share row exclusive mode;
 end if;
 select * into doc from amj_facturacion.documentos where cliente=p_cliente and mes=p_mes and fuente=p_fuente;
 if found then return doc.datos||jsonb_build_object('id',doc.id,'numero',doc.numero,'estado','emitida'); end if;
 select * into ficha from amj_service_private.amj_clientes where codigo=p_cliente;
 if not found then raise exception 'FICHA_FISCAL_INCOMPLETA'; end if;
 if ficha.materiales_por_sociedad and p_fuente in ('cuota','materiales:'||ficha.nif) then
   select * into doc from amj_facturacion.documentos where cliente=p_cliente and mes=p_mes and fuente='cuota_materiales';
   if found then return doc.datos||jsonb_build_object('id',doc.id,'numero',doc.numero,'estado','emitida'); end if;
   -- Aunque el Panel todavía esté cargando materiales, el servidor conserva la composición del cierre.
   begin
     perform amj_facturacion.propuesta(p_cliente,p_mes,case when p_fuente='cuota' then 'materiales:'||ficha.nif else 'cuota' end,hoy);
     p_fuente:='cuota_materiales';
   exception when raise_exception then
     if sqlerrm<>'CONCEPTO_NO_DISPONIBLE' then raise; end if;
   end;
 end if;
 if p_fuente='cuota_materiales' then
   if not coalesce(ficha.materiales_por_sociedad,false) then raise exception 'SELECCION_INVALIDA'; end if;
   propuesta:=amj_facturacion.propuesta(p_cliente,p_mes,'cuota',hoy);
   material:=amj_facturacion.propuesta(p_cliente,p_mes,'materiales:'||ficha.nif,hoy);
   if propuesta->'destinatario'<>material->'destinatario' then raise exception 'FALTA_PAGADOR'; end if;
   propuesta:=propuesta||jsonb_build_object('fuente',p_fuente,'lineas',(propuesta->'lineas')||(material->'lineas'),
     'enlaces',(propuesta->'enlaces')||(material->'enlaces'),'base',(propuesta->>'base')::numeric+(material->>'base')::numeric,
     'iva',(propuesta->>'iva')::numeric+(material->>'iva')::numeric,'total',(propuesta->>'total')::numeric+(material->>'total')::numeric);
 else propuesta:=amj_facturacion.propuesta(p_cliente,p_mes,p_fuente,hoy); end if;
 if p_fuente in ('cuota','cuota_materiales') or p_fuente like 'materiales:%' then
   fecha_apta:=case when ficha.dia_emision_factura is not null then
     (p_mes+interval '1 month')::date+ficha.dia_emision_factura-1
     when ficha.dia_cierre is not null then p_mes+ficha.dia_cierre-1
     else least((propuesta->>'periodo_hasta')::date,coalesce(ficha.contrato_fin,'infinity'::date)) end;
 else fecha_apta:=(propuesta->>'operacion')::date; end if;
 if hoy<fecha_apta then
   propuesta:=propuesta||jsonb_build_object('fecha',fecha_apta,'vencimiento',
      (select case when vence_fin_mes then (date_trunc('month',fecha_apta)+interval '1 month - 1 day')::date else fecha_apta end
       from amj_facturacion.condiciones where cliente=p_cliente));
 end if;
 propuesta:=propuesta||jsonb_build_object('hoy',hoy,'regimen_confirmado',exists(select 1 from amj_facturacion.activacion where regimen='ordinario_2026'),'disponible_desde',fecha_apta,'requiere_sif',extract(year from greatest(hoy,fecha_apta))>=2027);

 revision:=md5(propuesta::text);
 if not p_emitir then return (propuesta-'enlaces')||jsonb_build_object('revision',revision,'estado','borrador'); end if;
 if p_revision is distinct from revision then raise exception 'VISTA_DESACTUALIZADA'; end if;
 if hoy<fecha_apta then raise exception 'ANTES_DE_EMISION'; end if;
 if ejercicio>=2027 then raise exception 'EMISION_SIF_PENDIENTE'; end if;
 if not (propuesta->>'regimen_confirmado')::boolean then raise exception 'REGIMEN_PENDIENTE'; end if;
 if ejercicio<2026 then raise exception 'EJERCICIO_NO_VALIDO'; end if;
 etiqueta:=amj_facturacion.asignar(hoy);
 insert into amj_facturacion.documentos(cliente,mes,fuente,dia,numero,datos,creado_por)
 values(p_cliente,p_mes,p_fuente,hoy,etiqueta,propuesta-'enlaces',actor) returning * into doc;
 for l in select value from jsonb_array_elements(propuesta->'enlaces') loop
   clase:=l->>'tipo';
   if clase in ('fijo','extra') then origen:=(l->>'id')::uuid;
   else
     origen:=gen_random_uuid();
     if clase='materiales' then
       material:=coalesce(material,propuesta); concepto:='Materiales a precio de compra · '||p_cliente||' · '||to_char(p_mes,'MM/YYYY');
       perform public.amj_admin_ingreso_extra_guardar(origen,p_cliente,(material->>'operacion')::date,concepto,(material->>'base')::numeric,21,null,null,
          (l->>'tag')||' · '||left(l->>'refs',900));
     else
       concepto:=left(propuesta->'lineas'->0->>'concepto',295);
       perform public.amj_admin_ingreso_extra_guardar(origen,p_cliente,(propuesta->>'operacion')::date,concepto,(propuesta->>'base')::numeric,21,(l->>'ref')::bigint,null,'Presupuesto aceptado en la app');
     end if;
     clase:='extra';
   end if;
   if clase='fijo' and not exists(select 1 from amj_service_private.ingresos_fijos_meses m where m.fijo_id=origen and m.mes=p_mes) then
     perform public.amj_admin_ingreso_fijo_mes(origen,p_mes,q.importe,q.motivo) from amj_facturacion.cuotas_prorrateadas q where q.fijo_id=origen and q.mes=p_mes;
   end if;
   insert into amj_facturacion.vinculos values(doc.id,clase,origen,case when clase='fijo' then p_mes else date '2000-01-01' end);
   perform public.amj_admin_ingreso_facturar(clase,origen,case when clase='fijo' then p_mes end,etiqueta,hoy);
 end loop;
 return doc.datos||jsonb_build_object('id',doc.id,'numero',doc.numero,'estado','emitida');

exception when raise_exception then
 if p_emitir is distinct from false or sqlerrm not in ('FALTA_EMISOR','FICHA_FISCAL_INCOMPLETA','FALTA_PAGADOR','FALTA_CONDICION_PAGO') or (p_fuente<>'cuota' and p_fuente not like 'extra:%' and p_fuente not like 'orden:%' and p_fuente not like 'materiales:%') then raise;end if;
 select * into strict ficha from amj_service_private.amj_clientes where codigo=p_cliente;
 propuesta:=amj_igdrasil_qa.propuesta(p_cliente,p_mes,p_fuente,hoy);
 fecha_apta:=case when p_fuente='cuota' and ficha.dia_emision_factura is not null then least((p_mes+interval '1 month')::date+ficha.dia_emision_factura-1,(p_mes+interval '2 months -1 day')::date) else (propuesta->>'operacion')::date end;
 propuesta:=amj_igdrasil_qa.propuesta(p_cliente,p_mes,p_fuente,greatest(fecha_apta,hoy))-'enlaces';
 return propuesta||jsonb_build_object('estado','borrador','ensayo',true,'regimen_confirmado',false,'requiere_sif',extract(year from greatest(hoy,fecha_apta))>=2027,'disponible_desde',fecha_apta,'hoy',hoy,'revision','QA-'||md5(propuesta::text));
end $function$;
do $$
declare d jsonb; n text;
begin
 begin
 insert into amj_facturacion.emisor(singleton,razon,nif,domicilio,modalidad_pago,telefono,email,registro) values(true,'AMJ ENSAYO','TEST-EMISOR','Dirección de ensayo','Transferencia ficticia','000','qa@example.invalid','ENSAYO') on conflict do nothing;
 insert into amj_facturacion.condiciones(cliente,pago,vence_fin_mes,cuota_mes_natural,tarifas_adicionales) values('HELPBCN','Simulación',false,true,'{}') on conflict do nothing;
 update amj_service_private.amj_clientes set razon_social='DESTINATARIO SIMULADO',nif='TEST-CLIENTE',domicilio_fiscal='Dirección de ensayo' where codigo='HELPBCN';
 d:=amj_facturacion.propuesta('HELPBCN','2026-12-01','cuota','2027-01-05');
 if (d->>'base')::numeric is distinct from 2390 or (d->>'iva')::numeric is distinct from 501.9 or (d->>'total')::numeric is distinct from 2891.90 then raise exception 'Importes incorrectos';end if;
 n:=amj_facturacion.asignar('2027-01-05');
 if n<>'075/27/001' or amj_facturacion.asignar('2027-01-05')<>'075/27/002' then raise exception 'Serie inesperada';end if;
 raise exception using errcode='ZX007',message='revertir';
 exception when sqlstate 'ZX007' then null;end;
end $$;
select (select count(*) from amj_facturacion.emisor) emisor,(select count(*) from amj_facturacion.series where ejercicio=2027) serie,(select count(*) from amj_facturacion.documentos) emitidas;

do $$
declare c record; t text:='po_'||replace(gen_random_uuid()::text,'-',''); n bigint:=-743111; m uuid:=gen_random_uuid();cu uuid; rec record; amount bigint;
begin
begin
 select b.stripe_payment_intent pi,b.importe_cents-b.devuelto_cents bruto,r.order_id into strict c
 from amj_pagos_private.cobros b join amj_pagos_private.reservas r on r.id=b.reserva_id
 where r.modo='test' and r.order_id is not null and b.estado in ('capturado','pagado') and b.stripe_payment_intent is not null and b.importe_cents-b.devuelto_cents>50 and not exists(select from amj_igdrasil_qa.partidas x where x.intencion=b.stripe_payment_intent) limit 1;
 amount:=c.bruto-50;
 insert into amj_igdrasil_qa.lectura_tarjeta(id,estado) values(n,'leyendo');
 perform public.amj_tarjeta_qa_guardar(n,jsonb_build_array(jsonb_build_object('id',t,'prueba',true,'moneda','eur','ct',amount,'fecha','2026-12-15','estado','paid','ref',t,
 'lineas',jsonb_build_array(jsonb_build_object('id','test'||t,'pi',c.pi,'bruto',c.bruto,'comision',50,'neto',amount,'clase','charge')))),'correcta');
 select account into strict cu from amj_igdrasil_qa.config;
 insert into amj_igdrasil_qa.movimientos(cuenta,movimiento,fecha,referencia,centimos,moneda) values(cu,m,'2026-12-15',t,amount,'EUR');
 select * into strict rec from amj_igdrasil_qa.cruce where movimiento=m and estado='propuesto' and c.order_id=any(ordenes) and clave='T:'||t;
 perform amj_igdrasil_qa.resolver(gen_random_uuid(),'conciliar',m,rec.clave,rec.huella,null);
 if not exists(select from amj_igdrasil_qa.cruce where movimiento=m and estado='conciliado') then raise exception 'Tarjeta no confirmada';end if;
 update amj_igdrasil_qa.remesas set ct=ct+1 where id=t;
 if not exists(select from amj_igdrasil_qa.cruce where movimiento=m and estado='revisar') then raise exception 'Neto incorrecto aceptado';end if;
 raise exception using errcode='ZX008',message='revertir';exception when sqlstate 'ZX008' then null;end;
end $$;select count(*) prueba_persistente from amj_igdrasil_qa.lectura_tarjeta where id<0;

do $$
declare c record; t text:='po_'||replace(gen_random_uuid()::text,'-',''); n bigint:=-743111; m uuid:=gen_random_uuid();cu uuid; rec record; amount bigint;
begin
begin
 select b.stripe_payment_intent pi,b.importe_cents-b.devuelto_cents bruto,r.order_id into strict c
 from amj_pagos_private.cobros b join amj_pagos_private.reservas r on r.id=b.reserva_id
 where r.modo='test' and r.order_id is not null and b.estado in ('capturado','pagado') and b.stripe_payment_intent is not null and b.importe_cents-b.devuelto_cents>50 and not exists(select from amj_igdrasil_qa.partidas x where x.intencion=b.stripe_payment_intent) limit 1;
 amount:=c.bruto-50;
 declare lotes jsonb;begin
 lotes:=jsonb_build_array(jsonb_build_object('id',t,'moneda','eur','ct',amount,'fecha','2026-12-15','lineas',jsonb_build_array(jsonb_build_object('id','txn_'||replace(gen_random_uuid()::text,'-',''),'pi',c.pi,'bruto',c.bruto,'comision',50,'neto',amount,'clase','charge'))));
 perform amj_igdrasil_qa.importar(gen_random_uuid(),lotes);
 perform amj_igdrasil_qa.importar(gen_random_uuid(),lotes);
 if (select count(*) from amj_igdrasil_qa.remesas where id=t)<>1 then raise exception 'Duplicado';end if;
 end;
 select account into strict cu from amj_igdrasil_qa.config;
 insert into amj_igdrasil_qa.movimientos(cuenta,movimiento,fecha,referencia,centimos,moneda) values(cu,m,'2026-12-15',t,amount,'EUR');
 select * into strict rec from amj_igdrasil_qa.cruce where movimiento=m and estado='propuesto' and c.order_id=any(ordenes) and clave='T:'||t;
 perform amj_igdrasil_qa.resolver(gen_random_uuid(),'conciliar',m,rec.clave,rec.huella,null);
 if not exists(select from amj_igdrasil_qa.cruce where movimiento=m and estado='conciliado') then raise exception 'Tarjeta no confirmada';end if;
 update amj_igdrasil_qa.remesas set ct=ct+1 where id=t;
 if not exists(select from amj_igdrasil_qa.cruce where movimiento=m and estado='revisar') then raise exception 'Neto incorrecto aceptado';end if;
 raise exception using errcode='ZX008',message='revertir';exception when sqlstate 'ZX008' then null;end;
end $$;select count(*) prueba_persistente from amj_igdrasil_qa.lectura_tarjeta where id<0;

do $$
declare a record;u uuid:=gen_random_uuid();d jsonb;
begin
begin
 select * into strict a from amj_igdrasil_qa.control_documento where numero is not null and cobrado_ct>0 and previo is null limit 1;
 perform amj_igdrasil_qa.ajustar(u,'rectificar',a.clave,a.version,null,'{"base":10100,"motivo":"Rectificación de ensayo"}');
 begin
 perform amj_igdrasil_qa.ajustar(u,'anular',a.clave,a.version,null,'{"motivo":"Versión obsoleta"}');
 raise exception 'Versión duplicada';exception when others then if sqlerrm<>'STALE' then raise;end if;end;
 select * into strict a from amj_igdrasil_qa.control_documento where clave=a.clave;
 if a.nueva_base<>10100 or a.nuevo_total<>round(10100*(1+a.iva/100.0)) then raise exception 'IVA';end if;
 perform amj_igdrasil_qa.ajustar(u,'anular',a.clave,a.version,a.previo,'{"motivo":"Anulación de ensayo"}');
 select * into strict a from amj_igdrasil_qa.control_documento where clave=a.clave;
 d:=amj_igdrasil_qa.resumen_cierre('2026-12-01');
 if not exists(select from jsonb_array_elements(d->'ajustes') j where j->>'clave'=a.clave and (j->>'saldo_ct')::bigint=-a.cobrado_ct) then raise exception 'Devolución';end if;
 perform amj_igdrasil_qa.ajustar(u,'restaurar',a.clave,a.version,a.previo,'{"motivo":"Restaurar original"}');
 if not exists(select from amj_igdrasil_qa.control_documento where clave=a.clave and nuevo_total=total_ct) then raise exception 'Restauración';end if;
 raise exception using errcode='ZX009',message='revertir';exception when sqlstate 'ZX009' then null;end;
end $$;select count(*) ajustes from amj_igdrasil_qa.ajustes;

do $$declare d record;v record;u uuid:=gen_random_uuid(); i bigint; begin begin
select a.*,c.version into strict d from amj_igdrasil_qa.origenes a join amj_igdrasil_qa.control_documento c using(clave) where a.tipo='extra' and a.cliente='HELPBCN' and cardinality(a.ordenes)=0 limit 1;
select * into strict v from amj_service_private.v_kpi_ordenes where cliente=d.cliente and estado='completed' limit 1;
begin perform amj_igdrasil_qa.soportar(u,d.clave,null,jsonb_build_object('ref',-1,'version',d.version,'motivo','Origen inexistente'));raise exception 'Orden incorrecta';exception when no_data_found then null;end;
perform amj_igdrasil_qa.soportar(u,d.clave,null,jsonb_build_object('ref',v.referencia,'version',d.version,'motivo','Vínculo de prueba'));
select id into strict i from amj_igdrasil_qa.soportes where extra=d.id and retirado is null;
if not exists(select from amj_igdrasil_qa.origenes where clave=d.clave and v.order_id=any(ordenes)) then raise exception 'Sin vínculo';end if;
perform amj_igdrasil_qa.soportar(u,d.clave,i,'{}');
if exists(select from amj_igdrasil_qa.origenes where clave=d.clave and v.order_id=any(ordenes)) then raise exception 'No revertido';end if;
raise exception using errcode='ZX010',message='revertir';exception when sqlstate 'ZX010' then null;end;end$$;
select count(*) restos from amj_igdrasil_qa.soportes;

with s as materialized(select amj_igdrasil_qa.circuito('2026-12-01') j),o as (select value t from s,jsonb_array_elements(j->'ordenes')), a as (select count(*) ordenes, count(*) filter(where jsonb_array_length(t->'reservas')>0) tarjeta,count(*) filter(where t->>'canal'='individual' and t->>'cliente' is null and t->'reservas'='[]') particulares_sin_reserva,count(*) filter(where t->>'margen' is not null) margen,count(*) filter(where t->>'coste' is not null) coste,count(*) filter(where t->'justificantes'<>'[]') tickets,count(*) filter(where t->'facturas_tecnico'<>'[]') tecnico,count(*) filter(where t->'avisos'<>'[]') revisar from o)
select to_jsonb(a)||jsonb_build_object('docs',jsonb_array_length(j->'documentos'),'apuntes',jsonb_array_length(j->'apuntes'),'tarjeta_estado',j#>>'{cierre,tarjeta,estado}','sin_banco',(select count(*) from jsonb_array_elements(j->'movimientos') b where b->>'estado'='sin asignar'),'sin_orden',(select count(*) from jsonb_array_elements(j->'documentos') d where d->>'tipo'='extra' and d->'ordenes'='[]')) resumen from s,a
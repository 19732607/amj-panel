do $$declare r record;u uuid:=gen_random_uuid();begin begin
select * into strict r from amj_igdrasil_qa.cruce where estado='sin asignar' and not exists(select from amj_igdrasil_qa.revisiones) limit 1;
perform amj_igdrasil_qa.anotar(u,r.movimiento,r.huella,'Verificar justificante',null);
if not exists(select from amj_igdrasil_qa.cruce where movimiento=r.movimiento and estado='sin asignar') then raise exception 'Se alteró el saldo';end if;
begin perform amj_igdrasil_qa.anotar(u,r.movimiento,r.huella,'Versión antigua',null);raise exception 'Falta control de versión';exception when others then if sqlerrm<>'STALE' then raise;end if;end;
raise exception using errcode='ZX005',message='revertir';exception when sqlstate 'ZX005' then null;end;end$$;do $$
declare c record;r record;t bigint;u uuid;d jsonb;
begin
begin
 select b.id,b.cobrado_ct,b.total_ct,b.ordenes[1] ot,x.id cobro,x.importe into strict c
 from amj_igdrasil_qa.origenes b join amj_service_private.ingresos_cobros x on x.extra_id=b.id
 where b.total_ct=b.cobrado_ct and cardinality(b.ordenes)=1 and x.anulado_en is null and x.importe>0.01 and x.importe*100<b.total_ct limit 1;
 update amj_service_private.ingresos_cobros set anulado_en=now(),anulado_motivo='Simulación transaccional',anulado_por=creado_por where id=c.cobro;
 d:=amj_igdrasil_qa.circuito('2026-12-01',c.ot);
 if not exists(select from jsonb_array_elements(d->'documentos') j where j->>'id'=c.id::text and (j->>'pendiente')::bigint=round(c.importe*100) and (j->>'cobrado_ct')::bigint>0) then raise exception 'Saldo parcial incorrecto';end if;
 select * into strict r from amj_igdrasil_qa.apuntes where tipo='Cobro' and documento is not null and nullif(referencia,'') is not null limit 1;
 select account into strict u from amj_igdrasil_qa.config;
 insert into amj_igdrasil_qa.movimientos(cuenta,movimiento,fecha,referencia,centimos,moneda) select u,gen_random_uuid(),r.fecha,r.referencia,r.ct,'EUR' from generate_series(1,2);
 if exists(select from amj_igdrasil_qa.cruce where clave=r.clave and estado='propuesto') then raise exception 'Duplicado ambiguo';end if;
 raise exception using errcode='ZX004',message='revertir';exception when sqlstate 'ZX004' then null;end;
end $$;do $$
declare a record; b record; u uuid:=gen_random_uuid();m uuid:=gen_random_uuid();n int:=0;cu uuid;res jsonb;
begin
 begin perform public.amj_finance_circuito_qa(date '2026-12-01');raise exception 'Acceso anónimo';exception when insufficient_privilege then null;end;
 select account into strict cu from amj_igdrasil_qa.config;
 begin
 for a in select * from amj_igdrasil_qa.apuntes where tipo in ('Cobro','Pago técnico') and amj_service_private.bank_reference_key(referencia)<>'' and documento is not null order by tipo,clave loop
 insert into amj_igdrasil_qa.movimientos(cuenta,movimiento,fecha,referencia,centimos,moneda) values(cu,m,a.fecha,a.referencia,a.ct,'EUR');
 select * into strict b from amj_igdrasil_qa.cruce where movimiento=m;
 if b.estado='propuesto' then
 if b.clave is distinct from a.clave then raise exception 'Origen erróneo';end if;
 perform amj_igdrasil_qa.resolver(u,'conciliar',m,a.clave,b.huella,null);
 begin perform amj_igdrasil_qa.resolver(u,'conciliar',m,a.clave,b.huella,null);raise exception 'Duplicado';exception when others then if sqlerrm<>'STALE' then raise;end if;end;
 select * into strict b from amj_igdrasil_qa.cruce where movimiento=m;
 if b.estado<>'conciliado' then raise exception 'No conciliado';end if;
 if a.origen is not null and cardinality(a.ordenes)>0 then
 res:=amj_igdrasil_qa.circuito('2026-12-01',a.ordenes[1]);
 if not exists(select from jsonb_array_elements(res->'documentos') j where j->>'clave'=a.origen and (j->>'contrastado')::bigint>=a.ct and (j->>'pendiente')::bigint=(j->>'total_ct')::bigint-(j->>'cobrado_ct')::bigint) or jsonb_array_length(res->'ordenes')<>1 then raise exception 'Expediente incompleto';end if;
 n:=n+1;end if;
 update amj_igdrasil_qa.movimientos set centimos=centimos+1 where movimiento=m;
 select * into strict b from amj_igdrasil_qa.cruce where movimiento=m;
 if b.estado<>'revisar' then raise exception 'Rectificación omitida';end if;
 perform amj_igdrasil_qa.resolver(u,'reabrir',m,b.clave,b.huella,b.decision);
 end if;
 m:=gen_random_uuid();
 end loop;
 if n<1 then raise exception 'Falta cobro respaldado por orden';end if;
 raise exception using errcode='ZX003',message='revertir';exception when sqlstate 'ZX003' then null;end;
end $$;with r as materialized(select amj_igdrasil_qa.circuito('2026-12-01') j) select count(*) total,count(*) filter(where jsonb_array_length(t->'reservas')>0) tarjeta,count(*) filter(where t->>'margen' is not null) margen,count(*) filter(where t->>'canal'='individual' and t->>'cliente' is null and t->'reservas'='[]') particulares_sin_reserva from r,lateral jsonb_array_elements(j->'ordenes') t;
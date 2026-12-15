do $$declare a record;u uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();r text:='QA-'||b;v bigint;cu uuid;m uuid:=gen_random_uuid();p record;
begin begin
select sum(ct) into v from amj_igdrasil_qa.apuntes;
select technician_id,order_id,paid_at,reference,array_agg(id) ids,sum(round(amount*100))::bigint ct into strict a from amj_service_private.technician_settlement_payments t where not exists(select from amj_service_private.finance_links l where l.payment=t.id) group by technician_id,order_id,paid_at,reference,work_generation having count(*)>1 limit 1;
insert into amj_service_private.finance_groups(ref,original,tech,paid,cents,document,proof,actor) values(r,r,a.technician_id,'2026-12-14',a.ct,convert_to(r,'UTF8'),encode(sha256(convert_to(r,'UTF8')),'hex'),u);
insert into amj_service_private.finance_batches(id,ref,payload,applied,cents,actor) values(b,r,'{}','2026-12-14',a.ct,u);
insert into amj_service_private.finance_links(payment,batch) select unnest(a.ids),b;
if (select sum(ct) from amj_igdrasil_qa.apuntes) is distinct from v then raise exception 'Pago contado dos veces';end if;
select account into strict cu from amj_igdrasil_qa.config;
insert into amj_igdrasil_qa.movimientos(cuenta,movimiento,fecha,referencia,centimos,moneda) values(cu,m,'2026-12-14',r,-a.ct,'EUR');
select * into strict p from amj_igdrasil_qa.cruce where movimiento=m and tipo='Pago agrupado' and estado='propuesto' and a.order_id=any(ordenes);
perform amj_igdrasil_qa.resolver(u,'conciliar',m,p.clave,p.huella,null);
if (select sum(ct) from amj_igdrasil_qa.apuntes) is distinct from v then raise exception 'Conciliación duplicada';end if;
raise exception using errcode='ZX006',message='revertir';exception when sqlstate 'ZX006' then null;end;end$$;
select count(*) grupos_tras_prueba from amj_service_private.finance_groups;
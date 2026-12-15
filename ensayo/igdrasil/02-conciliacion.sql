create table amj_igdrasil_qa.facturas(
 numero text primary key, tipo text not null, referencia text not null,fecha date not null, moneda text not null, importe_ct bigint not null check(importe_ct<>0));
insert into amj_igdrasil_qa.facturas values
 ('SIM-C-001','Cobro','QA-500','2026-12-14','EUR',100000),
 ('SIM-P-001','Pago agrupado','QA-501','2026-12-14','EUR',-91600);
create table amj_igdrasil_qa.decisions(
 id bigint generated always as identity primary key, cuenta uuid not null, movimiento uuid not null, factura text not null references amj_igdrasil_qa.facturas(numero), huella text not null, actor uuid not null, creado timestamptz not null default clock_timestamp(),reabierto timestamptz, reabre uuid,foreign key (cuenta,movimiento) references amj_igdrasil_qa.movimientos);
create unique index ig_qa_mov_activo on amj_igdrasil_qa.decisions(cuenta,movimiento) where reabierto is null;
create unique index ig_qa_fac_activa on amj_igdrasil_qa.decisions(factura) where reabierto is null;
create view amj_igdrasil_qa.propuestas as
with matches as (
 select m.cuenta,m.movimiento,f.numero,count(*) over(partition by m.cuenta,m.movimiento) nm,count(*) over(partition by f.numero) nf
 from amj_igdrasil_qa.movimientos m join amj_igdrasil_qa.facturas f on
 f.fecha=m.fecha and f.importe_ct=m.centimos and f.moneda=m.moneda
 and amj_service_private.bank_reference_key(f.referencia)=amj_service_private.bank_reference_key(m.referencia)
 and amj_service_private.bank_reference_key(m.referencia)<>''
), links as (
 select m.*,x.numero, d.factura,d.huella anterior,d.id decision,md5(to_jsonb(m)::text) huella from amj_igdrasil_qa.movimientos m
 left join matches x on x.cuenta=m.cuenta and x.movimiento=m.movimiento and x.nm=1 and x.nf=1
 left join amj_igdrasil_qa.decisions d on d.cuenta=m.cuenta and d.movimiento=m.movimiento and d.reabierto is null
)
select movimiento,fecha,moneda,centimos,referencia,coalesce(factura,numero) documento,decision,huella,
 case when decision is not null then case when anterior=huella and factura=numero then 'conciliado' else 'revisar' end
 when numero is not null and not exists(select from amj_igdrasil_qa.decisions a where a.factura=links.numero and a.reabierto is null) then 'propuesto'
 else 'sin asignar' end estado from links;
create function amj_igdrasil_qa.decidir(u uuid,accion text,m uuid,doc text,firma text,prev bigint) returns void language plpgsql set search_path='' as $$
declare p record;
begin
 perform pg_advisory_xact_lock(735891010);
 perform 1 from amj_igdrasil_qa.config for update;
 select * into strict p from amj_igdrasil_qa.propuestas where movimiento=m;
 if firma is distinct from p.huella or doc is distinct from p.documento or prev is distinct from p.decision then raise exception 'STALE';end if;
 if accion='conciliar' and p.estado='propuesto' then
 insert into amj_igdrasil_qa.decisions(cuenta,movimiento,factura,huella,actor) select account,m,doc,p.huella,u from amj_igdrasil_qa.config;
 elsif accion='reabrir' and p.decision is not null then
 update amj_igdrasil_qa.decisions set reabierto=clock_timestamp(),reabre=u where id=p.decision and reabierto is null;
 else raise exception 'NOT_MATCHED';end if;
end $$;
create function amj_igdrasil_qa.panel() returns jsonb language sql set search_path='' as $$
select jsonb_build_object('fuente','Igdrasil Sandbox','entorno','AMJ-Pruebas',
 'movimientos',coalesce((select jsonb_agg(to_jsonb(p) order by fecha desc,referencia,movimiento) from amj_igdrasil_qa.propuestas p),'[]'::jsonb),
 'ultima',(select to_jsonb(l)-'actor' from amj_igdrasil_qa.lecturas l order by inicio desc limit 1),
 'correcta',(select to_jsonb(l)-'actor' from amj_igdrasil_qa.lecturas l where estado='correcta' order by inicio desc limit 1),
 'programada',coalesce((select active from cron.job where jobname='amj-igdrasil-qa-lectura'),false))
$$;
create function public.amj_finance_igdrasil_panel_qa(accion text default 'leer',mov uuid default null,doc text default null,firma text default null,prev bigint default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=amj_service_private.ingresos_exigir_admin();
begin
 if accion='sincronizar' then perform amj_igdrasil_qa.solicitar(u);
 elsif accion in ('conciliar','reabrir') then perform amj_igdrasil_qa.decidir(u,accion,mov,doc,firma,prev);
 elsif accion is distinct from 'leer' then raise exception 'INVALID_ACTION';end if;
 perform amj_igdrasil_qa.recoger();
 return amj_igdrasil_qa.panel();
end $$;
revoke all on all functions in schema amj_igdrasil_qa from public,anon,authenticated;
revoke all on all tables in schema amj_igdrasil_qa from public,anon,authenticated;
revoke all on function public.amj_finance_igdrasil_panel_qa(text,uuid,text,text,bigint) from public,anon;
grant execute on function public.amj_finance_igdrasil_panel_qa(text,uuid,text,text,bigint) to authenticated;
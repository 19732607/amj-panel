alter table amj_service_private.finance_apuntes_banco add column revision_num integer check(revision_num>0);
create unique index finance_revision_unica on amj_service_private.finance_apuntes_banco(cierre_id,revision_num);
with orden as (select clave,row_number() over(partition by cierre_id order by fecha,centimos,clave) as num from amj_service_private.finance_apuntes_banco where documento is null and gasto_id is null)
update amj_service_private.finance_apuntes_banco b set revision_num=o.num from orden o where b.clave=o.clave;
create table amj_service_private.finance_stripe_cortes(
 instante timestamptz primary key default now(),desde date not null,cobros bigint not null,devoluciones bigint not null,costes bigint not null,neto bigint not null,remesas integer not null,
 check(cobros-devoluciones-costes=neto and least(cobros,devoluciones,costes,remesas)>=0));
alter table amj_service_private.finance_stripe_cortes enable row level security;
revoke all on amj_service_private.finance_stripe_cortes from public,anon,authenticated;
create function amj_service_private.finance_contrastar_lectura(cuentas jsonb,movs jsonb,fin text) returns jsonb language sql stable set search_path='' as $$
with a as (select (x->>'id')::uuid cuenta,round((x->>'saldo')::numeric*100)::bigint saldo,(x->>'fecha')::date fecha from jsonb_array_elements(cuentas)x where x->>'fin'=$3),
lim as (select min(c.desde) inicio,max(c.hasta) ultimo from amj_service_private.finance_cierres_banco c join a using(cuenta)),
base as (select c.cierre,a.saldo,a.fecha,lim.* from lim,a join amj_service_private.finance_cierres_banco c using(cuenta) where c.hasta=lim.ultimo),
m as (select x->>'id' id,(x->>'fecha')::date f,round((x->>'importe')::numeric*100)::bigint ct from jsonb_array_elements(movs)x,a,lim where x->>'cuenta'=a.cuenta::text and (x->>'fecha')::date>=lim.inicio),
prev as (select b.movimiento id,b.fecha f,b.centimos ct from amj_service_private.finance_apuntes_banco b join a using(cuenta)),
dif as ((select * from prev except all select * from m) union all (select * from m where f<=(select ultimo from lim) except all select * from prev)),
nuevos as (select m.* from m,lim where f>ultimo)
select jsonb_build_object('cambios', (select count(*) from dif),'hasta',ultimo,'nuevos',(select count(*) from nuevos),'diferencia',saldo-cierre-coalesce((select sum(ct) from nuevos where f<=fecha),0),'desfase',fecha is null or fecha<ultimo or exists(select from nuevos where f>fecha),'duplicados',exists(select from m group by id having count(*)>1)) from base;
$$;
revoke all on function amj_service_private.finance_contrastar_lectura(jsonb,jsonb,text) from public,anon,authenticated;
create or replace function public.amj_admin_cierre_banco() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform amj_service_private.ingresos_exigir_admin();
 return (select jsonb_build_object('cuentas',(select jsonb_agg(a-'id') from jsonb_array_elements(l.cuentas) a),'instante',l.instante,'stripe',(select to_jsonb(t) from amj_service_private.finance_stripe_cortes t order by instante desc limit 1),'contraste',amj_service_private.finance_contrastar_lectura(l.cuentas,l.movimientos,i.terminacion),'fin',i.terminacion,'cierres',coalesce((
 select jsonb_agg(jsonb_build_object('desde',c.desde,'hasta',c.hasta,'apertura',c.apertura,'cierre',c.cierre,'abonos',c.abonos,'cargos',c.cargos,'numero',c.numero,'filas',(
 select jsonb_agg(jsonb_build_object('num',b.revision_num,'fecha',b.fecha,'ct',b.centimos,'concepto',regexp_replace(b.concepto,'[0-9]{7,}','…','g'),'clave',b.clave,'gasto',b.gasto_id is not null,'doc',b.documento,'fuente',b.fuente,'nota',b.justificacion) order by b.revision_num nulls last,b.fecha,b.movimiento) from amj_service_private.finance_apuntes_banco b where b.cierre_id=c.id)) order by c.hasta desc)
 from amj_service_private.finance_cierres_banco c where c.fin=i.terminacion and exists(select from jsonb_array_elements(l.cuentas) a where a->>'id'=c.cuenta::text)), '[]'::jsonb))
 from amj_service_private.finance_igdrasil_live i join amj_service_private.finance_santander_lecturas l on i.connection_id=l.conexion);
end; $$;
revoke all on function public.amj_admin_cierre_banco() from public,anon,authenticated;
grant execute on function public.amj_admin_cierre_banco() to authenticated;


-- AMJ-Pruebas, exclusivamente datos de Igdrasil Sandbox.
do $$ begin
 if not exists(select 1 from amj_igdrasil_qa.config where company='7b5fa844-0790-49cc-abca-85dcc81ea1f2' and account is not null) then raise exception 'Sandbox required'; end if;
end $$;
create table amj_igdrasil_qa.lecturas(
 id bigint primary key, inicio timestamptz not null default clock_timestamp(), origen text not null check(origen in ('automatica','manual')), actor uuid, fin timestamptz, estado text default 'pendiente' not null, total integer, nuevos integer, cambios integer, saldo_ct bigint, moneda text, fecha_saldo date);
create function amj_igdrasil_qa.recoger() returns void language plpgsql set search_path='' as $$
declare j record; b jsonb; ok boolean;
begin
 for j in select l.id,l.inicio,r.status_code,r.content,r.created from amj_igdrasil_qa.lecturas l left join net._http_response r on r.id=l.id where l.fin is null for update of l loop
 if j.created is null and j.inicio>now()-interval '6 minutes' then continue; end if;
 begin
 b:=case when j.status_code=200 then j.content::jsonb end;
 ok:=coalesce(b->>'state'='connected' and b->>'accounts'='1' and b#>>'{result,total}' is not null,false);
 update amj_igdrasil_qa.lecturas set fin=coalesce(j.created,now()),estado=case when ok then 'correcta' when j.created is null then 'sin respuesta' when b->>'awaitingImport'='true' then 'en preparación' else 'revisar' end,
 total=(b#>>'{result,total}')::int,nuevos=(b#>>'{result,inserted}')::int,cambios=(b#>>'{result,changed}')::int,
 saldo_ct=case when b#>>'{balance,currency}'=b->>'currency' then ((b#>>'{balance,amount}')::numeric*100)::bigint end,moneda=b->>'currency',fecha_saldo=(b#>>'{balance,date}')::date where id=j.id;
 exception when data_exception then update amj_igdrasil_qa.lecturas set fin=now(),estado='respuesta inválida' where id=j.id; end;
 end loop;
end $$;
create function amj_igdrasil_qa.solicitar(p_actor uuid default null) returns bigint language plpgsql set search_path='' as $$
declare k bigint;
begin
 perform pg_advisory_xact_lock(735891010);
 perform amj_igdrasil_qa.recoger();
 select id into k from amj_igdrasil_qa.lecturas where fin is null or inicio>now()-interval '60 seconds' order by inicio desc limit 1;
 if found then return k;end if;
 k:=amj_igdrasil_qa.run('read');
 insert into amj_igdrasil_qa.lecturas(id,origen,actor) values(k,case when p_actor is null then 'automatica' else 'manual' end,p_actor);
 return k;
end $$;
revoke all on all functions in schema amj_igdrasil_qa from public,anon,authenticated;
select cron.schedule('amj-igdrasil-qa-lectura','15 3,9,15,21 * * *','select amj_igdrasil_qa.solicitar()');
select cron.schedule('amj-igdrasil-qa-resultado','*/5 * * * *','select amj_igdrasil_qa.recoger() where exists(select from amj_igdrasil_qa.lecturas where fin is null)');
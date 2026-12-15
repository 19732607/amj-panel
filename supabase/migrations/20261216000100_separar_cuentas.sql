alter table amj_service_private.finance_igdrasil_live add column terminacion text check(terminacion ~ '^[0-9]{4}$');
create or replace function public.amj_finance_igdrasil_config() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform amj_service_private.ingresos_exigir_admin();
 return (select jsonb_build_object('razon',e.razon,'nif',e.nif,'company',i.company_id,'connection',i.connection_id,'terminacion',i.terminacion)
 from amj_facturacion.emisor e left join amj_service_private.finance_igdrasil_live i on i.singleton where e.singleton);
end; $$;

create table amj_service_private.finance_santander_lecturas(
 conexion uuid primary key, instante timestamptz not null default now(), cuentas jsonb not null, movimientos jsonb not null
);
alter table amj_service_private.finance_santander_lecturas enable row level security;
revoke all on amj_service_private.finance_santander_lecturas from public,anon,authenticated;
create function public.amj_finance_santander_lectura(conexion_id uuid, cuentas_json jsonb, movimientos_json jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists (select 1 from amj_service_private.finance_igdrasil_live where connection_id=conexion_id) or jsonb_typeof(cuentas_json)<>'array' or jsonb_typeof(movimientos_json)<>'array' then raise exception 'LECTURA_INVALIDA'; end if;
 insert into amj_service_private.finance_santander_lecturas(conexion,cuentas,movimientos) values(conexion_id,cuentas_json,movimientos_json)
 on conflict (conexion) do update set instante=now(),cuentas=excluded.cuentas,movimientos=excluded.movimientos;
end; $$;
revoke all on function public.amj_finance_santander_lectura(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.amj_finance_santander_lectura(uuid,jsonb,jsonb) to service_role;
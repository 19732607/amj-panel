create table amj_service_private.finance_igdrasil_live (
 singleton boolean primary key default true check(singleton),
 company_id uuid not null, connection_id uuid not null, creado timestamptz not null default now()
);
alter table amj_service_private.finance_igdrasil_live enable row level security;
revoke all on amj_service_private.finance_igdrasil_live from public,anon,authenticated;
create function public.amj_finance_igdrasil_config() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform amj_service_private.ingresos_exigir_admin();
 return (select jsonb_build_object('razon',e.razon,'nif',e.nif,'company',i.company_id,'connection',i.connection_id)
 from amj_facturacion.emisor e left join amj_service_private.finance_igdrasil_live i on i.singleton where e.singleton);
end; $$;
revoke all on function public.amj_finance_igdrasil_config() from public,anon,authenticated;
grant execute on function public.amj_finance_igdrasil_config() to authenticated;
create function public.amj_finance_igdrasil_enlace(empresa uuid,conexion uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 insert into amj_service_private.finance_igdrasil_live(singleton,company_id,connection_id) values(true,empresa,conexion)
 on conflict (singleton) do update set connection_id=excluded.connection_id,creado=now()
 where finance_igdrasil_live.company_id=excluded.company_id;
 if not found then raise exception 'EMPRESA_DISTINTA'; end if;
end; $$;
revoke all on function public.amj_finance_igdrasil_enlace(uuid,uuid) from public,anon,authenticated;
grant execute on function public.amj_finance_igdrasil_enlace(uuid,uuid) to service_role;
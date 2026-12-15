alter table amj_service_private.finance_apuntes_banco add column clave uuid not null default gen_random_uuid() unique, add column gasto_id uuid unique references amj_service_private.gastos_extra(id);
create function public.amj_admin_banco_gasto(p_clave uuid,p_proveedor text,p_categoria text,p_concepto text) returns jsonb language plpgsql security definer set search_path='' as $$
declare b amj_service_private.finance_apuntes_banco; resultado jsonb;
begin
 perform amj_service_private.ingresos_exigir_admin();
 select * into strict b from amj_service_private.finance_apuntes_banco where clave=p_clave for update;
 if b.centimos>=0 or b.documento is not null then raise exception 'NO_ES_GASTO_PENDIENTE'; end if;
 if b.gasto_id is not null then return jsonb_build_object('id',b.gasto_id,'resultado','sin_cambios');end if;
 if exists(select from amj_service_private.gastos_extra_presentados g where g.fecha_operacion=b.fecha and g.importe=-b.centimos/100.0) then raise exception 'REVISAR_POSIBLE_DUPLICADO';end if;
 resultado:=public.amj_admin_gasto_extra_guardar(p_clave,b.fecha,null,p_categoria,p_proveedor,p_concepto,-b.centimos/100.0,'IGD-'||p_clave,'extracto');
 if resultado->>'id' is null then raise exception 'GASTO_NO_GUARDADO';end if;
 update amj_service_private.finance_apuntes_banco set gasto_id=(resultado->>'id')::uuid,justificacion=p_concepto where clave=p_clave;
 return resultado;
end;$$;
revoke all on function public.amj_admin_banco_gasto(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.amj_admin_banco_gasto(uuid,text,text,text) to authenticated;
create or replace function public.amj_admin_cierre_banco() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform amj_service_private.ingresos_exigir_admin();
 return (select jsonb_build_object('cuentas',(select jsonb_agg(a-'id') from jsonb_array_elements(l.cuentas) a),'instante',l.instante,'fin',i.terminacion,'cierres',coalesce((
 select jsonb_agg(jsonb_build_object('desde',c.desde,'hasta',c.hasta,'apertura',c.apertura,'cierre',c.cierre,'abonos',c.abonos,'cargos',c.cargos,'numero',c.numero,'filas',(
 select jsonb_agg(jsonb_build_object('fecha',b.fecha,'ct',b.centimos,'concepto',regexp_replace(b.concepto,'[0-9]{7,}','…','g'),'clave',b.clave,'gasto',b.gasto_id is not null,'doc',b.documento,'fuente',b.fuente,'nota',b.justificacion) order by b.fecha desc,b.movimiento) from amj_service_private.finance_apuntes_banco b where b.cierre_id=c.id)) order by c.hasta desc)
 from amj_service_private.finance_cierres_banco c where c.fin=i.terminacion and exists(select from jsonb_array_elements(l.cuentas) a where a->>'id'=c.cuenta::text)), '[]'::jsonb))
 from amj_service_private.finance_igdrasil_live i join amj_service_private.finance_santander_lecturas l on i.connection_id=l.conexion);
end; $$;
revoke all on function public.amj_admin_cierre_banco() from public,anon,authenticated;
grant execute on function public.amj_admin_cierre_banco() to authenticated;

create table amj_facturacion.emitidas_externas (
 numero text primary key,cliente text not null,fecha date not null,base_ct bigint not null,iva_ct bigint not null,total_ct bigint not null check(total_ct=base_ct+iva_ct),detalle text not null,archivo text not null, conciliada boolean not null default false, registrada timestamptz not null default now());
alter table amj_facturacion.emitidas_externas enable row level security;
revoke all on amj_facturacion.emitidas_externas from public,anon,authenticated;
create function public.amj_admin_facturas_externas(p_cliente text,p_desde date,p_hasta date) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform amj_service_private.ingresos_exigir_admin();
 return (select coalesce(jsonb_agg(to_jsonb(d) order by d.fecha desc),'[]'::jsonb) from amj_facturacion.emitidas_externas d where cliente=p_cliente and fecha between p_desde and p_hasta);
end;$$;
revoke all on function public.amj_admin_facturas_externas(text,date,date) from public,anon,authenticated;
grant execute on function public.amj_admin_facturas_externas(text,date,date) to authenticated;
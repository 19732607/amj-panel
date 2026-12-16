create table amj_service_private.finance_soporte (
 clave uuid primary key references amj_service_private.finance_apuntes_banco(clave),
 huella bytea unique not null, pdf bytea not null check(octet_length(pdf) between 6 and 5242880),
 incorporado_por uuid not null, incorporado timestamptz not null default now(),verificado_por uuid,verificado timestamptz,
 numero text, fecha date, total_ct bigint, emisor text,
 check(verificado is null or (numero is not null and fecha is not null and total_ct>0 and emisor is not null and verificado_por is not null))
);
create unique index finance_soporte_unico on amj_service_private.finance_soporte(lower(btrim(emisor)),lower(btrim(numero)),extract(year from fecha)) where verificado is not null;
alter table amj_service_private.finance_soporte enable row level security;
revoke all on amj_service_private.finance_soporte from public,anon,authenticated,service_role;

create function public.amj_admin_soporte(p_clave uuid,p_accion text,p_datos jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=amj_service_private.ingresos_exigir_admin(); b amj_service_private.finance_apuntes_banco; s amj_service_private.finance_soporte; archivo bytea; num text; proveedor text; dia date; ct bigint;
begin
 select * into strict b from amj_service_private.finance_apuntes_banco where clave=p_clave and gasto_id is not null and centimos<0 for update;
 select * into s from amj_service_private.finance_soporte where clave=p_clave;
 if p_accion='adjuntar' then
   if s.clave is not null or length(p_datos->>'pdf')>6990508 then raise exception 'REVISAR_ARCHIVO';end if;
   archivo:=decode(p_datos->>'pdf','base64');
   if archivo is null or octet_length(archivo)>5242880 or substring(archivo from 1 for 5)<>decode('255044462d','hex') or position(decode('2525454f46','hex') in substring(archivo from greatest(octet_length(archivo)-1024,1)))=0 then raise exception 'PDF_NO_VALIDO';end if;
   insert into amj_service_private.finance_soporte(clave,huella,pdf,incorporado_por) values(p_clave,sha256(archivo),archivo,u);
 elsif s.clave is null then raise exception 'FALTA_PDF';
 elsif p_accion='descargar' then return jsonb_build_object('pdf',encode(s.pdf,'base64'));
 elsif p_accion='verificar' and s.verificado is null then
   num:=nullif(btrim(p_datos->>'numero'),''); proveedor:=nullif(btrim(p_datos->>'emisor'),'');dia:=(p_datos->>'fecha')::date;ct:=(p_datos->>'ct')::bigint;
   if ct is distinct from -b.centimos or dia is null or dia>(now() at time zone 'Europe/Madrid')::date or num is null or proveedor is null or length(num)>100 or length(proveedor)>150 or (p_datos->>'huella') is distinct from encode(s.huella,'hex') then raise exception 'DATOS_NO_COINCIDEN';end if;
   update amj_service_private.finance_soporte set numero=num,emisor=proveedor,fecha=dia,total_ct=ct,verificado_por=u,verificado=now() where clave=p_clave;
 else raise exception 'ACCION_NO_VALIDA';end if;
 return jsonb_build_object('ok',true);
exception when unique_violation then raise exception 'DOCUMENTO_DUPLICADO';
end;$$;
revoke all on function public.amj_admin_soporte(uuid,text,jsonb) from public,anon;
grant execute on function public.amj_admin_soporte(uuid,text,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.amj_admin_cierre_banco()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 perform amj_service_private.ingresos_exigir_admin();
 return (select jsonb_build_object('cuentas',(select jsonb_agg(a-'id') from jsonb_array_elements(l.cuentas) a),'instante',l.instante,'stripe',(select to_jsonb(t) from amj_service_private.finance_stripe_cortes t order by instante desc limit 1),'contraste',amj_service_private.finance_contrastar_lectura(l.cuentas,l.movimientos,i.terminacion),'fin',i.terminacion,'cierres',coalesce((
 select jsonb_agg(jsonb_build_object('desde',c.desde,'hasta',c.hasta,'apertura',c.apertura,'cierre',c.cierre,'abonos',c.abonos,'cargos',c.cargos,'numero',c.numero,'filas',(
 select jsonb_agg(jsonb_build_object('num',b.revision_num,'fecha',b.fecha,'ct',b.centimos,'concepto',regexp_replace(b.concepto,'[0-9]{7,}','…','g'),'clave',b.clave,'gasto',b.gasto_id is not null,'doc',b.documento,'fuente',b.fuente,'nota',b.justificacion,'proveedor',(select g.proveedor from amj_service_private.gastos_extra_presentados g where g.id=b.gasto_id),'soporte',(select jsonb_build_object('huella',encode(s.huella,'hex'),'numero',s.numero,'verificado',s.verificado,'fecha',s.fecha,'emisor',s.emisor) from amj_service_private.finance_soporte s where s.clave=b.clave)) order by b.revision_num nulls last,b.fecha,b.movimiento) from amj_service_private.finance_apuntes_banco b where b.cierre_id=c.id)) order by c.hasta desc)
 from amj_service_private.finance_cierres_banco c where c.fin=i.terminacion and exists(select from jsonb_array_elements(l.cuentas) a where a->>'id'=c.cuenta::text)), '[]'::jsonb))
 from amj_service_private.finance_igdrasil_live i join amj_service_private.finance_santander_lecturas l on i.connection_id=l.conexion);
end; $function$
;

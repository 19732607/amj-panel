create table amj_service_private.finance_bandeja(
 id uuid primary key default gen_random_uuid(), alta timestamptz not null default now(),
 mensaje text check(mensaje ~ '^[0-9a-f]{12,32}$'), nombre text not null check(length(nombre) between 1 and 200),
 emisor text check(length(emisor)<=150), numero text check(length(numero)<=100), fecha date,
 total_ct bigint check(total_ct>0), nif text check(length(nif)<=25), base_ct bigint, iva_ct bigint,
 pdf bytea, huella bytea unique, incorporado_por uuid, asignado uuid unique references amj_service_private.finance_soporte(clave),
 check(mensaje is not null or pdf is not null), unique(mensaje,nombre)
);
alter table amj_service_private.finance_bandeja enable row level security;
revoke all on amj_service_private.finance_bandeja from public,anon,authenticated;

create function amj_service_private.finance_recibir(p jsonb, usuario uuid default null) returns uuid
language plpgsql set search_path='' as $$
declare f bytea; h bytea; ident uuid; msg text:=nullif(p->>'mensaje',''); nom text:=btrim(p->>'nombre');
begin
 if usuario is null and msg is null then raise exception 'ORIGEN';end if;
 if usuario is not null and msg is not null then raise exception 'ORIGEN';end if;
 if p->>'pdf' is not null then
  if length(p->>'pdf')>6990508 then raise exception 'TAMAÑO';end if;
  f:=decode(p->>'pdf','base64');
  if octet_length(f)>5242880 or substring(f from 1 for 5)<>decode('255044462d','hex') or position(decode('2525454f46','hex') in substring(f from greatest(octet_length(f)-1024,1)))=0 then raise exception 'PDF_NO_VALIDO';end if;
  h:=sha256(f);
  if exists(select from amj_service_private.finance_soporte where huella=h) then return null;end if;
 end if;
 insert into amj_service_private.finance_bandeja as b(mensaje,nombre,emisor,numero,fecha,total_ct,nif,base_ct,iva_ct,pdf,huella,incorporado_por)
 values(msg,nom,nullif(btrim(p->>'emisor'),''),nullif(btrim(p->>'numero'),''),(p->>'fecha')::date,(p->>'total_ct')::bigint,nullif(btrim(p->>'nif'),''),(p->>'base_ct')::bigint,(p->>'iva_ct')::bigint,f,h,usuario)
 on conflict(huella) do update set mensaje=excluded.mensaje,emisor=excluded.emisor,numero=excluded.numero,fecha=excluded.fecha,total_ct=excluded.total_ct,nif=excluded.nif,base_ct=excluded.base_ct,iva_ct=excluded.iva_ct
 where b.mensaje is null and excluded.mensaje is not null and b.asignado is null returning id into ident;
 return ident;
exception when unique_violation then return null;
end $$;
revoke all on function amj_service_private.finance_recibir(jsonb,uuid) from public,anon,authenticated;

create view amj_service_private.finance_cruce with(security_invoker=true) as
select b.id,a.clave,a.fecha,a.centimos,g.proveedor,a.justificacion,
 (b.total_ct=-a.centimos and b.fecha between a.fecha-45 and a.fecha+7 and b.fecha<=current_date and b.numero is not null and b.pdf is not null
 and not exists(select from amj_service_private.finance_bandeja ot where ot.id<>b.id and lower(ot.numero)=lower(b.numero) and (lower(ot.emisor)=lower(b.emisor) or upper(ot.nif)=upper(b.nif)))
 and not exists(select from amj_service_private.finance_soporte s where lower(s.emisor)=lower(b.emisor) and lower(s.numero)=lower(b.numero))) apto
from amj_service_private.finance_bandeja b join amj_service_private.finance_apuntes_banco a on a.centimos<0
join amj_service_private.gastos_extra_presentados g on g.id=a.gasto_id
where b.asignado is null and a.justificacion ilike '%factura recibida%' and not exists(select from amj_service_private.finance_soporte s where s.clave=a.clave or s.huella=b.huella)
and regexp_replace(lower(b.emisor),'[^[:alnum:]]','','g')=regexp_replace(lower(g.proveedor),'[^[:alnum:]]','','g') and length(btrim(b.emisor))>=4;
revoke all on amj_service_private.finance_cruce from public,anon,authenticated;

create function public.amj_admin_bandeja(p_accion text,p_datos jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=amj_service_private.ingresos_exigir_admin(); b amj_service_private.finance_bandeja; k uuid;
begin
 if p_accion='listar' then
 return (select coalesce(jsonb_agg(t order by t.alta desc),'[]') from (
 select d.id,d.alta,d.nombre,d.mensaje,d.emisor,d.numero,d.fecha,d.total_ct,d.base_ct,d.iva_ct,d.nif,d.pdf is not null archivo,
 (select jsonb_agg(jsonb_build_object('clave',c.clave,'fecha',c.fecha,'ct',-c.centimos,'nota',c.justificacion,'apto',coalesce(c.apto,false))) from amj_service_private.finance_cruce c where c.id=d.id) cruces
 from amj_service_private.finance_bandeja d where d.asignado is null and not exists(select from amj_service_private.finance_soporte s where s.huella=d.huella)
 order by alta desc limit 100 offset greatest(0,coalesce((p_datos->>'desde')::int,0))) t);
 elsif p_accion='subir' then
 return jsonb_build_object('id',amj_service_private.finance_recibir(jsonb_build_object('nombre',p_datos->>'nombre','pdf',p_datos->>'pdf'),u));
 end if;
 select * into strict b from amj_service_private.finance_bandeja where id=(p_datos->>'id')::uuid and asignado is null for update;
 if p_accion='descargar' and b.pdf is not null then return jsonb_build_object('pdf',encode(b.pdf,'base64'));
 elsif p_accion='datos' and b.mensaje is null then
 update amj_service_private.finance_bandeja set emisor=nullif(trim(p_datos->>'emisor'),''),numero=nullif(trim(p_datos->>'numero'),''),fecha=(p_datos->>'fecha')::date,total_ct=(p_datos->>'total_ct')::bigint where id=b.id;
 elsif p_accion='vincular' then
 select clave into strict k from amj_service_private.finance_cruce where id=b.id and apto;
 if k is distinct from (p_datos->>'clave')::uuid or (select count(*) from amj_service_private.finance_cruce where clave=k and apto)<>1 then raise exception 'REVISAR';end if;
 perform public.amj_admin_soporte(k,'adjuntar',jsonb_build_object('pdf',encode(b.pdf,'base64')));
 update amj_service_private.finance_bandeja set asignado=k where id=b.id;
 else raise exception 'ACCION';end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.amj_admin_bandeja(text,jsonb) from public,anon;
grant execute on function public.amj_admin_bandeja(text,jsonb) to authenticated;
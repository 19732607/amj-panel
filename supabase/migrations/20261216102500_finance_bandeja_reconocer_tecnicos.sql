create view amj_service_private.finance_tecnico_pagado with(security_invoker=true) as
select d.id,min(a.fecha) dia
from amj_service_private.finance_bandeja d
join amj_service_private.technician_invoices t on t.full_number=d.numero and t.total_cents=d.total_ct and t.issue_date=d.fecha and not coalesce(t.prueba,false)
and upper(trim(t.fiscal->>'nif'))=upper(trim(d.nif)) and t.paid_at is not null
join amj_service_private.finance_apuntes_banco a on a.factura_id=t.id and a.centimos=-d.total_ct
group by d.id having count(*)=1;
revoke all on amj_service_private.finance_tecnico_pagado from public,anon,authenticated;
create or replace view amj_service_private.finance_cruce with(security_invoker=true) as
select b.id,a.clave,a.fecha,a.centimos,g.proveedor,a.justificacion,
 (b.total_ct=-a.centimos and b.fecha between a.fecha-45 and a.fecha+7 and b.fecha<=current_date and b.numero is not null and b.pdf is not null
 and not exists(select from amj_service_private.finance_bandeja ot where ot.id<>b.id and lower(ot.numero)=lower(b.numero) and (lower(ot.emisor)=lower(b.emisor) or upper(ot.nif)=upper(b.nif)))
 and not exists(select from amj_service_private.finance_soporte s where lower(s.emisor)=lower(b.emisor) and lower(s.numero)=lower(b.numero))) apto
from amj_service_private.finance_bandeja b join amj_service_private.finance_apuntes_banco a on a.centimos<0
join amj_service_private.gastos_extra_presentados g on g.id=a.gasto_id
where b.asignado is null and not exists(select from amj_service_private.finance_tecnico_pagado tp where tp.id=b.id) and a.justificacion ilike '%factura recibida%' and not exists(select from amj_service_private.finance_soporte s where s.clave=a.clave or s.huella=b.huella)
and regexp_replace(lower(b.emisor),'[^[:alnum:]]','','g')=regexp_replace(lower(g.proveedor),'[^[:alnum:]]','','g') and length(btrim(b.emisor))>=4;
revoke all on amj_service_private.finance_cruce from public,anon,authenticated;

create or replace function public.amj_admin_bandeja(p_accion text,p_datos jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=amj_service_private.ingresos_exigir_admin(); b amj_service_private.finance_bandeja; k uuid;
begin
 if p_accion='listar' then
 return (select coalesce(jsonb_agg(t order by t.alta desc),'[]') from (
 select (select dia from amj_service_private.finance_tecnico_pagado tp where tp.id=d.id) pagado,d.id,d.alta,d.nombre,d.mensaje,d.emisor,d.numero,d.fecha,d.total_ct,d.base_ct,d.iva_ct,d.nif,d.pdf is not null archivo,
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

-- FINANCE · vínculos documentales excepcionales. No crea gastos, facturas, ni pagos.
-- Conserva el circuito ordinario finance_soporte; los vínculos a fuentes existentes
-- cubren pagos de técnico, recibos sin número, anticipos históricos y USD.
create table amj_service_private.finance_documental (
  bandeja_id uuid primary key references amj_service_private.finance_bandeja(id),
  moneda text not null check (moneda in ('EUR','USD')),
  total_original_ct bigint not null check (total_original_ct > 0),
  anotado_por uuid not null,
  anotado_en timestamptz not null default now(),
  confirmado_por uuid,
  confirmado_en timestamptz,
  check ((confirmado_por is null) = (confirmado_en is null))
);
create table amj_service_private.finance_documental_pagos (
  id uuid primary key default gen_random_uuid(),
  bandeja_id uuid not null references amj_service_private.finance_documental(bandeja_id),
  clave_banco uuid unique references amj_service_private.finance_apuntes_banco(clave),
  salida_historica uuid unique references amj_service_private.tesoreria_salidas_conciliadas(id)
    check (num_nonnulls(clave_banco,salida_historica)=1),
  importe_ct bigint not null check(importe_ct>0),
  fecha date not null,
  origen text not null check(origen in ('tecnico','extracto','historico')),
  check ((origen='historico')=(salida_historica is not null))
);
alter table amj_service_private.finance_documental enable row level security;
alter table amj_service_private.finance_documental_pagos enable row level security;
revoke all on amj_service_private.finance_documental, amj_service_private.finance_documental_pagos from public, anon, authenticated;
create index finance_documental_pagos_bandeja_idx on amj_service_private.finance_documental_pagos(bandeja_id);

create view amj_service_private.finance_documental_candidatos with (security_invoker=true) as
with pendientes as (
  select b.*,d.moneda,d.total_original_ct
  from amj_service_private.finance_bandeja b
  left join amj_service_private.finance_documental d on d.bandeja_id=b.id
  where b.asignado is null and d.confirmado_en is null and b.pdf is not null and b.huella is not null
    and b.fecha is not null and b.fecha<=current_date and b.emisor is not null
    and (b.total_ct>0 or (d.moneda='USD' and d.total_original_ct>0))
    and not exists(select 1 from amj_service_private.finance_soporte s where s.huella=b.huella
      or (b.numero is not null and lower(s.numero)=lower(b.numero) and lower(s.emisor)=lower(b.emisor)))
    and not exists(select 1 from amj_service_private.finance_bandeja o
      join amj_service_private.finance_documental v on v.bandeja_id=o.id and v.confirmado_en is not null
      where o.id<>b.id and b.numero is not null and lower(o.numero)=lower(b.numero)
        and (lower(o.emisor)=lower(b.emisor) or (b.nif is not null and upper(o.nif)=upper(b.nif))))
)
select b.id bandeja_id,a.clave fuente_id,
  case when a.factura_id is not null then 'tecnico' else 'extracto' end origen,
  a.fecha, -a.centimos importe_ct, a.documento referencia
from pendientes b join amj_service_private.finance_apuntes_banco a
  on a.centimos<0 and a.fecha between b.fecha-45 and b.fecha+45
where not exists(select 1 from amj_service_private.finance_soporte s where s.clave=a.clave)
  and not exists(select 1 from amj_service_private.finance_documental_pagos p where p.clave_banco=a.clave)
  and (
    (a.factura_id is not null and b.total_ct=-a.centimos and exists(
      select 1 from amj_service_private.technician_invoices t
      join amj_service_private.finance_tecnico_pagado v on v.id=b.id
      where t.id=a.factura_id and t.full_number=b.numero and t.total_cents=b.total_ct
      and t.issue_date=b.fecha and t.paid_at is not null and not coalesce(t.prueba,false)
      and upper(trim(t.fiscal->>'nif'))=upper(trim(b.nif))))
    or (a.factura_id is null and b.mensaje is not null and a.fuente=b.mensaje
      and a.documento is not null and a.justificacion is not null
      and ((b.numero is not null and lower(a.documento)=lower(b.numero))
        or (b.numero is null and b.total_ct=-a.centimos)))
  )
union all
select b.id,h.id,'historico',h.fecha_operacion,h.importe_ct,h.factura
from pendientes b join amj_service_private.tesoreria_salidas_conciliadas h
  on h.clase='factura' and h.extra_ct=0 and h.importe_ct>0
  and b.numero is not null and lower(b.numero)=lower(h.factura)
  and h.fecha_operacion between b.fecha-45 and b.fecha+45
  and regexp_replace(translate(lower(b.emisor),'áéíóúüñ','aeiouun'),'[^[:alnum:]]','','g')
     =regexp_replace(translate(lower(h.proveedor),'áéíóúüñ','aeiouun'),'[^[:alnum:]]','','g')
where b.total_ct>0 and nullif(h.fuente,'') is not null and nullif(h.evidencia,'') is not null
  and not exists(select 1 from amj_service_private.finance_documental_pagos p where p.salida_historica=h.id)
  and not exists(select 1 from amj_service_private.finance_apuntes_banco a
       where a.fecha=h.fecha_operacion and a.centimos=-h.importe_ct and lower(a.documento)=lower(h.factura));

revoke all on amj_service_private.finance_documental_candidatos from public, anon, authenticated;
-- El servidor vuelve a calcular las propuestas y devuelve los importes de los registros reales.

-- Comprueba que cada apunte registrado sigue siendo el mismo que se cotejó.
create function amj_service_private.finance_documental_vigente(p_id uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from amj_service_private.finance_documental_pagos p where p.bandeja_id=p_id)
 and not exists(select 1 from amj_service_private.finance_documental_pagos p
   left join amj_service_private.finance_apuntes_banco a on a.clave=p.clave_banco
   left join amj_service_private.tesoreria_salidas_conciliadas h on h.id=p.salida_historica
   where p.bandeja_id=p_id and (
     p.clave_banco is not null and (a.centimos is distinct from -p.importe_ct or a.fecha is distinct from p.fecha)
     or p.salida_historica is not null and (h.importe_ct is distinct from p.importe_ct or h.fecha_operacion is distinct from p.fecha or h.clase is distinct from 'factura')
   ));
$$;
revoke all on function amj_service_private.finance_documental_vigente(uuid) from public,anon,authenticated;
create function amj_service_private.finance_documental_estado(p_id uuid) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object(
   'id',b.id,'moneda',coalesce(v.moneda,case when b.total_ct is not null then 'EUR' end),
   'total_original_ct',coalesce(v.total_original_ct,b.total_ct),
   'confirmado',v.confirmado_en is not null,'confirmado_en',v.confirmado_en,
   'vigente',case when v.confirmado_en is not null then amj_service_private.finance_documental_vigente(b.id) end,
   'pagos',case when v.confirmado_en is not null then coalesce((
      select jsonb_agg(jsonb_build_object('id',coalesce(p.clave_banco,p.salida_historica),'origen',p.origen,'fecha',p.fecha,'ct',p.importe_ct) order by p.fecha,p.id)
      from amj_service_private.finance_documental_pagos p where p.bandeja_id=b.id),'[]'::jsonb)
   else coalesce((select jsonb_agg(jsonb_build_object('id',c.fuente_id,'origen',c.origen,'fecha',c.fecha,'ct',c.importe_ct,'referencia',c.referencia) order by c.fecha,c.fuente_id)
      from amj_service_private.finance_documental_candidatos c where c.bandeja_id=b.id),'[]'::jsonb) end,
   'disponible',b.asignado is null and b.pdf is not null and not exists(select 1 from amj_service_private.finance_soporte s where s.huella=b.huella),
   'ambiguo',exists(select 1 from amj_service_private.finance_documental_candidatos c
      join amj_service_private.finance_documental_candidatos x on x.fuente_id=c.fuente_id and x.origen=c.origen and x.bandeja_id<>c.bandeja_id
      where c.bandeja_id=b.id)
 )
 from amj_service_private.finance_bandeja b left join amj_service_private.finance_documental v on v.bandeja_id=b.id
 where b.id=p_id
$$;
revoke all on function amj_service_private.finance_documental_estado(uuid) from public,anon,authenticated;

create function public.amj_admin_documental(p_accion text,p_datos jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=amj_service_private.ingresos_exigir_admin(); b amj_service_private.finance_bandeja;
 v amj_service_private.finance_documental; e jsonb; total bigint; n int; elegido jsonb; actual jsonb;
 id_doc uuid; original bigint;
begin
 if p_accion='listar' then
   if jsonb_typeof(p_datos->'ids') is distinct from 'array' or jsonb_array_length(p_datos->'ids')>100 then raise exception 'IDS_INVALIDOS';end if;
   return coalesce((select jsonb_agg(amj_service_private.finance_documental_estado(x::uuid)) from jsonb_array_elements_text(p_datos->'ids') x
      where exists(select from amj_service_private.finance_bandeja d where d.id=x::uuid)),'[]'::jsonb);
 end if;
 if p_accion='archivo' then
   return coalesce((select jsonb_agg(t) from (select d.id,d.nombre,d.emisor,d.numero,d.fecha,d.mensaje,
        amj_service_private.finance_documental_estado(d.id) documental
      from amj_service_private.finance_documental arch join amj_service_private.finance_bandeja d on d.id=arch.bandeja_id
      where arch.confirmado_en is not null order by arch.confirmado_en desc
      limit 100 offset greatest(0,coalesce((p_datos->>'desde')::int,0)))t),'[]'::jsonb);
 end if;
 -- Comparte el bloqueo con los soportes ordinarios para que no se asigne un pago dos veces.
 perform pg_advisory_xact_lock(823946017,731);
 id_doc:=(p_datos->>'id')::uuid;
 select * into strict b from amj_service_private.finance_bandeja where id=id_doc for update;
 select * into v from amj_service_private.finance_documental where bandeja_id=id_doc for update;
 if p_accion='descargar' then
   if v.confirmado_en is null or b.pdf is null then raise exception 'FALTA_PDF';end if;
   return jsonb_build_object('pdf',encode(b.pdf,'base64'));
 end if;
 if b.asignado is not null or b.pdf is null or b.huella is null
  or exists(select from amj_service_private.finance_soporte s where s.huella=b.huella) then raise exception 'YA_VINCULADO_O_SIN_PDF';end if;
 if v.confirmado_en is not null then
   if p_accion='confirmar' then return jsonb_build_object('ok',true,'ya_confirmado',true,'estado',amj_service_private.finance_documental_estado(id_doc));end if;
   raise exception 'YA_CONFIRMADO';
 end if;
 if p_accion='anotar_usd' then
   original:=(p_datos->>'total_original_ct')::bigint;
   if b.total_ct is not null or b.mensaje is null or b.numero is null or b.fecha is null
     or b.emisor is null or original is null or original<=0 or p_datos->>'confirmo' is distinct from 'true'
   then raise exception 'REVISAR_DIVISA';end if;
   insert into amj_service_private.finance_documental(bandeja_id,moneda,total_original_ct,anotado_por)
    values(id_doc,'USD',original,u) on conflict(bandeja_id) do update
      set total_original_ct=excluded.total_original_ct,anotado_por=u,anotado_en=now()
      where finance_documental.confirmado_en is null;
   return jsonb_build_object('ok',true,'estado',amj_service_private.finance_documental_estado(id_doc));
 elsif p_accion<>'confirmar' then raise exception 'ACCION_NO_VALIDA';end if;
 if p_datos->>'confirmo' is distinct from 'true' then raise exception 'CONFIRMACION_REQUERIDA';end if;
 e:=amj_service_private.finance_documental_estado(id_doc);
 if not coalesce((e->>'disponible')::boolean,false) or coalesce((e->>'ambiguo')::boolean,true)
    or e->>'moneda' is null then raise exception 'REVISAR_EVIDENCIA';end if;
 select count(*),coalesce(sum(c.importe_ct),0),coalesce(jsonb_agg(c.fuente_id::text order by c.fuente_id::text),'[]'::jsonb)
   into n,total,actual from amj_service_private.finance_documental_candidatos c where c.bandeja_id=id_doc;
 if jsonb_typeof(p_datos->'pagos') is distinct from 'array' then raise exception 'PAGOS_INVALIDOS';end if;
 select coalesce(jsonb_agg(x order by x),'[]'::jsonb) into elegido from jsonb_array_elements_text(p_datos->'pagos') x;
 if elegido is distinct from actual or n=0 then raise exception 'PAGOS_CAMBIARON';end if;
 if (e->>'moneda'='EUR' and total is distinct from b.total_ct)
   or (e->>'moneda'='USD' and (n<>1 or v.total_original_ct is null))
 then raise exception 'IMPORTE_NO_COINCIDE';end if;
 -- El importe en euros procede solo de los apuntes reales, nunca de lo que escribe el cliente.
 if b.total_ct is not null then
   insert into amj_service_private.finance_documental(bandeja_id,moneda,total_original_ct,anotado_por)
     values(id_doc,'EUR',b.total_ct,u) on conflict(bandeja_id) do nothing;
 end if;
 insert into amj_service_private.finance_documental_pagos(bandeja_id,clave_banco,salida_historica,importe_ct,fecha,origen)
 select id_doc,case when c.origen<>'historico' then c.fuente_id end,case when c.origen='historico' then c.fuente_id end,
       c.importe_ct,c.fecha,c.origen from amj_service_private.finance_documental_candidatos c where c.bandeja_id=id_doc;
 if (select count(*) from amj_service_private.finance_documental_pagos p where p.bandeja_id=id_doc)<>n then raise exception 'PAGOS_CAMBIARON';end if;
 update amj_service_private.finance_documental set confirmado_por=u,confirmado_en=now() where bandeja_id=id_doc;
 return jsonb_build_object('ok',true,'estado',amj_service_private.finance_documental_estado(id_doc));
end $$;
revoke all on function public.amj_admin_documental(text,jsonb) from public,anon;
grant execute on function public.amj_admin_documental(text,jsonb) to authenticated;

-- Compatibilidad con el circuito anterior, que conserva su función y restricciones.
create or replace view amj_service_private.finance_cruce as SELECT b.id,
    a.clave,
    a.fecha,
    a.centimos,
    g.proveedor,
    a.justificacion,
    b.total_ct = (- a.centimos) AND b.fecha >= (a.fecha - 45) AND b.fecha <= (a.fecha + 7) AND b.fecha <= CURRENT_DATE AND b.numero IS NOT NULL AND b.pdf IS NOT NULL AND NOT (EXISTS ( SELECT
           FROM amj_service_private.finance_bandeja ot
          WHERE ot.id <> b.id AND lower(ot.numero) = lower(b.numero) AND (lower(ot.emisor) = lower(b.emisor) OR upper(ot.nif) = upper(b.nif)))) AND NOT (EXISTS ( SELECT
           FROM amj_service_private.finance_soporte s
          WHERE lower(s.emisor) = lower(b.emisor) AND lower(s.numero) = lower(b.numero))) AS apto
   FROM amj_service_private.finance_bandeja b
     JOIN amj_service_private.finance_apuntes_banco a ON a.centimos < 0
     JOIN amj_service_private.gastos_extra_presentados g ON g.id = a.gasto_id
  WHERE b.asignado IS NULL AND NOT (EXISTS ( SELECT
           FROM amj_service_private.finance_tecnico_pagado tp
          WHERE tp.id = b.id)) AND a.justificacion ~~* '%factura recibida%'::text AND NOT (EXISTS ( SELECT
           FROM amj_service_private.finance_soporte s
          WHERE s.clave = a.clave OR s.huella = b.huella)) AND regexp_replace(lower(b.emisor), '[^[:alnum:]]'::text, ''::text, 'g'::text) = regexp_replace(lower(g.proveedor), '[^[:alnum:]]'::text, ''::text, 'g'::text) AND length(btrim(b.emisor)) >= 4
  and not exists(select from amj_service_private.finance_documental d where d.bandeja_id=b.id and d.confirmado_en is not null)
  and not exists(select from amj_service_private.finance_documental_pagos p where p.clave_banco=a.clave);
CREATE OR REPLACE FUNCTION public.amj_admin_bandeja(p_accion text, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=amj_service_private.ingresos_exigir_admin(); b amj_service_private.finance_bandeja; k uuid;
begin
 if p_accion='listar' then
 return (select coalesce(jsonb_agg(t order by t.alta desc),'[]') from (
 select (select dia from amj_service_private.finance_tecnico_pagado tp where tp.id=d.id) pagado,d.id,d.alta,d.nombre,d.mensaje,d.emisor,d.numero,d.fecha,d.total_ct,d.base_ct,d.iva_ct,d.nif,d.pdf is not null archivo,
 (select jsonb_agg(jsonb_build_object('clave',c.clave,'fecha',c.fecha,'ct',-c.centimos,'nota',c.justificacion,'apto',coalesce(c.apto,false))) from amj_service_private.finance_cruce c where c.id=d.id) cruces
 from amj_service_private.finance_bandeja d where d.asignado is null and not exists(select from amj_service_private.finance_soporte s where s.huella=d.huella) and not exists(select from amj_service_private.finance_documental v where v.bandeja_id=d.id and v.confirmado_en is not null)
 order by alta desc limit 100 offset greatest(0,coalesce((p_datos->>'desde')::int,0))) t);
 elsif p_accion='subir' then
 return jsonb_build_object('id',amj_service_private.finance_recibir(jsonb_build_object('nombre',p_datos->>'nombre','pdf',p_datos->>'pdf'),u));
 end if;
 if p_accion='vincular' then perform pg_advisory_xact_lock(823946017,731); end if;
 select * into strict b from amj_service_private.finance_bandeja where id=(p_datos->>'id')::uuid and asignado is null and not exists(select from amj_service_private.finance_documental v where v.bandeja_id=finance_bandeja.id and v.confirmado_en is not null) for update;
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
end $function$;

CREATE OR REPLACE FUNCTION public.amj_admin_soporte(p_clave uuid, p_accion text, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=amj_service_private.ingresos_exigir_admin(); b amj_service_private.finance_apuntes_banco; s amj_service_private.finance_soporte; archivo bytea; num text; proveedor text; dia date; ct bigint;
begin
 perform pg_advisory_xact_lock(823946017,731);
 if exists(select from amj_service_private.finance_documental_pagos p where p.clave_banco=p_clave) then raise exception 'DOCUMENTO_YA_VINCULADO';end if;
 select * into strict b from amj_service_private.finance_apuntes_banco where clave=p_clave and gasto_id is not null and centimos<0 for update;
 select * into s from amj_service_private.finance_soporte where clave=p_clave;
 if p_accion='adjuntar' then
   if s.clave is not null or length(p_datos->>'pdf')>6990508 then raise exception 'REVISAR_ARCHIVO';end if;
   archivo:=decode(p_datos->>'pdf','base64');
   if archivo is null or octet_length(archivo)>5242880 or substring(archivo from 1 for 5)<>decode('255044462d','hex') or position(decode('2525454f46','hex') in substring(archivo from greatest(octet_length(archivo)-1024,1)))=0 then raise exception 'PDF_NO_VALIDO';end if;
   if exists(select from amj_service_private.finance_documental v join amj_service_private.finance_bandeja d on d.id=v.bandeja_id where v.confirmado_en is not null and d.huella=sha256(archivo)) then raise exception 'DOCUMENTO_DUPLICADO';end if;
   insert into amj_service_private.finance_soporte(clave,huella,pdf,incorporado_por) values(p_clave,sha256(archivo),archivo,u);
 elsif s.clave is null then raise exception 'FALTA_PDF';
 elsif p_accion='descargar' then return jsonb_build_object('pdf',encode(s.pdf,'base64'));
 elsif p_accion='verificar' and s.verificado is null then
   num:=nullif(btrim(p_datos->>'numero'),''); proveedor:=nullif(btrim(p_datos->>'emisor'),'');dia:=(p_datos->>'fecha')::date;ct:=(p_datos->>'ct')::bigint;
   if ct is distinct from -b.centimos or dia is null or dia>(now() at time zone 'Europe/Madrid')::date or num is null or proveedor is null or length(num)>100 or length(proveedor)>150 or (p_datos->>'huella') is distinct from encode(s.huella,'hex') then raise exception 'DATOS_NO_COINCIDEN';end if;
   if exists(select from amj_service_private.finance_documental v join amj_service_private.finance_bandeja d on d.id=v.bandeja_id where v.confirmado_en is not null and lower(d.numero)=lower(num) and lower(d.emisor)=lower(proveedor)) then raise exception 'DOCUMENTO_DUPLICADO';end if;
   update amj_service_private.finance_soporte set numero=num,emisor=proveedor,fecha=dia,total_ct=ct,verificado_por=u,verificado=now() where clave=p_clave;
 else raise exception 'ACCION_NO_VALIDA';end if;
 return jsonb_build_object('ok',true);
exception when unique_violation then raise exception 'DOCUMENTO_DUPLICADO';
end;$function$;


create function amj_service_private.finance_documental_por_pago(p_clave uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',b.id,'emisor',b.emisor,'numero',b.numero,
   'moneda',v.moneda,'total_original_ct',v.total_original_ct,'fecha',b.fecha,
   'vigente',amj_service_private.finance_documental_vigente(b.id))
 from amj_service_private.finance_documental_pagos p
 join amj_service_private.finance_documental v on v.bandeja_id=p.bandeja_id and v.confirmado_en is not null
 join amj_service_private.finance_bandeja b on b.id=v.bandeja_id where p.clave_banco=p_clave
$$;
revoke all on function amj_service_private.finance_documental_por_pago(uuid) from public,anon,authenticated;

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
 select jsonb_agg(jsonb_build_object('num',b.revision_num,'fecha',b.fecha,'ct',b.centimos,'concepto',regexp_replace(b.concepto,'[0-9]{7,}','…','g'),'clave',b.clave,'gasto',b.gasto_id is not null,'doc',b.documento,'fuente',b.fuente,'nota',b.justificacion,'proveedor',(select g.proveedor from amj_service_private.gastos_extra_presentados g where g.id=b.gasto_id),'documental',amj_service_private.finance_documental_por_pago(b.clave),'soporte',(select jsonb_build_object('huella',encode(s.huella,'hex'),'numero',s.numero,'verificado',s.verificado,'fecha',s.fecha,'emisor',s.emisor) from amj_service_private.finance_soporte s where s.clave=b.clave)) order by b.revision_num nulls last,b.fecha,b.movimiento) from amj_service_private.finance_apuntes_banco b where b.cierre_id=c.id)) order by c.hasta desc)
 from amj_service_private.finance_cierres_banco c where c.fin=i.terminacion and exists(select from jsonb_array_elements(l.cuentas) a where a->>'id'=c.cuenta::text)), '[]'::jsonb))
 from amj_service_private.finance_igdrasil_live i join amj_service_private.finance_santander_lecturas l on i.connection_id=l.conexion);
end; $function$;

-- Solo AMJ-Pruebas. Remesas de tarjeta en modo test, sin solicitudes de cobro.
create table amj_igdrasil_qa.remesas (
 id text primary key check(id~'^po_[a-zA-Z0-9]+$'), fecha date not null, ct bigint not null check(ct>0), referencia text not null, estado text not null, actualizado timestamptz not null default now());
create table amj_igdrasil_qa.partidas(
 id text primary key, remesa text not null references amj_igdrasil_qa.remesas, intencion text, clase text not null, bruto bigint not null, comision bigint not null, neto bigint not null check(neto=bruto-comision));
create table amj_igdrasil_qa.lectura_tarjeta(id bigint primary key, hash bytea unique, inicio timestamptz default now(), fin timestamptz, estado text default 'pendiente', num int);
create function amj_igdrasil_qa.leer_tarjeta() returns bigint language plpgsql set search_path='' as $$
declare t uuid:=gen_random_uuid(); i bigint;
begin
 perform pg_advisory_xact_lock(761743299);
 select id into i from amj_igdrasil_qa.lectura_tarjeta where inicio>now()-interval '2 minutes' order by inicio desc limit 1;
 if found then return i;end if;
 update amj_igdrasil_qa.lectura_tarjeta set estado='caducada',hash=null,fin=now() where fin is null;
 i:=net.http_post(url:='https://gktignfhalpwhewhkzya.supabase.co/functions/v1/amj-finance-tarjeta-qa',headers:=jsonb_build_object('Content-Type','application/json','x-amj-qa',t::text),body:='{}',timeout_milliseconds:=55000);
 insert into amj_igdrasil_qa.lectura_tarjeta(id,hash) values(i,sha256(convert_to(t::text,'UTF8')));
 return i;
end$$;
create function public.amj_tarjeta_qa_ticket(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare n bigint; k text;
begin
 update amj_igdrasil_qa.lectura_tarjeta set hash=null,estado='leyendo' where hash=sha256(convert_to(t::text,'UTF8')) and inicio>now()-interval '2 minutes' and fin is null returning id into strict n;
 select decrypted_secret into strict k from vault.decrypted_secrets where name='stripe_test_key' and decrypted_secret ~ '^(sk|rk)_test_';
 return jsonb_build_object('id',n,'test',k);
end$$;
create function public.amj_tarjeta_qa_guardar(n bigint,lotes jsonb,resultado text) returns void language plpgsql security definer set search_path='' as $$
declare p jsonb;
begin
 update amj_igdrasil_qa.lectura_tarjeta set estado=resultado,fin=now(),num=jsonb_array_length(lotes) where id=n and estado='leyendo' and fin is null;
 if not found then raise exception 'LECTURA_INVALIDA'; end if;
 if resultado<>'correcta' then return;end if;
 for p in select value from jsonb_array_elements(lotes) loop
 if (p->>'prueba')::boolean is distinct from true or p->>'moneda' is distinct from 'eur' then raise exception 'ENTORNO';end if;
 insert into amj_igdrasil_qa.remesas(id,fecha,ct,referencia,estado) values(p->>'id',(p->>'fecha')::date,(p->>'ct')::bigint,coalesce(nullif(p->>'ref',''),p->>'id'),p->>'estado')
 on conflict(id) do update set fecha=excluded.fecha,ct=excluded.ct,referencia=excluded.referencia,estado=excluded.estado,actualizado=now();
 delete from amj_igdrasil_qa.partidas where remesa=p->>'id';
 insert into amj_igdrasil_qa.partidas select x.id,p->>'id',x.pi,x.clase,x.bruto,x.comision,x.neto from jsonb_to_recordset(p->'lineas') x(id text,pi text,clase text,bruto bigint,comision bigint,neto bigint);
 end loop;
end$$;
revoke all on function public.amj_tarjeta_qa_ticket(uuid),public.amj_tarjeta_qa_guardar(bigint,jsonb,text) from public,anon,authenticated;
grant execute on function public.amj_tarjeta_qa_ticket(uuid),public.amj_tarjeta_qa_guardar(bigint,jsonb,text) to service_role;
create view amj_igdrasil_qa.control_remesas as
with mapa as (
select c.stripe_payment_intent pi,min(r.order_id::text)::uuid orden,count(*) veces,sum(c.importe_cents-c.devuelto_cents) cobrado
from amj_pagos_private.cobros c join amj_pagos_private.reservas r on r.id=c.reserva_id
where r.modo='test' and c.estado in ('capturado','pagado') and c.stripe_payment_intent is not null group by 1
), importes as (select intencion,sum(bruto) suma from amj_igdrasil_qa.partidas a join amj_igdrasil_qa.remesas b on a.remesa=b.id where b.estado='paid' group by 1)
select r.id,r.fecha,r.ct,r.referencia,r.estado,sum(p.bruto)::bigint bruto,sum(p.comision)::bigint comision,sum(p.neto)::bigint neto,
 coalesce(array_agg(distinct m.orden order by m.orden) filter(where m.orden is not null),'{}') ordenes,
 count(*) filter(where m.orden is null or m.veces<>1 or i.suma is distinct from m.cobrado or p.clase not in ('charge','payment','refund','payment_refund')) incidencias
from amj_igdrasil_qa.remesas r left join amj_igdrasil_qa.partidas p on p.remesa=r.id left join mapa m on m.pi=p.intencion left join importes i on i.intencion=m.pi group by r.id;
create or replace view amj_igdrasil_qa.apuntes as
SELECT ('C:'::text || c.id) AS clave,
    'Cobro'::text AS tipo,
    c.fecha,
    c.referencia,
    (round((c.importe * (100)::numeric)))::bigint AS ct,
    b.numero AS documento,
    b.cliente,
    b.ordenes,
    b.clave AS origen
   FROM (amj_service_private.ingresos_cobros c
     LEFT JOIN amj_igdrasil_qa.origenes b ON ((((b.tipo = 'extra'::text) AND (b.id = c.extra_id)) OR ((b.tipo = 'fijo'::text) AND (b.id = c.fijo_id) AND (c.mes = b.dia)))))
  WHERE (c.anulado_en IS NULL)
UNION ALL
 SELECT ('G:'::text || g.id) AS clave,
    'Gasto'::text AS tipo,
    g.fecha_operacion AS fecha,
    g.referencia,
    (- (round((abs(g.importe) * (100)::numeric)))::bigint) AS ct,
    ((g.proveedor || ' · '::text) || g.categoria) AS documento,
    NULL::text AS cliente,
    '{}'::uuid[] AS ordenes,
    NULL::text AS origen
   FROM amj_service_private.gastos_extra g
UNION ALL
 SELECT ('A:'::text || g.ref) AS clave,
    'Pago agrupado'::text AS tipo,
    g.paid AS fecha,
    g.original AS referencia,
    (- g.cents) AS ct,
    g.ref AS documento,
    NULL::text AS cliente,
    ARRAY( SELECT DISTINCT p.order_id
           FROM ((amj_service_private.finance_batches b
             JOIN amj_service_private.finance_links l ON ((l.batch = b.id)))
             JOIN amj_service_private.technician_settlement_payments p ON ((p.id = l.payment)))
          WHERE (b.ref = g.ref)
          ORDER BY p.order_id) AS ordenes,
    NULL::text AS origen
   FROM amj_service_private.finance_groups g
UNION ALL
 SELECT ('P:'::text || md5(string_agg((p.id)::text, ','::text ORDER BY p.id))) AS clave,
    'Pago técnico'::text AS tipo,
    ((p.paid_at AT TIME ZONE 'Europe/Madrid'::text))::date AS fecha,
    p.reference AS referencia,
    (- (sum(round((p.amount * (100)::numeric))))::bigint) AS ct,
    ('AMJ-'::text || o.reference) AS documento,
    x.cliente,
    ARRAY[p.order_id] AS ordenes,
    NULL::text AS origen
   FROM ((amj_service_private.technician_settlement_payments p
     JOIN amj_service_private.amj_service_orders o ON ((o.id = p.order_id)))
     LEFT JOIN amj_service_private.amj_orden_operacion x ON ((x.order_id = p.order_id)))
  WHERE (NOT (EXISTS ( SELECT
           FROM amj_service_private.finance_links l
          WHERE (l.payment = p.id))))
  GROUP BY p.order_id, p.technician_id, p.paid_at, p.reference, p.work_generation, o.reference, x.cliente
union all select 'T:'||id,'Liquidación tarjeta',fecha,referencia,ct,id,null,ordenes,null from amj_igdrasil_qa.control_remesas where estado='paid' and neto=ct and incidencias=0;
revoke all on all tables in schema amj_igdrasil_qa from public,anon,authenticated;
revoke all on all functions in schema amj_igdrasil_qa from public,anon,authenticated;
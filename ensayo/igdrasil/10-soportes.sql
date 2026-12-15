create table amj_igdrasil_qa.soportes(
 id bigint generated always as identity primary key,extra uuid not null references amj_service_private.ingresos_extra(id),orden uuid not null references amj_service_private.amj_service_orders(id),cliente text not null,actor uuid not null,motivo text not null check(length(trim(motivo)) between 5 and 300),creado timestamptz not null default now(),retirado timestamptz,retira uuid);
create unique index soporte_unico on amj_igdrasil_qa.soportes(extra) where retirado is null;
revoke all on amj_igdrasil_qa.soportes from public,anon,authenticated;
create or replace view amj_igdrasil_qa.origenes as  WITH enlaces AS (
 select s.extra,s.orden from amj_igdrasil_qa.soportes s
 join amj_service_private.ingresos_extra x on x.id=s.extra and x.cliente=s.cliente and x.anulado_en is null
 join amj_service_private.amj_orden_operacion o on o.order_id=s.orden and o.cliente=s.cliente
 where s.retirado is null
 union 
         SELECT ingresos_extra.id AS extra,
            ingresos_extra.order_id AS orden
           FROM amj_service_private.ingresos_extra
          WHERE (ingresos_extra.order_id IS NOT NULL)
        UNION
         SELECT cargos_contrato.extra,
            cargos_contrato.orden
           FROM amj_facturacion.cargos_contrato
          WHERE (cargos_contrato.orden IS NOT NULL)
        UNION
         SELECT cf.extra_id,
            l.order_id
           FROM ((amj_hilo_private.cierre_facturas cf
             JOIN amj_hilo_private.cierres h ON (((h.id = cf.cierre_id) AND (h.anulado_at IS NULL))))
             JOIN amj_hilo_private.cierre_lineas l ON ((l.cierre_id = h.id)))
        ), bases AS (
         SELECT 'extra'::text AS tipo,
            e.id,
            e.cliente,
            e.fecha AS dia,
            e.fecha_factura,
            e.numero_factura AS numero,
            e.importe AS base,
            ARRAY( SELECT enlaces.orden
                   FROM enlaces
                  WHERE (enlaces.extra = e.id)
                  ORDER BY enlaces.orden) AS ordenes,
            e.concepto
           FROM amj_service_private.ingresos_extra e
          WHERE (e.anulado_en IS NULL)
        UNION ALL
         SELECT 'fijo'::text,
            f.id,
            f.cliente,
            m.mes,
            m.fecha_factura,
            m.numero_factura,
            COALESCE(m.importe, f.importe_mensual) AS "coalesce",
            '{}'::uuid[] AS uuid,
            f.concepto
           FROM (amj_service_private.ingresos_fijos f
             JOIN amj_service_private.ingresos_fijos_meses m ON ((f.id = m.fijo_id)))
          WHERE (f.anulado_en IS NULL)
        )
 SELECT b.tipo,
    b.id,
    b.cliente,
    b.dia,
    b.fecha_factura,
    b.numero,
    b.base,
    b.ordenes,
    b.concepto,
    ((((b.tipo || ':'::text) || b.id) || ':'::text) || b.dia) AS clave,
    (round((b.base * (100)::numeric)))::bigint AS base_ct,
    (round((amj_service_private.ingreso_total_con_iva(b.tipo, b.id, b.dia) * (100)::numeric)))::bigint AS total_ct,
    (COALESCE(( SELECT sum(round((c.importe * (100)::numeric))) AS sum
           FROM amj_service_private.ingresos_cobros c
          WHERE ((c.anulado_en IS NULL) AND (((c.extra_id = b.id) AND (b.tipo = 'extra'::text)) OR ((c.fijo_id = b.id) AND (c.mes = b.dia) AND (b.tipo = 'fijo'::text))))), (0)::numeric))::bigint AS cobrado_ct,
    ((d.datos ->> 'vencimiento'::text))::date AS vence
   FROM ((bases b
     LEFT JOIN amj_facturacion.vinculos v ON (((v.tipo = b.tipo) AND (v.origen = b.id) AND (v.mes =
        CASE
            WHEN (b.tipo = 'extra'::text) THEN '2000-01-01'::date
            ELSE b.dia
        END))))
     LEFT JOIN amj_facturacion.documentos d ON (((d.id = v.factura) AND (d.numero = b.numero))));;
create function amj_igdrasil_qa.soportar(u uuid,k text,prev bigint,datos jsonb) returns void language plpgsql set search_path='' as $$
declare d record;v record;
begin
 perform pg_advisory_xact_lock(761743300);
 select * into strict d from amj_igdrasil_qa.origenes where clave=k and tipo='extra';
 if prev is not null then
 update amj_igdrasil_qa.soportes set retirado=now(),retira=u where id=prev and extra=d.id and retirado is null;
 if not found then raise exception 'STALE';end if;
 return;
 end if;
 if cardinality(d.ordenes)>0 or (datos->>'version') is distinct from (select version from amj_igdrasil_qa.control_documento where clave=k) then raise exception 'STALE';end if;
 select * into strict v from amj_service_private.v_kpi_ordenes where referencia=(datos->>'ref')::bigint and cliente=d.cliente and estado='completed';
 if exists(select from amj_service_private.ingresos_extra x where x.id=d.id and x.orden_ref is not null and x.orden_ref<>v.referencia) then raise exception 'CONFLICTO';end if;
 insert into amj_igdrasil_qa.soportes(extra,orden,cliente,actor,motivo) values(d.id,v.order_id,d.cliente,u,trim(datos->>'motivo'));
end$$;
revoke all on function amj_igdrasil_qa.soportar(uuid,text,bigint,jsonb) from public,anon,authenticated;
create function amj_igdrasil_qa.unir_pagos(d jsonb, pagos jsonb) returns jsonb language sql stable set search_path='' as $$
with p as (select value x from jsonb_array_elements(pagos)),t as (select value o from jsonb_array_elements(d->'ordenes')),
z as (select o,p.x,case when p.x->>'pending_gross' is not null then round((p.x->>'pending_gross')::numeric*100)::bigint end pendiente from t left join p on p.x->>'reference'=o->>'ref')
select d||jsonb_build_object('ordenes',coalesce(jsonb_agg(o||jsonb_build_object('pendiente_ct',pendiente,'vencimiento_tecnico',x->>'cycle_due','abonado_ct',case when x is not null then round(100*(coalesce((x->>'labor_paid')::numeric,0)+coalesce((x->>'materials_paid')::numeric,0))) end,
 'avisos',((o->'avisos')-'Liquidación pendiente'::text-'Revisar exceso pagado'::text)||case when pendiente>0 then '["Liquidación pendiente"]'::jsonb when pendiente is null then '["Liquidación sin validar"]'::jsonb else '[]'::jsonb end) order by (o->>'ref')::bigint desc),'[]'::jsonb)) from z
$$;
revoke all on function amj_igdrasil_qa.unir_pagos(jsonb,jsonb) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.amj_finance_circuito_qa(p_mes date, p_orden uuid DEFAULT NULL::uuid, accion text DEFAULT 'leer'::text, mov uuid DEFAULT NULL::uuid, clave text DEFAULT NULL::text, firma text DEFAULT NULL::text, prev bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=amj_service_private.ingresos_exigir_admin();
begin
 if p_mes is null or extract(day from p_mes)<>1 then raise exception 'Mes no válido';end if;
 if accion='sincronizar' then perform amj_igdrasil_qa.solicitar(u);
 elsif accion='soporte' then perform amj_igdrasil_qa.soportar(u,clave,prev,firma::jsonb);
 elsif accion='importar' then perform amj_igdrasil_qa.importar(u,firma::jsonb);
 elsif accion='tarjeta' then perform amj_igdrasil_qa.leer_tarjeta();
 elsif accion in ('rectificar','anular','restaurar') then perform amj_igdrasil_qa.ajustar(u,accion,clave,split_part(firma,'|',1),prev,substring(firma from 34)::jsonb);
 elsif accion='anotar' then perform amj_igdrasil_qa.anotar(u,mov,firma,clave,prev);
 elsif accion in ('conciliar','reabrir') then perform amj_igdrasil_qa.resolver(u,accion,mov,clave,firma,prev);
 elsif accion is distinct from 'leer' then raise exception 'INVALID_ACTION';end if;
 perform amj_igdrasil_qa.recoger();
 return amj_igdrasil_qa.unir_pagos(amj_igdrasil_qa.circuito(p_mes,p_orden),public.amj_admin_payouts())||jsonb_build_object('soportes',coalesce((select jsonb_agg(jsonb_build_object('id',id,'extra',extra,'orden',orden,'motivo',motivo)) from amj_igdrasil_qa.soportes where retirado is null),'[]'::jsonb));
end$function$
;
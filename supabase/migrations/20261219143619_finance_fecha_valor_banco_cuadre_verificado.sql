CREATE FUNCTION amj_service_private.finance_fecha_banco_valor_verificada(p_cuenta uuid,p_fecha date,p_lectura timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO '' AS $$
WITH lectura AS (
 SELECT l.cuentas,l.movimientos,i.terminacion,a,
   (a->>'fecha')::date fecha_saldo,round((a->>'saldo')::numeric*100)::bigint saldo
 FROM amj_service_private.finance_santander_lecturas l
 JOIN amj_service_private.finance_igdrasil_live i ON i.connection_id=l.conexion AND i.singleton
 CROSS JOIN LATERAL jsonb_array_elements(l.cuentas) a
 WHERE l.instante=p_lectura AND a->>'id'=p_cuenta::text AND a->>'fin'=i.terminacion
 AND a->>'actualizacion_banco'='confirmada'
 AND a->>'actualizacion_movimientos'='confirmada' AND a->>'actualizacion_saldo'='confirmada'
 AND a->>'refresco_estado' IN ('succeeded','partial')
 AND a->>'banco_movimientos_en' IS NOT NULL AND a->>'banco_saldo_en' IS NOT NULL
), c AS (
 SELECT l.*,b.cierre,b.hasta,amj_service_private.finance_contrastar_lectura(l.cuentas,l.movimientos,l.terminacion) contraste
 FROM lectura l JOIN LATERAL(select cierre,hasta from amj_service_private.finance_cierres_banco WHERE cuenta=p_cuenta ORDER BY hasta DESC LIMIT 1)b ON true
), m AS (
 SELECT c.*, coalesce((select sum(round((x->>'importe')::numeric*100)) from jsonb_array_elements(c.movimientos)x WHERE x->>'cuenta'=p_cuenta::text AND (x->>'fecha')::date>c.hasta),0) neto,
 exists(select 1 from jsonb_array_elements(c.movimientos)x WHERE x->>'cuenta'=p_cuenta::text AND (x->>'fecha')::date>c.fecha_saldo+3) fecha_excesiva
 FROM c
)
SELECT coalesce((select p_fecha>fecha_saldo AND p_fecha<=fecha_saldo+3
 AND fecha_saldo=(now() AT TIME ZONE 'Europe/Madrid')::date
 AND (a->>'banco_movimientos_en')::timestamptz>=p_lectura-interval '10 minutes'
 AND (a->>'banco_saldo_en')::timestamptz>=p_lectura-interval '10 minutes'
 AND (contraste->>'cambios')::int=0 AND not (contraste->>'duplicados')::boolean
 AND NOT fecha_excesiva AND saldo=cierre+neto
 FROM m),false)
$$;
REVOKE ALL ON FUNCTION amj_service_private.finance_fecha_banco_valor_verificada(uuid,date,timestamptz) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION amj_service_private.finance_documental_live_candidatos(p_id uuid)
 RETURNS TABLE(cuenta uuid, movimiento text, fecha date, ct bigint, concepto text, lectura_en timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with doc as (
 select b.*,coalesce(p.pagado,0) pagado from amj_service_private.finance_bandeja b
 left join lateral(select sum(x.importe_ct) pagado from amj_service_private.finance_documental_live x where x.bandeja_id=b.id)p on true
 where b.id=p_id and not b.pago_fraccionado and b.asignado is null and b.pdf is not null and b.huella is not null
 and b.total_ct>0 and b.fecha is not null and b.fecha<=(now() at time zone 'Europe/Madrid')::date
 and nullif(btrim(b.emisor),'') is not null and nullif(btrim(b.numero),'') is not null
 and (not exists(select 1 from amj_service_private.finance_documental d where d.bandeja_id=b.id and d.confirmado_en is not null) or (b.anticipo_descontado_ct>0 and p.pagado=b.anticipo_descontado_ct and p.pagado<b.total_ct))
 and not exists(select 1 from amj_service_private.finance_soporte s where s.huella=b.huella or (lower(s.numero)=lower(b.numero) and lower(s.emisor)=lower(b.emisor)))
 and not exists(select 1 from amj_service_private.finance_bandeja o where o.id<>b.id and lower(o.numero)=lower(b.numero) and
      (lower(o.emisor)=lower(b.emisor) or (nullif(b.nif,'') is not null and upper(o.nif)=upper(b.nif))))
 and not exists(select 1 from amj_service_private.tesoreria_salidas_conciliadas h where h.clase='factura' and lower(h.factura)=lower(b.numero)
   and regexp_replace(lower(h.proveedor),'[^[:alnum:]]','','g')=regexp_replace(lower(b.emisor),'[^[:alnum:]]','','g'))
), cuenta_actual as (
 select l.instante,l.movimientos,(a->>'id')::uuid cuenta,(a->>'fecha')::date fecha
 from amj_service_private.finance_igdrasil_live i
 join amj_service_private.finance_santander_lecturas l on l.conexion=i.connection_id
 cross join lateral jsonb_array_elements(l.cuentas) a
 where i.singleton and a->>'fin'=i.terminacion
), movimientos as (
 select c.cuenta,c.instante,c.fecha fecha_saldo,x->>'id' movimiento,(x->>'fecha')::date fecha,
 round((x->>'importe')::numeric*100)::bigint ct,coalesce(x->>'concepto','') concepto,
 count(*) over(partition by c.cuenta,x->>'id') repetidos
 from cuenta_actual c cross join lateral jsonb_array_elements(c.movimientos) x
 where x->>'cuenta'=c.cuenta::text and nullif(x->>'id','') is not null
)
select m.cuenta,m.movimiento,m.fecha,-m.ct,m.concepto,m.instante
from movimientos m cross join doc b
where m.repetidos=1 and m.ct=-(case when b.anticipo_descontado_ct>0 and b.pagado=0 then b.anticipo_descontado_ct else b.total_ct-b.pagado end) and m.ct<0 and m.fecha between b.fecha-45 and b.fecha+45
 and (m.fecha<=least(m.fecha_saldo,(now() at time zone 'Europe/Madrid')::date) OR amj_service_private.finance_fecha_banco_valor_verificada(m.cuenta,m.fecha,m.instante))
 and m.fecha>coalesce((select max(c.hasta) from amj_service_private.finance_cierres_banco c where c.cuenta=m.cuenta),date '2015-01-01')
 and not exists(select 1 from amj_service_private.finance_apuntes_banco a where a.cuenta=m.cuenta and a.movimiento=m.movimiento)
 and not exists(select 1 from amj_service_private.finance_documental_live p where p.cuenta=m.cuenta and p.movimiento=m.movimiento)
 and not exists(select 1 from amj_service_private.finance_documental_candidatos c where c.bandeja_id=b.id)
 and not exists(select 1 from amj_service_private.finance_cruce c where c.id=b.id and c.apto)
order by m.fecha,m.movimiento
$function$;

CREATE OR REPLACE FUNCTION amj_service_private.finance_documental_fracc_live_candidatos(p_id uuid)
 RETURNS TABLE(cuenta uuid, movimiento text, fecha date, ct bigint, concepto text, lectura_en timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 WITH doc AS (
   SELECT b.*,b.total_ct-amj_service_private.finance_documental_pagado_ct(b.id) saldo
   FROM amj_service_private.finance_bandeja b WHERE b.id=p_id AND b.pago_fraccionado AND b.pdf IS NOT NULL AND b.huella IS NOT NULL AND b.asignado IS NULL
   AND NOT EXISTS (SELECT 1 FROM amj_service_private.finance_soporte s WHERE s.huella=b.huella OR (lower(s.numero)=lower(b.numero) AND lower(s.emisor)=lower(b.emisor)))
   AND NOT EXISTS (SELECT 1 FROM amj_service_private.finance_bandeja o WHERE o.id<>b.id AND lower(o.numero)=lower(b.numero) AND (lower(o.emisor)=lower(b.emisor) OR (b.nif IS NOT NULL AND upper(o.nif)=upper(b.nif))))
 ), movimientos AS (
   SELECT l.instante,(a->>'id')::uuid cuenta,(a->>'fecha')::date fecha_saldo,m->>'id' movimiento,
     (m->>'fecha')::date fecha,round((m->>'importe')::numeric*100)::bigint ct,coalesce(m->>'concepto','') concepto,
     count(*) over(partition by a->>'id',m->>'id') rep
   FROM amj_service_private.finance_igdrasil_live i
   JOIN LATERAL (SELECT s.* FROM amj_service_private.finance_santander_lecturas s WHERE s.conexion=i.connection_id ORDER BY s.instante DESC LIMIT 1) l ON i.singleton
   CROSS JOIN LATERAL jsonb_array_elements(l.cuentas) a
   CROSS JOIN LATERAL jsonb_array_elements(l.movimientos) m
   WHERE a->>'fin'=i.terminacion AND m->>'cuenta'=a->>'id' AND nullif(m->>'id','') IS NOT NULL
 )
 SELECT m.cuenta,m.movimiento,m.fecha,-m.ct,m.concepto,m.instante
 FROM doc b CROSS JOIN movimientos m
 WHERE m.rep=1 AND m.ct BETWEEN -b.saldo AND -1 AND m.fecha>=b.fecha-45
 AND (m.fecha<=least(m.fecha_saldo,(now() at time zone 'Europe/Madrid')::date) OR amj_service_private.finance_fecha_banco_valor_verificada(m.cuenta,m.fecha,m.instante))
 AND m.fecha>coalesce((SELECT max(c.hasta) FROM amj_service_private.finance_cierres_banco c WHERE c.cuenta=m.cuenta),date '2015-01-01')
 AND NOT EXISTS (SELECT 1 FROM amj_service_private.finance_apuntes_banco a WHERE a.cuenta=m.cuenta AND a.movimiento=m.movimiento)
 AND NOT EXISTS (SELECT 1 FROM amj_service_private.finance_documental_live p WHERE p.cuenta=m.cuenta AND p.movimiento=m.movimiento)
 AND NOT EXISTS (SELECT 1 FROM amj_service_private.tesoreria_salidas_conciliadas h WHERE h.fecha_operacion=m.fecha AND h.importe_ct=-m.ct)
 AND NOT EXISTS (SELECT 1 FROM amj_service_private.gastos_extra_presentados g WHERE g.fecha_operacion=m.fecha AND (g.importe=(-m.ct)::numeric/100 OR strpos(coalesce(g.referencia,''),m.movimiento)>0))
 ORDER BY m.fecha,m.movimiento
$function$;
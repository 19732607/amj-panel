
-- Una factura EUR puede tener varias cuotas de tesorería anterior, extracto cerrado o lectura Santander.
ALTER TABLE amj_service_private.finance_bandeja
 ADD COLUMN pago_fraccionado boolean NOT NULL DEFAULT false,
 ADD COLUMN fraccionamiento_nota text,
 ADD COLUMN fraccionamiento_por uuid,
 ADD COLUMN fraccionamiento_en timestamptz,
 ADD CONSTRAINT finance_bandeja_fraccionamiento_check CHECK (
  (NOT pago_fraccionado AND fraccionamiento_nota IS NULL AND fraccionamiento_por IS NULL AND fraccionamiento_en IS NULL)
  OR (pago_fraccionado AND tipo_documento='factura' AND anticipo_descontado_ct=0 AND total_ct IS NOT NULL AND total_ct>0
      AND fraccionamiento_nota IS NOT NULL AND length(btrim(fraccionamiento_nota)) BETWEEN 12 AND 1500
      AND fraccionamiento_por IS NOT NULL AND fraccionamiento_en IS NOT NULL));
ALTER TABLE amj_service_private.finance_documental_pagos ADD COLUMN evidencia text, ADD COLUMN actor uuid, ADD COLUMN confirmado_en timestamptz,
 ADD CONSTRAINT finance_doc_pago_evidencia_cuota CHECK (
   (evidencia IS NULL AND actor IS NULL AND confirmado_en IS NULL)
   OR (evidencia IS NOT NULL AND length(btrim(evidencia)) BETWEEN 12 AND 1500 AND actor IS NOT NULL AND confirmado_en IS NOT NULL));

CREATE FUNCTION amj_service_private.finance_documental_pagado_ct(p_id uuid)
RETURNS bigint LANGUAGE sql STABLE SET search_path TO '' AS $$
 SELECT (coalesce((select sum(importe_ct) from amj_service_private.finance_documental_pagos where bandeja_id=p_id),0)
       +coalesce((select sum(importe_ct) from amj_service_private.finance_documental_live where bandeja_id=p_id),0))::bigint
$$;
REVOKE ALL ON FUNCTION amj_service_private.finance_documental_pagado_ct(uuid) FROM public,anon,authenticated;

-- Solo una factura emitida identificada; un anticipo descontado conserva su circuito anterior.
CREATE FUNCTION amj_service_private.finance_documental_habilitar_fraccionado(p_datos jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE u uuid:=amj_service_private.ingresos_exigir_admin();
 id_doc uuid:=(p_datos->>'id')::uuid; nota text:=btrim(p_datos->>'evidencia');
 b amj_service_private.finance_bandeja; v amj_service_private.finance_documental;
BEGIN
 IF p_datos->>'confirmo' IS DISTINCT FROM 'true' OR id_doc IS NULL OR nota IS NULL OR length(nota) NOT BETWEEN 12 AND 1500 THEN RAISE EXCEPTION 'REVISAR_EVIDENCIA'; END IF;
 PERFORM pg_advisory_xact_lock(823946017,731);
 SELECT * INTO STRICT b FROM amj_service_private.finance_bandeja WHERE id=id_doc FOR UPDATE;
 IF b.pago_fraccionado THEN RETURN jsonb_build_object('ok',true,'ya_habilitado',true,'estado',amj_service_private.finance_documental_estado(id_doc)); END IF;
 SELECT * INTO v FROM amj_service_private.finance_documental WHERE bandeja_id=id_doc FOR UPDATE;
 IF b.tipo_documento<>'factura' OR b.anticipo_descontado_ct<>0 OR b.asignado IS NOT NULL OR b.pdf IS NULL OR b.huella IS NULL
 OR b.total_ct IS NULL OR b.total_ct<=0 OR b.fecha IS NULL OR b.fecha>(now() AT TIME ZONE 'Europe/Madrid')::date
 OR nullif(btrim(b.emisor),'') IS NULL OR nullif(btrim(b.numero),'') IS NULL
 OR (b.base_ct IS NOT NULL AND b.iva_ct IS NOT NULL AND b.base_ct+b.iva_ct<>b.total_ct)
 OR (v.bandeja_id IS NOT NULL AND (v.moneda<>'EUR' OR v.total_original_ct<>b.total_ct))
 OR amj_service_private.finance_documental_pagado_ct(id_doc)>=b.total_ct
 OR exists(select 1 from amj_service_private.finance_soporte s where s.huella=b.huella or (lower(s.numero)=lower(b.numero) and lower(s.emisor)=lower(b.emisor)))
 OR exists(select 1 from amj_service_private.finance_bandeja o where o.id<>b.id and (o.huella=b.huella or (lower(o.numero)=lower(b.numero) and (lower(o.emisor)=lower(b.emisor) or (b.nif IS NOT NULL AND upper(o.nif)=upper(b.nif))))))
 THEN RAISE EXCEPTION 'REVISAR_EVIDENCIA'; END IF;
 UPDATE amj_service_private.finance_bandeja SET pago_fraccionado=true,fraccionamiento_nota=nota,fraccionamiento_por=u,fraccionamiento_en=now() WHERE id=id_doc;
 RETURN jsonb_build_object('ok',true,'estado',amj_service_private.finance_documental_estado(id_doc));
END $$;
REVOKE ALL ON FUNCTION amj_service_private.finance_documental_habilitar_fraccionado(jsonb) FROM public,anon,authenticated;

-- Cuotas ya conciliadas en el histórico se recuperan, no se vuelven a contabilizar.
-- Para un extracto cerrado, solo apuntes sin otro gasto/factura/soporte y sin duplicado histórico.
CREATE FUNCTION amj_service_private.finance_documental_fracc_candidatos(p_id uuid)
RETURNS TABLE(fuente_id uuid,origen text,fecha date,ct bigint,referencia text) LANGUAGE sql STABLE SET search_path TO '' AS $$
 WITH doc AS (
   SELECT b.*,b.total_ct-amj_service_private.finance_documental_pagado_ct(b.id) saldo
   FROM amj_service_private.finance_bandeja b WHERE b.id=p_id AND b.pago_fraccionado AND b.pdf IS NOT NULL AND b.huella IS NOT NULL AND b.asignado IS NULL
   AND NOT EXISTS (SELECT 1 FROM amj_service_private.finance_soporte s WHERE s.huella=b.huella OR (lower(s.numero)=lower(b.numero) AND lower(s.emisor)=lower(b.emisor)))
   AND NOT EXISTS (SELECT 1 FROM amj_service_private.finance_bandeja o WHERE o.id<>b.id AND lower(o.numero)=lower(b.numero) AND (lower(o.emisor)=lower(b.emisor) OR (b.nif IS NOT NULL AND upper(o.nif)=upper(b.nif))))
 )
 SELECT h.id,'historico',h.fecha_operacion,h.importe_ct,
   regexp_replace(h.proveedor||' · '||h.factura||' · '||h.concepto,'[0-9]{7,}','…','g')
 FROM doc b JOIN amj_service_private.tesoreria_salidas_conciliadas h ON h.clase='factura' AND h.extra_ct=0
   AND lower(h.factura)=lower(b.numero) AND h.importe_ct BETWEEN 1 AND b.saldo
   AND h.fecha_operacion BETWEEN b.fecha-45 AND (now() AT TIME ZONE 'Europe/Madrid')::date
 WHERE nullif(h.evidencia,'') IS NOT NULL AND EXISTS (SELECT 1 FROM amj_service_private.tesoreria_extractos e WHERE e.huella_sha256=h.extracto_sha AND e.cotejado_en IS NOT NULL AND h.fecha_operacion BETWEEN e.desde AND e.hasta)
 AND (regexp_replace(lower(h.proveedor),'[^[:alnum:]]','','g')=regexp_replace(lower(b.emisor),'[^[:alnum:]]','','g') OR strpos(lower(h.evidencia),lower(b.numero))>0)
 AND NOT EXISTS (SELECT 1 FROM amj_service_private.finance_documental_pagos p WHERE p.salida_historica=h.id)
 AND NOT EXISTS (SELECT 1 FROM amj_service_private.finance_apuntes_banco a WHERE a.fecha=h.fecha_operacion AND a.centimos=-h.importe_ct AND lower(a.documento)=lower(h.factura))
 UNION ALL
 SELECT a.clave,'extracto',a.fecha,-a.centimos,regexp_replace(a.concepto,'[0-9]{7,}','…','g')
 FROM doc b JOIN amj_service_private.finance_apuntes_banco a ON a.centimos BETWEEN -b.saldo AND -1
   AND a.fecha BETWEEN b.fecha-45 AND (now() AT TIME ZONE 'Europe/Madrid')::date
 WHERE a.gasto_id IS NULL AND a.factura_id IS NULL AND (a.documento IS NULL OR lower(a.documento)=lower(b.numero))
 AND NOT EXISTS (SELECT 1 FROM amj_service_private.finance_soporte s WHERE s.clave=a.clave)
 AND NOT EXISTS (SELECT 1 FROM amj_service_private.finance_documental_pagos p WHERE p.clave_banco=a.clave)
 AND NOT EXISTS (SELECT 1 FROM amj_service_private.finance_documental_live p WHERE p.cuenta=a.cuenta AND p.movimiento=a.movimiento)
 AND NOT EXISTS (SELECT 1 FROM amj_service_private.tesoreria_salidas_conciliadas h WHERE h.fecha_operacion=a.fecha AND h.importe_ct=-a.centimos)
 AND NOT EXISTS (SELECT 1 FROM amj_service_private.gastos_extra_presentados g WHERE g.fecha_operacion=a.fecha AND g.importe=(-a.centimos)::numeric/100)
 ORDER BY 3,1
$$;
REVOKE ALL ON FUNCTION amj_service_private.finance_documental_fracc_candidatos(uuid) FROM public,anon,authenticated;

CREATE FUNCTION amj_service_private.finance_documental_fracc_live_candidatos(p_id uuid)
RETURNS TABLE(cuenta uuid,movimiento text,fecha date,ct bigint,concepto text,lectura_en timestamptz)
LANGUAGE sql STABLE SET search_path TO '' AS $$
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
 AND m.fecha<=least(m.fecha_saldo,(now() AT TIME ZONE 'Europe/Madrid')::date)
 AND m.fecha>coalesce((SELECT max(c.hasta) FROM amj_service_private.finance_cierres_banco c WHERE c.cuenta=m.cuenta),date '2015-01-01')
 AND NOT EXISTS (SELECT 1 FROM amj_service_private.finance_apuntes_banco a WHERE a.cuenta=m.cuenta AND a.movimiento=m.movimiento)
 AND NOT EXISTS (SELECT 1 FROM amj_service_private.finance_documental_live p WHERE p.cuenta=m.cuenta AND p.movimiento=m.movimiento)
 AND NOT EXISTS (SELECT 1 FROM amj_service_private.tesoreria_salidas_conciliadas h WHERE h.fecha_operacion=m.fecha AND h.importe_ct=-m.ct)
 AND NOT EXISTS (SELECT 1 FROM amj_service_private.gastos_extra_presentados g WHERE g.fecha_operacion=m.fecha AND (g.importe=(-m.ct)::numeric/100 OR strpos(coalesce(g.referencia,''),m.movimiento)>0))
 ORDER BY m.fecha,m.movimiento
$$;
REVOKE ALL ON FUNCTION amj_service_private.finance_documental_fracc_live_candidatos(uuid) FROM public,anon,authenticated;

-- Cada alta registra evidencia y usa la cifra de su apunte, no un importe introducido manualmente.
CREATE FUNCTION amj_service_private.finance_documental_confirmar_cuota(p_datos jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE u uuid:=amj_service_private.ingresos_exigir_admin(); id_doc uuid:=(p_datos->>'id')::uuid;
 fuente uuid:=(p_datos->>'fuente_id')::uuid; tipo text:=p_datos->>'origen'; prueba text:=btrim(p_datos->>'evidencia');
 b amj_service_private.finance_bandeja; v amj_service_private.finance_documental; c record;
BEGIN
 IF p_datos->>'confirmo' IS DISTINCT FROM 'true' OR id_doc IS NULL OR fuente IS NULL OR tipo NOT IN ('historico','extracto') OR prueba IS NULL OR length(prueba) NOT BETWEEN 12 AND 1500 THEN RAISE EXCEPTION 'REVISAR_EVIDENCIA';END IF;
 PERFORM pg_advisory_xact_lock(823946017,731);
 SELECT * INTO STRICT b FROM amj_service_private.finance_bandeja WHERE id=id_doc FOR UPDATE;
 IF NOT b.pago_fraccionado THEN RAISE EXCEPTION 'HABILITAR_FRACCIONADO';END IF;
 SELECT * INTO v FROM amj_service_private.finance_documental WHERE bandeja_id=id_doc FOR UPDATE;
 IF v.bandeja_id IS NOT NULL AND (v.moneda<>'EUR' OR v.total_original_ct<>b.total_ct) THEN RAISE EXCEPTION 'IMPORTE_NO_COINCIDE'; END IF;
 IF EXISTS(SELECT 1 FROM amj_service_private.finance_documental_pagos p WHERE p.bandeja_id=id_doc AND ((tipo='historico' AND p.salida_historica=fuente) OR (tipo='extracto' AND p.clave_banco=fuente))) THEN RETURN jsonb_build_object('ok',true,'ya_confirmado',true,'estado',amj_service_private.finance_documental_estado(id_doc)); END IF;
 SELECT * INTO c FROM amj_service_private.finance_documental_fracc_candidatos(id_doc) x WHERE x.fuente_id=fuente AND x.origen=tipo;
 IF NOT FOUND THEN RAISE EXCEPTION 'PAGOS_CAMBIARON'; END IF;
 INSERT INTO amj_service_private.finance_documental(bandeja_id,moneda,total_original_ct,anotado_por) VALUES(id_doc,'EUR',b.total_ct,u) ON CONFLICT(bandeja_id) DO NOTHING;
 INSERT INTO amj_service_private.finance_documental_pagos(bandeja_id,clave_banco,salida_historica,importe_ct,fecha,origen,evidencia,actor,confirmado_en)
 VALUES(id_doc,CASE WHEN tipo='extracto' THEN fuente END,CASE WHEN tipo='historico' THEN fuente END,c.ct,c.fecha,tipo,prueba,u,now());
 IF tipo='extracto' THEN
   UPDATE amj_service_private.finance_apuntes_banco SET documento=b.numero,
     fuente=coalesce(finance_apuntes_banco.fuente,'FINANCE-FRACC:'||id_doc::text),
     justificacion=concat_ws(' · ',nullif(justificacion,''),'Cuota de factura '||b.numero,prueba)
   WHERE clave=c.fuente_id AND gasto_id IS NULL AND factura_id IS NULL AND centimos=-c.ct;
   IF NOT FOUND THEN RAISE EXCEPTION 'PAGOS_CAMBIARON'; END IF;
 END IF;
 UPDATE amj_service_private.finance_documental SET confirmado_por=coalesce(confirmado_por,u),confirmado_en=coalesce(confirmado_en,now()) WHERE bandeja_id=id_doc;
 RETURN jsonb_build_object('ok',true,'estado',amj_service_private.finance_documental_estado(id_doc));
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'YA_VINCULADO';
END $$;
REVOKE ALL ON FUNCTION amj_service_private.finance_documental_confirmar_cuota(jsonb) FROM public,anon,authenticated;

-- Independientemente del cliente, ningún conjunto de cuotas supera el total de su factura.
CREATE FUNCTION amj_service_private.finance_documental_fracc_limite()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE b amj_service_private.finance_bandeja; ya bigint; anterior bigint:=0;
BEGIN
 PERFORM pg_advisory_xact_lock(823946017,731);
 SELECT * INTO STRICT b FROM amj_service_private.finance_bandeja WHERE id=NEW.bandeja_id FOR UPDATE;
 IF TG_OP='UPDATE' AND OLD.bandeja_id<>NEW.bandeja_id AND (b.pago_fraccionado OR EXISTS(SELECT 1 FROM amj_service_private.finance_bandeja f WHERE f.id=OLD.bandeja_id AND f.pago_fraccionado)) THEN RAISE EXCEPTION 'PAGO_YA_CONCILIADO_REVISAR';END IF;
 IF NOT b.pago_fraccionado THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
   IF OLD.bandeja_id<>NEW.bandeja_id THEN RAISE EXCEPTION 'PAGO_YA_CONCILIADO_REVISAR';END IF;
   anterior:=OLD.importe_ct;
 END IF;
 ya:=amj_service_private.finance_documental_pagado_ct(NEW.bandeja_id)-anterior;
 IF NEW.importe_ct<=0 OR ya+NEW.importe_ct>b.total_ct THEN RAISE EXCEPTION 'PAGO_SUPERA_FACTURA'; END IF;
 IF TG_TABLE_NAME='finance_documental_pagos' THEN
   IF NEW.evidencia IS NULL OR NEW.actor IS NULL OR NEW.confirmado_en IS NULL THEN RAISE EXCEPTION 'REVISAR_EVIDENCIA';END IF;
   IF NEW.origen='historico' AND NOT EXISTS(SELECT 1 FROM amj_service_private.tesoreria_salidas_conciliadas h WHERE h.id=NEW.salida_historica AND h.clase='factura' AND h.extra_ct=0 AND h.importe_ct=NEW.importe_ct AND h.fecha_operacion=NEW.fecha AND lower(h.factura)=lower(b.numero)) THEN RAISE EXCEPTION 'PAGOS_CAMBIARON';END IF;
   IF NEW.origen='extracto' AND NOT EXISTS(SELECT 1 FROM amj_service_private.finance_apuntes_banco a WHERE a.clave=NEW.clave_banco AND a.centimos=-NEW.importe_ct AND a.fecha=NEW.fecha AND a.gasto_id IS NULL AND a.factura_id IS NULL AND (a.documento IS NULL OR lower(a.documento)=lower(b.numero))) THEN RAISE EXCEPTION 'PAGOS_CAMBIARON';END IF;
   IF NEW.origen NOT IN ('historico','extracto') THEN RAISE EXCEPTION 'REVISAR_EVIDENCIA';END IF;
 ELSE
   IF NOT EXISTS(SELECT 1 FROM amj_service_private.finance_santander_lecturas l JOIN amj_service_private.finance_igdrasil_live i ON i.connection_id=l.conexion AND i.singleton CROSS JOIN LATERAL jsonb_array_elements(l.movimientos) m WHERE l.instante=NEW.lectura_en AND m->>'id'=NEW.movimiento AND m->>'cuenta'=NEW.cuenta::text AND (m->>'fecha')::date=NEW.fecha AND round((m->>'importe')::numeric*100)::bigint=-NEW.importe_ct) THEN RAISE EXCEPTION 'PAGOS_CAMBIARON';END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION amj_service_private.finance_documental_fracc_limite() FROM public,anon,authenticated;
CREATE TRIGGER finance_doc_fracc_limite_historico BEFORE INSERT OR UPDATE ON amj_service_private.finance_documental_pagos FOR EACH ROW EXECUTE FUNCTION amj_service_private.finance_documental_fracc_limite();
CREATE TRIGGER finance_doc_fracc_limite_live BEFORE INSERT OR UPDATE ON amj_service_private.finance_documental_live FOR EACH ROW EXECUTE FUNCTION amj_service_private.finance_documental_fracc_limite();

CREATE FUNCTION amj_service_private.finance_bandeja_fracc_inmutable()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
 IF OLD.pago_fraccionado AND (
   NOT NEW.pago_fraccionado OR ROW(NEW.emisor,NEW.numero,NEW.nif,NEW.fecha,NEW.total_ct,NEW.base_ct,NEW.iva_ct,NEW.pdf,NEW.huella,NEW.tipo_documento,NEW.asignado,NEW.anticipo_descontado_ct,NEW.fraccionamiento_nota,NEW.fraccionamiento_por,NEW.fraccionamiento_en)
   IS DISTINCT FROM ROW(OLD.emisor,OLD.numero,OLD.nif,OLD.fecha,OLD.total_ct,OLD.base_ct,OLD.iva_ct,OLD.pdf,OLD.huella,OLD.tipo_documento,OLD.asignado,OLD.anticipo_descontado_ct,OLD.fraccionamiento_nota,OLD.fraccionamiento_por,OLD.fraccionamiento_en))
 THEN RAISE EXCEPTION 'FACTURA_FRACCIONADA_INMUTABLE';END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION amj_service_private.finance_bandeja_fracc_inmutable() FROM public,anon,authenticated;
CREATE TRIGGER finance_bandeja_fracc_inmutable BEFORE UPDATE ON amj_service_private.finance_bandeja FOR EACH ROW EXECUTE FUNCTION amj_service_private.finance_bandeja_fracc_inmutable();

-- Impide registrar como gasto extra un cargo exacto ya asociado a una factura fraccionada.
CREATE FUNCTION amj_service_private.finance_fracc_extra_evitar_doble()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(823946017,731);
 IF EXISTS (
    SELECT 1 FROM amj_service_private.finance_documental_live p JOIN amj_service_private.finance_bandeja b ON b.id=p.bandeja_id AND b.pago_fraccionado
    WHERE NEW.id::text=p.movimiento OR strpos(lower(coalesce(NEW.referencia,'')),lower(p.movimiento))>0
      OR (NEW.origen='manual' AND NEW.fecha_operacion=p.fecha AND round(NEW.importe*100)=p.importe_ct AND
          (lower(b.emisor)=lower(NEW.proveedor) OR strpos(lower(p.concepto),lower(NEW.proveedor))>0))
 ) OR EXISTS (
    SELECT 1 FROM amj_service_private.finance_documental_pagos p JOIN amj_service_private.finance_bandeja b ON b.id=p.bandeja_id AND b.pago_fraccionado
    LEFT JOIN amj_service_private.finance_apuntes_banco a ON a.clave=p.clave_banco
    LEFT JOIN amj_service_private.tesoreria_salidas_conciliadas h ON h.id=p.salida_historica
    WHERE NEW.id=coalesce(p.clave_banco,p.salida_historica) OR NEW.id::text=a.movimiento
       OR (a.movimiento IS NOT NULL AND strpos(lower(coalesce(NEW.referencia,'')),lower(a.movimiento))>0)
       OR (h.referencia IS NOT NULL AND lower(NEW.referencia)=lower(h.referencia))
       OR (NEW.origen='manual' AND NEW.fecha_operacion=p.fecha AND round(NEW.importe*100)=p.importe_ct AND
           (lower(b.emisor)=lower(NEW.proveedor) OR strpos(lower(coalesce(a.concepto,h.concepto,'')),lower(NEW.proveedor))>0))
 ) THEN RAISE EXCEPTION 'GASTO_YA_VINCULADO_A_FACTURA'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION amj_service_private.finance_fracc_extra_evitar_doble() FROM public,anon,authenticated;
CREATE TRIGGER finance_fracc_extra_evitar_doble BEFORE INSERT OR UPDATE ON amj_service_private.gastos_extra FOR EACH ROW EXECUTE FUNCTION amj_service_private.finance_fracc_extra_evitar_doble();

CREATE OR REPLACE FUNCTION amj_service_private.finance_documental_live_confirmar(p_datos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 u uuid:=amj_service_private.ingresos_exigir_admin();
 id_doc uuid:=(p_datos->>'id')::uuid;
 mov text:=p_datos->>'movimiento';
 prueba text:=btrim(p_datos->>'evidencia');
 lectura timestamptz:=(p_datos->>'lectura_en')::timestamptz;
 b amj_service_private.finance_bandeja;
 v amj_service_private.finance_documental;
 c record;
begin
 if p_datos->>'confirmo' is distinct from 'true' or prueba is null or length(prueba) not between 12 and 1500 or mov is null or lectura is null
 then raise exception 'REVISAR_EVIDENCIA';end if;
 perform pg_advisory_xact_lock(823946017,731);
 select * into strict b from amj_service_private.finance_bandeja where id=id_doc for update;
 select * into v from amj_service_private.finance_documental where bandeja_id=id_doc for update;
 if b.tipo_documento='anticipo' and p_datos->>'tipo_documento' is distinct from 'anticipo' then raise exception 'CONFIRMAR_COMO_ANTICIPO';end if;
 if exists(select from amj_service_private.finance_documental_live where bandeja_id=id_doc and movimiento=mov) then return jsonb_build_object('ok',true,'ya_confirmado',true,'estado',amj_service_private.finance_documental_estado(id_doc));end if;
 if (b.anticipo_descontado_ct>0 or b.pago_fraccionado) and p_datos->>'pago_parcial' is distinct from 'true' then raise exception 'CONFIRMAR_PAGO_PARCIAL';end if;
 if v.confirmado_en is not null and b.anticipo_descontado_ct=0 and not b.pago_fraccionado then raise exception 'YA_VINCULADO';end if;
 if v.bandeja_id is not null and (v.moneda<>'EUR' or v.total_original_ct is distinct from b.total_ct)
 then raise exception 'IMPORTE_NO_COINCIDE'; end if;
 if not b.pago_fraccionado and exists(select from amj_service_private.finance_documental_pagos where bandeja_id=id_doc) then raise exception 'YA_VINCULADO';end if;
 if b.pago_fraccionado then
 select * into c from amj_service_private.finance_documental_fracc_live_candidatos(id_doc) x where x.movimiento=mov and x.lectura_en=lectura;
 else
 select * into c from amj_service_private.finance_documental_live_candidatos(id_doc) x where x.movimiento=mov and x.lectura_en=lectura;
 end if;
 if not found then raise exception 'PAGOS_CAMBIARON';end if;
 insert into amj_service_private.finance_documental(bandeja_id,moneda,total_original_ct,anotado_por)
 values(id_doc,'EUR',b.total_ct,u) on conflict(bandeja_id) do nothing;
 insert into amj_service_private.finance_documental_live(bandeja_id,cuenta,movimiento,fecha,importe_ct,concepto,lectura_en,evidencia,actor)
 values(id_doc,c.cuenta,c.movimiento,c.fecha,c.ct,c.concepto,c.lectura_en,prueba,u);
 update amj_service_private.finance_documental set confirmado_por=coalesce(confirmado_por,u),confirmado_en=coalesce(confirmado_en,now()) where bandeja_id=id_doc;
 return jsonb_build_object('ok',true,'estado',amj_service_private.finance_documental_estado(id_doc));
exception when unique_violation then raise exception 'YA_VINCULADO';
end $function$;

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
 and m.fecha<=least(m.fecha_saldo,(now() at time zone 'Europe/Madrid')::date)
 and m.fecha>coalesce((select max(c.hasta) from amj_service_private.finance_cierres_banco c where c.cuenta=m.cuenta),date '2015-01-01')
 and not exists(select 1 from amj_service_private.finance_apuntes_banco a where a.cuenta=m.cuenta and a.movimiento=m.movimiento)
 and not exists(select 1 from amj_service_private.finance_documental_live p where p.cuenta=m.cuenta and p.movimiento=m.movimiento)
 and not exists(select 1 from amj_service_private.finance_documental_candidatos c where c.bandeja_id=b.id)
 and not exists(select 1 from amj_service_private.finance_cruce c where c.id=b.id and c.apto)
order by m.fecha,m.movimiento
$function$;

CREATE OR REPLACE FUNCTION amj_service_private.finance_documental_vigente(p_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select case when exists(select 1 from amj_service_private.finance_documental_live where bandeja_id=p_id) then
 coalesce((amj_service_private.finance_documental_live_estado(p_id)->>'vigente')::boolean,false)
 else exists(select 1 from amj_service_private.finance_documental_pagos p where p.bandeja_id=p_id) end
 and not exists(select 1 from amj_service_private.finance_documental_pagos p
   left join amj_service_private.finance_apuntes_banco a on a.clave=p.clave_banco
   left join amj_service_private.tesoreria_salidas_conciliadas h on h.id=p.salida_historica
   where p.bandeja_id=p_id and (
     p.clave_banco is not null and (a.centimos is distinct from -p.importe_ct or a.fecha is distinct from p.fecha)
     or p.salida_historica is not null and (h.importe_ct is distinct from p.importe_ct or h.fecha_operacion is distinct from p.fecha or h.clase is distinct from 'factura')
   ));
$function$;

CREATE OR REPLACE FUNCTION amj_service_private.finance_documental_estado(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object(
   'id',b.id,'tipo_documento',b.tipo_documento,'factura_relacionada',b.factura_relacionada,'numero_factura_relacionada',(select f.numero from amj_service_private.finance_bandeja f where f.id=b.factura_relacionada),'anticipo_nota',b.anticipo_nota,'moneda',coalesce(v.moneda,case when b.total_ct is not null then 'EUR' end),
   'total_original_ct',coalesce(v.total_original_ct,b.total_ct),
   'pago_fraccionado',b.pago_fraccionado,'fraccionamiento_nota',b.fraccionamiento_nota,
   'cuotas_pendientes',case when b.pago_fraccionado then coalesce((select jsonb_agg(jsonb_build_object('id',x.fuente_id,'origen',x.origen,'fecha',x.fecha,'ct',x.ct,'referencia',x.referencia) order by x.fecha,x.fuente_id) from amj_service_private.finance_documental_fracc_candidatos(b.id) x),'[]'::jsonb) else '[]'::jsonb end,
   'anticipo_descontado_ct',b.anticipo_descontado_ct,'validacion_factura_nota',b.validacion_factura_nota,'factura_validada_en',b.validacion_factura_en,
   'pagado_ct',case when b.anticipo_descontado_ct>0 or b.pago_fraccionado then amj_service_private.finance_documental_pagado_ct(b.id) end,
   'saldo_pendiente_ct',case when b.anticipo_descontado_ct>0 or b.pago_fraccionado then b.total_ct-amj_service_private.finance_documental_pagado_ct(b.id) end,
   'confirmado',v.confirmado_en is not null,'confirmado_en',v.confirmado_en,
   'vigente',case when v.confirmado_en is not null then amj_service_private.finance_documental_vigente(b.id) end,
   'modo',case when b.pago_fraccionado and exists(select 1 from amj_service_private.finance_documental_pagos p where p.bandeja_id=b.id) and exists(select 1 from amj_service_private.finance_documental_live p where p.bandeja_id=b.id) then 'mixto'
    when exists(select 1 from amj_service_private.finance_documental_live p where p.bandeja_id=b.id) then 'live' end,
   'cierre_verificado',(amj_service_private.finance_documental_live_estado(b.id)->>'cierre_verificado')::boolean,
   'live_pagos',case when b.pago_fraccionado then coalesce((select jsonb_agg(jsonb_build_object('id',x.movimiento,'fecha',x.fecha,'ct',x.ct,'referencia',regexp_replace(x.concepto,'[0-9]{7,}','…','g'),'lectura_en',x.lectura_en) order by x.fecha,x.movimiento) from amj_service_private.finance_documental_fracc_live_candidatos(b.id) x),'[]'::jsonb)
   when v.confirmado_en is null or b.anticipo_descontado_ct>0 then coalesce((select jsonb_agg(jsonb_build_object('id',x.movimiento,'fecha',x.fecha,'ct',x.ct,'referencia',regexp_replace(x.concepto,'[0-9]{7,}','…','g'),'lectura_en',x.lectura_en) order by x.fecha,x.movimiento) from amj_service_private.finance_documental_live_candidatos(b.id) x),'[]'::jsonb) else '[]'::jsonb end,
   'pagos',case when b.pago_fraccionado then
     coalesce((select jsonb_agg(t.e order by t.fecha,t.identificador) from (
       select p.fecha,coalesce(p.clave_banco,p.salida_historica)::text identificador,
          jsonb_build_object('id',coalesce(p.clave_banco,p.salida_historica),'origen',p.origen,'fecha',p.fecha,'ct',p.importe_ct,'evidencia',p.evidencia) e
       from amj_service_private.finance_documental_pagos p where p.bandeja_id=b.id
       union all
       select p.fecha,p.movimiento,amj_service_private.finance_documental_live_pago_estado(b.id,p.movimiento)
       from amj_service_private.finance_documental_live p where p.bandeja_id=b.id
     ) t),'[]'::jsonb)
   when v.confirmado_en is not null and exists(select 1 from amj_service_private.finance_documental_live p where p.bandeja_id=b.id) then (amj_service_private.finance_documental_live_estado(b.id)->'pagos')
   when v.confirmado_en is not null then coalesce((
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
$function$;

CREATE OR REPLACE FUNCTION public.amj_admin_documental(p_accion text, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=amj_service_private.ingresos_exigir_admin(); b amj_service_private.finance_bandeja;
 v amj_service_private.finance_documental; e jsonb; total bigint; n int; elegido jsonb; actual jsonb;
 id_doc uuid; original bigint;
begin
 if p_accion='habilitar_fraccionado' then return amj_service_private.finance_documental_habilitar_fraccionado(p_datos);end if;
 if p_accion='confirmar_cuota' then return amj_service_private.finance_documental_confirmar_cuota(p_datos);end if;
 if p_accion='validar_factura_anticipo' then return amj_service_private.finance_factura_anticipo_validar(p_datos);end if;
 if p_accion='clasificar_anticipo' then return amj_service_private.finance_anticipo_clasificar(p_datos);end if;
 if p_accion='confirmar_live' then return amj_service_private.finance_documental_live_confirmar(p_datos);end if;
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
 if b.pago_fraccionado then raise exception 'FACTURA_PARCIAL_USAR_CIRCUITO_DOCUMENTAL';end if;
 if v.confirmado_en is not null then
   if p_accion='confirmar' then return jsonb_build_object('ok',true,'ya_confirmado',true,'estado',amj_service_private.finance_documental_estado(id_doc));end if;
   raise exception 'YA_CONFIRMADO';
 end if;
 if b.anticipo_descontado_ct>0 then raise exception 'FACTURA_PARCIAL_USAR_LECTURA';end if;
 if b.tipo_documento='anticipo' then raise exception 'DOCUMENTO_ANTICIPO_USAR_LECTURA';end if;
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
end $function$;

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
 select (select dia from amj_service_private.finance_tecnico_pagado tp where tp.id=d.id) pagado,d.id,d.alta,d.nombre,d.mensaje,d.emisor,d.numero,d.fecha,d.tipo_documento,d.factura_relacionada,d.total_ct,d.base_ct,d.iva_ct,d.nif,d.pdf is not null archivo,
 (select jsonb_agg(jsonb_build_object('clave',c.clave,'fecha',c.fecha,'ct',-c.centimos,'nota',c.justificacion,'apto',coalesce(c.apto,false))) from amj_service_private.finance_cruce c where c.id=d.id) cruces
 from amj_service_private.finance_bandeja d where d.asignado is null and not exists(select from amj_service_private.finance_soporte s where s.huella=d.huella) and not exists(select from amj_service_private.finance_documental v where v.bandeja_id=d.id and v.confirmado_en is not null)
 order by alta desc limit 100 offset greatest(0,coalesce((p_datos->>'desde')::int,0))) t);
 elsif p_accion='subir' then
 return jsonb_build_object('id',amj_service_private.finance_recibir(jsonb_build_object('nombre',p_datos->>'nombre','pdf',p_datos->>'pdf'),u));
 end if;
 if p_accion='vincular' then perform pg_advisory_xact_lock(823946017,731); end if;
 select * into strict b from amj_service_private.finance_bandeja where id=(p_datos->>'id')::uuid and asignado is null and not exists(select from amj_service_private.finance_documental v where v.bandeja_id=finance_bandeja.id and v.confirmado_en is not null) for update;
 if p_accion='descargar' and b.pdf is not null then return jsonb_build_object('pdf',encode(b.pdf,'base64'));
 elsif b.anticipo_descontado_ct>0 or b.pago_fraccionado then raise exception 'FACTURA_PARCIAL_USAR_CIRCUITO_DOCUMENTAL';
 elsif b.tipo_documento='anticipo' then raise exception 'DOCUMENTO_ANTICIPO_USAR_CIRCUITO_DOCUMENTAL';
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

CREATE OR REPLACE FUNCTION amj_service_private.finance_anticipo_clasificar(p_datos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 u uuid:=amj_service_private.ingresos_exigir_admin();
 id_doc uuid:=(p_datos->>'id')::uuid;
 id_factura uuid:=(p_datos->>'factura_id')::uuid;
 num text:=btrim(p_datos->>'numero');
 f date:=(p_datos->>'fecha')::date;
 base bigint:=(p_datos->>'base_ct')::bigint;
 iva bigint:=(p_datos->>'iva_ct')::bigint;
 total bigint:=(p_datos->>'total_ct')::bigint;
 nota text:=btrim(p_datos->>'evidencia');
 b amj_service_private.finance_bandeja;
 fac amj_service_private.finance_bandeja;
begin
 if p_datos->>'confirmo' is distinct from 'true' or id_doc is null or id_factura is null or id_doc=id_factura
 or num is null or length(num) not between 1 and 100 or f is null or f>(now() at time zone 'Europe/Madrid')::date
 or base is null or base<=0 or iva is null or iva<0 or total is null or total<=0 or total<>base+iva
 or nota is null or length(nota) not between 12 and 1500 then raise exception 'REVISAR_EVIDENCIA';end if;
 perform pg_advisory_xact_lock(823946017,731);
 select * into strict b from amj_service_private.finance_bandeja where id=id_doc for update;
 select * into strict fac from amj_service_private.finance_bandeja where id=id_factura;
 if fac.tipo_documento<>'factura' or fac.pdf is null or nullif(btrim(fac.emisor),'') is null or nullif(btrim(fac.numero),'') is null
 or not exists(select from amj_service_private.finance_documental d where d.bandeja_id=fac.id and d.confirmado_en is not null and d.moneda='EUR')
 then raise exception 'REVISAR_FACTURA_RELACIONADA';end if;
 if b.tipo_documento='anticipo' then
 if b.factura_relacionada=id_factura and b.numero=num and b.fecha=f and b.base_ct=base and b.iva_ct=iva and b.total_ct=total
 then return jsonb_build_object('ok',true,'ya_clasificado',true,'estado',amj_service_private.finance_documental_estado(id_doc));end if;
 raise exception 'YA_CLASIFICADO';
 end if;
 if b.pago_fraccionado or b.pdf is null or b.huella is null or b.huella=fac.huella or b.asignado is not null
 or exists(select from amj_service_private.finance_documental d where d.bandeja_id=b.id)
 or exists(select from amj_service_private.finance_soporte s where s.huella=b.huella)
 or (b.emisor is not null and lower(b.emisor)<>lower(fac.emisor))
 or (b.nif is not null and fac.nif is not null and upper(b.nif)<>upper(fac.nif))
 or (b.numero is not null and lower(b.numero)<>lower(num))
 or (b.fecha is not null and b.fecha<>f) or (b.total_ct is not null and b.total_ct<>total)
 or exists(select from amj_service_private.finance_bandeja z where z.id<>b.id and lower(z.numero)=lower(num) and (lower(z.emisor)=lower(fac.emisor) or (fac.nif is not null and upper(z.nif)=upper(fac.nif))))
 then raise exception 'REVISAR_EVIDENCIA';end if;
 update amj_service_private.finance_bandeja set tipo_documento='anticipo',factura_relacionada=fac.id,
   emisor=fac.emisor,nif=fac.nif,numero=num,fecha=f,total_ct=total,base_ct=base,iva_ct=iva,
   anticipo_nota=nota,anticipo_clasificado_por=u,anticipo_clasificado_en=now() where id=b.id;
 return jsonb_build_object('ok',true,'estado',amj_service_private.finance_documental_estado(id_doc));
end $function$;

CREATE OR REPLACE FUNCTION amj_service_private.finance_factura_anticipo_validar(p_datos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare u uuid:=amj_service_private.ingresos_exigir_admin();
 id_doc uuid:=(p_datos->>'id')::uuid; emp text:=btrim(p_datos->>'emisor'); num text:=btrim(p_datos->>'numero'); nif_doc text:=btrim(p_datos->>'nif');
 f date:=(p_datos->>'fecha')::date; base bigint:=(p_datos->>'base_ct')::bigint; iva bigint:=(p_datos->>'iva_ct')::bigint;
 total bigint:=(p_datos->>'total_ct')::bigint; anticipo bigint:=(p_datos->>'anticipo_ct')::bigint; resto bigint:=(p_datos->>'resto_ct')::bigint;
 nota text:=btrim(p_datos->>'evidencia'); b amj_service_private.finance_bandeja;
begin
 if p_datos->>'confirmo' is distinct from 'true' or id_doc is null or emp is null or length(emp) not between 4 and 150 or num is null or length(num) not between 1 and 100 or nif_doc is null or length(nif_doc) not between 5 and 25 or f is null or f>(now() at time zone 'Europe/Madrid')::date or base is null or iva is null or base<=0 or iva<0 or total is null or total<>base+iva or anticipo is null or anticipo<=0 or resto is null or resto<=0 or total<>anticipo+resto or nota is null or length(nota) not between 12 and 1500 then raise exception 'REVISAR_EVIDENCIA';end if;
 perform pg_advisory_xact_lock(823946017,731);
 select * into strict b from amj_service_private.finance_bandeja where id=id_doc for update;
 if b.anticipo_descontado_ct>0 then
   if b.total_ct=total and b.anticipo_descontado_ct=anticipo and b.base_ct=base and b.iva_ct=iva and b.numero=num and b.fecha=f and lower(b.emisor)=lower(emp) and upper(b.nif)=upper(nif_doc) then return jsonb_build_object('ok',true,'ya_validada',true,'estado',amj_service_private.finance_documental_estado(id_doc));end if;
   raise exception 'YA_VALIDADA';
 end if;
 if b.pago_fraccionado or b.tipo_documento<>'factura' or b.pdf is null or b.huella is null or b.asignado is not null
 or exists(select from amj_service_private.finance_documental d where d.bandeja_id=b.id)
 or exists(select from amj_service_private.finance_soporte s where s.huella=b.huella or (lower(s.numero)=lower(num) and lower(s.emisor)=lower(emp)))
 or exists(select from amj_service_private.finance_bandeja z where z.id<>b.id and lower(z.numero)=lower(num) and (lower(z.emisor)=lower(emp) or upper(z.nif)=upper(nif_doc)))
 or exists(select from amj_service_private.tesoreria_salidas_conciliadas h where h.clase='factura' and lower(h.factura)=lower(num) and regexp_replace(lower(h.proveedor),'[^[:alnum:]]','','g')=regexp_replace(lower(emp),'[^[:alnum:]]','','g'))
 or (b.emisor is not null and lower(b.emisor)<>lower(emp)) or (b.nif is not null and upper(b.nif)<>upper(nif_doc)) or (b.numero is not null and lower(b.numero)<>lower(num)) or (b.fecha is not null and b.fecha<>f) or (b.total_ct is not null and b.total_ct not in (total,resto))
 then raise exception 'REVISAR_EVIDENCIA';end if;
 update amj_service_private.finance_bandeja set emisor=emp,nif=upper(nif_doc),numero=num,fecha=f,total_ct=total,base_ct=base,iva_ct=iva,anticipo_descontado_ct=anticipo,validacion_factura_nota=nota,validacion_factura_por=u,validacion_factura_en=now() where id=b.id;
 return jsonb_build_object('ok',true,'estado',amj_service_private.finance_documental_estado(id_doc));
end $function$;

CREATE OR REPLACE FUNCTION amj_service_private.finance_documental_por_pago(p_clave uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object('id',b.id,'emisor',b.emisor,'numero',b.numero,
   'moneda',v.moneda,'total_original_ct',v.total_original_ct,'fecha',b.fecha,
   'vigente',amj_service_private.finance_documental_vigente(b.id),'pago_fraccionado',b.pago_fraccionado,'pagado_ct',case when b.pago_fraccionado then amj_service_private.finance_documental_pagado_ct(b.id) end,'saldo_pendiente_ct',case when b.pago_fraccionado then b.total_ct-amj_service_private.finance_documental_pagado_ct(b.id) end)
 from amj_service_private.finance_documental_pagos p
 join amj_service_private.finance_documental v on v.bandeja_id=p.bandeja_id and v.confirmado_en is not null
 join amj_service_private.finance_bandeja b on b.id=v.bandeja_id where p.clave_banco=p_clave
 union all
 select jsonb_build_object('id',b.id,'emisor',b.emisor,'numero',b.numero,'moneda',v.moneda,
   'total_original_ct',v.total_original_ct,'fecha',b.fecha,'vigente',amj_service_private.finance_documental_vigente(b.id),
   'modo','live','tipo_documento',b.tipo_documento,'numero_factura_relacionada',(select f.numero from amj_service_private.finance_bandeja f where f.id=b.factura_relacionada),'cierre_verificado',(amj_service_private.finance_documental_live_pago_estado(b.id,p.movimiento)->>'cierre_verificado')::boolean,'pago_fraccionado',b.pago_fraccionado,'pagado_ct',case when b.pago_fraccionado or b.anticipo_descontado_ct>0 then amj_service_private.finance_documental_pagado_ct(b.id) end,'saldo_pendiente_ct',case when b.pago_fraccionado or b.anticipo_descontado_ct>0 then b.total_ct-amj_service_private.finance_documental_pagado_ct(b.id) end)
 from amj_service_private.finance_apuntes_banco a
 join amj_service_private.finance_documental_live p on p.cuenta=a.cuenta and p.movimiento=a.movimiento
 join amj_service_private.finance_documental v on v.bandeja_id=p.bandeja_id and v.confirmado_en is not null
 join amj_service_private.finance_bandeja b on b.id=p.bandeja_id
 where a.clave=p_clave and not exists(select from amj_service_private.finance_documental_pagos e where e.clave_banco=p_clave)
$function$;

CREATE OR REPLACE FUNCTION public.amj_admin_gastos_extra_listar(p_desde date, p_hasta date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    resultado jsonb;
    inicio date := amj_service_private.gastos_extra_inicio_contable();
begin
    perform amj_service_private.ingresos_exigir_admin();
    if p_desde is null or p_hasta is null or p_hasta-p_desde not between 0 and 365 then
        raise exception 'PERIODO_NO_VALIDO';
    end if;
    select jsonb_build_object('inicio_contable',inicio,'gastos',coalesce(jsonb_agg(
        jsonb_build_object('id',g.id,'fecha_operacion',g.fecha_operacion,'fecha_valor',g.fecha_valor,
            'categoria',g.categoria,'proveedor',g.proveedor,'concepto',g.concepto,'importe',g.importe,
            'referencia',g.referencia,'origen',g.origen,'motivo',g.motivo)
        order by g.fecha_operacion desc, g.creado_en desc, g.id), '[]'::jsonb),
        'numero',count(*),'total',coalesce(sum(g.importe),0))
    into resultado from amj_service_private.gastos_extra_presentados g
    where g.fecha_operacion between greatest(p_desde,inicio) and p_hasta;
    select resultado || jsonb_build_object(
        'pagos_con_factura',coalesce(jsonb_agg(jsonb_build_object(
            'id',r.id,'apunte',r.apunte,'fecha_operacion',r.fecha_operacion,'fecha_valor',r.fecha_valor,
            'proveedor',r.proveedor,'concepto',r.concepto,'factura',r.factura,
            'importe',(r.importe_ct-r.extra_ct)::numeric/100,'importe_bancario',r.importe_ct::numeric/100,
            'comision_extra',r.extra_ct::numeric/100,'referencia',r.referencia,
            'motivo',r.motivo,'evidencia',r.evidencia,'fuente',r.fuente,
            'documental_id',case when b.pago_fraccionado then b.id end,
            'factura_total_ct',case when b.pago_fraccionado then b.total_ct end,
            'pagado_ct',case when b.pago_fraccionado then amj_service_private.finance_documental_pagado_ct(b.id) end,
            'saldo_pendiente_ct',case when b.pago_fraccionado then b.total_ct-amj_service_private.finance_documental_pagado_ct(b.id) end)
            order by r.fecha_operacion desc,r.id),'[]'::jsonb),
        'importe_con_factura',coalesce(sum(r.importe_ct-r.extra_ct),0)::numeric/100)
    into resultado from amj_service_private.tesoreria_salidas_conciliadas r
    left join amj_service_private.finance_documental_pagos fp on fp.salida_historica=r.id
    left join amj_service_private.finance_bandeja b on b.id=fp.bandeja_id and b.pago_fraccionado
    where r.clase='factura' and r.fecha_operacion between greatest(p_desde,inicio) and p_hasta;
    -- Los pagos cotejados directamente se muestran una vez, aunque posteriormente se cierre el periodo.
    with live as (
      select p.*,b.emisor,b.numero,b.nombre,b.tipo_documento,b.factura_relacionada,b.anticipo_nota, (select f.numero from amj_service_private.finance_bandeja f where f.id=b.factura_relacionada) numero_factura_relacionada,
        amj_service_private.finance_documental_live_pago_estado(b.id,p.movimiento) estado,b.anticipo_descontado_ct,b.pago_fraccionado,b.total_ct factura_total_ct,amj_service_private.finance_documental_pagado_ct(b.id) pagado_ct
      from amj_service_private.finance_documental_live p
      join amj_service_private.finance_documental d on d.bandeja_id=p.bandeja_id and d.confirmado_en is not null
      join amj_service_private.finance_bandeja b on b.id=p.bandeja_id
      where p.fecha between greatest(p_desde,inicio) and p_hasta
      and not exists(select from amj_service_private.tesoreria_salidas_conciliadas h
        where h.clase='factura' and h.fecha_operacion=p.fecha and h.importe_ct=p.importe_ct
        and lower(h.factura)=lower(b.numero)
        and regexp_replace(lower(h.proveedor),'[^[:alnum:]]','','g')=regexp_replace(lower(b.emisor),'[^[:alnum:]]','','g'))
    )
    select resultado || jsonb_build_object(
      'pagos_con_factura',(resultado->'pagos_con_factura') || coalesce(jsonb_agg(jsonb_build_object(
        'id',case when (p.anticipo_descontado_ct>0 or p.pago_fraccionado) then p.bandeja_id::text||':'||p.movimiento else p.bandeja_id::text end,'apunte',null,'fecha_operacion',p.fecha,'fecha_valor',null,
        'proveedor',p.emisor,'concepto',regexp_replace(p.concepto,'[0-9]{7,}','…','g'),'factura',p.numero,
        'importe',p.importe_ct::numeric/100,'importe_bancario',p.importe_ct::numeric/100,'comision_extra',0,
        'referencia',p.movimiento,'motivo',case when not coalesce((p.estado->>'vigente')::boolean,false) then 'Revisar cambio en lectura'
          when (p.anticipo_descontado_ct>0 or p.pago_fraccionado) and p.pagado_ct<p.factura_total_ct then 'Pago parcial conciliado · pendiente '||to_char((p.factura_total_ct-p.pagado_ct)::numeric/100,'FM9999999990.00')||' EUR' when coalesce((p.estado->>'cierre_verificado')::boolean,false) then 'Conciliada · cierre validado' else 'Conciliada · cierre general pendiente' end,
        'evidencia',p.evidencia,'fuente',null,'origen','live','documental_id',p.bandeja_id,'factura_total_ct',p.factura_total_ct,'pagado_ct',p.pagado_ct,'saldo_pendiente_ct',case when (p.anticipo_descontado_ct>0 or p.pago_fraccionado) then p.factura_total_ct-p.pagado_ct end)
        order by p.fecha desc,p.bandeja_id) filter (where p.tipo_documento='factura'),'[]'::jsonb),
      'importe_con_factura',coalesce((resultado->>'importe_con_factura')::numeric,0)+coalesce(sum(p.importe_ct) filter(where p.tipo_documento='factura'),0)::numeric/100,
      'anticipos_pagados',coalesce(jsonb_agg(jsonb_build_object('id',p.bandeja_id,'fecha',p.fecha,'proveedor',p.emisor,'recibo',p.numero,'factura_id',p.factura_relacionada,'factura_relacionada',p.numero_factura_relacionada,'importe',p.importe_ct::numeric/100,'vigente',(p.estado->>'vigente')::boolean,'cierre_verificado',(p.estado->>'cierre_verificado')::boolean,'evidencia',p.evidencia,'nota',p.anticipo_nota) order by p.fecha desc,p.bandeja_id) filter(where p.tipo_documento='anticipo'),'[]'::jsonb),
      'importe_anticipos_pagados',coalesce(sum(p.importe_ct) filter(where p.tipo_documento='anticipo'),0)::numeric/100)
    into resultado from live p;
    -- Cuotas asociadas a un extracto ya cerrado. Las del histórico se muestran arriba una sola vez; las live se muestran arriba incluso tras cierre.
    with cerrados as (
      select p.*,b.emisor,b.numero,b.total_ct, a.movimiento,a.concepto,
        amj_service_private.finance_documental_pagado_ct(b.id) pagado_ct
      from amj_service_private.finance_documental_pagos p
      join amj_service_private.finance_bandeja b on b.id=p.bandeja_id and b.pago_fraccionado
      join amj_service_private.finance_documental d on d.bandeja_id=b.id and d.confirmado_en is not null
      join amj_service_private.finance_apuntes_banco a on a.clave=p.clave_banco
      where p.origen='extracto' and p.fecha between greatest(p_desde,inicio) and p_hasta
      and not exists(select 1 from amj_service_private.finance_documental_live l where l.cuenta=a.cuenta and l.movimiento=a.movimiento)
      and not exists(select 1 from amj_service_private.tesoreria_salidas_conciliadas h where h.fecha_operacion=a.fecha and h.importe_ct=-a.centimos)
    )
    select resultado || jsonb_build_object(
      'pagos_con_factura',(resultado->'pagos_con_factura') || coalesce(jsonb_agg(jsonb_build_object(
        'id',p.bandeja_id::text||':'||p.movimiento,'fecha_operacion',p.fecha,'fecha_valor',null,'proveedor',p.emisor,
        'concepto',regexp_replace(p.concepto,'[0-9]{7,}','…','g'),'factura',p.numero,
        'importe',p.importe_ct::numeric/100,'importe_bancario',p.importe_ct::numeric/100,'comision_extra',0,'referencia',p.movimiento,
        'motivo','Cuota conciliada en extracto cerrado','evidencia',p.evidencia,'origen','extracto','documental_id',p.bandeja_id,
        'factura_total_ct',p.total_ct,'pagado_ct',p.pagado_ct,'saldo_pendiente_ct',p.total_ct-p.pagado_ct) order by p.fecha desc,p.id),'[]'::jsonb),
      'importe_con_factura',coalesce((resultado->>'importe_con_factura')::numeric,0)+coalesce(sum(p.importe_ct),0)::numeric/100)
    into resultado from cerrados p;
    return resultado;
end $function$;

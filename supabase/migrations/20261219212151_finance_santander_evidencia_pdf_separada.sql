-- Immutable audit evidence from a bank statement supplied by management, not live API or ledger entries.
CREATE OR REPLACE FUNCTION amj_service_private.finance_santander_pdf_cuadra(p_mov jsonb,p_apertura bigint,p_cierre bigint,p_abonos bigint,p_cargos bigint,p_numero integer,p_desde date,p_hasta date,p_ultimo date)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
 WITH filas AS (
 SELECT (m->>'fecha')::date fecha,(m->>'valor')::date valor,(m->>'ct')::bigint ct,(m->>'saldo')::bigint saldo,ord
 FROM jsonb_array_elements(p_mov) WITH ORDINALITY AS x(m,ord)
 ), control AS (
 SELECT *,lag(saldo,1,p_apertura) OVER(ORDER BY ord) anterior,lag(fecha) OVER(ORDER BY ord) fecha_anterior FROM filas
 )
 SELECT coalesce(count(*)=p_numero AND count(*)>0 AND
  bool_and(coalesce(fecha BETWEEN p_desde AND p_hasta AND valor IS NOT NULL AND ct<>0 AND saldo=anterior+ct AND (fecha_anterior IS NULL OR fecha>=fecha_anterior),false)) AND
  sum(greatest(ct,0))=p_abonos AND sum(greatest(-ct,0))=p_cargos AND
  p_apertura+p_abonos-p_cargos=p_cierre AND max(fecha)=p_ultimo,false) FROM control
$$;
REVOKE ALL ON FUNCTION amj_service_private.finance_santander_pdf_cuadra(jsonb,bigint,bigint,bigint,bigint,integer,date,date,date) FROM PUBLIC,anon,authenticated;
CREATE TABLE amj_service_private.finance_santander_evidencias_pdf(
 huella_sha256 text PRIMARY KEY CHECK(huella_sha256 ~ '^[0-9a-f]{64}$'),
 conexion uuid NOT NULL, cuenta uuid NOT NULL, fin text NOT NULL CHECK(fin ~ '^[0-9]{4}$'),
 emitido_en timestamptz NOT NULL, desde date NOT NULL, hasta date NOT NULL, ultimo_movimiento date NOT NULL,
 apertura_ct bigint NOT NULL, real_ct bigint NOT NULL, disponible_ct bigint NOT NULL, retenciones_ct bigint NOT NULL CHECK(retenciones_ct>=0),
 consolidado_ct bigint NOT NULL, abonos_ct bigint NOT NULL CHECK(abonos_ct>=0), cargos_ct bigint NOT NULL CHECK(cargos_ct>=0), numero integer NOT NULL CHECK(numero>0),
 movimientos jsonb NOT NULL CHECK(jsonb_typeof(movimientos)='array'),
 fuente_nombre text NOT NULL, incorporado_en timestamptz NOT NULL DEFAULT now(),
 CHECK(desde<=hasta AND hasta<=(emitido_en AT TIME ZONE 'Europe/Madrid')::date),
 CHECK(real_ct-retenciones_ct=disponible_ct),
 CHECK(amj_service_private.finance_santander_pdf_cuadra(movimientos,apertura_ct,consolidado_ct,abonos_ct,cargos_ct,numero,desde,hasta,ultimo_movimiento))
);
ALTER TABLE amj_service_private.finance_santander_evidencias_pdf ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON amj_service_private.finance_santander_evidencias_pdf FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON TABLE amj_service_private.finance_santander_evidencias_pdf IS 'Extractos de Santander aportados por Dirección. Evidencia documental histórica; no crea asientos, pagos, cierres ni sincronizaciones bancarias.';
CREATE OR REPLACE FUNCTION public.amj_admin_santander_sync_estado()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 perform amj_service_private.ingresos_exigir_admin();
 return jsonb_build_object(
 'extracto_oficial',(select jsonb_build_object('fuente','PDF Santander aportado por Dirección','emitido_en',e.emitido_en,'desde',e.desde,'hasta',e.hasta,'ultimo_movimiento',e.ultimo_movimiento,'saldo_real',e.real_ct/100.0,'saldo_disponible',e.disponible_ct/100.0,'retenciones',e.retenciones_ct/100.0,'saldo_consolidado',e.consolidado_ct/100.0,'apertura',e.apertura_ct/100.0,'abonos',e.abonos_ct/100.0,'cargos',e.cargos_ct/100.0,'numero',e.numero,'verificado_aritmetico',true) from amj_service_private.finance_santander_evidencias_pdf e join amj_service_private.finance_igdrasil_live i on i.connection_id=e.conexion and i.terminacion=e.fin and i.singleton order by e.emitido_en desc limit 1),
 'programado',exists(select 1 from cron.job where jobname='amj-finance-santander-lectura' and active),
 'intervalo_minutos',60,
 'ultimo_intento',(select jsonb_build_object('inicio',iniciado,'fin',terminado,'estado',case when estado='ejecutando' and iniciado<now()-interval '10 minutes' then 'error' else estado end,'error',case when estado='ejecutando' and iniciado<now()-interval '10 minutes' then 'tiempo_excedido' else error end) from amj_service_private.finance_santander_sync_runs order by iniciado desc limit 1),
 'ultimo_exito',(select max(terminado) from amj_service_private.finance_santander_sync_runs where estado='ok'),
 'ultima_lectura',(select l.instante from amj_service_private.finance_santander_lecturas l join amj_service_private.finance_igdrasil_live i on i.connection_id=l.conexion),
 'cuenta_operativa',(select jsonb_build_object('saldo',a->'saldo','fecha',a->'fecha','disponible',a->'disponible','estado',a->'estado','banco_movimientos_en',a->'banco_movimientos_en','banco_saldo_en',a->'banco_saldo_en','banco_disponible_en',a->'banco_disponible_en','banco_pendientes_en',a->'banco_pendientes_en','refresco_solicitado_en',a->'refresco_solicitado_en','refresco_estado',a->'refresco_estado','refresco_cuenta_estado',a->'refresco_cuenta_estado','refresco_error',a->'refresco_error','actualizacion_banco',coalesce(a->>'actualizacion_banco','no_verificada'),'actualizacion_movimientos',coalesce(a->>'actualizacion_movimientos','no_verificada'),'actualizacion_saldo',coalesce(a->>'actualizacion_saldo','no_verificada'),'limite_movimientos_hasta',a->'limite_movimientos_hasta','limite_saldo_hasta',a->'limite_saldo_hasta','pendientes_no_contabilizados',a->'pendientes_no_contabilizados') from amj_service_private.finance_santander_lecturas l join amj_service_private.finance_igdrasil_live i on i.connection_id=l.conexion cross join lateral jsonb_array_elements(l.cuentas) a where a->>'fin'=i.terminacion limit 1),
 'movimientos_operativa',(select coalesce(jsonb_agg(z order by z->>'fecha' desc),'[]'::jsonb) from (select jsonb_build_object('fecha',m->>'fecha','concepto',regexp_replace(m->>'concepto','[0-9]{7,}','…','g'),'importe',m->>'importe','estado',m->>'estado') z from amj_service_private.finance_santander_lecturas l join amj_service_private.finance_igdrasil_live i on i.connection_id=l.conexion cross join lateral jsonb_array_elements(l.cuentas) a cross join lateral jsonb_array_elements(l.movimientos) m where a->>'fin'=i.terminacion and m->>'cuenta'=a->>'id' order by m->>'fecha' desc,m->>'id' limit 100) q),
 'numero_movimientos',(select count(*) from amj_service_private.finance_santander_lecturas l join amj_service_private.finance_igdrasil_live i on i.connection_id=l.conexion cross join lateral jsonb_array_elements(l.cuentas) a cross join lateral jsonb_array_elements(l.movimientos) m where a->>'fin'=i.terminacion and m->>'cuenta'=a->>'id')
 );
end $function$
;
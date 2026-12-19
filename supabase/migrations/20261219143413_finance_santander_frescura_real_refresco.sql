CREATE OR REPLACE FUNCTION public.amj_santander_sync_finish(p_run uuid, p_error text, p_cuentas jsonb, p_movimientos jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_run record; v_fin text; v_obj jsonb; v_error text; v_prev jsonb; v_antiguos jsonb;
begin
 select * into v_run from amj_service_private.finance_santander_sync_runs where id=p_run and estado='ejecutando' for update;
 if not found then return false; end if;
 v_error:=left(regexp_replace(coalesce(p_error,''),'[^a-zA-Z0-9_:-]','','g'),120);
 if v_error='' then
   select terminacion into v_fin from amj_service_private.finance_igdrasil_live where singleton and connection_id=v_run.conexion;
   if v_fin is null then v_error:='conexion_cambiada';
   elsif jsonb_typeof(p_cuentas) is distinct from 'array' or jsonb_typeof(p_movimientos) is distinct from 'array' then v_error:='respuesta_invalida';
   elsif (select count(*) from jsonb_array_elements(p_cuentas) a where a->>'fin'=v_fin)<>1 then v_error:='cuenta_operativa_ambigua';
   else
     select a into v_obj from jsonb_array_elements(p_cuentas) a where a->>'fin'=v_fin;
     if not coalesce(v_obj->>'saldo' ~ '^-?[0-9]+(\.[0-9]+)?$',false) or not coalesce(v_obj->>'fecha' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$',false) then v_error:='saldo_sin_fecha_o_importe';
     elsif exists(select 1 from amj_service_private.finance_santander_lecturas l cross join lateral jsonb_array_elements(l.cuentas) a where l.conexion=v_run.conexion and a->>'fin'=v_fin and a->>'fecha'>v_obj->>'fecha') then v_error:='fecha_banco_anterior';
     elsif not exists(select 1 from amj_service_private.finance_santander_lecturas where conexion=v_run.conexion and instante>v_run.iniciado) then
       select coalesce(jsonb_agg(m),'[]'::jsonb) into v_antiguos from amj_service_private.finance_santander_lecturas l cross join lateral jsonb_array_elements(l.movimientos) m where l.conexion=v_run.conexion and (m->>'fecha')<v_run.desde::text and not exists(select 1 from jsonb_array_elements(p_movimientos) nuevo where nuevo->>'id'=m->>'id' and nuevo->>'cuenta'=m->>'cuenta');
       perform public.amj_finance_santander_lectura(v_run.conexion,p_cuentas,v_antiguos||p_movimientos);
     end if;
   end if;
   if v_error='' and coalesce(v_obj->>'actualizacion_banco','no_verificada')<>'confirmada' then
      v_error:='refresco_banco:'||case when v_obj->>'refresco_error' is not null then left(regexp_replace(v_obj->>'refresco_error','[^a-zA-Z0-9_:-]','','g'),80) when v_obj->>'refresco_estado' in ('failed','queued','running','partial') then v_obj->>'refresco_estado' else 'hora_origen_no_verificada' end;
   end if;
 end if;
 update amj_service_private.finance_santander_sync_runs set terminado=now(),estado=case when v_error='' then 'ok' else 'error' end,error=nullif(v_error,'') where id=p_run;
 return v_error='';
end $function$;


CREATE OR REPLACE FUNCTION public.amj_admin_santander_sync_estado()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 perform amj_service_private.ingresos_exigir_admin();
 return jsonb_build_object(
 'programado',exists(select 1 from cron.job where jobname='amj-finance-santander-lectura' and active),
 'intervalo_minutos',60,
 'ultimo_intento',(select jsonb_build_object('inicio',iniciado,'fin',terminado,'estado',case when estado='ejecutando' and iniciado<now()-interval '10 minutes' then 'error' else estado end,'error',case when estado='ejecutando' and iniciado<now()-interval '10 minutes' then 'tiempo_excedido' else error end) from amj_service_private.finance_santander_sync_runs order by iniciado desc limit 1),
 'ultimo_exito',(select max(terminado) from amj_service_private.finance_santander_sync_runs where estado='ok'),
 'ultima_lectura',(select l.instante from amj_service_private.finance_santander_lecturas l join amj_service_private.finance_igdrasil_live i on i.connection_id=l.conexion),
 'cuenta_operativa',(select jsonb_build_object('saldo',a->'saldo','fecha',a->'fecha','disponible',a->'disponible','estado',a->'estado','banco_movimientos_en',a->'banco_movimientos_en','banco_saldo_en',a->'banco_saldo_en','banco_disponible_en',a->'banco_disponible_en','banco_pendientes_en',a->'banco_pendientes_en','refresco_solicitado_en',a->'refresco_solicitado_en','refresco_estado',a->'refresco_estado','refresco_cuenta_estado',a->'refresco_cuenta_estado','refresco_error',a->'refresco_error','actualizacion_banco',coalesce(a->>'actualizacion_banco','no_verificada'),'actualizacion_movimientos',coalesce(a->>'actualizacion_movimientos','no_verificada'),'actualizacion_saldo',coalesce(a->>'actualizacion_saldo','no_verificada'),'limite_movimientos_hasta',a->'limite_movimientos_hasta','limite_saldo_hasta',a->'limite_saldo_hasta','pendientes_no_contabilizados',a->'pendientes_no_contabilizados') from amj_service_private.finance_santander_lecturas l join amj_service_private.finance_igdrasil_live i on i.connection_id=l.conexion cross join lateral jsonb_array_elements(l.cuentas) a where a->>'fin'=i.terminacion limit 1),
 'movimientos_operativa',(select coalesce(jsonb_agg(z order by z->>'fecha' desc),'[]'::jsonb) from (select jsonb_build_object('fecha',m->>'fecha','concepto',regexp_replace(m->>'concepto','[0-9]{7,}','…','g'),'importe',m->>'importe','estado',m->>'estado') z from amj_service_private.finance_santander_lecturas l join amj_service_private.finance_igdrasil_live i on i.connection_id=l.conexion cross join lateral jsonb_array_elements(l.cuentas) a cross join lateral jsonb_array_elements(l.movimientos) m where a->>'fin'=i.terminacion and m->>'cuenta'=a->>'id' order by m->>'fecha' desc,m->>'id' limit 100) q),
 'numero_movimientos',(select count(*) from amj_service_private.finance_santander_lecturas l join amj_service_private.finance_igdrasil_live i on i.connection_id=l.conexion cross join lateral jsonb_array_elements(l.cuentas) a cross join lateral jsonb_array_elements(l.movimientos) m where a->>'fin'=i.terminacion and m->>'cuenta'=a->>'id')
 );
end $function$;


CREATE FUNCTION public.amj_admin_santander_refrescar()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE req bigint;
BEGIN
 PERFORM amj_service_private.ingresos_exigir_admin();
 IF EXISTS(select 1 from amj_service_private.finance_santander_sync_runs where estado='ejecutando' and iniciado>now()-interval '10 minutes') THEN RETURN jsonb_build_object('estado','en_curso');END IF;
 req:=amj_service_private.finance_santander_sync_dispatch();
 RETURN jsonb_build_object('estado','solicitado','solicitud',req);
END $$;
REVOKE ALL ON FUNCTION public.amj_admin_santander_refrescar() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amj_admin_santander_refrescar() TO authenticated;
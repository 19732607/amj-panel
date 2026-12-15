-- Importación voluntaria desde el informe de remesas, restringida a cobros existentes de prueba.
create table amj_igdrasil_qa.importacion(id text primary key references amj_igdrasil_qa.remesas, actor uuid not null,creado timestamptz not null default now(),resumen text not null);
revoke all on amj_igdrasil_qa.importacion from public,anon,authenticated;
create function amj_igdrasil_qa.importar(u uuid, lotes jsonb) returns void language plpgsql set search_path='' as $$
declare p jsonb;x record; h text;
begin
 perform pg_advisory_xact_lock(761743299);
 if jsonb_typeof(lotes) is distinct from 'array' or jsonb_array_length(lotes) not between 1 and 200 or octet_length(lotes::text)>1000000 then raise exception 'FORMATO';end if;
 for p in select value from jsonb_array_elements(lotes) loop
 if p->>'id' is null or p->>'id'!~'^po_[a-zA-Z0-9]{2,90}$' or p->>'moneda' is distinct from 'eur' or jsonb_array_length(p->'lineas') not between 1 and 2000 or p->>'fecha' is null or (p->>'fecha')::date not between date '2025-01-01' and current_date+10 then raise exception 'REMESA';end if;
 h:=encode(sha256(convert_to(p::text,'UTF8')),'hex');
 if exists(select from amj_igdrasil_qa.importacion where id=p->>'id' and resumen=h) then continue; end if;
 if exists(select from amj_igdrasil_qa.remesas where id=p->>'id') then raise exception 'REMESA_EXISTENTE';end if;
 insert into amj_igdrasil_qa.remesas(id,fecha,ct,referencia,estado) values(p->>'id',(p->>'fecha')::date,(p->>'ct')::bigint,p->>'id','paid');
 for x in select * from jsonb_to_recordset(p->'lineas') lineas(id text,pi text,clase text,bruto bigint,comision bigint,neto bigint) loop
 if x.id!~'^txn_[a-zA-Z0-9]{1,90}$' or x.clase not in ('charge','refund','payment','payment_refund') or x.pi!~'^pi_[a-zA-Z0-9]{1,90}$' or not exists(select from amj_pagos_private.cobros c join amj_pagos_private.reservas r on r.id=c.reserva_id where c.stripe_payment_intent=x.pi and r.modo='test' and c.estado in ('capturado','pagado')) then raise exception 'SIN_COBRO_DE_PRUEBA';end if;
 insert into amj_igdrasil_qa.partidas values(x.id,p->>'id',x.pi,x.clase,x.bruto,x.comision,x.neto);
 end loop;
 if not exists(select from amj_igdrasil_qa.control_remesas where id=p->>'id' and neto=ct) then raise exception 'DESCUADRE'; end if;
 insert into amj_igdrasil_qa.importacion(id,actor,resumen) values(p->>'id',u,h);
 end loop;
end$$;
revoke all on function amj_igdrasil_qa.importar(uuid,jsonb) from public,anon,authenticated;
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
 elsif accion='importar' then perform amj_igdrasil_qa.importar(u,firma::jsonb);
 elsif accion='tarjeta' then perform amj_igdrasil_qa.leer_tarjeta();
 elsif accion in ('rectificar','anular','restaurar') then perform amj_igdrasil_qa.ajustar(u,accion,clave,split_part(firma,'|',1),prev,substring(firma from 34)::jsonb);
 elsif accion='anotar' then perform amj_igdrasil_qa.anotar(u,mov,firma,clave,prev);
 elsif accion in ('conciliar','reabrir') then perform amj_igdrasil_qa.resolver(u,accion,mov,clave,firma,prev);
 elsif accion is distinct from 'leer' then raise exception 'INVALID_ACTION';end if;
 perform amj_igdrasil_qa.recoger();
 return amj_igdrasil_qa.circuito(p_mes,p_orden);
end$function$
;
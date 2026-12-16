create or replace function amj_pagos_private.sp_vincular_cliente(g text, referencia text, crm text, propietario text)
returns text language plpgsql set search_path='' as $$
declare h text; n integer;
begin
 if (g ~ '^[0-9a-f]{12,32}$' and referencia ~ '^SP-[0-9a-f]{16}$' and crm ~ '^rec[A-Za-z0-9]{14}$' and length(trim(propietario)) between 1 and 150) is not true then raise exception 'DATOS_INVALIDOS';end if;
 perform pg_advisory_xact_lock(161226,702);
 select mensaje into strict h from (
 select mensaje from amj_pagos_private.sp_visita where gmail_id=g
 union select mensaje from amj_pagos_private.sp_entrada_gmail where gmail_id=g) t;
 if referencia is distinct from 'SP-'||left(h,16) then raise exception 'REFERENCIA';end if;
 if exists(select from amj_pagos_private.sp_visita where mensaje=h and ((cliente_crm is not null and cliente_crm<>crm) or lower(trim(titular))<>lower(trim(propietario))))
 or exists(select from amj_pagos_private.sp_entrada_gmail where mensaje=h and ((cliente_crm is not null and cliente_crm<>crm) or lower(trim(nombre))<>lower(trim(propietario)))) then raise exception 'CONFLICTO_CLIENTE';end if;
 update amj_pagos_private.sp_visita set cliente_crm=crm,titular=trim(propietario) where mensaje=h and (cliente_crm is null or titular is null);
 get diagnostics n=row_count;
 update amj_pagos_private.sp_entrada_gmail set cliente_crm=crm where mensaje=h and cliente_crm is null;
 if found or n>0 then return 'vinculada';end if;
 return 'existente';
end $$;
revoke all on function amj_pagos_private.sp_vincular_cliente(text,text,text,text) from public,anon,authenticated,service_role;
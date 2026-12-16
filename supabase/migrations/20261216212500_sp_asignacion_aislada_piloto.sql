create table amj_pagos_private.sp_asignacion_piloto (
 mensaje text primary key references amj_pagos_private.sp_visita(mensaje),
 tecnico uuid not null references auth.users(id),
 clase text not null check (clase in ('maintenance','specialized')),
 asignada timestamptz not null default now(),
 estado text not null default 'asignada' check (estado in ('asignada','aceptada','iniciada','terminada','cancelada')),
 actualizada timestamptz not null default now()
);
alter table amj_pagos_private.sp_asignacion_piloto enable row level security;
revoke all on amj_pagos_private.sp_asignacion_piloto from public,anon,authenticated,service_role;

create function public.amj_sp_mi_piloto(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); a amj_pagos_private.sp_asignacion_piloto;
 v amj_pagos_private.sp_visita; nombre text; op text:=coalesce(p->>'op','leer'); destino text;
begin
 if u is null or exists(select from public.amj_account_blocks where user_id=u) then raise exception 'ACCESS_DENIED';end if;
 select s.* into a from amj_pagos_private.sp_asignacion_piloto s
 join amj_pagos_private.sp_visita x on s.mensaje=x.mensaje
 where (s.tecnico=u or (x.autor=u and exists(select from public.amj_account_admins where user_id=u and active)))
 and x.orden is null and x.reserva is null and x.revision is null
 and 'SP-'||left(s.mensaje,16)=p->>'ref' for update of s;
 if not found then return '{}'::jsonb;end if;
 select * into strict v from amj_pagos_private.sp_visita where mensaje=a.mensaje for share;
 if v.orden is not null or v.reserva is not null or v.revision is not null then return '{}'::jsonb;end if;
 select display_name into strict nombre from public.amj_accounts where user_id=a.tecnico and account_type='technician'
 and status='approved' and not exists(select from public.amj_account_blocks where user_id=a.tecnico);
 if op<>'leer' then
  if u<>a.tecnico or p->'simulacion' is distinct from 'true'::jsonb then raise exception 'ACCESS_DENIED'; end if;
  destino:=case op when 'aceptar' then 'aceptada' when 'iniciar' then 'iniciada' when 'terminar' then 'terminada' when 'cancelar' then 'cancelada' end;
  if destino is null then raise exception 'OPERACION';end if;
  if a.estado<>destino then
   if not ((a.estado='asignada' and op='aceptar') or (a.estado='aceptada' and op='iniciar') or
   (a.estado='iniciada' and op='terminar') or (a.estado in ('asignada','aceptada','iniciada') and op='cancelar')) then raise exception 'ESTADO'; end if;
   update amj_pagos_private.sp_asignacion_piloto set estado=destino,actualizada=now() where mensaje=a.mensaje returning * into a;
  end if;
 end if;
 return jsonb_build_object('ref',p->>'ref','piloto',true,'tecnico',nombre,'estado',a.estado,'clase',a.clase,
 'fecha',v.datos->>'fecha','franja',v.datos->>'franja','es_tecnico',u=a.tecnico);
end $$;
revoke all on function public.amj_sp_mi_piloto(jsonb) from public,anon,service_role;
grant execute on function public.amj_sp_mi_piloto(jsonb) to authenticated;
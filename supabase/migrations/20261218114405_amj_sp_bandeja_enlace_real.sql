CREATE OR REPLACE FUNCTION public.amj_sp_bandeja(p jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=amj_service_private.ingresos_exigir_admin();
begin
 return (with real as (
 select distinct on (c.solicitud) c.solicitud,r.id reserva,r.estado reserva_estado,r.direccion,o.reference,o.status,x.cita_confirmada
 from amj_pagos_private.sp_contratacion c join amj_pagos_private.reservas r on r.id=c.reserva_id and r.modo='live' and lower(trim(r.utm_source))='spotahome' and r.utm_campaign='SP-'||left(c.solicitud,16)
 left join amj_service_private.amj_service_orders o on o.id=r.order_id
 left join amj_control_private.v_expedientes_integrales x on x.reserva_id=r.id and x.order_id=o.id
 order by c.solicitud,(c.estado='usado') desc,c.creado_en desc,c.id desc
 ) select jsonb_build_object('prueba',true,'avisos',coalesce((select jsonb_agg(jsonb_build_object(
 'ref','SP-'||left(e.mensaje,16),'nombre',e.nombre,'tipo_cliente',e.tipo_cliente,'canal_origen',e.canal_origen,'cliente_crm',e.cliente_crm,'gmail',e.gmail_id,'recibido',e.recibido_en,
 'direccion',coalesce(real.direccion,e.direccion),'trabajo',e.trabajo,'datos',e.datos,'entrada',real.reference is null,'orden',real.reference,'reserva_real',real.reserva,'estado_reserva_real',real.reserva_estado,'estado_operativo_real',real.status,'cita_real',real.cita_confirmada,'piloto',e.piloto,'piloto_real',e.piloto and amj_pagos_private.sp_piloto_real_autorizado(e.mensaje))
 order by e.recibido_en desc) from amj_pagos_private.sp_entrada_gmail e left join real on real.solicitud=e.mensaje
 where real.reserva is not null or not exists(select from amj_pagos_private.sp_visita z where (z.mensaje=e.mensaje or z.gmail_id=e.gmail_id) and z.autor=u)),'[]'::jsonb)||coalesce(jsonb_agg(jsonb_build_object(
 'ref','SP-'||left(v.mensaje,16),'tipo_cliente',v.tipo_cliente,'canal_origen',v.canal_origen,'cliente_crm',v.cliente_crm,'conciliada',coalesce(z.conciliada,false),'proforma',z.proforma,'neto_ct',z.neto_test_ct,'comision_ct',z.comision_test_ct,'nombre',coalesce(v.titular,v.etiqueta_interna,v.detalle->>'nombre'),
 'gmail',coalesce(v.gmail_id,mail.gmail_id),'recibido',coalesce(v.recibido_en,mail.recibido_en),'direccion',v.detalle->>'direccion','trabajo',v.detalle->>'trabajo','datos',v.datos,'expira',v.expira,
 'clave',case when coalesce(p->>'vista','')<>'portada' and v.expira>now() and z.conciliada is not true then v.clave end,'orden',o.reference,'revision',v.revision,
 'autorizada',v.autorizada,'fase',f.fase,'total',coalesce(z.total_ct,f.total_ct),'devuelto',c.devuelto_cents
 ) order by v.expira desc),'[]'::jsonb))
 from amj_pagos_private.sp_visita v left join amj_pagos_private.sp_titular_expediente z on z.mensaje=v.mensaje left join amj_pagos_private.sp_entrada_gmail mail on mail.mensaje=v.mensaje left join amj_service_private.amj_service_orders o on o.id=v.orden
 left join amj_service_private.finance_sp_ensayo f on f.orden=v.orden and f.reserva=v.reserva
 left join amj_pagos_private.cobros c on c.reserva_id=v.reserva and c.rol='base'
 where v.autor=u and not exists(select 1 from real where real.solicitud=v.mensaje or real.solicitud=mail.mensaje));
end $function$

-- La identidad del propietario se mantiene separada de su canal de captación.
alter table amj_pagos_private.sp_visita add column titular text,
 add column cliente_crm text check(cliente_crm ~ '^rec[A-Za-z0-9]{14}$'),
 add column tipo_cliente text not null default 'individual' check(tipo_cliente='individual'),
 add column canal_origen text not null default 'spotahome' check(canal_origen='spotahome');
alter table amj_pagos_private.sp_entrada_gmail
 add column cliente_crm text check(cliente_crm ~ '^rec[A-Za-z0-9]{14}$'),
 add column tipo_cliente text not null default 'individual' check(tipo_cliente='individual'),
 add column canal_origen text not null default 'spotahome' check(canal_origen='spotahome');

create view amj_pagos_private.sp_titular_expediente with (security_invoker=true) as
select v.mensaje,v.autor,v.gmail_id,v.titular,v.tipo_cliente,v.canal_origen,v.cliente_crm,
 f.estado,f.proforma,f.stripe_estado_test,f.total_ct,f.capturado_test_ct,f.neto_test_ct,f.comision_test_ct,
 coalesce(f.estado='terminada' and f.stripe_estado_test='conciliada' and f.proforma is not null
 and f.capturado_test_ct=f.total_ct and f.neto_test_ct+f.comision_test_ct=f.total_ct,false) conciliada
from amj_pagos_private.sp_visita v join amj_pagos_private.sp_asignacion_piloto a using(mensaje)
join amj_pagos_private.sp_finance_piloto f on f.ref='SP-'||left(v.mensaje,16) and f.autor=v.autor
where v.gmail_id is not null;
revoke all on amj_pagos_private.sp_titular_expediente from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.amj_sp_bandeja(p jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=amj_service_private.ingresos_exigir_admin();
begin
 return (select jsonb_build_object('prueba',true,'avisos',coalesce((select jsonb_agg(jsonb_build_object(
 'ref','SP-'||left(e.mensaje,16),'nombre',e.nombre,'tipo_cliente',e.tipo_cliente,'canal_origen',e.canal_origen,'cliente_crm',e.cliente_crm,'gmail',e.gmail_id,'recibido',e.recibido_en,
 'direccion',e.direccion,'trabajo',e.trabajo,'datos',e.datos,'entrada',true,'piloto',e.piloto)
 order by e.recibido_en desc) from amj_pagos_private.sp_entrada_gmail e
 where not exists(select from amj_pagos_private.sp_visita z where (z.mensaje=e.mensaje or z.gmail_id=e.gmail_id) and z.autor=u)),'[]'::jsonb)||coalesce(jsonb_agg(jsonb_build_object(
 'ref','SP-'||left(v.mensaje,16),'tipo_cliente',v.tipo_cliente,'canal_origen',v.canal_origen,'cliente_crm',v.cliente_crm,'conciliada',coalesce(z.conciliada,false),'proforma',z.proforma,'neto_ct',z.neto_test_ct,'comision_ct',z.comision_test_ct,'nombre',coalesce(v.titular,v.etiqueta_interna,v.detalle->>'nombre'),
 'gmail',coalesce(v.gmail_id,mail.gmail_id),'recibido',coalesce(v.recibido_en,mail.recibido_en),'direccion',v.detalle->>'direccion','trabajo',v.detalle->>'trabajo','datos',v.datos,'expira',v.expira,
 'clave',case when coalesce(p->>'vista','')<>'portada' and v.expira>now() and z.conciliada is not true then v.clave end,'orden',o.reference,'revision',v.revision,
 'autorizada',v.autorizada,'fase',f.fase,'total',coalesce(z.total_ct,f.total_ct),'devuelto',c.devuelto_cents
 ) order by v.expira desc),'[]'::jsonb))
 from amj_pagos_private.sp_visita v left join amj_pagos_private.sp_titular_expediente z on z.mensaje=v.mensaje left join amj_pagos_private.sp_entrada_gmail mail on mail.mensaje=v.mensaje left join amj_service_private.amj_service_orders o on o.id=v.orden
 left join amj_service_private.finance_sp_ensayo f on f.orden=v.orden and f.reserva=v.reserva
 left join amj_pagos_private.cobros c on c.reserva_id=v.reserva and c.rol='base'
 where v.autor=u);
end $function$
;
CREATE OR REPLACE FUNCTION public.amj_sp_finance_piloto()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=amj_service_private.ingresos_exigir_admin();
begin
 return (select coalesce(jsonb_agg((to_jsonb(p)-'autor')||jsonb_build_object('titular',z.titular,'cliente_crm',z.cliente_crm,'tipo_cliente',z.tipo_cliente,'canal_origen',z.canal_origen,'conciliada',z.conciliada) order by p.actualizada desc),'[]'::jsonb) from amj_pagos_private.sp_finance_piloto p left join amj_pagos_private.sp_titular_expediente z on 'SP-'||left(z.mensaje,16)=p.ref and z.autor=p.autor where p.autor=u);
end $function$
;
CREATE OR REPLACE FUNCTION public.amj_admin_sp_comercial()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 perform amj_service_private.ingresos_exigir_admin();
 return (select coalesce(jsonb_agg(jsonb_build_object(
 'referencia',o.reference,'reserva',r.id,'solicitud',r.utm_campaign,'estado',r.estado,'orden',o.status,
 'titular',r.fact_nombre,'inmueble',r.direccion,'cliente',case when o.customer_kind='individual' then r.nombre else op.cliente end,'tipo_cliente',o.customer_kind,'canal_origen',lower(trim(r.utm_source)),'orden_id',o.id,
 'validado',coalesce(o.customer_id=r.customer_id and o.address=r.direccion and length(trim(r.fact_nif))>0
 and case when o.customer_kind='individual' then exists(select from public.amj_accounts ac join public.amj_customer_details cd on cd.user_id=ac.user_id where ac.user_id=r.customer_id and ac.account_type='individual' and ac.status='approved' and upper(trim(cd.tax_id))=upper(trim(r.fact_nif)) and lower(trim(cd.legal_name))=lower(trim(r.fact_nombre)) and not exists(select from public.amj_account_blocks where user_id=ac.user_id)) else upper(trim(r.fact_nif))=upper(trim(coalesce(nullif(op.billing_tax_id,''),cl.nif))) and op.inmueble is not null end,false),
 'garantia',coalesce(t.garantia,0),'capturado',coalesce(t.capturado,0),'factura_web',fac.numero,
 'presupuestos',coalesce(pre.docs,'[]'::jsonb),'ingresos',coalesce(ing.docs,'[]'::jsonb),
 'pagos_tecnicos',pag.coste,'materiales',mat.coste
 ) order by r.creado_en desc),'[]'::jsonb)
 from amj_pagos_private.reservas r
 left join amj_service_private.amj_service_orders o on o.id=r.order_id
 left join amj_service_private.amj_orden_operacion op on op.order_id=o.id
 left join amj_service_private.amj_clientes cl on cl.codigo=op.cliente
 left join amj_pagos_private.facturas fac on fac.reserva_id=r.id
 left join lateral (select sum(c.autorizado_cents) filter(where c.estado='autorizado' and c.capture_before>now()) garantia,
 sum(c.importe_cents-coalesce(c.devuelto_cents,0)) filter(where c.estado in ('capturado','pagado')) capturado
 from amj_pagos_private.cobros c where c.reserva_id=r.id) t on true
 left join lateral (select jsonb_agg(jsonb_build_object('numero',p.numero,'estado',p.estado,'extra',p.extra,
 'gmail',(select g.estado from amj_service_private.presupuestos_gmail g where g.presupuesto=p.id order by g.creado desc limit 1))) docs
 from amj_service_private.presupuestos_comerciales p where p.orden=o.id and p.cliente=op.cliente) pre on true
 left join lateral (select jsonb_agg(jsonb_build_object('id',i.id,'factura',i.numero_factura,'base',round(i.importe*100),
 'total',round(round(i.importe*(1+i.iva_pct/100),2)*100),'cobrado',coalesce((select round(sum(ic.importe)*100)
 from amj_service_private.ingresos_cobros ic where ic.extra_id=i.id and ic.anulado_en is null),0))) docs
 from amj_service_private.ingresos_extra i where i.order_id=o.id and i.cliente=op.cliente and i.anulado_en is null) ing on true
 left join lateral (select round(sum(amount)*100) coste from amj_service_private.technician_settlement_payments where order_id=o.id and work_generation=o.work_generation) pag on true
 left join lateral (select round(sum(accepted_total)*100) coste from amj_service_private.material_receipts where order_id=o.id) mat on true
 where r.modo='live' and lower(trim(r.utm_source))='spotahome' and (o.id is null or not amj_service_private.es_prueba(o.id)));
end $function$
;
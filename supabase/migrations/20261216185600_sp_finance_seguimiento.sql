create or replace function public.amj_admin_finance_sp(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=amj_service_private.ingresos_exigir_admin(); a text:=coalesce(p->>'accion','lista');
 x record; f amj_service_private.finance_sp_ensayo; m integer; b integer; paso integer; ev jsonb; resultado jsonb;
begin
 if a<>'lista' then
 select v.orden,v.reserva,v.pi,v.detalle,v.datos,v.version,v.revision,r.utm_campaign,r.capture_before,
 o.reference,r.tarifa_hora_cents hora,r.tarifa_cuarto_cents cuarto,c.estado,r.tope_cents into strict x
 from amj_pagos_private.sp_visita v join amj_pagos_private.reservas r on r.id=v.reserva and r.order_id=v.orden
 join amj_service_private.amj_service_orders o on o.id=v.orden and o.customer_id=r.customer_id and o.address=r.direccion
 join amj_pagos_private.cobros c on c.reserva_id=r.id and c.rol='base' and c.stripe_payment_intent=v.pi
 where v.orden=(p->>'orden')::uuid and r.modo='test' and r.utm_source='spotahome_test' and v.pi=r.stripe_payment_intent
 and r.utm_campaign='SP-'||left(v.mensaje,16) and v.revision is not null and v.autorizada is not null
 and r.estado='retenida' and r.tope_cents=c.autorizado_cents and r.tope_cents=14520
 and o.technician_id is null and o.status='pending_review' and amj_service_private.es_prueba(o.id)
 and not exists(select from amj_pagos_private.facturas where reserva_id=r.id)
 and not exists(select from amj_service_private.ingresos_extra where order_id=o.id)
 and not exists(select from amj_service_private.presupuestos_comerciales where orden=o.id)
 for update of v;
 select * into f from amj_service_private.finance_sp_ensayo where orden=x.orden for update;
 paso:=case a when 'presupuesto' then 1 when 'ejecucion_simulada' then 3 when 'proforma' then 4 else 0 end;
 if paso=0 or (paso=1 and not exists(select from amj_pagos_private.sp_visita where orden=x.orden and expira>now())) or coalesce(f.fase,0)<>paso-1 or x.estado<>'autorizado' or x.capture_before<=now()
 or (paso>1 and (f.pi<>x.pi or f.reserva<>x.reserva or f.documento->'detalle' is distinct from x.detalle or f.total_ct is distinct from (p->>'total')::integer)) then raise exception 'SP_REVISAR'; end if;
 ev:=jsonb_build_array(jsonb_build_object('accion',a,'fecha',now(),'autor',u));
 if paso=1 then
 m:=(p->>'minutos')::integer;
 b:=x.hora+((greatest(0,m-60)+14)/15)*x.cuarto;
 insert into amj_service_private.finance_sp_ensayo(orden,reserva,pi,minutos,coste_ct,base_ct,total_ct,documento,historial,fase)
 values(x.orden,x.reserva,x.pi,m,(p->>'coste')::integer,b,round(b*1.21),
 jsonb_build_object('detalle',x.detalle,'datos',x.datos,'origen',x.utm_campaign,'condiciones',x.version,'revision',x.revision,'numero','TEST-SP-'||x.reference),ev,1);
 else
 update amj_service_private.finance_sp_ensayo set fase=paso,historial=historial||ev where orden=x.orden;
 end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('orden',o.id,'ref',o.reference,'solicitud',r.utm_campaign,'reserva',r.id,
 'detalle',v.detalle,'fecha',v.datos->>'fecha','revision',v.revision,'autorizada',v.autorizada,'vence',r.capture_before,
 'garantia',c.autorizado_cents,'estado',c.estado,'fase',coalesce(expte.fase,0),'doc',expte.documento,'minutos',expte.minutos,
 'base',expte.base_ct,'total',expte.total_ct,'coste',expte.coste_ct,'expira',v.expira,'historial',expte.historial,'comision',expte.comision_ct,
 'neto',expte.neto_ct,'margen',expte.base_ct-expte.coste_ct-expte.comision_ct,'movimiento',expte.movimiento,'cargo',expte.cargo,
 'devuelto',coalesce(c.devuelto_cents,0),'coherente',r.order_id=v.orden and r.customer_id=o.customer_id and r.direccion=o.address and c.stripe_payment_intent=v.pi and o.technician_id is null and amj_service_private.es_prueba(o.id))
 order by v.autorizada desc),'[]'::jsonb) into resultado
 from amj_pagos_private.sp_visita v join amj_service_private.amj_service_orders o on o.id=v.orden
 join amj_pagos_private.reservas r on r.id=v.reserva and r.modo='test' and r.utm_source='spotahome_test'
 left join amj_pagos_private.cobros c on c.reserva_id=r.id and c.rol='base'
 left join amj_service_private.finance_sp_ensayo expte on expte.orden=o.id;
 return resultado;
end $$;
revoke all on function public.amj_admin_finance_sp(jsonb) from public,anon;
grant execute on function public.amj_admin_finance_sp(jsonb) to authenticated;


-- Lectura consolidada. El canal no sustituye al titular fiscal del inmueble.
create function public.amj_admin_sp_comercial() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform amj_service_private.ingresos_exigir_admin();
 return (select coalesce(jsonb_agg(jsonb_build_object(
 'referencia',o.reference,'reserva',r.id,'solicitud',r.utm_campaign,'estado',r.estado,'orden',o.status,
 'titular',r.fact_nombre,'inmueble',r.direccion,'cliente',op.cliente,
 'validado',coalesce(o.customer_id=r.customer_id and o.address=r.direccion and length(trim(r.fact_nif))>0
 and upper(trim(r.fact_nif))=upper(trim(coalesce(nullif(op.billing_tax_id,''),cl.nif))) and op.inmueble is not null,false),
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
end $$;
revoke all on function public.amj_admin_sp_comercial() from public,anon;
grant execute on function public.amj_admin_sp_comercial() to authenticated;
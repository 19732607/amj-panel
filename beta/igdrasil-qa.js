// AMJ-Pruebas. El cliente no recibe credenciales bancarias.
window.amjBancoQA = function (call,go,ref,initial) {
  let focus=initial||null, mes=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(new Date()).slice(0,7)+'-01';
  const box=document.createElement('section');
  box.id='igqa';box.className='igqa';
  const euro=n=>new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR',useGrouping:'always'}).format(n/100);
  const dia=s=>s?s.split('-').reverse().join('/'):'—';
  const hora=s=>new Date(s).toLocaleString('es-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'});
  let busy=false, timer;
  function add(p,t,c,v){const n=document.createElement(t);n.className=c||'';n.textContent=v??'';p.append(n);return n}
  function btn(p,label,fn,cls=''){let b=add(p,'button',cls,label);b.type='button';b.onclick=fn;return b}
  function paint(d,msg){
    if(d.entorno!=='AMJ-Pruebas'||d.fuente!=='Igdrasil Sandbox')throw Error('Origen erróneo');
    box.replaceChildren();
    const rows=d.movimientos, l=d.ultima, ok=d.correcta;
    const h=add(box,'div','igh'),title=add(h,'div');
    add(title,'div','igk','FINANCE   /   AMJ-PRUEBAS');
    add(title,'h2','','FINANCE · Control económico');
    add(title,'p','','Igdrasil Sandbox · Cuenta ficticia en euros');
    const actions=add(h,'div','iga');
    if(!d.captura){
      btn(actions,'Actualizar vista',()=>run('leer'));
      btn(actions,l?.estado==='pendiente'?'Sincronizando…':'Sincronizar',()=>run('sincronizar'),'igprimary').disabled=l?.estado==='pendiente';
    }else{
      let a=add(actions,'a','igprimary','Acceder al panel de pruebas');a.href='/beta/?entorno=ensayo&seccion=banco';
    }
    const grid=add(box,'div','igmetrics');
    const eur=rows.filter(m=>m.moneda==='EUR'), sum=sign=>eur.reduce((a,m)=>a+(sign*m.centimos>0?m.centimos:0),0);
    for(const [label,value] of [['Saldo del banco',ok?.moneda==='EUR'&&ok.saldo_ct!=null?euro(ok.saldo_ct):'—'],['Entradas',euro(sum(1))],['Salidas',euro(sum(-1))],['Conciliados',rows.filter(m=>m.estado==='conciliado').length+' de '+rows.length]]){
      const metric=add(grid,'div');add(metric,'span','',label);add(metric,'strong','',value)
    }
    add(box,'p','igmuted',(ok?'Saldo a '+dia(ok.fecha_saldo)+' · Última lectura correcta '+hora(ok.fin)+' · '+ok.nuevos+' nuevos · '+ok.cambios+' cambios':'Sin lecturas correctas')+' · '+(d.programada?'Cada 6 horas':'Programación inactiva'));
    if(l&&l.estado!=='correcta')add(box,'p','igwarn','Última solicitud · '+l.estado+'. Se conserva la última lectura correcta.');
    const notice=add(box,'p','igmsg',msg);notice.setAttribute('role','status');
    if(d.captura)add(box,'p','igwarn','Vista de solo lectura de la última prueba. Inicia sesión para sincronizar, conciliar o reabrir.');
    if(d.resumen){
      add(box,'h3','','Diciembre · Datos agregados de AMJ-Pruebas');
      add(box,'p','',d.resumen.ordenes+' órdenes terminadas · '+d.resumen.docs+' conceptos de ingreso · '+d.resumen.apuntes+' apuntes de tesorería.');
      if(d.resumen.tarjeta!=null)add(box,'p','',d.resumen.tarjeta+' órdenes con reserva de tarjeta de prueba · '+d.resumen.particulares_sin_reserva+' particulares sin reserva enlazada · '+d.resumen.margen+' con margen directo por orden calculable.');
      add(box,'p','igwarn','Los movimientos del banco de pruebas no tienen una coincidencia única con los registros de FINANCE. El detalle por cliente y orden requiere acceso de administrador.');
    }else{
    const docs=d.documentos||[],ops=d.apuntes||[],orders=d.ordenes||[];
    const sumBy=(xs,k)=>xs.reduce((s,x)=>s+Number(x[k]||0),0);
    const line=(parent,title,desc)=>{let item=add(parent,'div','igline');let t=add(item,'div');add(t,'b','',title);add(t,'small','',desc);return add(item,'div','iga')};
    const detail=(name)=>{let a=add(box,'details','igdetail');add(a,'summary','',name);return a};
    const tab=add(box,'div','igfilters');
    if(!d.captura){
      for(const [k,v] of [['ingresos','Facturación y cobros'],['pagos','Liquidaciones'],['gastos','Gastos extra'],['materiales','Materiales']])btn(tab,v,()=>go(k));
      let month=add(tab,'input');month.type='month';month.value=mes.slice(0,7);month.setAttribute('aria-label','Mes de intervención');month.onchange=()=>{if(month.value&&!busy){mes=month.value+'-01';focus=null;run('leer')}};
      if(focus)btn(tab,'Todas las órdenes del mes',()=>{focus=null;run('leer')});
    }
    const link=(target,ids)=>{if(!d.captura)for(const id of ids||[])btn(target,'AMJ-'+(ref(id)||'ver orden'),()=>{focus=id;run('leer')})};
    const billed=docs.filter(x=>x.numero&&x.pendiente>0);
    const due=billed.filter(x=>x.vence&&x.vence<d.hoy);
    const horizon=new Date(d.hoy+'T00:00:00Z');horizon.setUTCDate(horizon.getUTCDate()+30);
    const expected=billed.filter(x=>x.vence&&x.vence>=d.hoy&&x.vence<=horizon.toISOString().slice(0,10));
    const missing=ops.filter(a=>a.estado!=='conciliado');
    const kpi=add(box,'div','igmetrics');
    for(let [label,val] of [['Pendiente de cobro',euro(sumBy(billed,'pendiente'))],['Vencido',euro(sumBy(due,'pendiente'))],['Vence en 30 días',euro(sumBy(expected,'pendiente'))],['Sin vencimiento',euro(sumBy(billed.filter(x=>!x.vence),'pendiente'))]]){
      const metric=add(kpi,'div');add(metric,'span','',label);add(metric,'strong','',val)
    }
    add(box,'p','','Cartera completa de pruebas · Los cobros registrados reducen la deuda una sola vez. La conciliación verifica el banco.');
    const des=detail('Diferencias · '+missing.length+' apuntes de FINANCE sin confirmar en el banco');
    for(let a of missing){let bar=line(des,(a.documento||a.tipo)+' · '+euro(a.ct),[a.tipo,dia(a.fecha),a.referencia||'Falta referencia',a.estado].join(' · '));link(bar,a.ordenes)}
    const bills=detail('Facturación · '+docs.length+' conceptos y '+(d.cuotas||[]).length+' cuotas por preparar');
    for(let q of d.cuotas||[])line(bills,q.cliente+' · '+q.concepto,euro(q.base_ct)+' de base prevista · Pendiente de validar');
    for(let x of docs){
      const b=line(bills,[x.cliente,x.numero||'Sin facturar',x.concepto].filter(Boolean).join(' · '),[dia(x.dia),'Total '+euro(x.total_ct),'Cobrado '+euro(x.cobrado_ct),'Banco '+euro(x.contrastado),x.pendiente<0?'Exceso '+euro(-x.pendiente):'Pendiente '+euro(x.pendiente),x.vence?'Vence '+dia(x.vence):'Sin vencimiento'].join(' · '));
      link(b,x.ordenes);
      if(!d.captura&&(!x.numero||x.pendiente>0))btn(b,x.numero?'Anotar cobro':'Facturar',()=>go('ingresos',x));
      for(let a of ops.filter(a=>a.origen===x.clave))add(b.parentNode,'small','',dia(a.fecha)+' · '+euro(a.ct)+' · '+a.estado+' · '+(a.referencia||'Sin referencia'));
    }
    if(!focus){
      const inMonth=x=>x?.slice(0,7)===mes.slice(0,7);
      const per=docs.filter(x=>inMonth(x.dia)),txn=ops.filter(a=>inMonth(a.fecha));
      const ctl=detail('Resultado por cliente y tesorería · '+mes.slice(0,7));
      const pending=orders.reduce((s,t)=>s+Math.max(0,t.generado-t.pagado),0);
      line(ctl,'Caja registrada del mes · '+euro(sumBy(txn,'ct')),['Cobros '+euro(sumBy(txn.filter(a=>a.tipo==='Cobro'),'ct')),'Técnicos '+euro(sumBy(txn.filter(a=>a.tipo.startsWith('Pago')),'ct')),'Gastos extra '+euro(sumBy(txn.filter(a=>a.tipo==='Gasto'),'ct'))].join(' · '));
      line(ctl,'Cobros previstos en 30 días · '+euro(sumBy(expected,'pendiente')),'Liquidaciones pendientes de órdenes del mes '+euro(pending)+' · Sin fecha de pago confirmada. Las retenciones de tarjeta se excluyen del efectivo.');
      const clientes=new Set([...orders,...per,...(d.cuotas||[])].map(x=>x.cliente).filter(Boolean));
      for(const name of clientes){
        const ts=orders.filter(t=>t.cliente===name),xs=per.filter(x=>x.cliente===name);
        const fact=xs.filter(x=>x.numero),base=sumBy(fact,'base_ct'),cost=sumBy(ts,'coste');
        const complete=ts.length&&fact.length&&xs.length===fact.length&&!d.cuotas?.some(q=>q.cliente===name)&&ts.every(t=>t.coste!=null&&!t.reservas?.length&&!t.avisos.some(a=>/material|sin ingreso/i.test(a)));
        line(ctl,name+' · '+ts.length+' intervenciones',['Base facturada '+euro(base),'Coste conocido '+euro(cost),'Margen directo mensual '+(complete?euro(base-cost):'pendiente de datos')].join(' · '));
      }
      add(ctl,'p','','Por mes de servicio. Las cuotas se cuentan una vez por cliente. Los gastos generales quedan separados. Las reservas de tarjeta requieren contrastar su liquidación bancaria.');
    }
    const ord=detail(focus?'Expediente económico':'Intervenciones de '+mes.slice(0,7)+' · '+orders.length);
    ord.open=!!focus;
    const search=add(ord,'input');search.type='search';search.placeholder='Orden, cliente, piso o ciudad';search.setAttribute('aria-label',search.placeholder);
    const issues=add(ord,'label'),ck=add(issues,'input');ck.type='checkbox';add(issues,'span','','Solo con avisos');
    const groupBy=add(ord,'select');groupBy.setAttribute('aria-label','Agrupar por');
    for(const [key,name] of [['','Órdenes'],['cliente','Cliente'],['inmueble','Cliente e inmueble'],['ciudad','Ciudad']])add(groupBy,'option','',name).value=key;
    const body=add(ord,'div');let limit=25;
    function listar(){
      body.replaceChildren();
      const f=orders.filter(t=>(!ck.checked||t.avisos.length)&&['AMJ-'+t.ref,t.cliente,t.ciudad,t.inmueble,...t.avisos].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()));
      add(body,'p','',f.length+' órdenes · Pendiente de pago técnico '+euro(f.reduce((n,t)=>n+Math.max(0,t.generado-t.pagado),0))+' · El margen directo excluye IVA, cuotas sin repartir y gastos generales.');
      if(groupBy.value){
        const groups=new Map();
        for(let t of f){const key=(groupBy.value==='inmueble'?(t.cliente||'Sin cliente')+' · ':'')+(t[groupBy.value]||'Sin dato');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(t)}
        for(let [key,ts] of groups){const valid=ts.filter(t=>t.margen!=null);line(body,key+' · '+ts.length+' órdenes','Coste conocido '+euro(sumBy(ts,'coste'))+' · Margen directo '+(valid.length?euro(sumBy(valid,'margen')):'pendiente')+' · '+valid.length+' de '+ts.length+' calculables')}
        return
      }
      for(let t of f.slice(0,limit)){
        const bar=line(body,['AMJ-'+t.ref,t.cliente,t.inmueble,t.ciudad,dia(t.dia)].filter(Boolean).join(' · '),
        ['Coste base '+(t.coste==null?'pendiente':euro(t.coste)),'Material incluido '+euro(t.material_ct),'Generado '+euro(t.generado),'Pagado '+euro(t.pagado),'Margen directo '+(t.margen==null?'pendiente':euro(t.margen)),t.factura_tecnico||(t.externa?'Factura externa':''),...t.avisos].filter(Boolean).join(' · '));
        for(const r of t.reservas||[])add(bar.parentNode,'small','',['Tarjeta de prueba',r.facturas||'Sin factura',r.estado,'Cobro neto '+euro(r.neto_ct),'Retenido '+euro(r.retencion_ct),'Devuelto '+euro(r.devuelto_ct)].join(' · '));
        for(const x of docs.filter(x=>x.ordenes.includes(t.id)))add(bar.parentNode,'small','',[x.numero||'Sin factura',x.ordenes.length>1?'Compartida':'Directa','Total del documento '+euro(x.total_ct),'Cobrado '+euro(x.cobrado_ct),'Banco '+euro(x.contrastado)].join(' · '));
        for(const a of ops.filter(a=>a.ordenes.includes(t.id)))add(bar.parentNode,'small','',[a.tipo,a.referencia,euro(a.ct),a.estado].join(' · '));
        if(!d.captura){btn(bar,'Abrir orden',()=>go('ordenes',t));if(t.generado>t.pagado)btn(bar,'Revisar pago',()=>go('pagos',t));if(t.cliente&&!t.cantidad&&t.extra)btn(bar,'Preparar extra',()=>go('extra',t))}
      }
      if(f.length>limit)btn(body,'Ver más',()=>{limit+=25;listar()});
    }
    search.oninput=ck.onchange=groupBy.onchange=()=>{limit=25;listar()};listar();
    add(box,'h3','','Banco · '+rows.filter(r=>r.estado!=='conciliado').length+' movimientos pendientes');

    }
    const group=add(box,'div','igfilters');
    const list=add(box,'div','iglist');
    function show(filter){
      list.replaceChildren();
      for(const b of group.children)b.setAttribute('aria-pressed',String(b.dataset.filter===filter));
      rows.filter(r=>!filter||filter===r.estado).forEach(r=>{
        const row=add(list,'div','igrow'),ref=add(row,'div');
        add(ref,'b','',r.referencia||'Sin referencia');add(ref,'small','',dia(r.fecha));
        const doc=add(row,'div');add(doc,'b','',r.documento||'Sin factura');add(doc,'small','',r.tipo||'Revisión manual');
        add(row,'span','iglabel '+(r.estado==='conciliado'?'igok':r.estado==='propuesto'?'igblue':''),r.estado==='propuesto'?'Propuesto':r.estado==='conciliado'?'Conciliado':r.estado==='revisar'?'Revisar':'Sin asignar');
        add(row,'strong',r.centimos>0?'igplus':'',new Intl.NumberFormat('es-ES',{style:'currency',currency:r.moneda,signDisplay:'always'}).format(r.centimos/100));
        const cell=add(row,'div','igaction');
        if(!d.captura)for(const id of r.ordenes||[])btn(cell,'AMJ-'+(ref(id)||'ver'),()=>{focus=id;run('leer')});
        if(!d.captura&&r.estado==='sin asignar'){
          if(r.revision)add(doc,'small','',(r.revision.vigente?'Nota · ':'Nota anterior · ')+r.revision.nota);
          btn(cell,'Anotar motivo',()=>{let note=prompt('Motivo de revisión. El movimiento seguirá pendiente. Entre 4 y 500 caracteres.',r.revision?.nota||'')?.trim();if(note&&note.length>=4&&note.length<=500)run('anotar',{...r,clave:note,decision:r.revision?.id??null});else if(note)alert('Usa entre 4 y 500 caracteres.')});
        }
        if(!d.captura && (r.decision||r.estado==='propuesto')){
          const op=r.decision?'reabrir':'conciliar';
          btn(cell,r.decision?'Reabrir':'Conciliar',()=>{if(confirm('¿Quieres '+op+' '+r.documento+' con '+r.referencia+' en AMJ-Pruebas?'))run(op,r)});
        }
      });
      if(!list.children.length)add(list,'p','igmuted','Sin movimientos para este filtro.');
    }
    for(const [key,label] of [['','Todos'],['propuesto','Propuestas'],['sin asignar','Sin asignar'],['conciliado','Conciliados'],['revisar','Revisar']]){
      const n=rows.filter(m=>!key||m.estado===key).length;
      if(n||!key)btn(group,label+' · '+n,()=>show(key)).dataset.filter=key;
    }
    show('');
    if(l?.estado==='pendiente'&&!d.captura)timer=setTimeout(()=>{if(box.isConnected)run('leer')},8000);
  }
  async function run(accion,r){
    if(busy)return;busy=true;clearTimeout(timer);
    box.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{
      const data=await call({accion,p_mes:mes,p_orden:focus,...(r?{mov:r.movimiento,clave:r.clave,firma:r.huella,prev:r.decision}: {})});
      paint(data,accion==='anotar'?'Motivo registrado. El movimiento sigue pendiente.':accion==='conciliar'?'Conciliación guardada en pruebas.':accion==='reabrir'?'Documento reabierto.':'');
    }catch{
      box.replaceChildren();add(box,'p','igwarn','No se ha podido confirmar el estado. Actualiza antes de repetir la operación.');
      btn(box,'Volver a consultar',()=>run('leer'));
    }finally{busy=false}
  }
  add(box,'p','','Consultando AMJ-Pruebas…');run('leer');return box;
};
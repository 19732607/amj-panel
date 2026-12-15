function leerRemesas(text){
  if(text.length>2000000)throw Error('Archivo demasiado grande');
  const csv=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  const sep=csv.split('\n')[0].includes(';')?';':',';
  const lines=[];let row=[],v='',quoted=false;
  for(let i=0;i<csv.length;i++){
    const c=csv[i];
    if(c==='"'){if(quoted&&csv[i+1]==='"'){v+='"';i++}else quoted=!quoted}
    else if(!quoted&&(c===sep||c==='\n')){row.push(v.trim());v='';if(c==='\n'){if(row.some(Boolean))lines.push(row);row=[]}}
    else v+=c;
  }
  if(quoted)throw Error('Comillas incompletas');
  if(row.length||v){row.push(v.trim());lines.push(row)}
  const keys=lines.shift()||[];
  const required=['automatic_payout_id','payment_intent_id','balance_transaction_id','currency','gross','fee','net','reporting_category'];
  const date=keys.includes('automatic_payout_effective_at_utc')?'automatic_payout_effective_at_utc':'automatic_payout_effective_at';
  if([...required,date].some(k=>!keys.includes(k))||new Set(keys).size!==keys.length)throw Error('Se requiere el informe detallado con fecha, identificadores, categoría, moneda, bruto, comisión y neto.');
  const cents=s=>{if(!/^-?\d{1,9}([.,]\d{1,2})?$/.test(s))throw Error('Importe inválido');return Math.round(Number(s.replace(',','.'))*100)};
  const groups=new Map(),seen=new Set();
  for(const cells of lines){
    const val=k=>cells[keys.indexOf(k)];
    if(cells.length!==keys.length||val('currency').toLowerCase()!=='eur')throw Error('Formato o moneda incorrectos');
    const id=val('automatic_payout_id'),fecha=val(date).slice(0,10);
    if(!/^po_[A-Za-z0-9]+$/.test(id)||!/^\d{4}-\d\d-\d\d$/.test(fecha)||new Date(fecha).toISOString().slice(0,10)!==fecha)throw Error('Remesa o fecha inválida');
    const x={id:val('balance_transaction_id'),pi:val('payment_intent_id'),clase:val('reporting_category'),bruto:cents(val('gross')),comision:cents(val('fee')),neto:cents(val('net'))};
    if(!/^txn_[a-zA-Z0-9]+$/.test(x.id)||!/^pi_[a-zA-Z0-9]+$/.test(x.pi)||!['charge','refund','payment','payment_refund'].includes(x.clase)||seen.has(x.id)||x.neto!==x.bruto-x.comision)throw Error('Revisa los identificadores, duplicados y el importe neto.');
    seen.add(x.id);
    if(!groups.has(id))groups.set(id,{id,fecha,moneda:'eur',ct:0,lineas:[]});
    const g=groups.get(id);if(g.fecha!==fecha)throw Error('Fechas incompatibles');
    g.ct+=x.neto;g.lineas.push(x);
  }
  const out=[...groups.values()];if(!out.length||out.some(g=>g.ct<=0))throw Error('Sin remesas positivas');
  for(const g of out)g.lineas.sort((a,b)=>a.id.localeCompare(b.id));
  return out;
}
// AMJ-Pruebas. El cliente no recibe credenciales bancarias.
window.amjBancoQA = function (call,go,ref,initial) {
  let focus=initial||null, mes=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(new Date()).slice(0,7)+'-01';
  const box=document.createElement('section');
  box.id='igqa';box.className='igqa';
  const euro=n=>new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR',useGrouping:'always'}).format(n/100);
  const dia=s=>s?s.split('-').reverse().join('/'):'—';
  const hora=s=>new Date(s).toLocaleString('es-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'});
  let lastAction="",busy=false, timer;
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
      add(actions,'span','iglabel','Solo lectura');
    }
    const grid=add(box,'div','igmetrics');
    const eur=rows.filter(m=>m.moneda==='EUR'), sum=sign=>eur.reduce((a,m)=>a+(sign*m.centimos>0?m.centimos:0),0);
    for(const [label,value] of [['Saldo del banco',ok?.moneda==='EUR'&&ok.saldo_ct!=null?euro(ok.saldo_ct):'—'],['Entradas',euro(sum(1))],['Salidas',euro(sum(-1))],['Conciliados',rows.filter(m=>m.estado==='conciliado').length+' de '+rows.length]]){
      const metric=add(grid,'div');add(metric,'span','',label);add(metric,'strong','',value)
    }
    add(box,'p','igmuted',(ok?'Saldo a '+dia(ok.fecha_saldo)+' · Última lectura correcta '+hora(ok.fin)+' · '+ok.nuevos+' nuevos · '+ok.cambios+' cambios':'Sin lecturas correctas')+' · '+(d.programada?'Cada 6 horas':'Programación inactiva'));
    if(l&&l.estado!=='correcta')add(box,'p','igwarn','Última solicitud · '+l.estado+'. Se conserva la última lectura correcta.');
    const notice=add(box,'p','igmsg',msg);notice.setAttribute('role','status');
    if(d.captura)add(box,'p','igwarn','Resumen de la última prueba. Puedes consultarlo sin contraseña.');
    if(d.resumen){
      if(d.comprobaciones){
        const valid=add(box,'details','igdetail');valid.open=true;
        add(valid,'summary','','Pruebas realizadas con la cuenta técnica');
        for(const [k,v] of [['acceso','Inicio y cierre de sesión · Acceso anónimo rechazado'],['expediente','Orden y expediente económico vinculados'],['pdf','Borrador PDF sin validez fiscal · Revisión obsoleta rechazada'],['sync','Lectura de Igdrasil sin duplicados']]){
          add(valid,'p',d.comprobaciones[k]?'':'igwarn',(d.comprobaciones[k]?'✓ ':'Pendiente · ')+v);
        }
      }
      const cover=add(box,'div','igmetrics');
      for(const [label,k] of [['Coste registrado','coste'],['Con justificantes','tickets'],['Factura de técnico','tecnico'],['Margen calculable','margen']]){
        const col=add(cover,'div');add(col,'span','',label);add(col,'strong','',(d.resumen[k]??'—')+' / '+d.resumen.ordenes);
      }
      add(box,'h3','','Diciembre · Datos agregados de AMJ-Pruebas');
      add(box,'p','',d.resumen.ordenes+' órdenes terminadas · '+d.resumen.docs+' conceptos de ingreso · '+d.resumen.apuntes+' apuntes de tesorería.');
      if(d.resumen.tarjeta!=null)add(box,'p','',d.resumen.tarjeta+' órdenes con reserva de tarjeta de prueba · '+d.resumen.particulares_sin_reserva+' particulares sin reserva enlazada · '+d.resumen.margen+' con margen directo por orden calculable.');
      add(box,'p','igwarn',d.resumen.sin_banco+' movimientos sin asignar · '+d.resumen.sin_orden+' extras sin orden · '+d.resumen.revisar+' órdenes con avisos. Las acciones de ensayo se validan por separado.');
      if(d.resumen.tarjeta_estado==='payouts_403')add(box,'p','','Stripe de prueba · Lectura de remesas denegada (403). Importación CSV disponible para administración.');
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
        const cierre=d.cierre||{}, stripe=cierre.tarjeta;
    const financial=detail('Cierre mensual · '+mes.slice(0,7));
    for(const c of cierre.contratos||[]){
      const bar=line(financial,c.cliente+' · '+c.concepto,['Base '+euro(c.base_ct),'IVA '+euro(c.total_ct-c.base_ct),'Total '+euro(c.total_ct),c.emision?'Emisión prevista '+dia(c.emision):'Fecha por confirmar',c.numero||'Sin emitir'].join(' · '));
      if(c.faltas?.length)add(bar.parentNode,'small','igwarn','Pendiente de validar · '+c.faltas.join(' · '));
      if(!d.captura)btn(bar,'Ir a facturación',()=>go('contrato',{...c,mes:mes.slice(0,7)}));
    }
    const gastos=cierre.gastos||[];
    line(financial,'Gastos extra del mes · '+euro(sumBy(gastos,'ct')),gastos.length?gastos.map(g=>g.categoria+' '+euro(g.ct)).join(' · '):'Sin apuntes registrados en este mes.');
    const cards=detail('Tarjetas · '+(cierre.remesas||[]).length+' remesas');
    const status=stripe?.estado;
    add(cards,'p',status==='correcta'?'':'igwarn',status==='correcta'?'Última consulta de prueba '+hora(stripe.fin):status==='payouts_403'?'Stripe ha denegado la lectura de remesas de prueba (403). Puedes importar el informe detallado.':'Última consulta de remesas · '+(status||'sin lectura'));
    if(!d.captura){
      btn(cards,'Consultar Stripe de prueba',()=>run('tarjeta'));
      const upload=add(cards,'input');upload.type='file';upload.accept='.csv';upload.setAttribute('aria-label','Informe de conciliación de Stripe de prueba');
      add(cards,'p','','CSV de remesas automáticas en euros con payment_intent_id. Solo se admiten pagos existentes en AMJ-Pruebas. El archivo completo permanece en este equipo.');
      const err=add(cards,'p','igwarn');err.setAttribute('role','status');
      upload.onchange=async()=>{
        const f=upload.files[0];if(!f)return;
        try{
          if(f.size>2000000)throw Error('Archivo demasiado grande');
          const lotes=leerRemesas(await f.text());
          if(confirm('Importar '+lotes.length+' remesas de prueba con un neto de '+euro(sumBy(lotes,'ct'))+' en AMJ-Pruebas?'))run('importar',{huella:JSON.stringify(lotes)});
        }catch(e){err.textContent=e.message}
        upload.value='';
      };
    }
    for(const r of cierre.remesas||[]){
      const b=line(cards,r.id+' · '+dia(r.fecha),['Bruto '+euro(r.bruto),'Comisión '+euro(r.comision),'Neto '+euro(r.neto),'Remesa '+euro(r.ct),r.estado==='paid'&&r.neto===r.ct&&!r.incidencias?r.banco:'Revisión pendiente · '+r.incidencias+' líneas sin verificar'].join(' · '));
      link(b,r.ordenes);
    }
    const actionsBill=(b,x)=>{
      const a=cierre.ajustes?.find(j=>j.clave===x.clave);
      if(!a||d.captura)return;
      if(a.previo)add(b.parentNode,'small','igwarn',a.vigente?'Simulación · '+a.clase+' · Nuevo total '+euro(a.nuevo_total)+' · '+(a.saldo_ct<0?'A devolver '+euro(-a.saldo_ct):'Pendiente '+euro(a.saldo_ct))+' · '+a.motivo:'El documento ha cambiado. Revisa la simulación.');
      const adjust=op=>{
        let base;
        if(op==='rectificar'){
          const val=prompt('Nueva base sin IVA en euros para '+x.numero+' (solo simulación).');if(val===null)return;
          if(!/^\d{1,7}([.,]\d{1,2})?$/.test(val)||Number(val.replace(',','.'))<=0){alert('Introduce una base positiva con hasta dos decimales.');return}
          base=Math.round(Number(val.replace(',','.'))*100);
        }
        const motivo=prompt('Indica el motivo de la simulación (5 a 300 caracteres). El original permanece intacto.')?.trim();
        if(!motivo)return;if(motivo.length<5||motivo.length>300){alert('Revisa la longitud del motivo.');return}
        run(op,{clave:x.clave,decision:a.previo,huella:a.version+'|'+JSON.stringify({motivo,base})});
      };
      btn(b,'Simular rectificación',()=>adjust('rectificar'));
      btn(b,'Simular anulación',()=>adjust('anular'));
      if(a.previo)btn(b,'Restaurar simulación',()=>adjust('restaurar'));
    };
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
    if(['rectificar','anular','restaurar','soporte'].includes(lastAction))bills.open=true;
    if(['importar','tarjeta'].includes(lastAction))cards.open=true;
    for(let q of d.cuotas||[])line(bills,q.cliente+' · '+q.concepto,euro(q.base_ct)+' de base prevista · Pendiente de validar');
    for(let x of docs){
      const b=line(bills,[x.cliente,x.numero||'Sin facturar',x.concepto].filter(Boolean).join(' · '),[dia(x.dia),'Total '+euro(x.total_ct),'Cobrado '+euro(x.cobrado_ct),'Banco '+euro(x.contrastado),x.pendiente<0?'Exceso '+euro(-x.pendiente):'Pendiente '+euro(x.pendiente),x.vence?'Vence '+dia(x.vence):'Sin vencimiento'].join(' · '));
      link(b,x.ordenes);actionsBill(b,x);
      if(!d.captura&&x.tipo==='extra'){
        const soporte=(d.soportes||[]).find(s=>s.extra===x.id);
        const c=cierre.ajustes?.find(j=>j.clave===x.clave);
        if(soporte){add(b.parentNode,'small','','Origen documentado · '+soporte.motivo);btn(b,'Desvincular',()=>{if(confirm('¿Retirar este vínculo de prueba?'))run('soporte',{clave:x.clave,decision:soporte.id,huella:'{}'})})}
        else if(!x.ordenes.length&&c)btn(b,'Vincular orden',()=>{
          const id=prompt('Referencia AMJ terminada del mismo cliente · '+x.cliente)?.trim().replace(/^AMJ-/i,'');
          if(!id||!/^\d+$/.test(id))return;
          const motivo=prompt('Indica el documento que justifica el vínculo con AMJ-'+id+' (5 a 300 caracteres).')?.trim();
          if(!motivo||motivo.length<5||motivo.length>300)return;
          run('soporte',{clave:x.clave,huella:JSON.stringify({ref:id,version:c.version,motivo})});
        });
      }
      if(!d.captura&&(!x.numero||x.pendiente>0))btn(b,x.numero?'Anotar cobro':'Facturar',()=>go('ingresos',x));
      for(let a of ops.filter(a=>a.origen===x.clave))add(b.parentNode,'small','',dia(a.fecha)+' · '+euro(a.ct)+' · '+a.estado+' · '+(a.referencia||'Sin referencia'));
    }
    if(!focus){
      const inMonth=x=>x?.slice(0,7)===mes.slice(0,7);
      const per=docs.filter(x=>inMonth(x.dia)),txn=ops.filter(a=>inMonth(a.fecha));
      const ctl=detail('Resultado por cliente y tesorería · '+mes.slice(0,7));
      const known=orders.filter(t=>t.pendiente_ct>0&&t.vencimiento_tecnico);
      const unknown=orders.filter(t=>t.pendiente_ct==null);
      const vencidos=sumBy(known.filter(t=>t.vencimiento_tecnico<d.hoy),'pendiente_ct');
      const proximos=sumBy(known.filter(t=>t.vencimiento_tecnico>=d.hoy&&t.vencimiento_tecnico<=horizon.toISOString().slice(0,10)),'pendiente_ct');
      const pending=orders.reduce((s,t)=>s+Math.max(0,Number(t.pendiente_ct||0)),0);
      line(ctl,'Caja registrada del mes · '+euro(sumBy(txn,'ct')),['Cobros '+euro(sumBy(txn.filter(a=>a.tipo==='Cobro'),'ct')),'Técnicos '+euro(sumBy(txn.filter(a=>a.tipo.startsWith('Pago')),'ct')),'Gastos extra '+euro(sumBy(txn.filter(a=>a.tipo==='Gasto'),'ct'))].join(' · '));
      line(ctl,'Cobros previstos en 30 días · '+euro(sumBy(expected,'pendiente')),'Liquidaciones pendientes de órdenes del mes '+euro(pending)+' · Vencidas '+euro(vencidos)+' · Vencen en 30 días '+euro(proximos)+' · Sin fecha '+euro(pending-sumBy(known,'pendiente_ct'))+' · '+unknown.length+' sin validar.');
      line(ctl,'Flujo previsto a 30 días · '+euro(sumBy(expected,'pendiente')-proximos),'Cobros fechados de cartera menos pagos fechados de las intervenciones del mes. Excluye vencidos, retenciones, gastos futuros sin fecha y cantidades pendientes de validar.');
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
      add(body,'p','',f.length+' órdenes · Pendiente de pago técnico '+euro(f.reduce((n,t)=>n+Math.max(0,Number(t.pendiente_ct||0)),0))+' · El margen directo excluye IVA, cuotas sin repartir y gastos generales.');
      if(groupBy.value){
        const groups=new Map();
        for(let t of f){const key=(groupBy.value==='inmueble'?(t.cliente||'Sin cliente')+' · ':'')+(t[groupBy.value]||'Sin dato');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(t)}
        for(let [key,ts] of groups){const valid=ts.filter(t=>t.margen!=null);line(body,key+' · '+ts.length+' órdenes','Coste conocido '+euro(sumBy(ts,'coste'))+' · Margen directo '+(valid.length?euro(sumBy(valid,'margen')):'pendiente')+' · '+valid.length+' de '+ts.length+' calculables')}
        return
      }
      for(let t of f.slice(0,limit)){
        const bar=line(body,['AMJ-'+t.ref,t.cliente,t.inmueble,t.ciudad,dia(t.dia)].filter(Boolean).join(' · '),
        ['Coste base '+(t.coste==null?'pendiente':euro(t.coste)),'Material incluido '+euro(t.material_ct),'Generado '+euro(t.generado),'Pagado '+euro(t.abonado_ct??t.pagado),t.pendiente_ct==null?'Pago por comprobar':'Pendiente '+euro(t.pendiente_ct),t.vencimiento_tecnico?'Vence '+dia(t.vencimiento_tecnico):'','Margen directo '+(t.margen==null?'pendiente':euro(t.margen)),t.factura_tecnico||(t.externa?'Factura externa':''),...t.avisos].filter(Boolean).join(' · '));
        for(const j of t.justificantes||[])add(bar.parentNode,'small','',['Justificante',j.numero||'Sin número',dia(j.fecha),j.ct==null?'Importe por verificar':euro(j.ct),j.estado,j.evidencia?'Archivo enlazado':'Archivo pendiente'].join(' · '));
        for(const i of t.facturas_tecnico||[])add(bar.parentNode,'small','',['Factura de técnico',i.numero||'Borrador',i.estado,'Vence '+dia(i.vence),i.rectificada?'Rectificada '+dia(i.rectificada):'',i.sustituida?'Sustituida':''].filter(Boolean).join(' · '));
        for(const r of t.reservas||[])add(bar.parentNode,'small','',['Tarjeta de prueba',r.facturas||'Sin factura',r.estado,'Cobro neto '+euro(r.neto_ct),'Retenido '+euro(r.retencion_ct),'Devuelto '+euro(r.devuelto_ct)].join(' · '));
        for(const x of docs.filter(x=>x.ordenes.includes(t.id)))add(bar.parentNode,'small','',[x.numero||'Sin factura',x.ordenes.length>1?'Compartida':'Directa','Total del documento '+euro(x.total_ct),'Cobrado '+euro(x.cobrado_ct),'Banco '+euro(x.contrastado)].join(' · '));
        for(const a of ops.filter(a=>a.ordenes.includes(t.id)))add(bar.parentNode,'small','',[a.tipo,a.referencia,euro(a.ct),a.estado].join(' · '));
        if(!d.captura){btn(bar,'Abrir orden',()=>go('ordenes',t));if(t.pendiente_ct>0)btn(bar,'Revisar pago',()=>go('pagos',t));if(t.cliente&&!t.cantidad&&t.extra)btn(bar,'Preparar extra',()=>go('extra',t))}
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
    if((l?.estado==='pendiente'||['pendiente','leyendo'].includes(d.cierre?.tarjeta?.estado)&&Date.now()-Date.parse(d.cierre.tarjeta.inicio)<120000)&&!d.captura)timer=setTimeout(()=>{if(box.isConnected)run('leer')},8000);
  }
  async function run(accion,r){
    if(busy)return;busy=true;if(accion!=='leer')lastAction=accion;clearTimeout(timer);
    box.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{
      const data=await call({accion,p_mes:mes,p_orden:focus,...(r?{mov:r.movimiento,clave:r.clave,firma:r.huella,prev:r.decision}: {})});
      paint(data,accion==='importar'?'Informe contrastado con cobros de prueba.':['rectificar','anular','restaurar'].includes(accion)?'Simulación guardada. No se ha emitido ningún documento fiscal.':accion==='anotar'?'Motivo registrado. El movimiento sigue pendiente.':accion==='conciliar'?'Conciliación guardada en pruebas.':accion==='reabrir'?'Documento reabierto.':'');
    }catch{
      box.replaceChildren();add(box,'p','igwarn','No se ha podido confirmar el estado. Actualiza antes de repetir la operación.');
      btn(box,'Volver a consultar',()=>run('leer'));
    }finally{busy=false}
  }
  add(box,'p','','Consultando AMJ-Pruebas…');run('leer');return box;
};
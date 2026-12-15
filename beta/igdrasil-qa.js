// AMJ-Pruebas. El cliente no recibe credenciales bancarias.
window.amjBancoQA = function (call) {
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
    add(title,'h2','','Movimientos bancarios');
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
    const group=add(box,'div','igfilters');
    const list=add(box,'div','iglist');
    function show(filter){
      list.replaceChildren();
      for(const b of group.children)b.setAttribute('aria-pressed',String(b.dataset.filter===filter));
      rows.filter(r=>!filter||filter===r.estado).forEach(r=>{
        const row=add(list,'div','igrow'),ref=add(row,'div');
        add(ref,'b','',r.referencia||'Sin referencia');add(ref,'small','',dia(r.fecha));
        const doc=add(row,'div');add(doc,'b','',r.documento||'Sin factura');add(doc,'small','',r.documento?'Documento ficticio':'Revisión manual');
        add(row,'span','iglabel '+(r.estado==='conciliado'?'igok':r.estado==='propuesto'?'igblue':''),r.estado==='propuesto'?'Propuesto':r.estado==='conciliado'?'Conciliado':r.estado==='revisar'?'Revisar':'Sin asignar');
        add(row,'strong',r.centimos>0?'igplus':'',new Intl.NumberFormat('es-ES',{style:'currency',currency:r.moneda,signDisplay:'always'}).format(r.centimos/100));
        const cell=add(row,'div','igaction');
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
      const data=await call({accion,...(r?{mov:r.movimiento,doc:r.documento,firma:r.huella,prev:r.decision}: {})});
      paint(data,accion==='conciliar'?'Conciliación guardada en pruebas.':accion==='reabrir'?'Documento reabierto.':'');
    }catch{
      box.replaceChildren();add(box,'p','igwarn','No se ha podido confirmar el estado. Actualiza antes de repetir la operación.');
      btn(box,'Volver a consultar',()=>run('leer'));
    }finally{busy=false}
  }
  add(box,'p','','Consultando AMJ-Pruebas…');run('leer');return box;
};
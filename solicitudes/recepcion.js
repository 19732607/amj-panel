(()=>{
'use strict';
const host=document.getElementById('sp-recepcion'),app=document.getElementById('app');
if(!host||!['https://19732607.github.io','https://panel.amjmaintenance.es'].includes(location.origin)||new URLSearchParams(location.search).get('entorno')==='ensayo'||document.documentElement.dataset.amjModo==='ensayo')return;
const front=host.dataset.vista==='portada',inbox=document.getElementById('solicitudes-web');
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
const date=d=>new Date(d).toLocaleString('es-ES',{timeZone:'Europe/Madrid',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
function token(){
 for(const store of [localStorage,sessionStorage])try{
  const s=JSON.parse(store.getItem('amj.panel.session'));
  if(s?.access_token&&s.expires_at>Date.now())return s.access_token;
 }catch{}
}
function link(text,url,newTab=false){
 const a=make('a',text);a.href=url;
 if(newTab){a.target='_blank';a.rel='noopener noreferrer'}
 return a
}
// Aislamiento del piloto. Sin URL de contratación, asignación, envío ni escritura.
function simulate(a){
 if(a.conciliada){
  const box=make('section',null,'sp-safe'),eur=n=>(n/100).toLocaleString('es-ES',{style:'currency',currency:'EUR'});
  box.append(make('strong','FINANCE · '+a.proforma),
   make('div','Stripe TEST · Total '+eur(a.total)+' · Comisión '+eur(a.comision_ct)+' · Neto '+eur(a.neto_ct)),
   make('div','Servicio simulado. Sin cobro real ni factura fiscal.'));
  return box;
 }
 if(a.asignacion){
  const x=a.asignacion,box=make('section',null,'sp-safe');
  box.append(make('strong','Piloto interno · '+a.ref),
    make('div',x.revisada_test?'Condiciones revisadas en la web de prueba.':'Pendiente de revisión web.'),
    make('div',x.garantia_test?'Stripe TEST · Garantía autorizada de 145,20 € · Sin cargo real.':'Sin garantía TEST vigente.'),
    make('div','Estado del técnico · '+x.estado),
    make('div','FINANCE por cliente → Spotahome · Expedientes de prueba','sp-detail'));
  if(!x.garantia_test&&Date.parse(a.expira)>Date.now()&&/^[a-f0-9]{64}$/.test(a.clave||''))box.append(link('Revisar contratación de prueba','https://amjmaintenance.es/spotahome.html#solicitud='+a.clave,true));
  if(x.garantia_test&&['aceptada','iniciada','terminada'].includes(x.estado)){
   const d=make('details'),slot=a.datos.fecha+' · '+(a.datos.franja==='am'?'08:00–13:00':'14:00–18:00');
   d.append(make('summary','Confirmaciones de prueba · Sin enviar'),make('p','Propietario · Visita de mantenimiento programada para '+slot),make('p','Spotahome · Solicitud '+a.ref+' programada para '+slot));
   box.append(d);
  }
  return box;
 }
 const box=make('section',null,'sp-safe'),controls=make('div',null,'sp-controls');
 const output=make('div');output.setAttribute('role','status');
 const run=make('button','Simular visita y coste');run.type='button';
 const money=ct=>(ct/100).toLocaleString('es-ES',{style:'currency',currency:'EUR'});
 function field(text,values){
  const label=make('label',text),select=make('select');
  for(const [key,name] of values)select.append(new Option(name,key));
  label.append(select);controls.append(label);select.onchange=()=>output.replaceChildren();return select;
 }
 box.append(make('strong','Piloto aislado · Sin envíos ni cobros'),
  make('div',a.asignacion?'La asignación es interna. Esta simulación no modifica la agenda, la app ni la contabilidad.':'Solo se simula en esta pantalla. No se asignará a nadie ni se reservará una cita.','sp-detail'),controls,output);
 const work=field('Tipo de trabajo',[['maintenance','Mantenimiento'],['specialized','Especializado']]);
 if(a.asignacion){work.value=a.asignacion.clase;work.disabled=true}
 const time=field('Duración del ensayo',[['60','1 hora'],['75','1 hora y 15 min']]);
 controls.append(run);
 run.onclick=async()=>{
  const auth=token();if(!auth)return reset();
  run.disabled=work.disabled=time.disabled=true;
  output.textContent='Comprobando referencias de FINANCE en modo prueba…';
  try{
   const res=await fetch('https://biwjrbcfupmbpoxnrolt.supabase.co/rest/v1/rpc/amj_admin_finance_sp',{method:'POST',headers:{apikey:'sb_publishable_ywkQpKdfMksufdqWkv-fyA_OtcxTXEm',Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify({p:{accion:'lista'}}),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
   if(!res.ok)throw Error();
   const rows=await res.json();
   if(auth!==token()||!box.isConnected)return;
   if(!Array.isArray(rows))throw Error();
   const minutes=Number(time.value);
   const item=rows.find(x=>x.coherente===true&&x.fase===5&&x.estado==='capturado'&&
    x.garantia===14520&&x.minutos===minutes&&x.base===(minutes===60?6000:7500)&&
    x.total===Math.round(x.base*1.21)&&Number.isSafeInteger(Number(x.ref)));
   if(!item)throw Error();
   const special=work.value==='specialized';
   const list=make('ol');
   list.append(make('li','Solicitud original '+a.ref+' · '+work.selectedOptions[0].text),
    make('li','Contratación simulada · Garantía de referencia '+money(item.garantia)+'. Sin aceptación ni retención efectiva.'),
    make('li',(a.asignacion?a.asignacion.tecnico:'Técnico simulado')+' · '+time.selectedOptions[0].text+' de trabajo. Sin orden en la app.'),
    make('li',special?'Trabajo especializado pendiente de presupuesto. No se aplica la tarifa de mantenimiento.':
      'Ejemplo de FINANCE · '+money(item.base)+' + '+money(item.total-item.base)+' de IVA = '+money(item.total)+' con IVA. Sin materiales.'));
   const drafts=make('details');
   const slot=new Date(a.datos.fecha+'T12:00:00Z').toLocaleDateString('es-ES')+' · '+(a.datos.franja==='am'?'08:00–13:00':'14:00–18:00');
   drafts.append(make('summary','Vista previa de los avisos simulados'),
    make('p','Propietario · [SIMULACIÓN] Visita programada para el '+slot+'.'),
    make('p','Spotahome · [SIMULACIÓN] Visita '+a.ref+' programada para el '+slot+'.'));
   output.replaceChildren(list,make('div','Referencia de FINANCE en pruebas · AMJ-'+item.ref+' · No se registra ningún movimiento.','sp-detail'));
   if(!special)output.append(drafts);
  }catch{output.textContent='No se pudo verificar el ejemplo de FINANCE. Simulación detenida.'}
  finally{run.disabled=time.disabled=false;work.disabled=!!a.asignacion}
 };
 return box;
}
function aceptacion(a,box,actions){
 const ap=a.aceptacion_amj;
 if(!ap||a.orden||a.reserva_real||!a.entrada||!/^SP-[0-9a-f]{16}$/.test(a.ref))return;
 const fases={pendiente:'en cola',reintento:'reintento pendiente',aceptado:'aceptado por el proveedor',enviado:'enviado',entregado:'entregado al buzón',fallido:'fallo de envío',retenido:'retenido',cancelado:'cancelado'};
 if(ap.aceptada_en){
   box.append(make('div','Aceptada por AMJ el '+date(ap.aceptada_en)+' · Correo al propietario '+(fases[ap.correo]||'pendiente de comprobar')+(ap.copia?' · Copia a Spotahome '+(fases[ap.copia]||'pendiente de comprobar'):''),'sp-detail'));
   if(ap.coordinada){
    const acuse=ap.respuestas?.find(m=>m.acuse===true&&m.vinculo==='hilo'&&m.tema==='Contratación'&&m.rol==='cliente'&&m.de===ap.destino);
    const fecha=ap.confirmada_en||acuse?.fecha;
    box.append(make('div',fecha?'Recepción confirmada por correo el '+date(fecha)+'. El acuse no activa la contratación.':ap.respuestas?.length?'Respuesta recibida. Pendiente de confirmar la recepción. Contratación en pausa.':'Pendiente de respuesta del destinatario. Contratación en pausa.','sp-work'));
   }
   return;
 }
 if(front)return;
 const btn=make('button','Aceptar solicitud'),out=make('div','','sp-detail');
 btn.type='button';out.setAttribute('role','status');
 if(ap.estado_envio!=='LISTO'){
  btn.disabled=true;
  out.textContent='Aceptación en pausa hasta comprobar el envío de correo por Resend.';
  box.append(out);actions.append(btn);return;
 }
 const info='El panel enviará el correo de presentación y contratación a '+ap.destino+' por Resend desde acceso@avisos.amjmaintenance.es. Las respuestas llegarán a amjfacility@gmail.com. '+(ap.coordinada?'Se solicitará confirmación de recepción. La contratación seguirá en pausa.':'Se enviará una copia a Spotahome sin el enlace privado.');
 box.append(make('div',info,'sp-detail'),out);
 btn.onclick=async()=>{
  if(btn.disabled||!confirm('¿Aceptar en nombre de AMJ la solicitud '+a.ref+'?\n\n'+info+'\n\nEsta acción no crea una orden de trabajo, confirma una cita ni realiza un cobro.'))return;
  const auth=token();if(!auth){out.textContent='Vuelve a iniciar sesión como administrador.';return}
  btn.disabled=true;out.textContent='Registrando la aceptación de AMJ…';
  try{
   const res=await fetch('https://biwjrbcfupmbpoxnrolt.supabase.co/rest/v1/rpc/amj_sp_aceptar_solicitud',{method:'POST',headers:{apikey:'sb_publishable_ywkQpKdfMksufdqWkv-fyA_OtcxTXEm',Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify({p_ref:a.ref}),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
   const result=await res.json();
   if(result?.message==='AMJ_ENVIO_EN_PAUSA'){out.textContent='El envío por Resend está en pausa. La solicitud sigue pendiente de aceptación.';previous='';return}
   if(result?.message==='AMJ_GMAIL_EN_PAUSA'){out.textContent='Gmail no está disponible. La solicitud sigue pendiente de aceptación.';previous='';return}
   if(!res.ok||result.ref!==a.ref||result.estado!=='aceptada')throw Error();
   out.textContent=result.repetida?'La aceptación ya constaba. Se conserva el envío original.':'Solicitud aceptada. El panel ha puesto el correo en la cola de envío.';
   previous='';await refresh();
  }catch{out.textContent='No se pudo confirmar la aceptación. Actualiza la bandeja para comprobar el estado antes de reintentar.';btn.disabled=false}
 };
 actions.append(btn);
}
function respuestas(a,c){
 const ap=a.aceptacion_amj;if(!ap)return;
 const lista=Array.isArray(ap.respuestas)?ap.respuestas.slice():[];
 if(ap.confirmada_en&&/^[a-f0-9]{12,32}$/.test(ap.confirmacion_gmail)&&!lista.some(m=>m.gmail===ap.confirmacion_gmail)){
  lista.unshift({gmail:ap.confirmacion_gmail,fecha:ap.confirmada_en,de:ap.destino,tema:'Contratación'});
 }
 if(!lista.length)return;
 const box=make('details');box.open=!front;box.append(make('summary','Respuestas de correo · '+lista.length+' · '+date(lista[0].fecha),'sp-work'));
 for(const m of lista){
  if(!/^[a-f0-9]{12,32}$/.test(m.gmail))continue;
  const acuse=!!ap.confirmada_en&&ap.confirmacion_gmail===m.gmail;
  const meta=[m.tema,m.de,date(m.fecha),acuse?'Recepción confirmada':m.vinculo==='referencia'?'Por referencia':'Respuesta al correo',m.acuse===true&&!acuse?'Acuse de recibo':''].filter(Boolean).join(' · ');
  const txt=make('p',m.texto||'Consulta el mensaje original para ver el contenido.');txt.style.whiteSpace='pre-wrap';txt.style.overflowWrap='anywhere';
  box.append(make('div',meta,'sp-detail'),txt,link('Ver respuesta completa en Gmail','https://mail.google.com/mail/u/?authuser=amjfacility%40gmail.com#all/'+m.gmail,true));
 }
 c.append(box);
}
// El mismo destino y la misma sesión para leer la bandeja y actuar en su ficha.
async function consulta(nombre,args,auth){
 if(!auth||auth!==token())throw Error('ACCESS_DENIED');
 const res=await fetch('https://biwjrbcfupmbpoxnrolt.supabase.co/rest/v1/rpc/'+nombre,{
  method:'POST',headers:{apikey:'sb_publishable_ywkQpKdfMksufdqWkv-fyA_OtcxTXEm',Authorization:'Bearer '+auth,'Content-Type':'application/json'},
  body:JSON.stringify(args),cache:'no-store',credentials:'omit',redirect:'error',
  referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)
 });
 const data=await res.json();
 if(auth!==token())throw Error('ACCESS_DENIED');
 if(!res.ok)throw Error(data?.message||'SERVIDOR');
 return data;
}
function card(a){
 const c=make('article'),bar=make('div',null,'sp-line'),buttons=make('div',null,'sp-actions');
 const active=Date.parse(a.expira)>Date.now();
 const real=!!a.reserva_real,realStates={awaiting_technician:'Pendiente de técnico',scheduled:'Cita confirmada',on_way:'En camino',in_progress:'En ejecución',pending_review:'Pendiente de revisión',completed:'Orden terminada',cancelled:'Orden cancelada'};
 const st=a.entrada&&!real&&a.aceptacion_amj?(a.aceptacion_amj.aceptada_en?'Aceptada por AMJ':'Pendiente de aceptación de AMJ'):real?(a.orden?(realStates[a.estado_operativo_real]||'Orden real · '+(a.estado_operativo_real||'Estado pendiente de comprobar')):'Reserva real · '+(a.estado_reserva_real||'Estado pendiente de comprobar')):a.conciliada?'Prueba conciliada':a.asignacion?'Prueba '+a.asignacion.estado:a.entrada?(a.piloto?'Nueva solicitud de prueba':'Nueva solicitud de visita'):a.devuelto?'Devolución en pruebas':a.orden?['Orden creada','Presupuesto pendiente','Presupuesto aceptado','Ejecución simulada','Proforma pendiente','Conciliada en pruebas'][a.fase||0]:!active?'Enlace caducado':a.revision?'Pendiente de autorización TEST':'Pendiente de revisión';
 c.id='aviso-'+a.ref;
 const title=make('strong',a.nombre+(a.gmail?(a.tipo_cliente==='individual'?' · Particular':''):' · Prueba interna'));
 bar.append(title,make('span',st,'sp-status'));
 c.append(bar);
 if(a.gmail&&a.canal_origen==='spotahome')c.append(make('div','Canal de origen · Spotahome','sp-detail'));
 if(/^rec[A-Za-z0-9]{14}$/.test(a.cliente_crm||''))buttons.append(link('Ficha de cliente','https://airtable.com/appUHDCEZXdktakCx/tblVTADV2Oewjgkvt/'+a.cliente_crm,true));
 if(a.asignacion)c.append(make('strong','Técnico del piloto · '+a.asignacion.tecnico+' · '+(a.asignacion.clase==='maintenance'?'Mantenimiento':'Especializado'),'sp-work'));
 if(a.errorPiloto)c.append(make('div','No se pudo consultar la asignación del piloto. Actualiza para volver a comprobarla.'));
 const dateLabel=!a.datos.fecha?'Fecha por confirmar':new Date(a.datos.fecha+'T12:00:00Z').toLocaleDateString('es-ES',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Madrid'});
 if(real)c.append(make('div',[a.direccion,a.cita_real?'Cita confirmada · '+new Date(a.cita_real).toLocaleString('es-ES',{timeZone:'Europe/Madrid'}):'Cita por confirmar'].filter(Boolean).join(' · ')));else c.append(make('div',a.direccion+' · '+a.datos.cp+' '+a.datos.ciudad+' · '+dateLabel+' · '+(a.datos.franja==='pendiente'?'Franja por confirmar':a.datos.franja==='am'?'08:00–13:00':'14:00–18:00')));
 c.append(make('div',a.trabajo,'sp-work'));
 c.append(make('div',[a.recibido?'Recibida en Gmail el '+date(a.recibido):'',a.ref,a.conciliada?'Cerrada en FINANCE':a.orden?'AMJ-'+a.orden:'Sin orden operativa',real?'Expediente real · consultar órdenes y FINANCE':a.conciliada?'':a.entrada?(a.aceptacion_amj?'':'Pendiente de gestión'):a.gmail&&!a.orden&&!a.revision?'Simulación interna':active?'Enlace válido hasta '+date(a.expira):'Enlace caducado'].filter(Boolean).join(' · '),'sp-detail'));
 aceptacion(a,c,buttons);
 if(!front&&a.canal_origen==='spotahome'&&/^SP-[0-9a-f]{16}$/.test(a.ref)){
  if(window.amjPasoSpotahome)window.amjPasoSpotahome(a,c,{make,link,date,token,consulta,refresh});
  else c.append(make('p','No se han cargado los controles de la ficha. Recarga la página.','sp-detail'));
 }
 respuestas(a,c);
 if(front)buttons.append(link('Ver solicitud',inbox.href+'#aviso-'+a.ref));
 if(/^[a-f0-9]{12,32}$/.test(a.gmail||''))buttons.append(link('Abrir correo original','https://mail.google.com/mail/u/?authuser=amjfacility%40gmail.com#all/'+a.gmail,true));
 if(!front&&!a.gmail&&active&&/^[a-f0-9]{64}$/.test(a.clave||'')){
  const url='https://amjmaintenance.es/spotahome.html#solicitud='+a.clave;
  const copy=make('button','Copiar enlace personal');copy.type='button';
  copy.onclick=async()=>{if(Date.parse(a.expira)<=Date.now())return refresh();try{await navigator.clipboard.writeText(url);copy.textContent='Enlace copiado'}catch{copy.textContent='Usa el menú de «Abrir como propietario» para copiar'}};
  buttons.append(link('Abrir como propietario',url,true),copy);
 }
 c.append(buttons);
 if(!front&&!real&&a.conciliada)c.append(simulate(a));
 else if(!front&&!real&&a.gmail&&!a.entrada&&!a.orden&&!a.revision&&!a.autorizada&&a.datos.fecha&&['am','pm'].includes(a.datos.franja))c.append(simulate(a));
 return c;
}
function isPending(a){
 if(a.reserva_real)return !a.orden&&!['cancelada','expirada'].includes(a.estado_reserva_real);
 return !a.conciliada&&a.asignacion?.estado!=='cancelada'&&a.fase!==5&&!!(a.gmail||a.orden||a.revision||Date.parse(a.expira)>Date.now());
}
let seq=0,previous='',jump=true;
function reset(){
 ++seq;host.replaceChildren();host.hidden=true;previous='';if(inbox)inbox.textContent='Solicitudes web';
}
async function refresh(){
 if(document.hidden)return;
 if(app?.hidden)return reset();
 const auth=token();if(!auth){reset();if(!front){host.textContent='Abre el panel para renovar tu sesión y vuelve a Solicitudes web.';host.hidden=false}return}
 const run=++seq;
 try{
 const data=await consulta('amj_sp_bandeja',{p:{vista:front?'portada':'solicitudes'}},auth);
 if(data.prueba!==true||!Array.isArray(data.avisos))throw Error();
 if(run!==seq||app?.hidden||auth!==token())return;
 await Promise.all(data.avisos.filter(a=>!a.reserva_real&&a.gmail&&!a.entrada&&!a.orden&&!a.revision).map(async a=>{
  try{
   const res=await fetch('https://biwjrbcfupmbpoxnrolt.supabase.co/rest/v1/rpc/amj_sp_mi_piloto',{method:'POST',headers:{apikey:'sb_publishable_ywkQpKdfMksufdqWkv-fyA_OtcxTXEm',Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify({p:{op:'leer',ref:a.ref}}),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
   if(!res.ok)throw Error();
   const x=await res.json();
   if(x.piloto===true&&x.ref===a.ref&&x.fecha===a.datos.fecha&&x.franja===a.datos.franja)a.asignacion=x;
  }catch{a.errorPiloto=true}
 }));
 if(run!==seq||app?.hidden||auth!==token())return;
 const mark=JSON.stringify(data.avisos.map(a=>[a,Date.parse(a.expira)>Date.now()]));
 if(mark===previous)return data.avisos;
 const rows=data.avisos, pending=rows.filter(isPending);
 const important=pending.filter(a=>a.gmail);
 const sorted=important.sort((a,b)=>Number(!!b.gmail)-Number(!!a.gmail));
 const reales=rows.filter(a=>a.reserva_real&&!isPending(a)), activos=reales.filter(a=>a.orden&&!['completed','cancelled'].includes(a.estado_operativo_real));
 const shown=front?[...sorted.slice(0,3),...activos]:[...sorted,...reales,...rows.filter(a=>!a.reserva_real&&a.gmail&&a.conciliada)];
 const rest=rows.filter(a=>!shown.includes(a));
 const title=make('div',null,'sp-line');
 title.append(make('strong',front?'Spotahome · Solicitudes pendientes · '+sorted.length+' · Expedientes reales activos · '+activos.length:'Spotahome · Solicitudes ('+rows.length+')','sp-title'));
 if(front&&inbox){inbox.textContent='Solicitudes web'+(sorted.length?' ('+sorted.length+')':'');title.append(link('Ver todas',inbox.href))}

 const block=document.createDocumentFragment();block.append(title,...shown.map(card));
 if(!front&&rest.length){const d=make('details');d.append(make('summary','Pruebas internas y solicitudes cerradas ('+rest.length+')'),...rest.map(card));block.append(d)}
 if(!front&&!rows.length)block.append(make('div','No hay avisos de Spotahome registrados.'));
 host.replaceChildren(block);host.hidden=front&&!sorted.length&&!activos.length;previous=mark;
 if(!front&&jump&&location.hash.startsWith('#aviso-SP-')){const t=document.getElementById(location.hash.slice(1));if(t){const d=t.closest('details');if(d)d.open=true;t.scrollIntoView({block:'center'});jump=false}}
 return rows;
 }catch{if(run!==seq)return;reset();host.hidden=false;host.textContent='No se han podido consultar los avisos de Spotahome. Actualiza el panel.'}
}
if(app)new MutationObserver(refresh).observe(app,{attributes:true,attributeFilter:['hidden']});
document.getElementById('actualizar')?.addEventListener('click',refresh);
window.addEventListener('storage',e=>{if(e.key==='amj.panel.session')refresh()});
document.addEventListener('visibilitychange',refresh);window.addEventListener('pageshow',refresh);setInterval(refresh,60000);refresh();
})();
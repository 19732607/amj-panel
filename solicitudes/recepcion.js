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
function plan(a){
 const box=make('details'),head=make('summary','Gestionar solicitud'),body=make('div',null,'sp-plan');
 box.append(head,body);
 async function request(op,fields={}){
  const auth=token();if(!auth)return reset();
  body.textContent='Consultando disponibilidad…';
  try{
   const res=await fetch('https://biwjrbcfupmbpoxnrolt.supabase.co/rest/v1/rpc/amj_sp_plan',{method:'POST',headers:{apikey:'sb_publishable_ywkQpKdfMksufdqWkv-fyA_OtcxTXEm',Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify({p:{ref:a.ref,op,...fields}}),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
   const data=await res.json();
   if(auth!==token())return reset();
   if(!res.ok)throw Error(data.message);
   render(data);
   if(op==='guardar'&&fields.ficticio){previous='';await refresh()}
  }catch(err){
   const issues={STALE_REVISION:'Otro usuario ha modificado la planificación.',FECHA:'Revisa la fecha y la franja del aviso.',TECNICO:'El técnico ya no está disponible.',GARANTIA:'La garantía no cubre toda la visita.',DATOS:'Revisa los datos ficticios del piloto.',ENLACE_CADUCADO:'La contratación ha caducado.',ORDEN_EXISTENTE:'La solicitud ya tiene orden.'};
   const retry=make('button','Volver a consultar');retry.type='button';retry.onclick=()=>request('leer');
   body.replaceChildren(make('span',issues[err.message]||'No se pudo verificar la planificación.'),retry);
  }
 }
 function render(d){
  const labels={programada:'Cita programada en pruebas. Vistas previas sin enviar.',pendiente:'Elige el tipo de trabajo y el técnico propuesto.',canal:'Propuesta guardada. Falta conectar la contratación del propietario.',condiciones:'Pendiente de aceptación de condiciones.',garantia:'Pendiente de garantía en Stripe.',caducada:'Contratación caducada.',orden:'Orden creada. Asignación pendiente de verificar.',asignada:'Asignada en pruebas. Consulta el estado en Órdenes.'};
  body.replaceChildren(make('strong',labels[d.estado]));
  if(d.estado==='programada'){
   body.append(make('strong','Propietario'),make('div',d.borradores.propietario),make('strong','Spotahome'),make('div',d.borradores.spotahome));return;
  }
  if(d.estado==='orden'&&d.ensayo_disponible){
   const go=make('button','Verificar garantía y asignar en pruebas');go.type='button';
   go.onclick=()=>request('asignar_ensayo',{revision:d.revision});body.append(go);
  }
  if(['orden','caducada','asignada'].includes(d.estado))return;
  if(!d.opciones.length){body.append(make('span',d.piloto?'No hay técnicos ficticios disponibles en este entorno.':'No hay técnicos disponibles en esta franja.'));return}
  function select(label,entries,value){
   const l=make('label',label),s=make('select');s.append(new Option('Selecciona…',''));
   for(const [key,name] of entries)s.append(new Option(name,key));
   s.value=value||'';l.append(s);body.append(l);return s;
  }
  const work=select('Tipo de trabajo',[['maintenance','Mantenimiento'],['specialized','Especializado']],d.clase);
  const tech=select(d.piloto?'Técnico ficticio':'Técnico propuesto',d.opciones.map(x=>[x.id,x.nombre]),d.tecnico);
  const check=make('input');check.type='checkbox';
  if(a.entrada&&d.piloto){
   const label=make('label',' Los datos son ficticios y autorizo preparar la contratación de prueba sin enviar correos.');
   label.prepend(check);body.append(label);
  }
  const save=make('button','Guardar propuesta');save.type='button';
  const validate=()=>{save.disabled=!work.value||!tech.value};
  work.onchange=tech.onchange=validate;validate();
  save.onclick=()=>request('guardar',{revision:d.revision,clase:work.value,tecnico:tech.value,ficticio:check.checked});
  body.append(save,make('span','La propuesta conserva la fecha y la franja solicitadas. No confirma la visita ni envía avisos.','sp-detail'));
 }
 box.ontoggle=()=>{if(box.open&&!body.childNodes.length)request('leer')};
 return box;
}
function card(a){
 const c=make('article'),bar=make('div',null,'sp-line'),buttons=make('div',null,'sp-actions');
 const active=Date.parse(a.expira)>Date.now();
 const st=a.entrada?(a.piloto?'Nueva solicitud de prueba':'Nueva solicitud de visita'):a.devuelto?'Devolución en pruebas':a.orden?['Orden creada','Presupuesto pendiente','Presupuesto aceptado','Ejecución simulada','Proforma pendiente','Conciliada en pruebas'][a.fase||0]:!active?'Enlace caducado':a.revision?'Pendiente de autorización TEST':'Pendiente de revisión';
 c.id='aviso-'+a.ref;
 const title=make('strong',a.nombre+(a.gmail?'':' · Prueba interna'));
 bar.append(title,make('span',st,'sp-status'));
 c.append(bar);
 const dateLabel=!a.datos.fecha?'Fecha por confirmar':new Date(a.datos.fecha+'T12:00:00Z').toLocaleDateString('es-ES',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Madrid'});
 c.append(make('div',a.direccion+' · '+a.datos.cp+' '+a.datos.ciudad+' · '+dateLabel+' · '+(a.datos.franja==='pendiente'?'Franja por confirmar':a.datos.franja==='am'?'08:00–13:00':'14:00–18:00')));
 c.append(make('div',a.trabajo,'sp-work'));
 c.append(make('div',[a.recibido?'Recibida en Gmail el '+date(a.recibido):'',a.ref,a.orden?'AMJ-'+a.orden:'Sin orden',a.entrada?'Pendiente de gestión':active?'Enlace válido hasta '+date(a.expira):'Enlace caducado'].filter(Boolean).join(' · '),'sp-detail'));
 if(front)buttons.append(link('Ver solicitud',inbox.href+'#aviso-'+a.ref));
 if(/^[a-f0-9]{12,32}$/.test(a.gmail||''))buttons.append(link('Abrir correo original','https://mail.google.com/mail/u/?authuser=amjfacility%40gmail.com#all/'+a.gmail,true));
 if(!front&&active&&/^[a-f0-9]{64}$/.test(a.clave||'')){
  const url='https://amjmaintenance.es/spotahome.html#solicitud='+a.clave;
  const copy=make('button','Copiar enlace personal');copy.type='button';
  copy.onclick=async()=>{if(Date.parse(a.expira)<=Date.now())return refresh();try{await navigator.clipboard.writeText(url);copy.textContent='Enlace copiado'}catch{copy.textContent='Usa el menú de «Abrir como propietario» para copiar'}};
  const test=make('details');test.append(make('summary','Herramientas de prueba'),link('Abrir como propietario',url,true),copy);buttons.append(test);
 }
 c.append(buttons);
 if(!front&&a.gmail&&!a.devuelto&&!a.fase)c.append(plan(a));
 return c;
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
 const res=await fetch('https://biwjrbcfupmbpoxnrolt.supabase.co/rest/v1/rpc/amj_sp_bandeja',{method:'POST',headers:{apikey:'sb_publishable_ywkQpKdfMksufdqWkv-fyA_OtcxTXEm',Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify({p:{vista:front?'portada':'solicitudes'}}),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
 if(!res.ok)throw Error();
 const data=await res.json();
 if(data.prueba!==true||!Array.isArray(data.avisos))throw Error();
 if(run!==seq||app?.hidden||auth!==token())return;
 const mark=JSON.stringify(data.avisos.map(a=>[a,Date.parse(a.expira)>Date.now()]));
 if(mark===previous)return;
 const rows=data.avisos, pending=rows.filter(a=>a.fase!==5&&(a.gmail||a.orden||a.revision||Date.parse(a.expira)>Date.now()));
 const important=pending.filter(a=>a.gmail);
 const sorted=important.sort((a,b)=>Number(!!b.gmail)-Number(!!a.gmail));
 const shown=front?sorted.slice(0,3):sorted;
 const rest=rows.filter(a=>!shown.includes(a));
 const title=make('div',null,'sp-line');
 title.append(make('strong',front?'Spotahome · Solicitudes pendientes · '+sorted.length:'Spotahome · Solicitudes ('+rows.length+')','sp-title'));
 if(front&&inbox){inbox.textContent='Solicitudes web'+(sorted.length?' ('+sorted.length+')':'');title.append(link('Ver todas',inbox.href))}

 const block=document.createDocumentFragment();block.append(title,...shown.map(card));
 if(!front&&rest.length){const d=make('details');d.append(make('summary','Pruebas internas y solicitudes cerradas ('+rest.length+')'),...rest.map(card));block.append(d)}
 if(!front&&!rows.length)block.append(make('div','No hay avisos de Spotahome registrados.'));
 host.replaceChildren(block);host.hidden=front&&!sorted.length;previous=mark;
 if(!front&&jump&&location.hash.startsWith('#aviso-SP-')){const t=document.getElementById(location.hash.slice(1));if(t){const d=t.closest('details');if(d)d.open=true;t.scrollIntoView({block:'center'});jump=false}}
 }catch{if(run!==seq)return;reset();host.hidden=false;host.textContent='No se han podido consultar los avisos de Spotahome. Actualiza el panel.'}
}
if(app)new MutationObserver(refresh).observe(app,{attributes:true,attributeFilter:['hidden']});
document.getElementById('actualizar')?.addEventListener('click',refresh);
window.addEventListener('storage',e=>{if(e.key==='amj.panel.session')refresh()});
document.addEventListener('visibilitychange',refresh);window.addEventListener('pageshow',refresh);setInterval(refresh,60000);refresh();
})();
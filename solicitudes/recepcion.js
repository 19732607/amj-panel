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
  buttons.append(link('Abrir como propietario',url,true),copy);
 }
 c.append(buttons);return c;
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
 else title.append(link('Preparar nuevo aviso','./spotahome.html#alta'));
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
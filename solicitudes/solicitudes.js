'use strict';
const get=id=>document.getElementById(id);
const pageSize=25;
const state={cursor:null,next:null,history:[],busy:false,updated:0};
if(new URLSearchParams(location.search).get('vista')==='beta') get('volver').href='../beta/';

function panelSession(){
  for(const storage of [sessionStorage,localStorage]){
    try{
    const raw=storage.getItem('amj.panel.session');
    if(!raw) continue;
    const session=JSON.parse(raw);
    if(typeof session.access_token!=='string'||!Number.isFinite(Number(session.expires_at))||Number(session.expires_at)<=Date.now()) continue;
    const encoded=session.access_token.split('.')[1];
    const claims=JSON.parse(atob(encoded.replace(/-/g,'+').replace(/_/g,'/')));
    const issuer=new URL(claims.iss);
    if(issuer.protocol!=='https:'||issuer.username||issuer.password||issuer.port||
       !/^[a-z0-9]{20}\.supabase\.co$/.test(issuer.hostname)||issuer.pathname!=='/auth/v1'||
       issuer.search||issuer.hash) return null;
    return {origin:issuer.origin,token:session.access_token};
    }catch(_){continue}
  }
  return null;
}
// La pantalla publicada es de producción. Se rechaza una sesión de otro proyecto antes de cualquier petición.
async function validPanelOrigin(origin){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(origin));
  const fingerprint=Array.from(new Uint8Array(bytes),value=>value.toString(16).padStart(2,'0')).join('');
  return fingerprint==='b11da1159d7cb91921c7e525c6f2972a9d7e2e092c3b2dfc693e8460dbf3eb77';
}
function clearRows(){
  get('filas').replaceChildren(); get('tabla').hidden=true; get('vacio').hidden=true;
  state.cursor=null; state.next=null; state.history=[]; state.updated=0;
}
function showWarning(message){
  get('aviso').textContent=message; get('aviso').hidden=!message;
}
function updateButtons(){
  get('actualizar').disabled=state.busy; get('anterior').disabled=state.busy||!state.history.length;
  get('siguiente').disabled=state.busy||!state.next;
}
function recordLink(item){
  let url; try{url=new URL(item.record_url)}catch(_){return null}
  const parts=url.pathname.split('/');
  if(url.origin!=='https://airtable.com'||parts.length!==4||!/^app[A-Za-z0-9]{14}$/.test(parts[1])||
     !/^tbl[A-Za-z0-9]{14}$/.test(parts[2])||!/^rec[A-Za-z0-9]{14}$/.test(item.id)||parts[3]!==item.id) return null;
  const a=document.createElement('a');
  a.href=url.origin+url.pathname; a.target='_blank'; a.rel='noopener noreferrer'; a.textContent='Abrir oportunidad';
  a.setAttribute('aria-label','Abrir oportunidad '+(item.reference||item.id)+' en Airtable');
  return a;
}
function displayRows(items){
  const rows=document.createDocumentFragment();
  for(const item of items){
    const tr=document.createElement('tr');
    for(const value of [item.reference||item.id,item.service,item.locality,item.owner||'Sin asignar',item.status||'Sin estado',recordLink(item)]){
      const td=document.createElement('td');
      if(value instanceof Node) td.append(value); else td.textContent=value||'—';
      tr.append(td);
    }
    rows.append(tr);
  }
  get('filas').replaceChildren(rows); get('tabla').hidden=!items.length; get('vacio').hidden=Boolean(items.length);
}
async function load(cursor,history){
  if(state.busy) return;
  state.busy=true; showWarning(''); updateButtons();
  try{
    const session=panelSession();
    if(!session||!await validPanelOrigin(session.origin)) throw new Error('SESSION');
    // 24/12/2026 (AMJ-ARQ-011): los contactos comerciales están en el Panel, en «Comercial». Aquí quedan las solicitudes de Spotahome, que lee recepcion.js.
    state.updated=Date.now();
    get('estado').dataset.state='success';
    get('estado').textContent='Sesión iniciada. Los contactos de la web están en el Panel, en Comercial.';
  }catch(error){
    get('estado').dataset.state='error';
    if(error.message==='SESSION'||error.message==='DENIED'){
      clearRows(); document.querySelector('nav').hidden=true;
      get('estado').textContent=error.message==='DENIED'?'Esta cuenta no tiene acceso a las solicitudes comerciales.':'Inicia sesión en el Panel con tu cuenta de administración.';
    }else{
      document.querySelector('nav').hidden=false;
      get('estado').textContent=state.updated?'Se muestran los últimos datos recibidos.':'La bandeja no ha recibido datos.';
      showWarning(error.message==='PAGE'?'El CRM ha devuelto una página incompleta o repetida.':'No se ha podido actualizar la bandeja desde el CRM.');
    }
  }finally{state.busy=false; updateButtons()}
}
get('actualizar').onclick=()=>load(state.cursor,state.history);
get('siguiente').onclick=()=>load(state.next,state.history.concat(state.cursor));
get('anterior').onclick=()=>load(state.history[state.history.length-1],state.history.slice(0,-1));
function refresh(){if(!document.hidden) load(state.cursor,state.history)}
window.addEventListener('storage',event=>{if(event.key==='amj.panel.session') refresh()});
document.addEventListener('visibilitychange',refresh);
window.addEventListener('pageshow',event=>{if(event.persisted) refresh()});
setInterval(refresh,60000);
refresh();

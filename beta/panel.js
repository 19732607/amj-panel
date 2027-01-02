/* Panel AMJ · Órdenes — versión en vivo.
   Solo lectura. Lee del servidor de producción con la cuenta de administración (RPC amj_admin_orders, la misma
   comprobación de administrador que el resto del panel de la app). No escribe nada en el servidor. */
(function(){
'use strict';
/* ---------- entorno ----------
   PRODUCCIÓN solo desde el panel publicado. Una copia abierta desde este ordenador (localhost) es SIEMPRE una copia de ensayo:
   · sin «?entorno=ensayo» se detiene (nunca usa producción desde local);
   · con el parámetro exige ensayo/config.js con el proyecto EXACTO de AMJ-Pruebas, su dirección exacta y su clave pública, que se
     comprueba contra una referencia independiente de la configuración: la huella SHA-256 escrita aquí abajo;
   · rechaza claves privilegiadas; y los servicios simulados solo valen en un navegador de pruebas automáticas, con dirección y clave fijas.
   Si algo falla, el panel se detiene ANTES de enviar credenciales o cualquier otra petición. */
const PROD={url:'https://biwjrbcfupmbpoxnrolt.supabase.co',clave:'sb_publishable_ywkQpKdfMksufdqWkv-fyA_OtcxTXEm'}, REF_PROD='biwjrbcfupmbpoxnrolt', REF_PRUEBAS='gktignfhalpwhewhkzya';
/* Huella de la clave pública de AMJ-Pruebas. La clave consta en el repositorio del servidor (supabase/pruebas/extremo_a_extremo.mjs y el entorno «staging» de la app). */
const HUELLA_CLAVE_PRUEBAS='21c924873eec27c6bc6dce1053284100f9fa58f0a70af29e6205fcf4b032e7e8';
const DOBLES={url:'http://127.0.0.1:54399',clave:'clave-publica-ficticia-0001'}; /* servicios simulados de las pruebas locales: únicos valores admitidos */
const esLocal=h=>h==='localhost'||h==='127.0.0.1', LOCAL=esLocal(location.hostname), ENSAYO=document.documentElement.dataset.amjModo==='ensayo';
const huellaTexto=async t=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)))].map(x=>x.toString(16).padStart(2,'0')).join('');
async function entornoEnsayo(){ const c=window.AMJ_ENTORNO, NO=' No se envía nada.';
  if(!c||typeof c!=='object') throw new Error('Falta la configuración del ensayo (ensayo/config.js).'+NO);
  if(c.proyecto!==REF_PRUEBAS) throw new Error('La configuración del ensayo no es la de AMJ-Pruebas ('+REF_PRUEBAS+').'+NO);
  const clave=typeof c.clave==='string'?c.clave:''; let u; try{ u=new URL(String(c.url||'')) }catch(e){ throw new Error('La dirección del servidor del ensayo no es válida.'+NO) }
  if(String(c.url).includes(REF_PROD)||clave===PROD.clave) throw new Error('La configuración del ensayo apunta a PRODUCCIÓN.'+NO);
  { let rol=''; if(clave.split('.').length===3){ try{ rol=JSON.parse(atob(clave.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role||'' }catch(e){} }
    if(/^sb_secret_/.test(clave)||/service_role|supabase_admin/.test(rol)||/service_role/.test(clave)) throw new Error('La clave de la configuración es una clave PRIVILEGIADA (de servidor). En el panel solo puede ir la clave pública.'+NO) }
  if(c.dobles_locales===true){ /* solo en las pruebas automáticas de este ordenador */
    if(navigator.webdriver!==true) throw new Error('Los servicios simulados solo se pueden usar en las pruebas automáticas, no en un navegador normal.'+NO);
    if(String(c.url)!==DOBLES.url||clave!==DOBLES.clave) throw new Error('La configuración de servicios simulados no es la de las pruebas locales.'+NO);
    return {url:DOBLES.url,clave:DOBLES.clave,dobles:true,fase:c.fase==='A'||c.fase==='B'?c.fase:null} }
  if(u.origin!=='https://'+REF_PRUEBAS+'.supabase.co'||String(c.url).replace(/\/$/,'')!==u.origin) throw new Error('La dirección del ensayo no es la de AMJ-Pruebas.'+NO);
  if(clave.length<20||/^PEGAR/.test(clave)) throw new Error('Falta la clave pública de AMJ-Pruebas en la configuración del ensayo.'+NO);
  if(await huellaTexto(clave)!==HUELLA_CLAVE_PRUEBAS) throw new Error('La clave pública de la configuración no es la de AMJ-Pruebas.'+NO);
  return {url:u.origin,clave,dobles:false,fase:c.fase==='B'?'B':'A'} } /* fase A (por defecto): el envío debe estar apagado */
let ENT=null, ENT_ERR='', SB='', KEY='';
if(!LOCAL&&!ENSAYO){ ENT=PROD; SB=PROD.url; KEY=PROD.clave }
else if(!LOCAL) ENT_ERR='El modo ensayo solo funciona abierto desde este ordenador (localhost). Aquí no se usa.';
else if(!ENSAYO) ENT_ERR='Esta copia local del panel es solo para el ensayo con AMJ-Pruebas. Ábrela con «?entorno=ensayo». Desde aquí no se usa producción. No se envía nada.';
const entornoListo=ENSAYO&&LOCAL?entornoEnsayo().then(e=>{ ENT=e; SB=e.url; KEY=e.clave }).catch(e=>{ ENT=null; ENT_ERR=e.message||'Entorno no válido' }):Promise.resolve();
const exigeEntorno=()=>{ if(!ENT) throw new Error(ENT_ERR||'Entorno todavía sin comprobar') }; /* delante de TODA petición: sin entorno válido no sale nada */
/* En ensayo, la sesión debe ser de AMJ-Pruebas: el emisor del pase de sesión lo dice. */
const sesionDeEnsayoValida=tok=>{ if(!ENSAYO||(ENT&&ENT.dobles)) return true; try{ return JSON.parse(atob(tok.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).iss==='https://'+REF_PRUEBAS+'.supabase.co/auth/v1' }catch(e){ return false } };
const TZ='Europe/Madrid', POLL=15000, PAGE=100, MAXPAGES=200, STORE='amj.panel.session'+(ENSAYO?'.ensayo':'');
const $=id=>document.getElementById(id);
let session=null, WARN='', TEST=new Set(), T=null, M=null, P=null, ING=null, RH=null, payT='', payRep='', payChannel='', sec='ordenes', kpiDays='all', kpiFrom='', kpiTo='', RV=null, CP=null, FC, FCE=false, repCl='', repDay='', repPer='dia', repSel=new Set(), repSelW=new Set(), repView=false, repAuto=false, repMsg='', O=[], prevRev={}, view='all', lastOk=0, timer=null, loading=false;

/* ---------- sesión ---------- */
function storage(){ try{ return localStorage.getItem(STORE)?localStorage:sessionStorage }catch(e){ return null } }
function saveSession(s,remember){ session=s; try{ (remember?localStorage:sessionStorage).setItem(STORE,JSON.stringify(s)); (remember?sessionStorage:localStorage).removeItem(STORE) }catch(e){} }
function loadSession(){ try{ const st=storage(); const v=st&&st.getItem(STORE); return v?JSON.parse(v):null }catch(e){ return null } }
/* «Salir» cierra también la sesión en el servidor (Antonio, 27/12/2026): antes solo se borraba de este navegador y seguía abierta. Solo esta; las de otros aparatos siguen. Si no hay conexión, se sale igual. */
async function cierraSesion(s){ if(!s||!SB) return; const h=t=>({apikey:KEY,'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})});
  try{ let t=s.access_token; if(Date.now()>s.expires_at-5000){ const r=await fetch(SB+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:h(),body:JSON.stringify({refresh_token:s.refresh_token})}); if(!r.ok) return; t=(await r.json()).access_token }
    await fetch(SB+'/auth/v1/logout?scope=local',{method:'POST',headers:h(t),keepalive:true}) }catch(e){} }
function clearSession(){ bancoIg=null; controlTecnicos=null; session=null; try{ localStorage.removeItem(STORE); sessionStorage.removeItem(STORE) }catch(e){} }
async function auth(path,body){ exigeEntorno();
  const r=await fetch(SB+'/auth/v1/'+path,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const j=await r.json().catch(()=>({})); if(!r.ok) throw Object.assign(new Error(j.error_description||j.msg||'AUTH'),{status:r.status});
  if(j.access_token&&!sesionDeEnsayoValida(j.access_token)) throw new Error('La sesión recibida no es de AMJ-Pruebas. Ensayo detenido.'); return j;
}
function remembered(){ try{ return !!localStorage.getItem(STORE) }catch(e){ return false } }
async function refresh(){
  const j=await auth('token?grant_type=refresh_token',{refresh_token:session.refresh_token});
  saveSession({access_token:j.access_token,refresh_token:j.refresh_token,expires_at:Date.now()+j.expires_in*1000,email:session.email},remembered());
}
async function rpc(name,args){ exigeEntorno();
  if(!session) throw new Error('NO_SESSION');
  if(Date.now()>session.expires_at-120000) await refresh();
  let r=await fetch(SB+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify(args)});
  if(r.status===401){ await refresh(); r=await fetch(SB+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify(args)}); }
  const txt=await r.text(); if(!r.ok){ const e=new Error(/ACCESS_DENIED/.test(txt)?'ACCESS_DENIED':'HTTP '+r.status); e.status=r.status; throw e }
  return JSON.parse(txt);
}

/* Escrituras: igual que rpc(), pero conserva el mensaje del servidor para poder explicar al usuario por qué se rechaza. */
async function rpcW(name,args){ exigeEntorno();
  if(!session) throw new Error('NO_SESSION');
  if(Date.now()>session.expires_at-120000) await refresh();
  const go=()=>fetch(SB+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify(args)});
  let r=await go(); if(r.status===401){ await refresh(); r=await go() }
  const txt=await r.text(); if(!r.ok){ let m=txt; try{ m=JSON.parse(txt).message||txt }catch(_){ } const e=new Error(m||('HTTP '+r.status)); e.status=r.status; throw e }
  return JSON.parse(txt);
}

async function authHdr(){ exigeEntorno(); if(!session) throw new Error('NO_SESSION'); if(Date.now()>session.expires_at-120000) await refresh(); return {apikey:KEY,Authorization:'Bearer '+session.access_token} }
async function rest(path){ let r=await fetch(SB+'/rest/v1/'+path,{headers:await authHdr()}); if(r.status===401){ await refresh(); r=await fetch(SB+'/rest/v1/'+path,{headers:await authHdr()}) } if(!r.ok) throw new Error('HTTP '+r.status); return r.json() }
/* fotos y materiales por orden (solo lectura, para los informes) */
const MED={}, MAT={}, THU={}; let repFetching=false;
/* Bloque 3 · histórico de estados (fecha de cancelación) desde la función amj_admin_informe_ordenes. CTX=undefined: sin pedir; null: el servidor no la tiene; objeto: por id de orden. */
let CTX, ctxP=null;
/* El hilo (servidor): por orden, lo que ya se informó en un periodo cerrado y lo que llegó tarde. Regla de Antonio (27/11/2026):
   un periodo cerrado es un periodo cerrado; lo que llega tarde lo asume AMJ y no se cobra después al cliente. */
let HILO, hiloP=null;
function repHilo(){ if(HILO!==undefined||hiloP) return; hiloP=rpc('amj_admin_hilo',{p_desde:'2026-01-01',p_hasta:todayStr()}).then(a=>{ HILO={}; ((a&&a.ordenes)||[]).forEach(x=>HILO[x.ref]=x) }).catch(()=>{ HILO=null }).finally(()=>{ hiloP=null; if(sec==='informes') renderSec();else if(sec==='ingresos') renderSec('auto') }) }
/* C1 (08/12/2026): estado de la comprobación automática de los informes en curso (lectura; se refresca cada 5 min) */
let ENS, ensP=null, ensT=0;
function repEns(){ if(ensP||(ENS!==undefined&&Date.now()-ensT<300000)) return; const antes=JSON.stringify(ENS); ensP=rpc('amj_admin_informes_ensayo',{}).then(a=>{ ENS=Array.isArray(a)?a:null }).catch(()=>{ ENS=null }).finally(()=>{ ensP=null; ensT=Date.now(); if(sec==='informes'&&JSON.stringify(ENS)!==antes) renderSec() }) }
function repEnsBox(){ if(!ENS||!ENS.length) return null; const hm=t=>new Date(t).toLocaleTimeString('es-ES',{timeZone:TZ,hour:'2-digit',minute:'2-digit'}), malos=ENS.filter(e=>!e.ok);
  const b=el('div','repmsg'+(malos.length?' reppend':'')); b.append(document.createTextNode('Comprobación automática de informes (sin enviar nada): '+ENS.map(e=>(e.ok?'✅ ':'⛔ ')+(e.cliente==='HELPHOUSING'?'HELPHOUSING':e.cliente)+' '+e.tipo+' ('+hm(e.ensayado_at)+')').join(' · ')+'.'));
  malos.forEach(e=>{ const d=el('div',null,'⛔ '+e.cliente+' · informe '+e.tipo+': '+(e.motivo||'sin detalle')); b.append(d) }); return b }
/* Estado del material (AMJ-ARQ-008): lo calcula el servidor. Con ticket, comprado e instalado; una orden cancelada no cuenta. */
const MATE={instalado:['Comprado e instalado','ok'],autorizado:['Autorizado por AMJ, sin ticket','ok'],en_revision:['Ticket por revisar','s-pending'],declarado:['Declarado, sin comprar','s-pending'],esperando:['Esperando al cliente','s-pending'],aprobado:['Aprobado, falta comprar','s-pending'],rechazado:['El cliente no lo aprueba','no'],descartado:['Ya no hace falta','no'],cancelada:['Orden cancelada: no cuenta','no'],sin_material:['Sin material','ok']};
const matEstado=m=>badge(MATE[m.estado][0],MATE[m.estado][1]);
function matFalta(){ if(CTX===undefined) repCtx(); if(CTX===undefined) return [src('Comprobando el material sin comprar…')]; if(!CTX||!Object.values(CTX).some(x=>x.material)) return [];
  const L=O.filter(o=>!o.test&&CTX[o.id]&&CTX[o.id].material&&['declarado','esperando','aprobado'].includes(CTX[o.id].material.estado)).sort((a,b)=>b.ref-a.ref);
  return [card('Material sin comprar',['Orden','Cliente','Pieza','Precio que escribió el técnico','Estado','Acción'],L.map(o=>{ const m=CTX[o.id].material, q=AP&&apFin(o), c=AP&&apCasos().find(c=>c.orden===o.id);
    const caso=c||(AP&&{...apNuevo(o),prefijo:repCli(o),cliente:clName(repCli(o)),texto:m.falta||m.declarado,importe:m.declarado_base,tipo:m.autorizar?'material':'trabajo'}), b=caso&&apBoton(caso);
    return {cells:['AMJ-'+o.ref,clName(repCli(o)),m.falta||m.declarado,eur(m.declarado_base),matEstado(m),b&&!q&&m.estado!=='aprobado'?b:'—'],onclick:()=>openDr(o)} }),'Todo el material declarado tiene ticket.'),
    src('Sin ticket no se cobra, no es coste y el informe lo dice como «falta instalar». Al llegar el ticket pasa a comprado e instalado en todas partes.')] }
function repCtx(){ if(CTX!==undefined||ctxP) return; ctxP=rpc('amj_admin_informe_ordenes',{}).then(a=>{ CTX={}; (a||[]).forEach(x=>CTX[x.id]=x) }).catch(()=>{ CTX=null }).finally(()=>{ ctxP=null; if(sec==='informes'||sec==='materiales') renderSec();else if(sec==='ingresos') renderSec('auto') }) }
/* Misma definición que el servidor (vista v_kpi_ordenes): la orden se cerró sin poder ejecutar el trabajo. */
const sinEjecTxt=o=>/^\s*VISITA REALIZADA SIN POSIBILIDAD/i.test(o.report||'')||/no eh podido|no he podido|no fue posible|no se pudo|no ha sido posible/i.test(o.report||'');
/* Fuente: v_kpi_ordenes.sin_ejecucion, que llega con el contexto del servidor; la regla de texto solo se usa mientras ese contexto no ha llegado. */
const sinEjec=o=>{ const x=CTX&&CTX[o.id]; return x&&typeof x.sin_ejecucion==='boolean'?x.sin_ejecucion:sinEjecTxt(o) };
/* Estado de una orden en una fecha de corte (día de Madrid), reconstruido con los eventos del servidor: 'cancelada', 'cerrada' o 'abierta'.
   Cuenta la última de cierre / anulación de cierre / reapertura hasta ese día; una cancelación hasta ese día manda. null = sin historial. */
/* ¿Abierta en la fecha de corte? Con historial del servidor, por eventos; sin él, por el estado de hoy (y el informe lo dice). */
function repAbiertaAl(o,dc){ const e=repEstadoAl(o,dc); if(e) return e==='abierta'; return o.st!=='cancelled'&&(o.st!=='completed'||(o.fa&&dayOf(o.fa)>dc)) }
function repEstadoAl(o,dc){ const x=CTX&&CTX[o.id]; if(!x||!Array.isArray(x.eventos)||!x.eventos.length) return null; const E=x.eventos.filter(e=>dayOf(e.t)<=dc);
  if(E.some(e=>e.a==='cancel')) return 'cancelada'; const u=E.filter(e=>e.a!=='cancel').pop(); return u&&u.a==='finish'?'cerrada':'abierta' }
/* Antes de generar un PDF se vuelven a leer fotos y materiales. Devuelve las órdenes cuyo contenido ha cambiado; lanza error si la lectura falla o queda incompleta. */
async function repRefresh(ids){ const nM={}, nT={}; ids.forEach(id=>{ nM[id]=[]; nT[id]=[] });
  for(let i=0;i<ids.length;i+=40){ const ch=ids.slice(i,i+40), inl='('+ch.join(',')+')';
    const [m,t]=await Promise.all([rest('amj_service_media?select=id,order_id,object_path,content_type,created_at,caption&state=eq.verified&content_type=like.image%2F*&order_id=in.'+inl+'&order=created_at'),
      rest('amj_order_materials?select=order_id,position,description,quantity,unit_price,subtotal,iva,total&order_id=in.'+inl+'&order=position')]);
    if(!Array.isArray(m)||!Array.isArray(t)) throw new Error('respuesta incompleta del servidor');
    m.forEach(x=>{ if(nM[x.order_id]) nM[x.order_id].push(x) }); t.forEach(x=>{ if(nT[x.order_id]) nT[x.order_id].push(x) }) }
  const fm=L=>JSON.stringify((L||[]).map(x=>x.object_path)), ft=L=>JSON.stringify((L||[]).map(x=>[x.description,Number(x.quantity),Number(x.total)]));
  const cambian=ids.filter(id=>fm(MED[id])!==fm(nM[id])||ft(MAT[id])!==ft(nT[id])); cambian.forEach(id=>{ MED[id]=nM[id]; MAT[id]=nT[id] }); return cambian }
async function repEnsure(ids){
  const miss=ids.filter(id=>!(id in MED)); if(!miss.length||repFetching) return; repFetching=true;
  try{ for(let i=0;i<miss.length;i+=40){ const ch=miss.slice(i,i+40), inl='('+ch.join(',')+')';
      const [m,t]=await Promise.all([rest('amj_service_media?select=id,order_id,object_path,content_type,created_at,caption&state=eq.verified&content_type=like.image%2F*&order_id=in.'+inl+'&order=created_at'),
        rest('amj_order_materials?select=order_id,position,description,quantity,unit_price,subtotal,iva,total&order_id=in.'+inl+'&order=position')]);
      ch.forEach(id=>{ MED[id]=[]; MAT[id]=[] }); m.forEach(x=>MED[x.order_id].push(x)); t.forEach(x=>MAT[x.order_id].push(x)) }
  }catch(e){ console.warn('informes: fotos/materiales',e); repMsg='No se han podido cargar las fotos o los materiales de algunas órdenes ('+(e.message||'error de conexión')+'). El informe está incompleto: recarga la página antes de verlo o enviarlo.' } finally{ repFetching=false }
  if(sec==='informes') renderSec();
}
function repThumb(m){ const a=el('a','rth'); a.href='#'; a.title=m.caption||''; const im=el('img'); im.alt='Foto'; a.append(im);
  const set=u=>{ im.src=u; a.onclick=e=>{ e.preventDefault(); window.open(u,'_blank') } };
  if(typeof THU[m.id]==='string') set(THU[m.id]);
  else { (THU[m.id]=THU[m.id]||(async()=>{ const h=await authHdr(); const path=m.object_path.split('/').map(encodeURIComponent).join('/');
      let r=await fetch(SB+'/storage/v1/render/image/authenticated/amj-service-media/'+path+'?width=600&resize=contain&quality=70',{headers:h});
      if(!r.ok) r=await fetch(SB+'/functions/v1/amj-service-media?file='+encodeURIComponent(m.id),{headers:h});
      if(!r.ok) throw new Error('foto '+r.status); const u=URL.createObjectURL(await r.blob()); THU[m.id]=u; return u })())
      .then(u=>{ if(typeof u==='string') set(u) }).catch(()=>{ delete THU[m.id]; a.classList.add('err') }) }
  return a }
function repPhotos(o){ const L=MED[o.id]; const w=el('div','rph'); if(L===undefined){ w.append(el('span','muted','Cargando fotos…')); return w }
  if(!L.length){ w.append(el('span','muted','Sin fotos')); return w } L.forEach(m=>w.append(repThumb(m))); return w }
/* Cupo de avisos de HELPHOUSING por periodo contractual (contrato firmado el 16/10/2026).
   Fuente: Airtable «Periodos contractuales» (base de producción), contrastada el 21/11/2026. Fuera de estos periodos no se computa cupo. */
/* Segunda revisión (22/11/2026): una sola fuente. Los periodos contractuales los da el servidor (amj_admin_informe_periodos), el inmueble de
   cada orden es el de su ficha (contexto del servidor) y las órdenes cerradas de un periodo se deciden con los eventos hasta la fecha de corte. */
let PERS, persP=null;
function repPers(){ if(PERS!==undefined||persP) return; persP=rpc('amj_admin_informe_periodos',{}).then(a=>{ PERS=Array.isArray(a)?a:null }).catch(()=>{ PERS=null }).finally(()=>{ persP=null; if(sec==='informes') renderSec() }) }
const repCodigoCli=cl=>({HELP:'HELPHOUSING'})[cl]||cl;
/* Cupo del servidor por cliente y fecha de corte (undefined = cargando, null = falló). */
const CUP={}, cupP={};
function repCup(cl,fecha){ const k=repCodigoCli(cl)+'|'+fecha, c=CUP[k];   /* se relee cada minuto: el mes en curso cambia al entrar órdenes */
  if((!c||Date.now()-c.t>60000)&&!cupP[k]) cupP[k]=rpc('amj_admin_cupo',{p_cliente:repCodigoCli(cl),p_fecha:fecha}).then(r=>{ CUP[k]={v:r&&typeof r==='object'?r:null,t:Date.now()} }).catch(()=>{ CUP[k]={v:c?c.v:null,t:Date.now()} }).finally(()=>{ delete cupP[k]; if(sec==='informes') renderSec() });
  return c?c.v:undefined }
const repPeriodos=cl=>(PERS||[]).filter(p=>p.cliente===repCodigoCli(cl)).map(p=>[p.desde,p.hasta,Number(p.cupo)]);
const repInm=o=>{ const x=CTX&&CTX[o.id]; return x&&x.inmueble!=null&&String(x.inmueble).trim()?String(x.inmueble).trim():'' };   /* '' = inmueble sin identificar en la ficha */
const repCuentaInmuebles=ordenes=>new Set(ordenes.map(repInm).filter(Boolean)).size;
const repGrupoInmueble=o=>repInm(o)||'Sin inmueble identificado';
/* Cliente de una orden EN LOS INFORMES: el de su ficha en el servidor (CTX.cliente); el prefijo de la descripción solo mientras el contexto no ha llegado. */
/* Orden «fuera de cliente» (decisión de Antonio, 27/11/2026: AMJ-423): no se asigna a ningún cliente, así no sale en sus informes. El pago al técnico no cambia. */
const repCli=o=>{ const x=CTX&&CTX[o.id]; if(x&&x.fuera_cliente) return null; return x&&x.cliente?({HELPHOUSING:'HELP'})[x.cliente]||x.cliente:o.cl };
/* ¿Cancelada en esa fecha? Con historial, por el evento de cancelación hasta ese día; sin historial, por el estado de hoy. */
const repNoCancAl=(o,d)=>{ const e=repEstadoAl(o,d); return e?e!=='cancelada':!['cancelled','canceled','rejected'].includes(o.st) };
/* Cierre vigente en la fecha de corte: {t} si la orden estaba cerrada ese día; null si no. Sin historial del servidor, el cierre de hoy. */
function repCierreAl(o,dc){ const x=CTX&&CTX[o.id]; if(!x||!Array.isArray(x.eventos)||!x.eventos.length) return o.st==='completed'&&o.fa&&dayOf(o.fa)<=dc?{t:o.fa}:null;
  if(repEstadoAl(o,dc)!=='cerrada') return null; const F=x.eventos.filter(e=>e.a==='finish'), enC=F.filter(e=>dayOf(e.t)<=dc).pop(), ult=F[F.length-1]; return {t:enC===ult&&o.fa?o.fa:enC.t,anulado:enC!==ult} }
/* Informes con el formato que AMJ envía al cliente (vista «Ver»). Diario: órdenes marcadas. Semanal: informe completo de la semana de un cliente. */
function repFmt(L,d0,d1,WK,QN,MS,CL){ const addD0=(d,n)=>{ const x=new Date(d+'T12:00:00'); x.setDate(x.getDate()+n); return x.toLocaleDateString('sv-SE') }; const PW=MS?'mes':QN?'quincena':'semana', DELA=MS?'del mes':'de la '+PW;
  /* fechas escritas con tabla propia (no con el idioma del navegador): el servidor las recompone igual, letra a letra */
  const MESL=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'], MESC=['ene','feb','mar','abr','may','jun','jul','ago','sept','oct','nov','dic'];
  const fd=(d,o)=>{ const dd=o.day==='2-digit'?d.slice(8,10):o.day?String(+d.slice(8,10)):'', mm=o.month==='long'?MESL[+d.slice(5,7)-1]:o.month==='short'?MESC[+d.slice(5,7)-1]:''; return [dd,mm,o.year?d.slice(0,4):''].filter(Boolean).join(o.month==='long'?' de ':' ') }, cap1=t=>t?t.charAt(0).toUpperCase()+t.slice(1).toLowerCase():'', dm=d=>d.slice(8,10)+'/'+d.slice(5,7);
  const cls=CL?[CL]:[...new Set(L.map(o=>repCli(o)))], one=cls.length===1, cname=cls.map(clName).join(' + '), city=[...new Set(L.map(o=>cap1(o.loc)).filter(Boolean))].join(' / ');
  const code=o=>stripCatalogCode(o.piso||o.ad||'—',o.cl), dlong=fd(d1,{day:'numeric',month:'long',year:'numeric'});
  const per=MS?fd(d1,{month:'long',year:'numeric'})+' (del '+fd(d0,{day:'numeric',month:'long'})+' al '+fd(d1,{day:'numeric',month:'long'})+')':(QN?(d0.slice(8)==='01'?'1.ª':'2.ª')+' quincena de '+fd(d1,{month:'long'})+' · ':'')+(!WK?dlong:'del '+fd(d0,d0.slice(0,7)===d1.slice(0,7)?{day:'numeric'}:{day:'numeric',month:'long'})+' al '+dlong);
  const dc=d1>todayStr()?todayStr():d1, live=WK&&dc<d1;
  const H=t=>el('h2','rf-h2',t), table=(heads,cl)=>{ const tb=el('table','rf-tb'+(cl?' '+cl:'')), hr=el('tr'); heads.forEach(h=>hr.append(el('th',null,h))); const th=el('thead'); th.append(hr); const bd=el('tbody'); tb.append(th,bd); return [tb,bd] };
  const row=(bd,cells,cl)=>{ const r=el('tr',cl||null); cells.forEach(c=>{ if(c instanceof Node) r.append(c); else r.append(el('td',null,c)) }); bd.append(r); return r };
  const td=(t,c)=>el('td',c||null,t);
  const doc=el('div','rf');
  const titulo=MS?'Informe mensual de servicio':WK?'Informe de servicio':'Informe diario de servicio', subtitulo=[cname,city,per].filter(Boolean).join(' · ');
  const r1=(cname+(city?' · '+city:'')).toUpperCase(), r2=MS?'Informe mensual · '+per:WK?'Servicio '+dm(d0)+' – '+dm(d1)+' · '+d1.slice(0,4):'Informe diario · '+fd(d1,{day:'numeric',month:'short',year:'numeric'});
  doc._modeloCabecera={r1,r2,titulo,subtitulo};
  doc.append(documentosAMJ.cabecera(titulo,[cname,city].filter(Boolean).join(' · '),per));
  const identificadas=L.filter(repInm), sinInmueble=L.length-identificadas.length;
  const contextoListo=L.every(o=>CTX&&CTX[o.id]), pisos=repCuentaInmuebles(L);
  const etiquetaInmuebles=sinInmueble?(pisos===1?'inmueble identificado':'inmuebles identificados'):(pisos===1?'inmueble atendido':'inmuebles atendidos');
  const loaded=L.every(o=>o.id in MED), mload=L.every(o=>o.id in MAT)&&repMatListo(L), nf=L.reduce((a,o)=>a+(MED[o.id]||[]).length,0);
  const sumM=(arr,f)=>arr.reduce((a,m)=>a+Number(m[f]||0),0), allM=L.flatMap(o=>repMat(o)||[]);
  const perErr=one&&PERS===null, perCarga=one&&PERS===undefined; /* null = la consulta de periodos contractuales FALLÓ; undefined = aún cargando */
  /* 10/12/2026 (Antonio): el cupo lo calcula SOLO el servidor (amj_admin_cupo → amj_cupo_visitas): 1 orden = 1 aviso, mes natural, cuenta el día
     en que se crea. El Panel no cuenta nada por su cuenta: pinta lo que dice el servidor, igual que el parte diario, el cierre y la verificación del envío. */
  const PERI=one?repPeriodos(cls[0]):[], help=PERI.length>0, vkey=o=>repInm(o)+'|'+dayOf(o.sa); /* vkey: solo para la estadística de visitas, no para el cupo */
  const pers=PERI.filter(p=>p[0]<=dc&&p[1]>=d0).map(([a,b,tot])=>{ const upto=dc<b?dc:b, from=d0>a?d0:a, q=repCup(cls[0],upto);
    const vis=q&&Array.isArray(q.visitas)?q.visitas:[]; return {a,b,tot:q&&q.cupo!=null?Number(q.cupo):tot,upto,from,carga:q===undefined,err:q===null,n:q?Number(q.consumidos||0):0,vis,inR:vis.filter(v=>v.dia>=from)} });
  const cupCarga=pers.some(P=>P.carga), cupErr=pers.some(P=>P.err);
  const PM=pers.slice().reverse().find(p=>p.inR.length)||pers[pers.length-1]||null;
  const intro=el('p','rf-intro'); intro.append(el('b',null,L.length+(L.length===1?' orden de trabajo finalizada ':' órdenes de trabajo finalizadas ')+(MS?'en '+per:WK?per.replace(/^.* · /,''):'el '+dlong)+'.'),document.createTextNode(' Se detallan las intervenciones por inmueble, el informe del técnico'+(WK?', las fotografías y los materiales.':' y las fotografías de cada trabajo.'))); doc.append(intro);
  if(live) doc.append(el('p','rf-live','Periodo en curso: datos hasta el '+dm(dc)+'. El periodo termina el '+dm(d1)+'.'));
  const box=el('div','rf-kp'); const k=(v,t)=>{ const d=el('div'); d.append(el('b',null,v),el('span',null,t)); box.append(d) };
  k(String(L.length),L.length===1?'orden finalizada':'órdenes finalizadas');
  if(PM){ k(PM.n+' / '+PM.tot,'avisos consumidos'+(pers.length>1?' (periodo '+dm(PM.a)+' – '+dm(PM.b)+')':'')); k(String(Math.max(PM.tot-PM.n,0)),'avisos disponibles al '+dm(PM.upto)) } else k(contextoListo?String(pisos):'…',etiquetaInmuebles);
  if(WK) k(mload?eur2(sumM(allM,'total')):'…','materiales, IVA incluido'); else k(loaded?String(nf):'…','fotografías'); doc.append(box);
  if(contextoListo&&sinInmueble) doc.append(el('p','rf-note',sinInmueble===1?'1 orden sin inmueble identificado.':sinInmueble+' órdenes sin inmueble identificado.'));
  if(one){ doc.append(H('Cómo trabajamos cada aviso')); const st=el('div','rf-steps');
    ['Aviso de '+cname,'Orden en la app con el código del piso','Asignación de técnico y cita','Trabajo en el inmueble','Cierre con informe y fotos',help?'Aviso computado e informe al cliente':'Informe al cliente'].forEach((t,i)=>{ const d=el('div'); d.append(el('b',null,String(i+1)),el('span',null,t)); st.append(d) }); doc.append(st) }
  if(MS){ /* KPI del mes */
    const inP=s=>s&&dayOf(s)>=d0&&dayOf(s)<=dc, mine=real().filter(o=>cls.includes(repCli(o))&&repNoCancAl(o,dc)), rec=real().filter(o=>cls.includes(repCli(o))&&inP(o.ca)&&(repEstadoAl(o,dc)?repEstadoAl(o,dc)!=='cancelada':o.st!=='cancelled')); /* recibidas: no canceladas en la fecha de corte */ /* las canceladas son gestión interna de AMJ: no entran en el informe del cliente */
    /* Abiertas en la fecha de corte. Una orden cancelada DESPUÉS del corte estaba abierta ese día: solo se sabe con el histórico del servidor. */
    const hist=!!CTX, cerrado=dc<todayStr();
    const opn=real().filter(o=>cls.includes(repCli(o))&&dayOf(o.ca)<=dc&&repAbiertaAl(o,dc));
    const hrs=(a,b)=>(new Date(b)-new Date(a))/36e5, avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null, fH=h=>h===null?'—':(h<24?h.toFixed(1).replace('.',',')+' h':(h/24).toFixed(1).replace('.',',')+' días');
    const tA=avg(L.filter(o=>o.sa).map(o=>hrs(o.ca,o.sa))), tR=avg(L.map(o=>hrs(o.ca,o.fa))), tW=avg(L.filter(o=>o.min!=null).map(o=>o.min));
    const d24=L.filter(o=>hrs(o.ca,o.fa)<24).length, d48=L.filter(o=>hrs(o.ca,o.fa)<48).length, /* «menos de»: el límite exacto no entra */ pct=(a,b)=>b?Math.round(a/b*100)+' %':'—';
    const nov=L.filter(sinEjec).length, porInmueble=new Map(), visitas=new Map();
    for(const o of identificadas){
      const id=repInm(o);
      porInmueble.set(id,(porInmueble.get(id)||0)+1);
      if(!o.sa) continue;
      const clave=vkey(o);
      if(!visitas.has(clave)) visitas.set(clave,[]);
      visitas.get(clave).push(o);
    }
    const rep2=[...porInmueble.values()].filter(n=>n>1).length;
    const gruposVisitas=[...visitas.values()], visSin=gruposVisitas.filter(v=>v.every(sinEjec)).length;
    /* Regla de Antonio (21/11/2026): las valoraciones quedan fuera de cualquier informe a clientes. */
    doc.append(H('Indicadores del mes (KPI)')); const g=el('div','rf-kp rf-kpi'); const kk=(v,t)=>{ const d=el('div'); d.append(el('b',null,String(v)),el('span',null,t)); g.append(d) };
    kk(rec.length,'órdenes recibidas'); kk(L.length,'órdenes finalizadas'); kk(opn.length,(live?'abiertas a fecha de '+dm(dc):'abiertas al cierre del mes')+(cerrado&&!hist?' (según el estado de hoy)':''));
    kk(fH(tA),'tiempo medio hasta el inicio del trabajo (desde el alta de la orden)'); kk(fH(tR),'tiempo medio hasta el cierre (desde el alta de la orden)'); kk(pct(d24,L.length),'cerradas en menos de 24 h desde el alta'); kk(pct(d48,L.length),'cerradas en menos de 48 h desde el alta');
    /* retirado (22/11): el tiempo de cronómetro no tiene fuente fiable en el servidor */ kk(contextoListo?pisos:'…',sinInmueble?'inmuebles identificados':'inmuebles atendidos'); kk(contextoListo?rep2:'…','inmuebles con más de una orden'); kk(nov,'órdenes sin posibilidad de ejecución'); kk(contextoListo?visSin:'…','visitas en las que no se pudo hacer ningún trabajo');
    kk(pct(L.filter(o=>(MED[o.id]||[]).length).length,L.length),'órdenes con fotografías'); kk(pct(L.filter(o=>o.report).length,L.length),'órdenes con informe del técnico'); kk(mload?eur2(sumM(allM,'total')):'…','materiales, IVA incluido');
    const offH=rec.filter(o=>{ const d=new Date(o.ca), h=Number(d.toLocaleString('en-GB',{timeZone:TZ,hour:'2-digit',hour12:false})), wd=d.toLocaleDateString('en-GB',{timeZone:TZ,weekday:'short'}); return h<8||h>=20||wd==='Sat'||wd==='Sun' }).length, mins=L.reduce((a,o)=>a+(o.min||0),0);
    /* retirado (22/11): «fuera de horario» mide la hora de alta, no la del aviso */ kk(contextoListo?gruposVisitas.filter(v=>v.length>1).length:'…','visitas con varias órdenes en el mismo inmueble'); /* retirados (22/11): indicadores basados en el cronómetro */
    doc.append(g,el('p','rf-note','Tiempos calculados sobre las órdenes finalizadas en el mes. Se cuentan desde el alta de la orden en la app, que no siempre coincide con la hora en que el cliente dio el aviso.'+(cerrado&&!hist?' Las órdenes abiertas se calculan con el estado de hoy: no se dispone del histórico de estados en la fecha de cierre.':'')));
    /* gráficos, como en el panel KPI */
    const days={}; days[d0]={c:0,a:0,r:0,x:0}; days[dc]=days[dc]||{c:0,a:0,r:0,x:0}; const add=(s,k)=>{ if(inP(s)) (days[dayOf(s)]=days[dayOf(s)]||{c:0,a:0,r:0,x:0})[k]++ };
    rec.forEach(o=>add(o.ca,'c')); mine.forEach(o=>add(o.sa,'a')); L.forEach(o=>add(o.fa,'r')); /* recibidas, empezadas y resueltas con el estado en la fecha de corte: «resueltas» son las mismas órdenes del detalle */
    const lc=lineChart('Flujo de órdenes del mes',days,[['c','Recibidas','#13385f'],['a','Atendidas (empezadas)','#1b8fd9'],['r','Resueltas','#16a36a']]); lc.classList.add('rf-ch'); doc.append(lc);
    { const SER=[['c','Recibidas','#13385f'],['a','Atendidas (empezadas)','#1b8fd9'],['r','Resueltas','#16a36a']], ks=[]; for(let a=d0;a<=dc;a=addD0(a,1)) ks.push(a); lc._m={t:'line',title:'Flujo de órdenes del mes',labels:ks.map(k=>fd(k,{day:'2-digit',month:'short'})),series:SER.map(([k,n,c])=>({n,c,v:ks.map(d=>(days[d]||{})[k]||0)}))} }
    const cnt=(list,key)=>{ const m={}; list.forEach(o=>{ const k=key(o)||'—'; m[k]=(m[k]||0)+1 }); return Object.entries(m).sort((a,b)=>b[1]-a[1]||(a[0]<b[0]?-1:a[0]>b[0]?1:0)) };
    const DN=[['Por tipo de trabajo',cnt(rec,o=>o.sv)],['Por estado en la fecha de corte',cnt(rec,o=>repCierreAl(o,dc)?'Finalizada':'Abierta')],['Por ciudad',cnt(rec,o=>cap1(o.loc))]]; const dg=el('div','rf-dn'); DN.forEach(([t,e])=>dg.append(donut(t,e))); dg._m={t:'donuts',items:DN.map(([title,entries])=>({title,entries}))}; doc.append(dg);
    /* evolución por semana */
    doc.append(H('Evolución por semana')); const [tw,bw]=table(['Semana','Recibidas','Finalizadas','Inmuebles','Materiales']); const addD=(d,n)=>{ const x=new Date(d+'T12:00:00'); x.setDate(x.getDate()+n); return x.toLocaleDateString('sv-SE') };
    for(let a=d0;a<=dc;){ const wd=(new Date(a+'T12:00:00').getDay()+6)%7; let b=addD(a,6-wd); if(b>dc) b=dc; const F=L.filter(o=>dayOf(o.fa)>=a&&dayOf(o.fa)<=b);
      row(bw,[dm(a)+' – '+dm(b),String(rec.filter(o=>dayOf(o.ca)>=a&&dayOf(o.ca)<=b).length),String(F.length),F.every(o=>CTX&&CTX[o.id])?String(repCuentaInmuebles(F)):'…',mload?eur2(sumM(F.flatMap(o=>repMat(o)||[]),'total')):'…']); a=addD(b,1) }
    row(bw,['Total',String(rec.length),String(L.length),contextoListo?String(pisos):'…',mload?eur2(sumM(allM,'total')):'…'],'tot'); doc.append(tw);
  }
  if(WK&&L.length){ /* órdenes por inmueble y tipo de trabajo */
    doc.append(H('Órdenes por inmueble · '+per)); const cnt=Object.create(null); L.forEach(o=>{ const c=repGrupoInmueble(o); cnt[c]=(cnt[c]||0)+1 }); const mx=Math.max(...Object.values(cnt)); const bars=el('div','rf-bars');
    Object.keys(cnt).sort().forEach(c=>{ const r=el('div'), bar=el('i'), f=el('u'); f.style.width=Math.round(cnt[c]/mx*100)+'%'; bar.append(f); r.append(el('span',null,c),bar,el('em',null,String(cnt[c]))); bars.append(r) }); doc.append(bars);
    doc.append(H('Tipo de trabajo')); const [t1,b1]=table(['Tipo de trabajo','Registros','Órdenes']); const sv={}; L.forEach(o=>{ const s=o.sv||'Sin clasificar'; (sv[s]=sv[s]||[]).push('AMJ-'+o.ref) });
    Object.keys(sv).sort((x,y)=>sv[y].length-sv[x].length||(x<y?-1:x>y?1:0)).forEach(s=>row(b1,[s,String(sv[s].length),sv[s].join(', ')])); doc.append(t1) }
  if(WK&&help){ /* cupo: un bloque por periodo contractual que toque el informe */
    if(!pers.length) doc.append(el('p','rf-note','Periodo sin cupo contractual: no se computan avisos.'));
    pers.forEach(P=>{ const disp=Math.max(P.tot-P.n,0), fin=!live||P.upto<dc;
      doc.append(H('Avisos y saldo del cupo · '+dm(P.a)+' – '+dm(P.b)));
      if(P.carga||P.err){ doc.append(el('p','rf-note',P.err?'No se ha podido leer el cupo en el servidor.':'Comprobando el cupo en el servidor…')); return }
      doc.append(el('p','rf-intro',(fin?'Al cierre del ':'A fecha de ')+dm(P.upto)+': '+P.n+' avisos consumidos de '+P.tot+' y '+disp+' disponibles. Cupo: cada orden de trabajo es 1 aviso, del 1 al último día de cada mes.'));
      const [t2,b2]=table(['Fecha','Órdenes','Avisos consumidos']); const byD={}; P.inR.forEach(v=>{ (byD[v.dia]=byD[v.dia]||[]).push(...v.refs) });
      Object.keys(byD).sort().forEach(d=>row(b2,[dm(d),byD[d].sort((x,y)=>x-y).map(r=>'AMJ-'+r).join(', '),String(byD[d].length)]));
      const antes=P.vis.filter(v=>v.dia<P.from).reduce((t,v)=>t+v.refs.length,0);
      if(P.from>P.a) row(b2,['Hasta '+dm(new Date(new Date(P.from+'T12:00:00')-864e5).toLocaleDateString('sv-SE')),'Saldo anterior del mes',String(antes)]);
      row(b2,['Total','Cupo del mes: '+P.tot+'. Saldo disponible al '+dm(P.upto)+': '+disp,String(P.n)],'tot'); doc.append(t2) }) }
  doc.append(H(WK?'Detalle de las incidencias':'Detalle de las intervenciones'));
  const [tb,bd]=table((WK?['Fecha']:[]).concat(['Orden / inmueble',INF_SRV?'Trabajo realizado':'Incidencia y actuación','Estado']),'det');
  L.forEach(o=>{ const c=el('td'); const nov=sinEjec(o);
    /* 13/12/2026 (beta): lo mismo que el PDF del cliente: el texto que redacta el servidor y lo pendiente; nunca el texto de la orden */
    if(INF_SRV){ const x=CTX&&CTX[o.id]; c.append(document.createTextNode(x&&x.texto_cliente?x.texto_cliente:'Texto para el cliente en redacción por el servidor…')); if(x&&x.pendiente_cliente){ c.append(el('br'),el('b',null,'Pendiente: '),document.createTextNode(x.pendiente_cliente)) } }
    else c.append(el('b',null,(o.work||'(sin descripción)').replace(/\.?$/,'. ')),document.createTextNode(o.report||'El técnico no escribió informe.')); c.style.whiteSpace='pre-wrap';
    row(bd,(WK?[td(dm(dayOf(o.fa)),'nwr')]:[]).concat([td('AMJ-'+o.ref+' · '+code(o)+(one?'':' · '+clName(repCli(o))),'nwr'),c,td(nov?'Sin posibilidad de ejecución':'Finalizada')])) });
  if(!L.length){ const e=td('No hay órdenes finalizadas en el periodo.'); e.colSpan=WK?4:3; row(bd,[e]) }
  doc.append(tb);
  if(L.length) doc.append(H('Fotos de las intervenciones'));
  L.forEach(o=>{ const g=el('div','rf-og'); g.append(el('div','rf-oh',(WK?dm(dayOf(o.fa))+' · ':'')+'AMJ-'+o.ref+' · '+(INF_SRV?(o.sv||'Mantenimiento'):(o.work||'').replace(/\.$/,''))+' · '+code(o))); const w=repPhotos(o); w.className='rf-ph'; g.append(w); g._m={id:o.id}; doc.append(g) });
  if(WK){ /* materiales */
    if((QN||MS)&&mload){ const withM=L.filter(o=>repMat(o).length), tot=sumM(allM,'total'), oT=o=>sumM(repMat(o),'total');
      doc.append(H('Informe de materiales')); const p=el('p','rf-intro'); p.append(el('b',null,eur2(tot)+' en materiales en '+withM.length+' de las '+L.length+' órdenes finalizadas.'),document.createTextNode(' La base es la del ticket de compra o, si no lo hay, la del importe autorizado por AMJ, y el IVA es el 21 % que la ley obliga a repercutir.')); doc.append(p);
      const bx=el('div','rf-kp'); const kk=(v,t)=>{ const d=el('div'); d.append(el('b',null,v),el('span',null,t)); bx.append(d) };
      { /* la etiqueta sale de la FUENTE registrada en el servidor: ticket aprobado o importe autorizado por AMJ */
        const tD=allM.filter(m=>m.fuente==='ticket'), au=allM.filter(m=>m.fuente!=='ticket');
        const partes=[tD.length?'con ticket: base '+eur2(sumM(tD,'subtotal'))+' · IVA '+eur2(sumM(tD,'iva')):'',au.length?'autorizado por AMJ sin ticket: base '+eur2(sumM(au,'subtotal'))+' · IVA '+eur2(sumM(au,'iva')):''].filter(Boolean);
        kk(eur2(tot),'total materiales, IVA incluido'+(partes.length?' ('+partes.join('; ')+')':'')) } kk(withM.length+' / '+L.length,'órdenes con materiales'+(L.length?' ('+Math.round(withM.length/L.length*100)+' %)':''));
      kk(withM.length?eur2(tot/withM.length):'—','gasto medio por orden con materiales'); kk(L.length?eur2(tot/L.length):'—','gasto medio por orden finalizada'); doc.append(bx);
      const spend=(title,keyf)=>{ const g=Object.create(null); withM.forEach(o=>{ const k=keyf(o); (g[k]=g[k]||{n:0,t:0}); g[k].n++; g[k].t+=oT(o) }); const ks=Object.keys(g).sort((x,y)=>g[y].t-g[x].t||(x<y?-1:x>y?1:0)); if(!ks.length) return; const mx=g[ks[0]].t||1;
        doc.append(H(title)); const w=el('div','rf-sp'); ks.forEach(k=>{ const r=el('div'), bar=el('i'), f=el('u'); f.style.width=Math.round(g[k].t/mx*100)+'%'; bar.append(f); r.append(el('span',null,k),el('small',null,g[k].n+(g[k].n===1?' orden':' órdenes')),bar,el('b',null,eur2(g[k].t)),el('em',null,(tot?Math.round(g[k].t/tot*100):0)+' %')); w.append(r) }); doc.append(w) };
      spend('Gasto por tipo de trabajo',o=>o.sv||'Sin clasificar'); spend('Gasto por inmueble',repGrupoInmueble);
      if(withM.length){ doc.append(H('Por técnico')); const [t5,b5]=table(['Técnico','Órdenes con material','Total']); const g={}; withM.forEach(o=>{ const k=(o.tc||'—').trim().split(/\s+/)[0]; /* ante el cliente, solo el nombre de pila */ (g[k]=g[k]||{n:0,t:0}); g[k].n++; g[k].t+=oT(o) });
        Object.keys(g).sort((x,y)=>g[y].t-g[x].t||(x<y?-1:x>y?1:0)).forEach(k=>row(b5,[k,String(g[k].n),eur2(g[k].t)])); row(b5,['Total',String(withM.length),eur2(tot)],'tot'); doc.append(t5) } }
    doc.append(H('Relación detallada de materiales'),el('p','rf-intro','Materiales de cada orden. La base es la del ticket de compra o, si no lo hay, la del importe autorizado por AMJ, y sobre ella se repercute el 21 % de IVA.'));
    const [t3,b3]=table(['Fecha','Orden / inmueble','Trabajo y material','Base','IVA','Total'],'mat'); const withM=L.filter(o=>repMat(o).length);
    if(!mload){ const e=td('Cargando materiales…'); e.colSpan=6; row(b3,[e]) } else if(!withM.length){ const e=td((MS?'Este mes':'Esta '+PW)+' no se han declarado materiales.'); e.colSpan=6; row(b3,[e]) }
    withM.forEach(o=>{ const M=repMat(o); M.forEach((m,i)=>{ const c=el('td'); if(!i) c.append(el('b',null,INF_SRV?(o.sv||'Mantenimiento'):(o.work||'').replace(/\.$/,'')),el('br')); c.append(document.createTextNode((m.description||'—')+(m.fuente==='ticket'?' (ticket)':' (autorizado por AMJ, sin ticket)')));
        row(b3,[td(i?'':dm(dayOf(o.fa)),'nwr'),td(i?'':'AMJ-'+o.ref+' · '+code(o),'nwr'),c,td(m.subtotal==null?'—':eur2(m.subtotal),'r'),td(m.iva==null?'—':eur2(m.iva),'r'),td(eur2(m.total),'r')]) });
      if(M.length>1) row(b3,['','','Subtotal AMJ-'+o.ref,td(eur2(sumM(M,'subtotal')),'r'),td(eur2(sumM(M,'iva')),'r'),td(eur2(sumM(M,'total')),'r')],'sub') });
    if(mload&&withM.length){ row(b3,['','','Total '+DELA,td(eur2(sumM(allM,'subtotal')),'r'),td(eur2(sumM(allM,'iva')),'r'),td(eur2(sumM(allM,'total')),'r')],'tot') }
    doc.append(t3);
    if(MS){ /* Trabajos fuera de tarifa plana: de Ingresos (FINANCE, con o sin orden) y de las órdenes con presupuesto aceptado; sin contar dos veces la misma orden */
      const cod=repCodigoCli(CL)||CL, r2=v=>Math.round(v*100)/100, ex=((ING&&ING.extras)||[]).filter(x=>!x.anulado_en&&x.cliente===cod&&x.fecha>=d0&&x.fecha<=d1),
        cob=id=>((ING&&ING.cobros)||[]).filter(c=>!c.anulado_en&&c.extra_id===id).reduce((s,c)=>s+Number(c.importe||0),0), refsIng=new Set(ex.map(x=>Number(x.orden_ref)).filter(Boolean)), R=[];
      ex.forEach(x=>{ const b=Number(x.importe), t=ingExtraTotal(x), iva=r2(t-b), c=cob(x.id), ac=finAcreditacion(x.id);
        R.push({f:x.fecha,tr:x.concepto+(x.orden_ref?' · AMJ-'+x.orden_ref:''),b,iva,t,s:!x.numero_factura?'Se factura aparte':'Factura '+(ac?.documento||x.numero_factura)+(c>=t-0.005?(ac&&ac.ct===Math.round(c*100)?' · abono acreditado':' · cobro registrado'):c>0?' · registro parcial':' · pendiente de cobro')}) });
      L.forEach(o=>{ const x=CTX&&CTX[o.id]; if(!x||x.presupuesto_estado!=='aceptado'||x.presupuesto_importe==null||refsIng.has(o.ref)) return; const b=Number(x.presupuesto_importe), iva=r2(b*0.21);
        R.push({f:dayOf(o.fa),tr:'AMJ-'+o.ref+' · '+(x.urgente?'Urgencia · ':x.fuera_horario?'Fuera de horario · ':'')+(INF_SRV?(o.sv||'Mantenimiento'):(o.work||'').replace(/\.$/,''))+' · '+code(o),b,iva,t:r2(b+iva),s:'Pendiente de facturar'}) });
      R.sort((a,b)=>a.f<b.f?-1:a.f>b.f?1:0); const sb=r2(R.reduce((s,r)=>s+r.b,0)), si=r2(R.reduce((s,r)=>s+r.iva,0)), st=r2(R.reduce((s,r)=>s+r.t,0));
      doc.append(H('Trabajos fuera de tarifa plana')); const p6=el('p','rf-intro');
      p6.append(el('b',null,R.length?R.length+(R.length===1?' trabajo':' trabajos')+' por presupuesto o urgencia: '+eur2(sb)+' + IVA ('+eur2(st)+').':'Este mes no hay trabajos fuera de tarifa plana.'),
        document.createTextNode(R.length?' Son reparaciones especializadas, instalaciones y urgencias que, según la cláusula 13 del contrato, se presupuestan y aprueban aparte de la tarifa plana. Se indica el estado de facturación y cobro.':'')); doc.append(p6);
      if(R.length){ const [t6,b6]=table(['Fecha','Trabajo','Base','IVA','Total','Situación']); R.forEach(r=>row(b6,[td(dm(r.f),'nwr'),r.tr,td(eur2(r.b),'r'),td(eur2(r.iva),'r'),td(eur2(r.t),'r'),r.s]));
        row(b6,['','Total '+DELA,td(eur2(sb),'r'),td(eur2(si),'r'),td(eur2(st),'r'),''],'tot'); doc.append(t6) } }
    const open=real().filter(o=>cls.includes(repCli(o))&&dayOf(o.ca)<=dc&&repAbiertaAl(o,dc)); /* mismo criterio que el KPI «abiertas» */
    if(open.length){ doc.append(H(live?'Órdenes abiertas a fecha de '+dm(dc):'Órdenes abiertas al cierre '+DELA)); const [t4,b4]=table(['Orden / inmueble','Trabajo','Estado']); open.sort((x,y)=>x.ref-y.ref).forEach(o=>{ /* estado: en un informe en curso, el de hoy; en uno cerrado, «abierta en esa fecha» y, si se terminó después, cuándo (primer cierre posterior al corte) */
      const x=CTX&&CTX[o.id], ev=x&&Array.isArray(x.eventos)&&x.eventos.length?x.eventos:null, des=ev?(ev.filter(e=>e.a==='finish'&&dayOf(e.t)>dc)[0]||{}).t:(o.st==='completed'?o.fa:null);
      row(b4,[td('AMJ-'+o.ref+' · '+code(o),'nwr'),INF_SRV?(o.sv||'—'):o.work,des?'Terminada después, el '+dm(dayOf(des)):live?(o.st==='rejected'?'Pendiente de asignar':(STATUS[o.st]||[o.st])[0]):'Abierta en esa fecha']) }); doc.append(t4) } }
  const ft=el('div','rf-ft'); ft.append(el('span',null,'amjmaintenance.es · Informe para '+cname),el('span',null,'ASSET MAINTENANCE · JUST IN TIME')); doc.append(ft);
  if(!perErr&&!perCarga&&(cupErr||cupCarga)){ const w=el('div','rf-aviso',cupErr?'No se ha podido leer el cupo en el servidor. El informe NO se puede enviar así: recarga el panel y, si se repite, avisa.':'Comprobando el cupo en el servidor…'); doc.insertBefore(w,doc.firstChild) }
  if(perErr||perCarga){ const w=el('div','rf-aviso',perErr?'No se han podido leer los periodos contractuales en el servidor, así que no se sabe si este cliente tiene cupo. El informe NO se puede enviar así: recarga el panel y, si se repite, avisa.':'Comprobando los periodos contractuales en el servidor…'); doc.insertBefore(w,doc.firstChild) }
  doc._rep={cargando:perCarga||cupCarga,   /* 13/12: datos que aún llegan del servidor (la vista previa espera a que terminen) */
    bloqueo:perErr?'No se han podido leer los periodos contractuales en el servidor: no se sabe si el cliente tiene cupo. No se puede enviar el informe. Recarga el panel.':perCarga?'Todavía se están comprobando los periodos contractuales. Espera unos segundos y vuelve a pulsar «Enviar por email».':cupErr?'No se ha podido leer el cupo en el servidor. No se puede enviar el informe. Recarga el panel.':cupCarga?'Todavía se está comprobando el cupo en el servidor. Espera unos segundos y vuelve a pulsar «Enviar por email».':'',cl:cls.join('+'),cname,one,tipo:MS?'mensual':QN?'quincenal':WK?'semanal':'diario',d0,d1,per:MS?per:WK?per.replace(/^.* · /,''):dlong,ids:L.map(o=>o.id),refs:L.map(o=>o.ref),mat:WK,dc};
  return doc }
/* ---------- envío de informes por email (función amj-informes-enviar: PDF adjunto) ---------- */
const REP_COPIA='amjfacility@gmail.com';
/* Compatibilidad explícita con amj-informes-enviar v31 (Resend) y v32 (Gmail).
   No habilitar envío si el estado es inválido, simulado o el proveedor Gmail no está listo. */
function repEstadoEnvio(j){
  if(j?.ok!==true||j.envio_real!==true||j.solo_ficticios!==false)return {ok:false,proveedor:'',mensaje:'Envío en pausa. El servidor no ha confirmado el envío real de informes.'};
  if(!Object.prototype.hasOwnProperty.call(j,'gmail'))return {ok:true,proveedor:'resend',mensaje:'Envío por Resend · informes@avisos.amjmaintenance.es (copia opcional a Gmail de AMJ).'};
  if(j.gmail?.diagnostico==='LISTO')return {ok:true,proveedor:'gmail',mensaje:'Gmail de AMJ disponible · amjfacility@gmail.com con su firma corporativa.'};
  return {ok:false,proveedor:'',mensaje:j.gmail?.diagnostico==='PERMISO_ENVIO_PENDIENTE'?'Envío en pausa. Google aún no ha autorizado el envío desde amjfacility@gmail.com.':'Envío en pausa. No se ha podido validar la cuenta y la firma de Gmail de AMJ.'};
}

function repModel(d){
  const tx=e=>(e?e.textContent:'').replace(/(\d) ★/g,'$1 / 5').replace(/(★+)(☆*)/g,(m,a,b)=>a.length+' / '+(a.length+b.length)).trim(), B=[], out={r1:d._modeloCabecera.r1,r2:d._modeloCabecera.r2,foot:tx(d.querySelector('.rf-ft span')),blocks:B};
  B.push({t:'h1',x:d._modeloCabecera.titulo},{t:'sub',x:d._modeloCabecera.subtitulo});
  for(const e of d.children){ const c=e.classList;
    if(c.contains('rf-h1')) B.push({t:'h1',x:tx(e)}); else if(c.contains('rf-sub')) B.push({t:'sub',x:tx(e)}); else if(c.contains('rf-h2')) B.push({t:'h2',x:tx(e)});
    else if(c.contains('rf-live')) B.push({t:'live',x:tx(e)}); else if(c.contains('rf-note')) B.push({t:'note',x:tx(e)});
    else if(c.contains('rf-intro')){ const b=e.querySelector('b'); B.push({t:'p',b:b?tx(b):'',x:[...e.childNodes].filter(n=>n!==b).map(n=>n.textContent).join('').trim()}) }
    else if(c.contains('rf-kp')) B.push({t:'tiles',cols:c.contains('rf-kpi')?4:0,items:[...e.children].map(k=>[tx(k.querySelector('b')),tx(k.querySelector('span'))])});
    else if(c.contains('rf-steps')) B.push({t:'steps',items:[...e.children].map(k=>tx(k.querySelector('span')))});
    else if(c.contains('rf-bars')) B.push({t:'bars',items:[...e.children].map(k=>[tx(k.querySelector('span')),Number(tx(k.querySelector('em')))||0])});
    else if(c.contains('rf-sp')) B.push({t:'spend',items:[...e.children].map(k=>({k:tx(k.querySelector('span')),s:tx(k.querySelector('small')),a:tx(k.querySelector('b')),p:tx(k.querySelector('em')),f:(parseFloat(k.querySelector('u').style.width)||0)/100}))});
    else if(e.tagName==='TABLE'){ const ths=[...e.querySelectorAll('thead th')]; let w=ths.map(h=>h.getBoundingClientRect().width); if(!w.every(x=>x>0)) w=ths.map(()=>1);
      const right=ths.map((h,i)=>c.contains('mat')&&i>=3);
      B.push({t:'table',head:ths.map(tx),w,right,rows:[...e.querySelectorAll('tbody tr')].map(r=>{ const tds=[...r.children]; if(tds.length===1&&tds[0].colSpan>1) return {span:true,c:[tx(tds[0])]};
        return {k:r.className||'',c:tds.map(td=>{ const b=td.querySelector('b'); if(!b) return tx(td); const rest=[...td.childNodes].filter(n=>n!==b).map(n=>n.nodeName==='BR'?'\n':n.textContent).join(''); return {b:tx(b),x:rest.replace(/(\d) ★/g,'$1 / 5')} })} })}) }
    else if(c.contains('rf-og')) B.push({t:'photos',title:tx(e.querySelector('.rf-oh')),paths:(MED[e._m.id]||[]).map(m=>m.object_path)});
    else if(e._m&&(e._m.t==='line'||e._m.t==='donuts')) B.push(e._m);
  }
  return out }
function repLogo(){ const im=document.querySelector('.brand img'); if(!im||!im.naturalWidth) return ''; try{ const s=Math.min(1,640/im.naturalWidth), cv=document.createElement('canvas'); cv.width=Math.round(im.naturalWidth*s); cv.height=Math.round(im.naturalHeight*s); const x=cv.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,cv.width,cv.height); x.drawImage(im,0,0,cv.width,cv.height); return cv.toDataURL('image/jpeg',.92) }catch(e){ return '' } }
/* Visor propio (PDF.js): no depende del visor del navegador ni de extensiones como Adobe Acrobat */
let pdfjsP=null;
const repVend=f=>new URL((document.documentElement.dataset.amjVendor||'vendor/')+f,document.baseURI).href;
function repPdfJs(){ return pdfjsP||(pdfjsP=import(repVend('pdf.min.mjs')).then(L=>{ L.GlobalWorkerOptions.workerSrc=repVend('pdf.worker.min.mjs'); return L }).catch(()=>{ pdfjsP=null; throw new Error('no se pudo cargar el visor') })) }
async function repPdfView(bytes,host){ host.textContent='Abriendo el PDF…'; const datos=bytes.slice(0), h=await repSha(datos); /* huella de los bytes EXACTOS que se entregan al visor */
  const L=await repPdfJs(), pdf=await L.getDocument({data:datos,standardFontDataUrl:repVend('standard_fonts/'),isEvalSupported:false}).promise; host.textContent=''; host.dataset.sha256=h;
  const wCss=Math.min(host.clientWidth-24,900), dpr=Math.min(window.devicePixelRatio||1,2);
  for(let n=1;n<=pdf.numPages;n++){ const pg=await pdf.getPage(n), v0=pg.getViewport({scale:1}), vp=pg.getViewport({scale:wCss/v0.width*dpr}), cv=document.createElement('canvas'); cv.width=Math.round(vp.width); cv.height=Math.round(vp.height); cv.style.width=wCss+'px'; cv.className='rpmp'; host.append(cv); await pg.render({canvas:cv,canvasContext:cv.getContext('2d'),viewport:vp}).promise } }
async function repCall(body){ const r=await fetch(SB+'/functions/v1/amj-informes-enviar',{method:'POST',headers:{...(await authHdr()),'Content-Type':'application/json'},body:JSON.stringify(body)}); let j={}; try{ j=await r.json() }catch(e){} if(!r.ok||!j.ok){ const er=new Error(j.error||('HTTP '+r.status)); er.codigo=j.codigo||''; er.http=r.status; er.j=j; throw er } return j }
const repSha=async u=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',u))].map(x=>x.toString(16).padStart(2,'0')).join('');
let repLibera=[]; /* archivos (direcciones blob) de la ventana de envío, para liberarlos al cerrarla */
function repSendClose(){ const o=$('rpm'); if(o) o.remove(); repLibera.forEach(u=>{ try{ URL.revokeObjectURL(u) }catch(e){} }); repLibera=[] }
/* Envíos sin confirmar (segunda revisión, punto 4): el servidor guarda el envío y su PDF sellado; al recargar o reabrir el panel se pueden ver y retomar. */
let PEND, pendP;
function repPend(force){ if(force){ pendP=null } if(pendP) return pendP; return pendP=repCall({accion:'pendientes'}).then(j=>{ const a=j.envios||[], antes=(PEND||[]).length; PEND=a; if(a.length!==antes&&sec==='informes'&&!$('rpm')) renderSec() }).catch(()=>{ PEND=PEND||[] }) }
function repPendOpen(){ repSendClose(); const fdl=d=>d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4);
  const ov=el('div','rpm'); ov.id='rpm'; const box=el('div','rpmb'); ov.append(box); const hd=el('div','rpmh'); const x=el('button','out','✕ Cerrar'); x.onclick=()=>{ repSendClose(); if(sec==='informes') renderSec() }; hd.append(el('h3',null,'Envíos sin confirmar'),x); box.append(hd);
  box.append(el('div','rpmw','Estos envíos se pidieron y no llegó la confirmación del servicio de correo. Se guardó el PDF exacto de cada uno. «Reintentar el mismo envío» usa ese mismo PDF y la misma referencia: si el correo ya había salido, no se duplica.'));
  (PEND||[]).forEach(e=>{ const card=el('div','rpmc'); card.dataset.clave=e.clave; card.append(el('h4',null,'Informe '+e.tipo+' · '+clName(e.cliente)+' · '+(e.desde===e.hasta?fdl(e.desde):fdl(e.desde)+' – '+fdl(e.hasta))));
    const dato=(a,b)=>{ const d=el('div','rpmh2'); d.append(el('b',null,a+': '),document.createTextNode(b)); card.append(d) };
    dato('Para',e.para.join(', ')+(e.copia?' · copia a '+e.copia:'')); dato('Asunto',e.asunto); dato('Pedido el',new Date(e.creado).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'}));
    dato('Estado',e.caducado?'caducado (más de 23 horas)':e.estado==='pendiente'?'en curso en el servicio de correo':'sin respuesta: no se sabe si salió'); dato('Archivo',e.archivo+' · '+(e.bytes/1048576).toFixed(1).replace('.',',')+' MB · huella '+e.sha256.slice(0,12)+'…');
    const st=el('div','rpms'), say=(t,k)=>{ st.textContent=t; st.className='rpms'+(k?' '+k:'') };
    if(e.caducado){ say('Han pasado más de 23 horas: el PDF guardado se ha eliminado y ya no se puede garantizar que un reintento no se duplique. Comprueba en la copia de AMJ si llegó; para enviarlo de nuevo, genera el informe y cambia el asunto.','err'); card.append(st); box.append(card); return }
    const bar=el('div','rpma'), bv=el('button','out','📄 Ver el PDF guardado'), bs=el('button','go','↻ Reintentar el mismo envío'), fot=el('div','rpmf'), busy=b=>{ bv.disabled=bs.disabled=b }; bar.append(bv,bs); card.append(bar,fot,st);
    bv.onclick=async()=>{ busy(true); say('Recuperando el PDF guardado…');
      try{ const j=await repCall({accion:'recuperar',clave:e.clave}); const bin=atob(j.pdf_b64), u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i);
        if(await repSha(u)!==e.sha256||u.length!==e.bytes) throw new Error('el archivo recuperado no coincide con el registrado');
        const url=URL.createObjectURL(new Blob([u],{type:'application/pdf'})); repLibera.push(url); fot.textContent=''; const dl=el('a','rpmlk','Descargar este PDF'); dl.href=url; dl.download=e.archivo; fot.append(dl);
        say('Este es el PDF que se adjuntó en el intento (huella '+e.sha256.slice(0,12)+'…).','ok'); const old=card.querySelector('.rpmv'); if(old) old.remove(); const host=el('div','rpmv'); card.append(host); box.classList.add('wide');
        try{ await repPdfView(u,host) }catch(e2){ host.textContent='No se pudo mostrar aquí el PDF ('+e2.message+'). Usa «Descargar este PDF».' } }
      catch(er){ say('No se pudo recuperar el PDF: '+er.message,'err') } finally{ busy(false) } };
    bs.onclick=async()=>{ if(bs.dataset.ok!=='1'){ bs.dataset.ok='1'; bs.textContent='↻ Confirmar: reintentar el envío a '+e.para.join(', '); say('Pulsa otra vez para confirmar. Se usará el mismo PDF y la misma referencia de envío.'); return }
      busy(true); say('Reintentando…');
      try{ const j=await repCall({accion:'reintentar',clave:e.clave}); say((j.ya_enviado?'Ya constaba como enviado: no se ha repetido. ':'Enviado a '+j.para.join(', ')+'. ')+'Adjunto '+j.archivo+' (huella '+j.sha256.slice(0,12)+'…).','ok'); bs.textContent='✓ Enviado'; bv.disabled=false; repPend(true) }
      catch(er){ busy(false); bs.dataset.ok=''; bs.textContent='↻ Reintentar el mismo envío'; say((er.codigo==='ENVIO_DESHABILITADO'?'Versión de pruebas: el envío real está apagado. El envío guardado y su PDF son correctos. ':'')+er.message,'err'); if(['ENVIO_NO_ENCONTRADO','ENVIO_INCIERTO_ANTIGUO','PDF_NO_DISPONIBLE'].includes(er.codigo)){ bs.disabled=true; repPend(true) } } };
    box.append(card) });
  if(!(PEND||[]).length) box.append(el('div','rpmh2','No hay ningún envío sin confirmar.'));
  /* Registro de envíos (30 días), para conciliar: qué se pidió, en qué quedó y qué pasó con el PDF guardado. Lo sirve el servidor; aquí solo se lee. */
  const reg=el('div','rpmc'); reg.id='repreg'; reg.append(el('h4',null,'Registro de envíos de informes · últimos 30 días'),el('div','rpmh2','Cargando…')); box.append(reg);
  repCall({accion:'registro'}).then(j=>{ reg.lastChild.remove(); const E=j.envios||[]; if(!E.length){ reg.append(el('div','rpmh2','Sin envíos registrados.')); return }
    const tb=el('table','rf-tb'), hr=el('tr'); ['Pedido','Cliente e informe','Para','Estado','PDF guardado','Huella'].forEach(h=>hr.append(el('th',null,h))); const th=el('thead'); th.append(hr); const bd=el('tbody'); tb.append(th,bd);
    const EST={enviado:'Enviado',rechazado:'No enviado',pendiente:'En curso',incierto:'Sin confirmar'}, f=t=>t?new Date(t).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'}):'—';
    E.forEach(e=>{ const r=el('tr'); [f(e.creado_at),clName(({HELPHOUSING:'HELP'})[e.cliente]||e.cliente)+' · '+e.tipo+' · '+fdl(e.desde)+(e.hasta!==e.desde?' – '+fdl(e.hasta):''),(e.destinatarios||[]).join(', '),
      (e.sin_confirmar_caducado?'Sin confirmar (caducado)':EST[e.estado]||e.estado)+(e.ciclo>1?' · intento '+e.ciclo:'')+(e.detalle?' · '+e.detalle:''),e.guardado_at?(e.archivo_borrado_at?'retirado el '+f(e.archivo_borrado_at):'guardado'):'—',(e.sha256||'').slice(0,12)+'…'].forEach(c=>r.append(el('td',null,c))); bd.append(r); if(e.respuestas?.length){const tr=el('tr'),td=el('td');td.colSpan=6;mostrarRespuestasAMJ(td,e.respuestas);tr.append(td);bd.append(tr)} }); reg.append(tb) })
    .catch(er=>{ reg.lastChild.textContent='No se pudo leer el registro: '+er.message });
  document.body.append(ov) }
const vistaGraficos={actividad:'lineas',costes:'columnas'};
function repSendOpen(previsualizar=false){
  const docs=[...document.querySelectorAll('#obody .rf')].filter(d=>d._rep); if(!docs.length) return;
  { const bl=docs.map(d=>d._rep.bloqueo).find(Boolean); if(bl){ repMsg=bl; renderSec(); return } }
  if(!CTX||docs.some(d=>!d._rep.ids.every(id=>CTX[id]&&CTX[id].mat_informe))){ repMsg=CTX===undefined?'Todavía se están comprobando los importes con el servidor. Espera unos segundos y vuelve a pulsar «Enviar por email».':'No se puede enviar: el servidor no ha dado el importe de materiales de todas las órdenes del informe.'; renderSec(); return }
  if(docs.some(d=>!d._rep.ids.every(id=>id in MED&&id in MAT))){ repMsg='Todavía se están cargando las fotos y los materiales. Espera unos segundos y vuelve a pulsar «Enviar por email».'; renderSec(); return }
  repSendClose();
  const ov=el('div','rpm'); ov.id='rpm'; const box=el('div','rpmb'); ov.append(box); const hd=el('div','rpmh'); const x=el('button','out','✕ Cerrar'); x.onclick=repSendClose; hd.append(el('h3',null,previsualizar?'Informe de cliente':'Enviar por email'),x); box.append(hd);
  const logo=repLogo(), fdl=d=>d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4);
  docs.forEach(d=>{ const R=d._rep, v2=R.mat||INF_SRV, model=v2?{blocks:R.ids.map(id=>({t:'photos',paths:(MED[id]||[]).map(m=>m.object_path)}))}:repModel(d), card=el('div','rpmc'), nombre=(R.tipo==='mensual'?'Informe final de servicio':'Informe '+R.tipo+' de servicio')+' · '+R.cname;
    const perTxt=R.tipo==='diario'?'del '+R.per:R.tipo==='mensual'?'de '+R.per:R.per, archivo=(R.tipo==='diario'&&R.refs.length===1?'Informe_orden_AMJ-'+R.refs[0]:'Informe_'+R.tipo)+'_'+R.cl.replace(/\+/g,'-')+'_'+R.d0+(R.d1!==R.d0?'_'+R.d1:'');
    card.append(el('h4',null,nombre+' · '+(R.tipo==='diario'?fdl(R.d0):R.per)));
    if(!R.one){ card.append(el('div','rpmw','Este informe mezcla órdenes de varios clientes. Vuelve atrás y marca solo las de un cliente para poder enviarlo.')); box.append(card); return }
    const KEY2='amj.panel.repto.'+R.cl; let saved=''; try{ saved=localStorage.getItem(KEY2)||'' }catch(e){}
    const fld=(lab,inp)=>{ const l=el('label','rpml'); l.append(el('span',null,lab),inp); card.append(l); return inp };
    const to=fld('Para (correo del cliente; varios separados por coma)',el('input')); to.type='text'; to.value=saved; to.placeholder='nombre@cliente.com'; to.autocomplete='off';
    const su=fld('Asunto',el('input')); su.type='text'; su.value=(R.tipo==='diario'&&R.refs.length===1?'Informe de la orden AMJ-'+R.refs[0]+' · ':'')+nombre+' · '+(R.tipo==='diario'?fdl(R.d0):R.per);
    const tx=fld('Texto del correo',el('textarea')); tx.rows=9; tx.value='Buenas tardes,\n\nAdjuntamos el informe '+R.tipo+' de servicio de '+R.cname+' '+perTxt+'.\n\nEn el PDF encontrará el detalle de las intervenciones por inmueble, con '+(INF_SRV?'el trabajo realizado, los trabajos pendientes':'el informe del técnico')+' y las fotografías de cada trabajo'+(R.mat?', y la relación de materiales':'')+'.\n\nQuedamos a su disposición para cualquier aclaración.\n\nUn saludo,';
    const cc=el('input'); cc.type='checkbox'; cc.checked=false; /* la copia a AMJ se marca sola al comprobar el PDF, salvo en la versión de pruebas (solo destinatarios ficticios) */ const ccl=el('label','rpmk'), cct=el('span',null,' Enviarme una copia a '+REP_COPIA); ccl.append(cc,cct); card.append(ccl); const firmaResend='\nAntonio Martins Junior\nAMJ Maintenance · Asset maintenance, just in time', textoBase=tx.value;
    const st=el('div','rpms'), bar=el('div','rpma'), bv=el('button','out','📄 Ver el PDF que se enviará'), bs=el('button','go','✉ Enviar ahora'); bar.append(bv,bs); card.append(bar,st);
    const base=()=>({...(v2?{formato:'cliente-v2',...vistaGraficos}:{}),docs:[model],logo,archivo,informe:{cliente:R.cl,tipo:R.tipo,desde:R.d0,hasta:R.d1,corte:R.dc,refs:R.refs}}), say=(t,k)=>{ st.textContent=t; st.className='rpms'+(k?' '+k:'') }, busy=b=>{ bv.disabled=b; bs.disabled=b||!gate.ok };
    /* ENSAYO: antes de poder pulsar «Enviar» se lee de la función desplegada (lectura sin efectos) si el envío real está apagado.
       Fase A: solo se sigue con envío real = no y solo ficticios = sí. Sin respuesta, o con un valor inesperado, no se puede enviar. */
    const conPuerta=!!(ENSAYO&&ENT&&ENT.fase), gate={ok:false,proveedor:''}, gl=el('div','rpmg'); if(!previsualizar) card.insertBefore(gl,bar);
    const compruebaApagado=async()=>{
      if(!conPuerta){
        if(previsualizar)return true;
        const anterior=gate.proveedor; gate.ok=false; bs.disabled=true; gl.className='rpmg';gl.textContent='Comprobando el servicio de correo de informes…';
        try{
          const j=await repCall({accion:'estado'}), e=repEstadoEnvio(j);
          gate.ok=e.ok; gate.proveedor=e.proveedor; gl.textContent=e.mensaje;
          if(e.proveedor==='resend'&&tx.value===textoBase)tx.value=textoBase+firmaResend;
          else if(e.proveedor==='gmail'&&tx.value===textoBase+firmaResend)tx.value=textoBase;
          if(anterior&&e.ok&&anterior!==e.proveedor){ gate.ok=false; bs.dataset.ok=''; bs.textContent='✉ Enviar ahora'; gl.textContent='El proveedor de correo ha cambiado. Cierra y vuelve a abrir el informe para revisar y confirmar el remitente.'; }
        }catch{gate.proveedor='';gl.textContent='Envío en pausa. No se pudo comprobar el servicio de correo. Vuelve a abrir el informe.'}
        gl.classList.add(gate.ok?'ok':'alto');bs.disabled=bv.disabled||!gate.ok;return gate.ok;
      }
      gate.ok=false; bs.disabled=true; gl.className='rpmg'; gl.textContent='Comprobando en la función desplegada si el envío real está apagado…';
      try{ const j=await repCall({accion:'estado'}); if(typeof j.envio_real!=='boolean'||typeof j.solo_ficticios!=='boolean') throw new Error('la función no ha dicho con claridad si el envío está apagado');
        const bien=ENT.fase==='A'?(j.envio_real===false&&j.solo_ficticios===true):j.solo_ficticios===true;
        gl.textContent='Función desplegada · envío real: '+(j.envio_real?'ENCENDIDO':'apagado')+' · solo destinatarios ficticios: '+(j.solo_ficticios?'sí':'NO')+(bien?'':' · FASE '+ENT.fase+' DETENIDA: '+(ENT.fase==='A'?'el envío debe estar apagado y admitir solo destinatarios ficticios.':'solo se admiten destinatarios ficticios.')+' No se puede pulsar «Enviar».');
        gl.classList.add(bien?'ok':'alto'); gate.ok=bien }
      catch(e){ gl.textContent='No se ha podido comprobar en la función desplegada si el envío está apagado ('+(e.message||'sin respuesta')+'). No se puede pulsar «Enviar».'; gl.classList.add('alto'); gate.ok=false }
      bs.disabled=!gate.ok; return gate.ok };
    compruebaApagado();
    /* Un solo PDF: el que se genera en «Ver» es el que se ve, se descarga y se adjunta. `prev` guarda esos bytes y el sello del servidor. */
    let prev=null, incierto=false; const fot=el('div','rpmf'); card.insertBefore(fot,st);
    const pintaFotos=()=>{ fot.textContent=''; fot.className='rpmf'; if(!prev) return; const f=prev.fotos;
      fot.append(el('div',null,'📎 Se adjuntará este PDF: '+prev.archivo+' · '+prev.paginas+(prev.paginas===1?' página':' páginas')+' · '+Math.max(1,Math.round(prev.bytes.length/1024))+' KB. Es exactamente el que ves arriba.')); fot.append(el('br'));
      fot.append(el('b',null,'Fotos: '),document.createTextNode(f.solicitadas+' solicitadas · '+f.incluidas+' incluidas en el PDF · '+f.faltan+(f.faltan===1?' no se ha podido cargar':' no se han podido cargar')+'.'));
      if(f.plazo_agotado) fot.append(el('div',null,'El servidor agotó el tiempo de carga de las fotos: las que faltan no han entrado. Vuelve a generar el PDF o envía un periodo más corto.'));
      if(f.faltan){ fot.classList.add('warn'); fot.append(el('div',null,'Faltan en: '+f.detalle.map(d=>d.titulo.split(' · ')[0]+' ('+d.n+')').join(', ')+'. Si las necesitas, cierra, espera y vuelve a generar el PDF.')) }
      if(prev.cliente) fot.append(el('div',null,'Cliente comprobado por el servidor: '+prev.cliente.nombre+' · '+R.refs.length+(R.refs.length===1?' orden':' órdenes')+', todas suyas.'));
      if((prev.prefijo||[]).length){ fot.classList.add('warn'); fot.append(el('div',null,'Órdenes identificadas solo por el código del inmueble (sin ficha de cliente): '+prev.prefijo.map(r=>'AMJ-'+r).join(', ')+'.')) }
      const D=prev.dest; if(D){ const dd=el('div','rpmd'); if(D.solo_ficticios){ cc.checked=false; cc.disabled=true; cct.textContent=' Sin copia: en la versión de pruebas no se envía nada a correos reales ('+REP_COPIA+').' } else if(!cc.dataset.t){ cc.checked=true }
        if(D.solo_ficticios) dd.textContent='Versión de pruebas: solo se admiten destinatarios ficticios (por ejemplo, nombre@prueba.example).';
        else if(!D.autorizados.length){ fot.classList.add('warn'); dd.textContent='Este cliente no tiene destinatarios autorizados. Hay que darlos de alta antes de poder enviar.' }
        else {
          const autorizados=new Set(D.autorizados.map(email=>email.toLowerCase()));
          const actuales=to.value.split(/[,;\s]+/).filter(Boolean);
          if(!actuales.length||actuales.some(email=>!autorizados.has(email.toLowerCase()))){
            to.value=D.autorizados.length===1?D.autorizados[0]:'';
            reinicia();
          }
          dd.append(document.createTextNode('Destinatarios autorizados de este cliente: '+D.autorizados.join(', ')+'. ')); const u=el('a','rpmlk','Usar estos'); u.href='#'; u.onclick=ev=>{ ev.preventDefault(); to.value=D.autorizados.join(', '); reinicia() }; dd.append(u) }
        fot.append(dd) }
      const dl=el('a','rpmlk','Descargar este PDF'); dl.href=prev.url; dl.download=prev.archivo; fot.append(dl); /* fijo junto a los datos del archivo: los mensajes de estado no lo borran */
      fot.append(el('div','rpmh2','Archivo: '+prev.archivo+' · '+prev.paginas+(prev.paginas===1?' página':' páginas')+' · '+(prev.bytes.length/1048576).toFixed(1).replace('.',',')+' MB · huella '+prev.sha.slice(0,12)+'…')); fot.lastChild.title='SHA-256 completo: '+prev.sha; fot.lastChild.dataset.sha256=prev.sha };
    const reinicia=()=>{ if(bs.dataset.ok==='1'&&!bs.disabled){ bs.dataset.ok=''; bs.textContent='✉ Enviar ahora' } if(incierto){ incierto=false; say('Has cambiado los datos del envío: ya no es un reintento del anterior. Tendrás que confirmarlo de nuevo.') } };
    bv.onclick=async()=>{ busy(true); say('Comprobando fotos y materiales…'); prev=null; pintaFotos(); reinicia();
      try{ let cambian; try{ cambian=await repRefresh(R.ids) }catch(e0){ say('No se han podido releer las fotos y los materiales ('+(e0.message||'error de conexión')+'). No se genera el PDF con datos sin comprobar: vuelve a intentarlo.','err'); return }
        let camM; try{ camM=await repCtxReload(R.ids) }catch(e0){ say('No se han podido comprobar los importes de materiales con el servidor ('+(e0.message||'error de conexión')+'). No se genera el PDF.','err'); return }
        if(camM.length){ const refs=camM.map(id=>'AMJ-'+R.refs[R.ids.indexOf(id)]).join(', '); repSendClose(); repMsg='El importe de materiales de '+refs+' ha cambiado en el servidor desde que abriste el informe. Se ha actualizado: revísalo y vuelve a pulsar «Enviar por email».'; renderSec(); return }
        if(cambian.length){ const refs=cambian.map(id=>'AMJ-'+R.refs[R.ids.indexOf(id)]).join(', '); repSendClose(); repMsg='Las fotos o los materiales de '+refs+' han cambiado desde que abriste el informe. Se ha actualizado: revísalo y vuelve a pulsar «Enviar por email».'; renderSec(); return }
        say('Generando el PDF… (puede tardar si hay muchas fotos)'); const j=await repCall({...base(),accion:'pdf'}); if(v2&&j.formato!=='cliente-v2') throw new Error('El servidor aún no dispone del formato de cliente aprobado.'); const bin=atob(j.pdf_b64), u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i);
        const sha=await repSha(u); if(sha!==j.sha256||u.length!==j.bytes) throw new Error('el archivo recibido no coincide con el generado por el servidor; vuelve a intentarlo');
        const url=URL.createObjectURL(new Blob([u],{type:'application/pdf'})); repLibera.push(url);
        prev={bytes:u,b64:j.pdf_b64,sha,sello:j.sello,caduca:j.caduca,cliente:j.cliente,prefijo:j.ordenes_por_prefijo,dest:j.destinatarios,fotos:j.fotos,paginas:j.paginas,archivo:j.archivo||(archivo+'.pdf'),url}; pintaFotos();
        if(j.enviable===false||!j.sello){ prev.bloqueo=j.motivo_no_enviable||'Este PDF no se puede enviar: vuelve a pulsar «Ver el PDF que se enviará».'; say(prev.bloqueo,'err') } else say('PDF listo. Es el archivo que se adjuntará: revísalo antes de enviar. '+(Array.isArray(j.avisos)&&j.avisos.length?'Avisos de la revisión automática: '+j.avisos.join(' · '):''),'ok');
        const old=card.querySelector('.rpmv'); if(old) old.remove(); const host=el('div','rpmv'); card.append(host); box.classList.add('wide'); host.scrollIntoView({behavior:'smooth',block:'nearest'});
        try{ await repPdfView(u,host); if(host.dataset.sha256!==sha) throw new Error('el visor ha recibido un archivo distinto del sellado') }catch(e2){ host.textContent='No se pudo mostrar aquí el PDF ('+e2.message+'). Usa «Descargar este PDF».' } }
      catch(e){ const J=e.j||{}, L2=(t,a)=>a&&a.length?' '+t+': '+a.map(r=>'AMJ-'+r).join(', ')+'.':'';
        say('No se pudo generar el PDF: '+e.message+(e.codigo==='CLIENTE_NO_COINCIDE'?L2('De otro cliente',J.ordenes_ajenas)+L2('De prueba',J.ordenes_de_prueba)+L2('Canceladas',J.ordenes_canceladas)+L2('No encontradas',J.ordenes_no_encontradas)+(J.fotos_ajenas?' Fotos que no son de estas órdenes: '+J.fotos_ajenas+'.':''):''),'err') } finally{ busy(false) } };
    bs.onclick=async()=>{ const para=to.value.split(/[,;\s]+/).map(v=>v.trim()).filter(Boolean); if(!para.length||!para.every(v=>/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v))){ say('Escribe un correo de destinatario válido.','err'); to.focus(); return }
      if(para.length>5){ say('Demasiados destinatarios ('+para.length+'). El máximo es 5.','err'); return }
      if(!su.value.trim()||!tx.value.trim()){ say('Faltan el asunto o el texto.','err'); return }
      if(!prev){ say('Primero pulsa «Ver el PDF que se enviará» y revísalo: se envía exactamente ese archivo.','err'); return }
      if(prev.bloqueo||!prev.sello){ say(prev.bloqueo||'Este PDF no se puede enviar: vuelve a pulsar «Ver el PDF que se enviará».','err'); return }
      if(prev.dest){ const A=prev.dest.autorizados.map(v=>v.toLowerCase()), fuera=prev.dest.solo_ficticios?para.filter(v=>!/\.(example|test|invalid)$/i.test(v)):para.filter(v=>!A.includes(v.toLowerCase()));
        if(fuera.length){ say(prev.dest.solo_ficticios?'Versión de pruebas: solo destinatarios ficticios (nombre@prueba.example). No vale: '+fuera.join(', ')+'.':A.length?'No están autorizados para este cliente: '+fuera.join(', ')+'. Autorizados: '+prev.dest.autorizados.join(', ')+'.':'Este cliente no tiene destinatarios autorizados.','err'); return } }
      if(Date.now()>prev.caduca&&!incierto){ prev=null; pintaFotos(); const v=card.querySelector('.rpmv'); if(v) v.remove(); say('La vista previa ha caducado (30 minutos). Pulsa otra vez «Ver el PDF que se enviará», revísalo y vuelve a enviar.','err'); return }
      if(bs.dataset.ok!=='1'&&!incierto){ bs.dataset.ok='1'; bs.textContent='✉ Confirmar: enviar a '+para.join(', '); say('Pulsa otra vez para confirmar el envío a '+para.join(', ')+(prev.fotos.faltan?'. Atención: en el PDF faltan '+prev.fotos.faltan+' fotos.':'.')); return }
      busy(true); say('Enviando…'); if(!(await compruebaApagado())){ busy(false); say(conPuerta?'Envío detenido. No se ha confirmado el estado exigido para este ensayo.':gl.textContent,'err'); return }
      try{ const j=await repCall({accion:'enviar',sello:prev.sello,pdf_b64:prev.b64,para,copia:cc.checked?REP_COPIA:'',asunto:su.value.trim(),texto:tx.value.trim()}); try{ localStorage.setItem(KEY2,para.join(', ')) }catch(e){}
        if(j.registro_pendiente){ incierto=true; repPend(true); busy(false); bs.dataset.ok='1'; bs.textContent='↻ Reintentar el mismo envío'; say(j.aviso||'El correo ha salido, pero no ha quedado anotado. Pulsa «Reintentar el mismo envío»: no se enviará otra vez.','err'); return }
        incierto=false; repPend(true); say('Enviado a '+j.para.join(', ')+(cc.checked?' · copia a '+REP_COPIA:'')+' · adjunto '+j.archivo+' (huella '+j.sha256.slice(0,12)+'…).','ok'); bs.textContent='✓ Enviado'; bv.disabled=false; [to,su,tx,cc].forEach(i=>i.disabled=true) }
      catch(e){ busy(false);
        if(e.codigo==='RESULTADO_INCIERTO'||(!e.http&&!e.codigo)){ incierto=true; repPend(true); bs.dataset.ok='1'; bs.textContent='↻ Reintentar el mismo envío'; say(gate.proveedor==='gmail'?'Gmail no ha confirmado el envío. El reintento comprueba la carpeta Enviados sin duplicar el correo.':'El servicio de correo no ha confirmado el envío. Reintenta el mismo envío sin cambiar los datos para evitar duplicados.','err') }
        else if(e.codigo==='ENVIO_DESHABILITADO'){ bs.dataset.ok=''; bs.textContent='✉ Enviar ahora'; say('Versión de pruebas: el envío real está deshabilitado. El PDF y los datos del envío se han comprobado y son correctos (huella '+(e.j.sha256||'').slice(0,12)+'…).') }
        else if(e.codigo==='EN_CURSO'){ incierto=true; repPend(true); bs.dataset.ok='1'; bs.textContent='↻ Reintentar el mismo envío'; say(e.message,'err') }
        else if(['ENVIO_PENDIENTE_OTRO_PDF','YA_ENVIADO_OTRO_PDF','ENVIO_INCIERTO_ANTIGUO'].includes(e.codigo)){ bs.dataset.ok=''; bs.textContent='✉ Enviar ahora'; say('No se envió: '+e.message,'err') }
        else { if(e.http===409){ prev=null; pintaFotos(); const v=card.querySelector('.rpmv'); if(v) v.remove() } bs.dataset.ok=''; bs.textContent='✉ Enviar ahora'; say('No se envió: '+e.message,'err') } } };
    /* 06/12/2026 (Antonio): al abrir «Enviar por email» se prepara ya el PDF, así salen el destinatario autorizado y el adjunto sin pulsar «Ver». */
    if(!previsualizar){ say('Preparando el PDF que se adjuntará y el destinatario del cliente…'); setTimeout(()=>{ if(!prev&&document.body.contains(bv)) bv.click() },0) }
    to.oninput=su.oninput=tx.oninput=reinicia; cc.onchange=()=>{ cc.dataset.t='1'; reinicia() }; /* cualquier cambio en destinatario, asunto, texto o copia exige confirmar otra vez */
    if(previsualizar){
      [to,su,tx].forEach(input=>input.closest('label').hidden=true);
      cc.closest('label').hidden=true;
      bs.hidden=true;
      bv.textContent='Actualizar PDF';
      queueMicrotask(()=>bv.click());
    }
    box.append(card) });
  document.body.append(ov) }
/* Bloque 4 · Aviso interno (no forma parte del informe ni del PDF): lo declarado por el técnico frente al justificante de compra.
   Importe declarado = líneas de material de la orden. Coste acreditado = justificantes aprobados. El importe a facturar lo decide AMJ. */
/* Materiales del informe de cliente empresa (decisiones de Antonio, 21, 22 y 27/11/2026). Fuente única: mat_informe, que calcula el servidor.
   Al cliente se le cobra la BASE del documento (la del ticket aprobado o, sin ticket, la de lo autorizado por AMJ), que es el coste base de
   AMJ, y AMJ le suma el 21 % en la factura porque es lo que dice la ley del IVA. La base la da el servidor en base_cobro; sin ese dato NO se
   muestra ningún importe (nunca lo declarado) y el informe no se puede enviar. Un material sin ticket aprobado ni autorización no entra. */
/* Antes de sellar un PDF se vuelve a pedir el contexto al servidor: devuelve las órdenes cuyo importe de materiales ha cambiado. Lanza error si no llega. */
async function repCtxReload(ids){ const a=await rpc('amj_admin_informe_ordenes',{}); if(!Array.isArray(a)) throw new Error('respuesta incompleta del servidor'); const N={}; a.forEach(x=>N[x.id]=x);
  const f=x=>JSON.stringify(x&&x.mat_informe||null); if(ids.some(id=>!N[id]||!N[id].mat_informe)) throw new Error('falta el importe de materiales de alguna orden'); const cambian=ids.filter(id=>f(CTX&&CTX[id])!==f(N[id])); CTX=N; return cambian }
function repMat(o){ const x=CTX&&CTX[o.id], mi=x&&x.mat_informe; if(!mi||mi.fuente==='pendiente'||mi.fuente==='sin_materiales') return [];
  const h=HILO&&HILO[o.ref], inf=h&&h.informe_materiales;
  if(!inf&&h&&(h.huecos||[]).includes('material_fuera_de_informe')) return []; /* llegó tarde a un periodo cerrado: lo asume AMJ, no se informa ni se cobra */
  const b=Math.round(Number(inf&&inf.base!=null?inf.base:mi.base_cobro||0)*100)/100; /* ya informado en un periodo cerrado: el importe que se informó, no se cambia */ if(!(b>0)) return []; const iva=Math.round(b*21)/100, D=MAT[o.id]||[];
  return [{description:D.map(m=>(m.description||'—')+(Number(m.quantity||1)!==1?' × '+Number(m.quantity):'')).sort().join('; ')||'Materiales',quantity:1,subtotal:b,iva:iva,total:Math.round((b+iva)*100)/100,fuente:mi.fuente}] }
const repMatListo=L=>!!CTX&&!!HILO&&L.every(o=>CTX[o.id]&&CTX[o.id].mat_informe);
function repMatCheck(L){ const box=el('div','repmsg repmat');
  if(!repMatListo(L)){ if(!L.some(o=>(MAT[o.id]||[]).length)&&CTX!==null) return null; box.textContent=CTX===undefined?'Materiales: comprobando importes…':'Materiales: el servidor no ha dado el importe de materiales de todas las órdenes. El informe no muestra materiales y no se puede enviar.'; return box }
  const conM=L.filter(o=>(MAT[o.id]||[]).length||repMat(o).length); if(!conM.length) return null;
  const F={ticket:'ticket aprobado',autorizado:'autorizado por AMJ sin ticket',pendiente:'sin ticket aprobado ni autorización'}, filas=[];
  conM.forEach(o=>{ const decl=(MAT[o.id]||[]).reduce((a,m)=>a+Number(m.total||0),0), mi=CTX[o.id].mat_informe, R=repMat(o), cli=R.length?Number(R[0].total):0;
    if(!(cli>0)) filas.push('AMJ-'+o.ref+': declarado '+eur2(decl)+' · '+(F[mi.fuente]||mi.fuente)+' · NO entra en el informe');
    else if(Math.abs(decl-cli)>=0.01) filas.push('AMJ-'+o.ref+': en el informe '+eur2(cli)+' ('+(F[mi.fuente]||mi.fuente)+') · declarado por el técnico '+eur2(decl)) });
  box.append(el('b',null,'Materiales (este aviso no sale en el informe): '),document.createTextNode('al cliente se le cobra la base del ticket aprobado o, sin ticket, la de lo autorizado por AMJ, más el 21 % de IVA.'+(filas.length?' Diferencias con lo declarado por el técnico:':' Coincide con lo declarado en todas las órdenes.')));
  if(filas.length){ const ul=el('ul'); filas.forEach(f=>ul.append(el('li',null,f))); box.append(ul) } else box.classList.add('ok'); return box }
const eur2=v=>Number(v||0).toLocaleString('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
/* ---------- datos ---------- */
const STATUS={pending_review:['Pendiente de revisión','s-pending','new'],pending_assignment:['Pendiente de asignar','s-pending','new'],
 awaiting_technician:['Esperando al técnico','s-pending','pend'],rejected:['Rechazada: asigna otro','s-pending','pend'],coordinating:['Coordinando visita','s-pending','pend'],
 scheduled:['Visita confirmada','s-active','run'],on_way:['Técnico en camino','s-active','run'],quote_sent:['Presupuesto enviado · pendiente de aprobación','s-pending','pend'],in_progress:['Trabajo en curso','s-active','run'],
 materials_pending_approval:['Materiales por aprobar','s-active','run'],materials_approved:['Materiales aprobados','s-active','run'],materials_rejected:['Materiales rechazados','s-active','run'],
 completed:['Terminada','s-completed','done'],cancelled:['Cancelada','s-cancelled','canc']};
const dayOf=s=>s?new Date(s).toLocaleDateString('sv-SE',{timeZone:TZ}):'';
const todayStr=()=>new Date().toLocaleDateString('sv-SE',{timeZone:TZ});
function catalogCodes(){ return new Set(['HELP','ENSO',...(CP||[]).map(p=>p.client_code)]) }
function stripCatalogCode(value,client){ return client && value.startsWith(client+'-')?value.slice(client.length+1):value }
/* Spotahome: remuneration from the assigned server rate, not from customer tariff or client name. */
function spCompRows(x){
  if(!x||x.origin!=='SPOTAHOME')return [];
  const money=n=>n==null?'Sin dato':eur(Number(n));
  const isNew=x.client_scope==='SPOTAHOME';
  const items=[['Canal de contratación','Spotahome'],
    ['Tarifa del técnico',x.rate_version_id==null?'Pendiente de asignación':(isNew?'Específica Spotahome':'Histórica (sin modificación)')+' · '+money(x.hourly_net)+'/h + IVA'],
    ['Tarifa con IVA',x.hourly_gross==null?'Sin asignar':money(x.hourly_gross)+'/h']];
  if(isNew)items.push(['Diagnóstico',money(x.diagnostic_net)+' + IVA'],['Mínimo y fracción',x.minimum_minutes+' min / '+x.increment_minutes+' min']);
  if(x.billable_minutes!=null)items.push(['Tiempo facturable al técnico',x.billable_minutes+' min']);
  if(x.no_external_technician_cost)items.push(['Coste de mano de obra externa','Sin coste de técnico externo']);
  else if(x.labor_gross!=null)items.push(['Coste de mano de obra (base)',money(x.labor_net)],['Coste de mano de obra (IVA incluido)',money(x.labor_gross)]);
  return items;
}
/* FINANCE: exact taxable base in cents for new SPOT orders. Legacy rows keep the previous fallback. */
function finLaborBaseCents(row){
  if(row?.labor_base_ct!=null&&Number.isSafeInteger(Number(row.labor_base_ct))) return Number(row.labor_base_ct);
  return row?.labor_total==null?null:Number(row.labor_total)*100/1.21;
}
function finLaborBase(row){const ct=finLaborBaseCents(row);return ct==null?null:ct/100}
function finLaborSum(rows){return rows.reduce((ct,row)=>ct+(finLaborBaseCents(row)??0),0)/100}
function spPayLabel(x){
  if(!x||x.origin!=='SPOTAHOME')return 'Otros canales';
  if(x.rate_version_id==null)return 'Spotahome · sin tarifa asignada';
  return 'Spotahome · '+(x.client_scope==='SPOTAHOME'?'':'histórica · ')+(x.hourly_net==null?'base sin dato':eur(Number(x.hourly_net))+'/h + IVA');
}
/* AMJ-ARQ-005: órdenes cuyo cliente no se lee en su texto (particulares, internas, sin cliente y corregidas). Sin esa función en el servidor, todo sigue como antes. */
let AP=null; /* 24/12/2026 (AMJ-ARQ-007): respuestas del cliente a los presupuestos. null = el servidor aún no lo tiene */
/* 02/01/2027 (AMJ-ARQ-030): avisos que el cliente escribe en su enlace. null = el servidor aún no los tiene y la sección no aparece. La pantalla está en gestion/avisos.js y lleva su propio estado. */
let AV=null, avVista=null, avCaja=null;
async function avApi(accion,d){ let nuevo=null;
  if(accion==='decidir') await rpcW('amj_admin_aviso_decidir',{p_aviso:d.id,p_accion:d.accion,p_datos:d.extra||{}});
  if(accion==='persona') await rpcW('amj_admin_avisos_persona',{p_accion:d.que,p_datos:d});
  if(accion==='modo') await rpcW('amj_admin_avisos_modo',{p_modo:d.modo});
  if(accion==='enlace'){ const x=await rpcW('amj_admin_avisos_enlace',{p_cliente:d.cliente,p_accion:d.que}); if(x&&x.llave) nuevo={cliente:d.cliente,url:'https://amjmaintenance.es/avisos#'+x.llave} }
  AV=await rpc('amj_admin_avisos',{}); avCuenta(); if(accion==='decidir') setTimeout(load,0); return nuevo?{...AV,nuevo}:AV }
async function avFoto(ruta){ const x=await fetch(SB+'/storage/v1/object/authenticated/amj-service-media/'+ruta.split('/').map(encodeURIComponent).join('/'),{headers:await authHdr()}); if(!x.ok) throw new Error('FOTO'); return URL.createObjectURL(await x.blob()) }
function avCuenta(){ const b=$('navav'); if(!b) return; const q=$('seccion-movil')?.querySelector('option[value=avisos]'), hay=!!AV&&!!window.AvisosPanel; b.hidden=!hay; if(q) q.hidden=q.disabled=!hay; const n=hay?AV.confirmar.length+AV.riesgo.length:0; $('avn').textContent=n?String(n):'' }
function avSeccion(){ if(!AV||!window.AvisosPanel) return [el('div','empty','El servidor todavía no tiene los avisos de clientes.')];
  if(!avVista){ const st=el('style'); st.textContent=AvisosPanel.css; document.head.append(st); avCaja=el('div'); avCaja.style.paddingBottom='96px'; /* hueco para el botón flotante del móvil */ avVista=AvisosPanel(avCaja,avApi,avFoto,true) }
  avVista.recarga(AV); return [avCaja] }
let FR=null, CE=null; const FRB=location.pathname.includes('/beta/'); /* 27/12/2026 (AMJ-ARQ-014): facturas recibidas y correos sin contestar. De momento solo en beta. null = el servidor aún no los tiene */
let BN=null; /* 24/12/2026 (AMJ-ARQ-012): el banco y las facturas recibidas. null = el servidor aún no los tiene */
let CM=null; /* 24/12/2026 (AMJ-ARQ-011): contactos comerciales. null = el servidor aún no los tiene */
let IE=null, IEO={}; /* 24/12/2026 (AMJ-ARQ-010): informes enviados, qué leyó el cliente y qué ha cambiado. null = el servidor aún no lo tiene */
let PD=null; /* 24/12/2026 (AMJ-ARQ-006): {dias, pendientes}: lo que dejaron las visitas. null = el servidor aún no lo tiene */
let OCM={}; const OC_NOM={particular:'Particulares',interna:'Interna de AMJ',sin_cliente:'Sin cliente'};
function normalize(rows){
  const clients=catalogCodes();
  return rows.map(r=>{
    const ds=(r.description||'').replace(/\s+/g,' ').trim(); const i=ds.indexOf(' | ');
    let piso=i>0?ds.slice(0,i):'', work=i>0?ds.slice(i+3):ds;
    const pre=piso.split('-')[0].toUpperCase(), oc=OCM[r.id]; let cl=clients.has(pre)?pre:(r.customer_name||'Otro');
    if(oc){ if(!clients.has(pre)&&!/^AMJ[\s-]*(PARTICULAR|INTERNA)$/i.test(piso)) work=ds; piso=oc.clase==='contrato'?oc.prefijo+'-'+oc.piso:''; cl=oc.clase==='contrato'?oc.prefijo:OC_NOM[oc.clase] }
    const appt=r.confirmed_time||r.proposed_time||(r.preferred_date&&r.preferred_time?r.preferred_date+'T'+r.preferred_time+':00':null);
    const min=r.started_at&&r.finished_at?Math.round((new Date(r.finished_at)-new Date(r.started_at))/60000):null;
    const test=TEST.has(r.id)||/PRUEBA|NO EJECUTAR|prueba autom/i.test(ds)||/^calle de prueba/i.test(r.address||'')||/prueba|NO ASIGNAR/i.test(r.technician_name||'');
    return {id:r.id,ref:r.reference,rev:r.revision,st:r.status,sv:r.service||'',piso,work,ad:r.address||'',loc:r.locality||'',ct:r.confirmed_time,appt,
      ca:r.created_at,sa:r.started_at,fa:r.finished_at,tc:r.technician_name||'',tid:r.technician_id||'',cust:r.customer_name||'',cl,oc,min,test,report:r.report||'',spotahome:r.spotahome_compensation??null,
      day:dayOf(r.confirmed_time||r.created_at)};
  });
}
function computeTags(){
  const now=Date.now(), byPiso={};
  O.forEach(o=>{ if(o.st!=='cancelled'&&o.piso){ (byPiso[o.piso+o.day]=byPiso[o.piso+o.day]||[]).push(o) } });
  O.forEach(o=>{ o.tags=[];
    if(o.test) o.tags.push(['test','Prueba']);
    const g=byPiso[o.piso+o.day]; if(g&&g.length>1&&o.st!=='cancelled') o.tags.push(['piso',g.length+' órdenes en este piso el mismo día']);
    if(o.min!==null&&o.min>240) o.tags.push(['long','Más de 4 h de trabajo']);
    if(o.st==='cancelled'&&o.piso&&O.some(p=>p.piso===o.piso&&p.ref!==o.ref&&p.st!=='cancelled'&&Math.abs(new Date(p.ca)-new Date(o.ca))<864e5)) o.tags.push(['dup','Duplicada']);
    const grp=(STATUS[o.st]||[])[2];
    if(grp==='new'&&now-new Date(o.ca)>30*60000) o.tags.push(['wait','Sin técnico desde hace '+ago(o.ca)]);
    if(o.st==='rejected') o.tags.push(['wait','Rechazada: asigna otro técnico']);
    if(o.st==='in_progress'&&o.sa&&now-new Date(o.sa)>3*3600000) o.tags.push(['long','En curso desde hace '+ago(o.sa)+' (¿app abierta?)']);
  });
}
function ago(s){ const m=Math.round((Date.now()-new Date(s))/60000); return m<60?m+' min':(m<1440?Math.floor(m/60)+' h':Math.floor(m/1440)+' días') }
let US;   /* uso irregular del mes, por técnico: undefined = sin leer, null = el servidor aún no lo tiene */
let VIG=null; /* avisos abiertos de la vigilancia del servidor (amj_admin_vigilancia); null = no se ha podido leer */
let disT=0;
/* Localidad del técnico (AMJ-ARQ-017). El servidor ya la pone en el nombre («Jorge Oña - VLC») en órdenes y técnicos; en pagos y tickets llega el nombre limpio y se añade aquí, solo al enseñarlo. */
let ZN=null, znMsg='';
const conZ=(n,id)=>{ const t=id&&(T||[]).find(x=>x.id===id); return n&&t&&t.zona?n+' - '+t.zona:n };
const tcDe=r=>{ const o=O.find(x=>Number(x.ref)===Number(r.reference)); return (o&&o.tc)||r.technician };
const znFalta=()=>ZN?(T||[]).filter(t=>t.zona===null&&!/prueba|NO ASIGNAR|revisor/i.test(t.name||'')):[];
function znSel(t){ if(!ZN||!('zona' in t)) return '—'; const s=el('select'); s.style.cssText='border:1px solid var(--line);border-radius:9px;padding:8px 10px;font:inherit;min-height:44px;background:#fff'; s.setAttribute('aria-label','Localidad de '+t.nombre);
  if(!t.zona) s.append(new Option('Elegir…','')); ZN.forEach(z=>s.append(new Option(z.codigo+' · '+z.nombre,z.codigo))); s.value=t.zona||'';
  s.onchange=async()=>{ const z=s.value; if(!z||!confirm('¿Poner '+z+' a '+t.nombre+'? Saldrá como «'+t.nombre+' - '+z+'» en el Panel y en la app de gestión. No cambia sus pagos ni sus facturas.')){ s.value=t.zona||''; return }
    s.disabled=true; try{ await rpcW('amj_admin_tecnico_zona',{p_tecnico:t.id,p_zona:z}); znMsg='Guardado: '+t.nombre+' - '+z; await load() }catch(e){ znMsg='No se ha guardado ('+(e.message||'sin conexión')+'). Vuelve a intentarlo.' } renderSec() }; return s }
async function load(){
  if(loading||document.hidden) return; loading=true;
  try{
    TEST=new Set(await rpc('amj_admin_test_orders',{})); /* obligatoria: si falla, falla toda la carga y no se muestran cifras nuevas */
    let all=[], before=null;
    let complete=false;
    for(let p=0;p<MAXPAGES;p++){ const rows=await rpc('amj_admin_orders',{p_filter:'todas',p_before:before,p_limit:PAGE}); all=all.concat(rows);
      if(rows.length<PAGE){ complete=true; break } before=rows[rows.length-1].reference;
    }
    WARN=complete?'':'ATENCIÓN: hay más de '+(MAXPAGES*PAGE)+' órdenes y el panel no las ha cargado todas. Las cifras están incompletas: avisa a soporte.';
    if(sec==='clientes'||CP===null){ try{ CP=await rpc('amj_client_properties',{}) }catch(e){ if(e.message==='ACCESS_DENIED') throw e } }
    if(sec==='clientes'||FC===undefined){ try{ const f=await rpc('amj_admin_ficha_clientes',{}); FC=Array.isArray(f)?f:null; FCE=false }catch(e){ if(e.message==='ACCESS_DENIED') throw e; FCE=e.status!==404; if(!FC) FC=null } }
    let sentQuotes=[];
    try{ sentQuotes=await rpc('amj_quotes_inbox',{p_status:'sent',p_limit:500}) }catch(e){ if(e.message==='ACCESS_DENIED') throw e }
    const awaitingQuoteApproval=new Set(sentQuotes.filter(q=>q.kind==='initial'&&q.status==='sent').map(q=>q.order_id));
    try{ OCM=Object.fromEntries((await rpc('amj_admin_ordenes_cliente',{})||[]).map(x=>[x.id,x])) }catch(e){ if(e.message==='ACCESS_DENIED') throw e; if(e.status===404) OCM={} }
    try{ const x=await rpc('amj_admin_pendientes',{}); PD=x&&Array.isArray(x.pendientes)?x:null }catch(e){ if(e.message==='ACCESS_DENIED') throw e; if(e.status===404) PD=null }
    try{ const x=await rpc('amj_admin_aprobaciones',{}); AP=x&&Array.isArray(x.casos)?x:null }catch(e){ if(e.message==='ACCESS_DENIED') throw e; if(e.status===404) AP=null }
    try{ const x=await rpc('amj_admin_informados',{}); IE=x&&Array.isArray(x.envios)?x:null; IEO={} }catch(e){ if(e.message==='ACCESS_DENIED') throw e; if(e.status===404) IE=null }
    try{ const x=await rpc('amj_admin_banco',{}); BN=x&&Array.isArray(x.por_decidir)?x:null }catch(e){ if(e.message==='ACCESS_DENIED') throw e; if(e.status===404) BN=null }
    try{ const x=await rpc('amj_admin_avisos',{}); AV=x&&Array.isArray(x.confirmar)?x:null }catch(e){ if(e.message==='ACCESS_DENIED') throw e; if(e.status===404) AV=null }
    if(FRB){ try{ const x=await rpc('amj_admin_facturas_control',{}); FR=x&&Array.isArray(x.facturas)?x:null }catch(e){ if(e.message==='ACCESS_DENIED') throw e; if(e.status===404) FR=null } try{ const x=await rpc('amj_admin_correos',{}); CE=x&&Array.isArray(x.correos)?x:null }catch(e){ if(e.message==='ACCESS_DENIED') throw e; if(e.status===404) CE=null } }
    try{ const x=await rpc('amj_admin_comercial',{}); CM=x&&Array.isArray(x.contactos)?x:null }catch(e){ if(e.message==='ACCESS_DENIED') throw e; if(e.status===404) CM=null }
    const fresh=normalize(all), changed=new Set();
    for(const order of fresh){
      if(order.st==='on_way'&&awaitingQuoteApproval.has(order.id)) order.st='quote_sent';
    }
    if(O.length) fresh.forEach(o=>{ if(prevRev[o.id]!==o.rev) changed.add(o.id) });
    prevRev={}; fresh.forEach(o=>prevRev[o.id]=o.rev); O=fresh; computeTags();
    try{ T=await rpc('amj_admin_technicians',{}) }catch(e){ if(e.message==='ACCESS_DENIED') throw e }
    if(!ZN&&(T||[]).some(t=>'zona' in t)){ try{ ZN=(await rpc('amj_admin_tecnico_zona',{})).zonas }catch(e){ if(e.message==='ACCESS_DENIED') throw e } }
    try{ M=await rpc('amj_admin_materials_pending',{}) }catch(e){ if(e.message==='ACCESS_DENIED') throw e }
    try{
      VIG=await rpc('amj_admin_vigilancia',{});
      const awaitingAlerts=new Set(fresh.filter(o=>o.st==='quote_sent').map(o=>'aviso_op_atascada:AMJ-'+o.ref));
      if(Array.isArray(VIG)) VIG=VIG.filter(alert=>!awaitingAlerts.has(alert.clave)&&!pdResuelta(alert.clave)&&!apResuelta(alert.clave)&&!ieResuelta(alert.clave)&&!cmResuelta(alert.clave));
    }catch(e){ if(e.message==='ACCESS_DENIED') throw e; VIG=null }
    if(sec==='alertas'||US===undefined){ try{ const x=await rpc('amj_admin_uso_irregular',{}); US=x&&Array.isArray(x.por_tecnico)?x:null }catch(e){ if(e.message==='ACCESS_DENIED') throw e; if(e.status===404||US===undefined) US=null } }
    try{ DEC=new Set(await rpc('amj_admin_alertas_decididas',{})) }catch(e){ if(e.message==='ACCESS_DENIED') throw e; DEC=null }
    if(sec==='estado'||EA===undefined){ try{ const x=await rpc('amj_admin_estado_amj',{}); EA=x&&Array.isArray(x.conexiones)?x:null }catch(e){ if(e.message==='ACCESS_DENIED') throw e; if(e.status===404||EA===undefined) EA=null } }
    try{ RV=await rpc('amj_admin_reviews',{}) }catch(e){ if(e.message==='ACCESS_DENIED') throw e }
    if(sec==='pagos'||sec==='ingresos'||P===null){ try{ P=await rpc('amj_admin_payouts',{}) }catch(e){ P=null; if(e.message==='ACCESS_DENIED') throw e } }
    const toca=/^(inicio|cliente)$/.test(sec)&&Date.now()-disT>300000; /* Inicio y ficha de cliente: el dinero se relee cada 5 minutos */
    if(sec==='ingresos'||sec==='informes'||ING===null||toca){ if(toca){ disT=Date.now(); if(CTX) try{ CTX=Object.fromEntries((await rpc('amj_admin_informe_ordenes',{})||[]).map(x=>[x.id,x])) }catch(e){ if(e.message==='ACCESS_DENIED') throw e } } try{ ING=await rpc('amj_admin_ingresos',{}) }catch(e){ if(ING)ING={...ING,cotejo_bancario:null,posicion_economica:null}; if(e.message==='ACCESS_DENIED') throw e } }
    if(sec==='ingresos'&&!ingForm){
      try{
        const orders=await rpc('amj_admin_informe_ordenes',{});
        if(!Array.isArray(orders)) throw new Error('Contexto de órdenes incompleto');
        CTX=Object.fromEntries(orders.map(order=>[order.id,order]));
      }catch(e){
        if(e.message==='ACCESS_DENIED') throw e;
        CTX=null;
      }
    }
    if(sec==='materiales'||RH===null){ try{ RH=await rpc('amj_admin_receipts_history',{p_days:60}) }catch(e){ if(e.message==='ACCESS_DENIED') throw e } }
    lastOk=Date.now(); if(WARN) showErr(WARN); else $('err').hidden=true; if(sec==='ordenes'){render(changed);fillFilters()}
    /* Con el formulario de transferencia abierto no se repinta la sección: el refresco de 15 s
       no debe borrar ni desenfocar lo que Antonio está escribiendo. */
    if(!payForm&&!ingForm&&!(sec==='gastos'&&gastos.formulario)&&!(sec==='materiales'&&$('obody').querySelector('textarea'))) renderSec('auto');
  }catch(e){
    if(e.message==='ACCESS_DENIED'){ showErr('Esta cuenta no es de administración. Entra con la cuenta de administrador de AMJ.'); logout(); }
    else if(e.status===400||e.message==='NO_SESSION'){ logout(); }
    else showErr('Sin conexión con el servidor. Reintentando… (los datos de abajo pueden no estar al día)');
  }finally{ loading=false; liveLabel(); }
}
function showErr(m){ const e=$('err'); e.textContent=m; e.hidden=false }
function liveLabel(){ const s=Math.round((Date.now()-lastOk)/1000);
  [['live','livet'],['live2','livet2']].forEach(([a,b])=>{ $(a).className='live'+(!lastOk?' off':(s>60?' stale':'')); $(b).textContent=!lastOk?'Sin datos':(s<20?'En vivo · al día':'Actualizado hace '+(s<60?s+' s':Math.round(s/60)+' min')) }) }

/* ---------- pantalla ---------- */
const fmtT=s=>s?new Date(s).toLocaleString('es-ES',{timeZone:TZ,day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
const dur=m=>m===null?'—':(m>=60?Math.floor(m/60)+' h '+String(m%60).padStart(2,'0'):m+' min');
const grp=o=>(STATUS[o.st]||[])[2];
const has=(o,k)=>o.tags.some(t=>t[0]===k);
const VIEWS=[['ACTIVAS',[['new','Sin técnico',o=>grp(o)==='new'],['pend','Esperando al técnico',o=>grp(o)==='pend'],['run','En curso',o=>grp(o)==='run']]],
 ['CERRADAS',[['done','Terminadas',o=>o.st==='completed'],['canc','Canceladas',o=>o.st==='cancelled']]],
 ['SEGUIMIENTO',[['alert','Con aviso',o=>o.tags.some(t=>t[0]!=='test')&&o.st!=='cancelled'],['piso','Varias en un piso',o=>has(o,'piso')],['long','Horas largas',o=>has(o,'long')],['dup','Duplicadas',o=>has(o,'dup')]]],
 ['',[['all','Todas',()=>true]]]];
const VF={}; VIEWS.forEach(g=>g[1].forEach(v=>VF[v[0]]=v[2]));
const visible=o=>$('fp').checked||!o.test;
function fillFilters(){ [['ft',O.map(o=>o.tc).filter(Boolean)],['fs',O.map(o=>o.sv).filter(Boolean)],['fc',[...catalogCodes(),...O.map(o=>o.cl)]]].forEach(([id,vals])=>{
  const sel=$(id), cur=sel.value, first=sel.options[0].text, L=[...new Set(vals)].sort(); if(sel.dataset.l===JSON.stringify(L)) return; sel.dataset.l=JSON.stringify(L); sel.innerHTML=''; sel.add(new Option(first,''));
  L.forEach(v=>sel.add(new Option(v==='HELP'?'HELPHOUSING':v,v))); sel.value=cur }) }
function filtered(){ const q=$('q').value.toLowerCase(), fd=$('fd').value, today=todayStr();
  return O.filter(o=>visible(o)&&VF[view](o)
   &&(!q||['AMJ-'+o.ref,o.piso,o.work,o.ad,o.tc,o.sv,o.cust].join(' ').toLowerCase().includes(q))
   &&(!$('fc').value||o.cl===$('fc').value)&&(!$('ft').value||o.tc===$('ft').value)&&(!$('fs').value||o.sv===$('fs').value)
   &&(!fd||(fd==='today'?o.day===today:(new Date(today)-new Date(o.day))/864e5<Number(fd)))) }
function el(tag,cls,text){ const e=document.createElement(tag); if(cls) e.className=cls; if(text!=null) e.textContent=text; return e }
/* Sin parpadeo (Antonio, 25/12/2026): la actualización automática solo toca lo que ha cambiado.
   En «Órdenes», fila a fila; en las demás secciones, si los datos son los mismos no se vuelve a dibujar (como mucho, una vez por hora; en Técnicos y Alertas, cuando cambia un «hace X min»). */
const dibujado=new WeakMap();
function ponSolo(c,nuevos){ const antes=new Map(); [...c.childNodes].forEach(n=>{ const h=dibujado.get(n); if(h===undefined) return; if(!antes.has(h)) antes.set(h,[]); antes.get(h).push(n) });
  const fin=nuevos.map(n=>{ const h=n.outerHTML, v=(antes.get(h)||[]).shift(); if(!v) dibujado.set(n,h); return v||n }), quedan=new Set(fin);
  [...c.childNodes].forEach(n=>{ if(!quedan.has(n)) n.remove() }); let p=c.firstChild; fin.forEach(x=>{ if(x===p) p=p.nextSibling; else c.insertBefore(x,p) }) }
let secFirma='';
const firmaDatos=()=>JSON.stringify([sec,todayStr(),new Date().getHours(),O,T,M,VIG,DEC&&[...DEC],RV,P,ING,CTX,RH,PD,AP,IE,BN,FR,CE,CM,CP,FC,FCE,OCM,EA,WARN,TEST&&[...TEST],/tecnicos|alertas/.test(sec)&&O.filter(o=>o.tags.length||o.st==='in_progress').map(o=>[o.sa&&o.st==='in_progress'&&ago(o.sa),o.tags.map(t=>t[1])])],(k,v)=>k==='ahora'||k==='visto'?undefined:k==='tags'&&Array.isArray(v)?v.map(t=>t[0]):v);
function render(changed){
  const base=O.filter(visible), cnt=k=>base.filter(VF[k]).length;
  const chips=[];
  [['new','sin técnico','c-new'],['pend','esperando técnico','c-pend'],['run','en curso','c-run'],['done','terminadas','c-done'],['alert','con aviso','c-alert']].forEach(([k,l,c])=>{
    const e=el('div','chip '+c); e.append(el('b',null,cnt(k)),l); e.onclick=()=>{view=k;render()}; chips.push(e) }); ponSolo($('chips'),chips);
  const vw=[];
  VIEWS.forEach(([h,vs])=>{ if(h) vw.push(el('h4',null,h)); vs.forEach(([k,l])=>{ const e=el('div','v'+(view===k?' on':''),l); e.append(el('span',null,cnt(k))); e.onclick=()=>{view=k;render()}; vw.push(e) }) }); ponSolo($('views'),vw);
  const tb=[], rows=filtered();
  if(!rows.length){ const tr=el('tr'), td=el('td','empty',lastOk?'No hay órdenes en esta vista ahora mismo.':'Cargando órdenes…'); td.colSpan=6; tr.append(td); tb.push(tr) }
  rows.forEach(o=>{ const tr=el('tr','r'+(changed&&changed.has(o.id)?' flash':'')); tr.onclick=()=>openDr(O.find(x=>x.id===o.id)||o); /* la fila puede ser de una actualización anterior */
    const c=()=>{ const td=el('td'); tr.append(td); return td };
    let td=c(); td.append(el('div','ref','AMJ-'+o.ref), el('span','cl cl-'+(o.cl==='ENSO'||o.cl==='HELP'?o.cl:'X'), o.cl==='HELP'?'HELPHOUSING':o.cl));
    td=c(); td.append(el('div','t1',o.work||'(sin descripción)'), el('div','t2',[o.piso,o.sv,o.ad].filter(Boolean).join(' · ')));
    if(o.tags.length){ const tg=el('div','tags'); o.tags.forEach(([k,l])=>tg.append(el('span','tag tg-'+k,l))); td.append(tg) }
    const s=STATUS[o.st]||[o.st,'s-active']; c().append(el('span','b '+s[1],s[0]));
    c().textContent=o.tc||'Sin asignar'; c().textContent=fmtT(o.appt); c().textContent=o.st==='in_progress'&&o.sa?'En curso · '+ago(o.sa):dur(o.min);
    tb.push(tr) }); ponSolo($('tb'),tb);
}
function openDr(o){ const d=$('dr'); d.innerHTML=''; const h=el('div','dh');
  const x=el('button','x','×'); x.setAttribute('aria-label','Cerrar'); x.onclick=closeDr;
  const t=el('div',null,'AMJ-'+o.ref+(o.piso?' · '+o.piso:'')); t.style.cssText='font-size:12px;opacity:.8';
  const w=el('div',null,o.work||'(sin descripción)'); w.style.cssText='font-size:18px;font-weight:700;margin-top:4px'; h.append(x,t,w);
  const c=el('div','dc');
  [['Estado',(STATUS[o.st]||[o.st])[0]],['Cliente',(clName(o.cl)||o.cust||'—')+(o.oc?.clase==='particular'&&(o.oc.contacto||o.cust)?' · '+(o.oc.contacto||o.cust):'')],['Servicio',o.sv],['Dirección',o.ad],['Técnico',o.tc||'Sin asignar'],['Creada',fmtT(o.ca)],['Cita',fmtT(o.appt)],['Inicio',fmtT(o.sa)],['Fin',fmtT(o.fa)],['Tiempo de trabajo',dur(o.min)]]
   .forEach(([k,v])=>{ const r=el('div','row'); r.append(el('span',null,k),el('span',null,v)); c.append(r) });
  if(o.oc) c.append(ocBloque(o));
  [...ieBloque(o),...pdBloques(o),...apBloque(o)].forEach(x=>c.append(x));
  if(o.tags.length){ const tg=el('div','tags'); tg.style.marginTop='12px'; o.tags.forEach(([k,l])=>tg.append(el('span','tag tg-'+k,l))); c.append(tg) }
  if(o.report){ const r=el('div','note'); r.style.whiteSpace='pre-wrap'; r.textContent='Informe del técnico:\n'+o.report; c.append(r) }
  if(o.spotahome?.origin==='SPOTAHOME')c.append(card('Remuneración del técnico · Spotahome',['Concepto','Dato'],spCompRows(o.spotahome)));
  const extra=el('div','dx'); c.append(extra,controlPagos(o));
  if(o.test&&/\[PRUEBA SPOTAHOME /i.test(o.work||'')){
    c.append(el('div','note','Spotahome TEST · Asignación bloqueada. Sin desplazamiento.'));
    const sp=el('button','out','Abrir en FINANCE · Spotahome');
    sp.onclick=()=>{closeDr();window.AMJGestion.financeSP(o.id)};c.append(sp)
  }else if(orAcc(o)) c.append(orAcc(o));
  else c.append(el('div','note','Consulta las acciones disponibles en Gestionar órdenes.'));
  if(!o.test&&!LOCAL)c.append(finExpedienteReal(Number(o.ref)));
  d.append(h,c); d.classList.add('open'); $('sh').classList.add('on'); d.scrollTop=0; drCarga(o,extra) }
/* Cancelar y añadir fotos desde la ficha (29/12/2026, OK de Antonio a las 20:52). Lo hace gestion/gestion.js;
   al terminar se vuelve a leer la orden. Solo órdenes de la cuenta de AMJ sin cerrar: el servidor y gestion.js lo vuelven a comprobar. */
function orAcc(o){ const G=window.AMJGestion; if(!G||!G.cancelar||['draft','completed','cancelled'].includes(o.st)||!/^AMJ MAINTENANCE$/i.test((o.cust||'').trim())) return null;
  const x={id:o.id,reference:o.ref}, fin=async()=>{ const m=$('gx'); if(m) m.hidden=true; delete DRM[o.id]; delete DRV[o.id]; await load(); const n=O.find(z=>z.id===o.id); if(n&&drId===o.id) openDr(n) };
  const w=el('div','orac'); w.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin-top:12px'; const b=(t,f)=>{ const y=el('button','fcb',t); y.type='button'; y.onclick=f; w.append(y) };
  b('Añadir fotos o vídeos',()=>G.fotosOrden(x,fin)); b('Cancelar orden',()=>G.cancelar(x,fin)); return w }
/* ¿De quién es la orden? El servidor enseña qué cambia antes de guardar; con historial y deshacer. */
const ocAbre=id=>()=>{ CTX=undefined; const o=O.find(x=>x.id===id); if(o) openDr(o) }, ocNoToca='No se toca: el pago al técnico, las horas, las fotos, el informe del técnico ni las facturas emitidas.';
function ocBloque(o){ const w=el('section','card fcc'), x=o.oc; w.style.marginTop='12px'; const sin=x.clase==='sin_cliente';
  w.append(el('h3',null,sin?'Esta orden no tiene cliente':'De quién es: '+(x.clase==='contrato'?clName(x.prefijo)+' · '+o.piso:x.clase==='particular'?'Particular':'Interna de AMJ')));
  if(sin) w.append(el('p','fcm','No cuenta en ningún cupo ni sale en ningún informe.'));
  if(x.corregible){ const b=el('button',sin?'go':'fcb',sin?'Elegir de quién es':'Cambiar de quién es'); b.type='button'; b.onclick=()=>ocAbrir(o); w.append(b) }
  let vivo=true; (x.historial||[]).forEach(h=>{ const f=el('div','fcr'), t=el('div','fch1'); t.append(el('b',null,h.antes+' → '+h.despues),el('span','fcn',h.por+' · '+fmtT(h.en)+' · '+h.soporte)); f.append(t);
    if(h.deshecho_en) t.append(el('span','fcn re','Deshecho el '+fmtT(h.deshecho_en))); else if(vivo){ vivo=false; const b=el('button','fcb','Deshacer'); b.type='button'; b.onclick=()=>fcVentana({titulo:'Deshacer: de quién es AMJ-'+o.ref,cliente:o.work,actual:h.despues,campos:()=>{},valor:()=>({}),noToca:ocNoToca,rotuloTexto:'Motivo',ayudaTexto:'Por qué lo deshaces',minTexto:5,boton:'Deshacer cambio',alGuardar:ocAbre(o.id),pedir:(v,g,r,m)=>rpcW('amj_admin_orden_cliente_deshacer',{p_id:h.id,p_motivo:m,p_guardar:g,p_revision:r})}); f.append(b) } w.append(f) });
  return w }
function ocAbrir(o){ const id=nuevoId(), L=(FC||[]).filter(F=>F.prefijo&&(F.pisos||[]).length); let cl,cli,pi,w1,w2;
  const elige=(c,t,ops)=>{ const l=el('label','fcdl',t), s=el('select'); s.append(...ops.map(([v,n])=>{ const x=el('option',null,n); x.value=v; return x })); l.append(s); c.append(l); return [s,l] };
  const pisos=()=>{ const F=L.find(x=>x.prefijo===cli.value); pi.replaceChildren(...[['','Elige el piso']].concat((F?F.pisos:[]).filter(p=>p.estado!=='baja'&&p.estado!=='pendiente').sort((a,b)=>a.codigo.localeCompare(b.codigo)).map(p=>[p.codigo,p.codigo+' · '+p.direccion])).map(([v,n])=>{ const x=el('option',null,n); x.value=v; return x })) };
  return fcVentana({titulo:'¿De quién es AMJ-'+o.ref+'?',cliente:o.work+' · '+o.ad,actual:o.oc.clase==='sin_cliente'?'Sin cliente':OC_NOM[o.oc.clase],
    campos:c=>{ [cl]=elige(c,'Para quién es',[['contrato','Cliente con contrato'],['particular','Particular'],['interna','Interna de AMJ']].filter(([v])=>v!==o.oc.clase)); [cli,w1]=elige(c,'Cliente',[['','Elige el cliente']].concat(L.map(F=>[F.prefijo,F.nombre]))); [pi,w2]=elige(c,'Piso o lugar',[]); pisos();
      cli.addEventListener('input',pisos); cl.addEventListener('input',()=>{ w1.style.display=w2.style.display=cl.value==='contrato'?'':'none' }) },
    valor:()=>cl.value!=='contrato'?{clase:cl.value}:cli.value&&pi.value?{clase:'contrato',cliente:cli.value,piso:pi.value}:null,pista:'Elige el cliente y el piso para ver qué cambia en cada área.',noToca:ocNoToca,
    rotuloTexto:'Por qué',ayudaTexto:'Por ejemplo: visita a la oficina del cliente',minTexto:3,boton:'Guardar',alGuardar:ocAbre(o.id),pedir:(v,g,r,t)=>rpcW('amj_admin_orden_cliente',{p_id:id,p_orden:o.id,p_clase:v.clase,p_cliente:v.cliente||null,p_piso:v.piso||null,p_soporte:t,p_guardar:g,p_revision:r})}) }
/* ---------- Trabajos pendientes (AMJ-ARQ-006): lo que una visita dejó por hacer ----------
   El servidor dice qué hay, propone la orden que pudo resolverlo y enseña qué cambia antes de guardar.
   AMJ-ARQ-009: desde aquí nace la nueva visita, ya enlazada; si termina el trabajo, el servidor cierra el pendiente y anota el cobro aprobado. */
const PD_NO='No se toca: el cupo, FINANCE, el pago al técnico, los materiales, las fotos ni el informe del técnico.', pdDe=ref=>((PD||{}).pendientes||[]).find(x=>Number(x.ref)===Number(ref)), pdDias=n=>Number(n)===1?'1 día':n+' días';
const pdResuelta=k=>{ const m=/^aviso_op_pendiente_visita:AMJ-(\d+)/.exec(k||''); if(!m||!PD) return false; const x=pdDe(m[1]); return !x||!x.abierto||!!x.sigue||(!!x.espera&&pdEspera(x)<Number(PD.dias_espera||7)) };
const pdEspera=x=>Math.floor((Date.now()-new Date(x.espera))/864e5);
const pdListo=()=>{ CTX=undefined; IEO={}; const o=drId&&O.find(x=>x.id===drId); if(o) openDr(o); renderSec() };
function pdAbrir(x){ const id=nuevoId(); let co,en,w; const nuevo=PD&&PD.dias_espera, ops=[x.ordenes.length&&['orden','Se hizo en otra orden'],nuevo&&['hecho','Hecho, sin otra orden'],nuevo&&!x.espera&&!x.aprobada&&['espera','Esperando al cliente (sigue pendiente)'],['cliente','Lo hace el cliente'],['no_hace_falta','Ya no hace falta'],x.mismos.length&&['mismo','Es el mismo trabajo que otra orden pendiente']].filter(Boolean);
  const elige=(c,t)=>{ const l=el('label','fcdl',t), s=el('select'); l.append(s); c.append(l); return [s,l] }, pon=(s,L)=>s.replaceChildren(...L.map(([v,n])=>{ const o=el('option',null,n); o.value=v; return o }));
  const cambia=()=>{ const m=co.value, con=m==='orden'||m==='mismo'; w.style.display=con?'':'none'; if(!con) return; pon(en,m==='orden'?x.ordenes.map(z=>[z.id,'AMJ-'+z.ref+' · '+fmtD(z.fin)+' · '+z.trabajo]):x.mismos.map(z=>[z.id,'AMJ-'+z.ref+' · '+z.texto])); if(m==='orden'&&x.propuesta) en.value=x.propuesta.id };
  return fcVentana({titulo:'AMJ-'+x.ref+' · ¿Cómo está?',cliente:[x.cliente,x.piso,'visita del '+fmtD(x.visita)].filter(Boolean).join(' · '),actual:x.texto,
    campos:c=>{ [co]=elige(c,'Cómo está'); pon(co,[...(x.propuesta?[]:[['','Elige una']]),...ops]); [en,w]=elige(c,'Orden'); cambia(); co.addEventListener('input',cambia) },
    valor:()=>!co.value?null:{como:co.value,en:co.value==='orden'||co.value==='mismo'?en.value:null},pista:'Elige cómo está para ver qué cambia y qué leerá el cliente.',noToca:x.aprobada?PD_NO.replace(' FINANCE,',''):PD_NO,rotuloTexto:'Nota, solo para AMJ (el cliente no la lee)',ayudaTexto:'Por ejemplo: lo lleva su seguro',minTexto:()=>co.value==='no_hace_falta'?3:0,boton:'Guardar',alGuardar:pdListo,
    pedir:(v,g,r,t)=>rpcW('amj_admin_pendiente_resolver',{p_id:id,p_orden:x.id,p_como:v.como,p_en:v.en,p_motivo:t,p_guardar:g,p_revision:r})}) }
const pdDeshacer=(x,h)=>fcVentana({titulo:'Deshacer: pendiente de AMJ-'+x.ref,cliente:x.texto,actual:h.despues,campos:()=>{},valor:()=>({}),noToca:PD_NO,rotuloTexto:'Motivo',ayudaTexto:'Por qué lo deshaces',minTexto:5,boton:'Deshacer cambio',alGuardar:pdListo,pedir:(v,g,r,m)=>rpcW('amj_admin_pendiente_deshacer',{p_id:h.id,p_motivo:m,p_guardar:g,p_revision:r})});
const PD_SERV=['Fontanería','Electricidad','Mantenimiento general','Carpintería','Cerrajería','Climatización'], PD_VNO='No se toca: el pago al técnico, las órdenes cerradas, los informes enviados ni las facturas emitidas.', PD_EST={pending_review:'sin técnico',pending_assignment:'sin técnico',rejected:'rechazada, sin técnico',awaiting_technician:'asignada, sin aceptar',coordinating:'coordinando hora',scheduled:'aceptada',on_way:'en camino',in_progress:'en curso',completed:'terminada, falta redactar su informe'};
/* La orden sale rellena con lo pendiente. Se ve qué cambia antes de crearla; después se elige el técnico, como en cualquier orden. */
function pdVisita(x){ const id=nuevoId(); let sv,ds,fe,ho,hecha=null;
  const caja=(c,t,i)=>{ const l=el('label','fcdl',t); l.append(i); c.append(l); return i }, sel=(c,t,ops,v)=>{ const e=el('select'); ops.forEach(([a,n])=>{ const o=el('option',null,n); o.value=a; e.append(o) }); e.value=v; return caja(c,t,e) };
  return fcVentana({titulo:'Nueva visita · continúa AMJ-'+x.ref,cliente:[x.cliente,x.piso].filter(Boolean).join(' · '),actual:x.texto,
    campos:c=>{ sv=sel(c,'Servicio',PD_SERV.map(z=>[z,z]),PD_SERV.includes(x.servicio)?x.servicio:'Mantenimiento general'); ds=el('textarea'); ds.rows=3; ds.maxLength=2000; ds.value=x.aprobada&&apDe({id:x.id})?apDe({id:x.id}).texto:x.texto; caja(c,'Qué hay que hacer (lo lee el técnico)',ds);
      fe=el('input'); fe.type='date'; fe.min=todayStr(); caja(c,'Fecha',fe); ho=sel(c,'Hora',Array.from({length:48},(_,i)=>{ const h=String(i>>1).padStart(2,'0')+':'+(i%2?'30':'00'); return [h,h] }),'10:00') },
    valor:()=>!fe.value||ds.value.trim().length<5?null:{sv:sv.value,ds:ds.value.trim(),fe:fe.value,ho:ho.value},pista:'Elige el día para ver qué cambia en cada área.',noToca:PD_VNO,rotuloTexto:'Instrucciones de acceso',ayudaTexto:'Llaves, portero, teléfono del inquilino… (opcional)',minTexto:0,boton:'Crear la visita',
    alGuardar:()=>{ pdListo(); if(hecha&&window.AMJGestion) window.AMJGestion.asignar({id:hecha.id,reference:hecha.reference,status:hecha.status},()=>{ const m=document.getElementById('gx'); if(m) m.hidden=true; load() }) },
    pedir:async(v,g,r,t)=>{ const j=await rpcW('amj_admin_continuacion_crear',{p_event:id,p_origenes:[x.id],p_tipo:'continua',p_servicio:v.sv,p_descripcion:v.ds,p_fecha:v.fe,p_hora:v.ho,p_acceso:t,p_guardar:g,p_revision:r}); if(g) hecha=j; return j }}) }
function pdEnlazar(x,z){ const id=nuevoId(); return fcVentana({titulo:'AMJ-'+z.ref+' es la continuación de AMJ-'+x.ref,cliente:'AMJ-'+z.ref+' · '+z.trabajo,actual:x.texto,campos:c=>c.append(el('p','fcm','El texto de AMJ-'+z.ref+' no cambia: si no menciona este trabajo, avisa al técnico. Al terminar te pedirá confirmar si quedó hecho.')),valor:()=>({}),noToca:PD_VNO,rotuloTexto:'',ayudaTexto:'',minTexto:0,boton:'Enlazar',alGuardar:pdListo,pedir:(v,g,r)=>rpcW('amj_admin_continuacion_enlazar',{p_id:id,p_origen:x.id,p_destino:z.id,p_guardar:g,p_revision:r})}) }
const pdSoltar=x=>fcVentana({titulo:'Quitar el enlace entre AMJ-'+x.ref+' y AMJ-'+x.sigue.ref,cliente:x.texto,actual:'Nueva visita: AMJ-'+x.sigue.ref,campos:()=>{},valor:()=>({}),noToca:PD_VNO,rotuloTexto:'Motivo',ayudaTexto:'Por qué lo quitas',minTexto:5,boton:'Quitar enlace',alGuardar:pdListo,pedir:(v,g,r,m)=>rpcW('amj_admin_continuacion_deshacer',{p_id:x.sigue.enlace,p_motivo:m,p_guardar:g,p_revision:r})});
/* Los pasos posibles de un pendiente. Sin la función nueva en el servidor, solo «Resolver», como antes. */
function pdPasos(x){ const w=el('div','pdb2'), bt=(t,f,go,que)=>{ const b=el('button',go?'fcb go2':'fcb',t); b.type='button'; b.setAttribute('aria-label',(que||t)+(que?'':' para AMJ-'+x.ref)); b.onclick=e=>{ e.stopPropagation(); f() }; w.append(b) }, o=O.find(z=>z.id===x.id);
  if(x.candidatas&&!x.sigue&&x.piso&&x.prefijo){ x.candidatas.slice(0,2).forEach(z=>bt('Es AMJ-'+z.ref,()=>pdEnlazar(x,z),true,'AMJ-'+z.ref+' es la continuación de AMJ-'+x.ref)); if(x.espera&&AP&&o&&!apFin(o)) bt('Anotar respuesta',()=>apAbrir(apDe(o)||apNuevo(o)),true); if(!x.espera) bt('Nueva visita',()=>pdVisita(x),!!x.aprobada&&!x.candidatas.length&&!x.propuesta); if(!x.aprobada&&!x.espera&&!x.propuesta&&AP&&o&&!apFin(o)) bt('Pasar presupuesto',()=>apAbrir({...(apDe(o)||apNuevo(o)),texto:x.texto,por_hacer:true,pedida:true})) }
  if(x.sigue){ const q=O.find(z=>z.id===x.sigue.id); if(q) bt('Abrir AMJ-'+x.sigue.ref,()=>openDr(q),false,'Abrir AMJ-'+x.sigue.ref); if(x.sigue.estado!=='completed') bt('Quitar enlace',()=>pdSoltar(x)) } else w.append(pdBoton(x));
  return w }
const pdBoton=x=>{ const p=x.propuesta&&!x.espera, b=el('button',p?'fcb go2':'fcb',p?'Confirmar':'Resolver'); b.type='button'; b.setAttribute('aria-label',(p?'Confirmar':'Resolver')+' el pendiente de AMJ-'+x.ref); b.onclick=e=>{ e.stopPropagation(); pdAbrir(x) }; return b };
const pdPista=x=>x.sigue?el('span','fcn pdv','Nueva visita: AMJ-'+x.sigue.ref+' · '+(PD_EST[x.sigue.estado]||x.sigue.estado)+(x.sigue.fecha?' · '+fmtD(x.sigue.fecha):'')+(x.sigue.tecnico?' · '+x.sigue.tecnico:'')+(x.aprobada?' · presupuesto aprobado':'')+(x.sigue.confirmar?'. Al terminar, confirma si quedó hecho':'')):(x.candidatas||[]).length?el('span','fcn pda','AMJ-'+x.candidatas[0].ref+' está en marcha en este piso ('+x.candidatas[0].trabajo+'). ¿Es la continuación?'):x.aprobada?el('span','fcn pdv','Aprobado por el cliente el '+fmtD(x.aprobada)+'. Falta hacerlo.'):x.espera?el('span','fcn pda','Esperando al cliente desde el '+fmtD(x.espera)+(x.historial&&x.historial[0]&&x.historial[0].motivo?' · '+x.historial[0].motivo:'')):x.propuesta?el('span','fcn pdv','AMJ-'+x.propuesta.ref+' ('+fmtD(x.propuesta.fin)+'): '+x.propuesta.texto):x.intento?el('span','fcn pda','Se volvió el '+fmtD(x.intento.fin)+' (AMJ-'+x.intento.ref+') y no se pudo hacer. Sigue pendiente.'):null;
/* En la ficha: su propio pendiente y, si esta orden resolvió el de otra, cuál. */
function pdBloques(o){ const out=[], x=pdDe(o.ref);
  if(x){ const w=el('section','card fcc pdb'); w.append(el('h3',null,x.sigue?'Con nueva visita: AMJ-'+x.sigue.ref:x.aprobada?'Aprobado, falta la visita':x.espera?'Esperando al cliente':x.abierto?'Pendiente desde hace '+pdDias(x.dias):'Pendiente resuelto'),el('p',null,x.texto)); const p=pdPista(x); if(p) w.append(p); if(x.abierto) w.append(pdPasos(x));
    (x.historial||[]).forEach(h=>{ const f=el('div','fcr'), t=el('div','fch1'); t.append(el('b',null,h.despues),el('span','fcn',[h.por,fmtT(h.en),h.motivo].filter(Boolean).join(' · '))); f.append(t); if(h.deshecho_en) t.append(el('span','fcn re','Deshecho el '+fmtT(h.deshecho_en))); else if(h.vigente){ const b=el('button','fcb','Deshacer'); b.type='button'; b.onclick=()=>pdDeshacer(x,h); f.append(b) } w.append(f) }); out.push(w) }
  const suyos=((PD||{}).pendientes||[]).filter(y=>y.en_id===o.id||(y.sigue&&y.sigue.id===o.id)); if(suyos.length){ const w=el('section','card fcc pdb'); w.append(el('h3',null,'Enlazada con un pendiente')); suyos.forEach(y=>{ const f=el('div','fcr'), b=el('button','fcb','Abrir AMJ-'+y.ref), q=O.find(z=>z.id===y.id); b.type='button'; b.onclick=()=>q&&openDr(q); f.append(el('span',null,'AMJ-'+y.ref+' · '+y.texto),b); w.append(f) }); out.push(w) }
  return out }
function pdLista(){ const L=(PD||{}).pendientes||[], T=L.filter(x=>x.abierto), V=T.filter(x=>x.sigue), A=T.filter(x=>!x.sigue), W=A.filter(x=>x.espera), Q=A.filter(x=>x.propuesta&&!x.espera), N=A.filter(x=>!x.propuesta&&!x.espera), H=L.filter(x=>!x.abierto).reverse();
  const fila=x=>{ const f=el('div','pdf'), t=el('div','pdt'), k=el('button','pdk','AMJ-'+x.ref), o=O.find(z=>z.id===x.id), c=el('div','fcn'); k.type='button'; k.onclick=()=>o&&openDr(o); c.append(k,' · '+[x.cliente,x.piso,'visita del '+fmtD(x.visita),x.abierto?pdDias(x.dias):null].filter(Boolean).join(' · ')); t.append(c,el('div',null,x.texto)); const p=x.abierto?pdPista(x):el('span','fcn pdv',x.resuelto); if(p) t.append(p); f.append(t); if(x.abierto) f.append(pdPasos(x)); return f };
  const bl=(t,sub,l)=>{ const w=el('section','card fcc pdl'); w.append(el('h3',null,t),el('p','fcm',sub)); l.forEach(x=>w.append(fila(x))); return w };
  const out=[kpis([[N.length,'sin siguiente paso'],...(T.some(x=>x.candidatas)?[[V.length,'con nueva visita']]:[]),[Q.length,'quizá ya resueltos: confírmalo'],...(PD.dias_espera?[[W.length,'esperando al cliente']]:[]),[H.length,'resueltos']])];
  if(Q.length) out.push(bl('Quizá ya resueltos','Hubo otra visita al mismo piso por algo parecido. Si lo resolvió, confírmalo.',Q)); if(N.length) out.push(bl('Sin siguiente paso','Los más antiguos primero. A los '+(PD.dias||3)+' días sin resolver sale en Alertas.',N)); if(W.length) out.push(bl('Esperando al cliente','En el informe siguen como pendientes de su respuesta. A los '+PD.dias_espera+' días sin respuesta sale en Alertas.',W)); if(V.length) out.push(bl('Con nueva visita','Si la visita se creó para esto y termina el trabajo, el pendiente se cierra solo. Si se cancela o no se puede hacer, vuelve arriba.',V)); if(H.length) out.push(bl('Resueltos','Ábrelo para ver el historial o deshacer.',H));
  if(!L.length) out.push(el('div','empty','No hay ningún trabajo pendiente.')); return out }
/* Informe de UNA orden: el informe diario de su día con solo esa orden marcada (misma revisión del servidor). */
function repUna(n){ const o=n?real().find(x=>x.ref===n):null, hoy=todayStr(), va=()=>{ if(sec==='informes') renderSec(); else alGo('informes') };
  if(!o){ repMsg='No encuentro la orden AMJ-'+(n||'?')+' (o es una orden de prueba).'; va(); return } const c=repCierreAl(o,hoy); if(!c||repEstadoAl(o,hoy)==='cancelada'){ repMsg='AMJ-'+n+' todavía no está terminada: su informe se puede sacar en cuanto se cierre.'; va(); return }
  closeDr(); repPer='dia'; repDay=dayOf(c.t); repCl=repCli(o); repSel=new Set([o.id]); repView=true; if(INF_SRV) repAuto='vista'; repMsg='Informe de la orden AMJ-'+n+': es el informe del día '+repDay.split('-').reverse().join('/')+' con solo esta orden. Revísalo y pulsa «Enviar por email».'; va() }
/* ---------- Lo que sabe el cliente (AMJ-ARQ-010) ----------
   Cada informe enviado queda en la ficha de sus órdenes con lo que leyó el cliente y su PDF. Si después cambia algo, se decide aquí. */
const IE_NO='No se toca: los informes ya enviados, los importes de un periodo cerrado, el pago al técnico ni las facturas.', IE_CAM={trabajo:'el trabajo',pendiente:'lo pendiente',resultado:'si se pudo hacer',horas:'las horas',cancelada:'se ha anulado',reabierta:'se ha vuelto a abrir',terminada:'ya está terminada',otro_cliente:'es de otro cliente'};
const ieCam=o=>((IE||{}).cambiadas||[]).find(c=>c.order_id===o.id), ieTarde=c=>c.como==='proximo'&&Date.now()-new Date(c.decidido_en)>864e6;
const ieResuelta=k=>{ const m=/^informe_cambiado:AMJ-(\d+)$/.exec(k||''); if(!m||!IE) return false; const c=IE.cambiadas.find(x=>Number(x.referencia)===Number(m[1])); return !c||(!!c.como&&!ieTarde(c)) };
const ieNom=e=>(e.tipo==='diario'?'Informe del '+fcFecha(e.desde):({semanal:'Semanal',quincenal:'Quincenal',mensual:'Final de servicio'}[e.tipo]||e.tipo)+' · del '+fcFecha(e.desde)+' al '+fcFecha(e.hasta));
const ieBt=(t,f,go,que)=>{ const b=el('button',go?'fcb go2':'fcb',t); b.type='button'; if(que) b.setAttribute('aria-label',t+' '+que); b.onclick=e=>{ e.stopPropagation(); f() }; return b };
const iePdf=e=>e.pdf?ieBt('Ver el PDF enviado',()=>ieVer(e),false,'· '+ieNom(e)):el('span','fcn','El PDF está en la copia del correo de AMJ');
async function ieVer(e){ repSendClose(); const ov=el('div','rpm'), box=el('div','rpmb wide'), hd=el('div','rpmh'), x=el('button','out','✕ Cerrar'), st=el('div','rpms','Abriendo el PDF…'), host=el('div','rpmv'); ov.id='rpm'; x.onclick=repSendClose; hd.append(el('h3',null,'Lo que recibió el cliente'),x); box.append(hd,st,host); ov.append(box); document.body.append(ov);
  try{ const j=await repCall({accion:'ver_enviado',clave:e.clave}); if(!ov.isConnected) return; const u=Uint8Array.from(atob(j.pdf_b64),c=>c.charCodeAt(0)), url=URL.createObjectURL(new Blob([u],{type:'application/pdf'})); repLibera.push(url); const dl=el('a','rpmlk','Descargar este PDF'); dl.href=url; dl.download=j.archivo; st.replaceChildren(ieNom(e)+' · enviado el '+fmtT(e.enviado)+'. ',dl);
    try{ await repPdfView(u,host) }catch(q){ host.textContent='No se pudo mostrar aquí el PDF. Usa «Descargar este PDF».' } }
  catch(q){ st.textContent=q.message; st.className='rpms err' } }
const ieFila=(a,b)=>{ const w=el('div','iec'); [['Leyó el cliente',a],['Hoy',b]].forEach(([t,v])=>{ const d=el('div'); d.append(el('span','fcn',t),el('div',null,v||'Nada')); w.append(d) }); return w };
function ieDif(c){ const L=c.leyo||{}, H=c.hoy||{}, out=[], h=z=>z.inicio?fmtT(z.inicio)+' a '+fmtT(z.cierre):'—';
  if(c.cambios.includes('otro_cliente')) return [ieFila(L.texto,'La orden es de otro cliente: a este no le corresponde. Díselo tú; no se corrige en un informe.')];
  if(c.cambios.includes('terminada')) return [ieFila(/cancel|reject/.test(L.estado||'')?'La orden estaba anulada.':'La orden seguía en curso.',H.texto)];
  if(c.cambios.includes('cancelada')||c.cambios.includes('reabierta')) return [ieFila(L.texto,c.cambios.includes('cancelada')?'La orden está anulada.':'La orden se ha vuelto a abrir y sigue en curso.')];
  if(c.cambios.includes('trabajo')) out.push(ieFila(L.texto,H.texto)); if(c.cambios.includes('pendiente')) out.push(ieFila(L.pendiente_visto||L.pendiente,H.pendiente_visto||H.pendiente)); if(c.cambios.includes('resultado')) out.push(ieFila(L.sin_ejecucion?'Visita sin ejecución':'Trabajo ejecutado',H.sin_ejecucion?'Visita sin ejecución':'Trabajo ejecutado')); if(c.cambios.includes('horas')) out.push(ieFila(h(L),h(H))); return out }
function ieDecide(c,como,ahora){ const id=nuevoId(), o=O.find(z=>z.id===c.order_id); return fcVentana({titulo:'AMJ-'+c.referencia+' · '+(como==='no_hace_falta'?'No hace falta corregirlo':ahora?'Enviar la corrección ahora':'Corregirlo en el próximo informe'),cliente:[c.nombre||o&&clName(o.cl),c.inmueble,'enviado el '+fmtT(c.enviado_en)].filter(Boolean).join(' · '),actual:'Ha cambiado: '+c.cambios.map(z=>IE_CAM[z]||z).join(', '),
  campos:d=>{ d.append(...ieDif(c)); if(ahora) d.append(el('p','fcm','Al guardar se abre el informe de esta orden. Lo revisas y lo envías tú: no sale nada solo.')) },valor:()=>({}),noToca:IE_NO,rotuloTexto:como==='no_hace_falta'?'Por qué no hace falta':'Nota, solo para AMJ',ayudaTexto:como==='no_hace_falta'?'Por ejemplo: ya se lo he explicado por teléfono':'Opcional',minTexto:como==='no_hace_falta'?3:0,boton:ahora?'Guardar y abrir el informe':'Guardar',alGuardar:()=>{ pdListo(); if(ahora&&o) repUna(o.ref) },
  pedir:(v,g,r,t)=>rpcW('amj_admin_informe_corregir',{p_id:id,p_orden:c.order_id,p_como:como,p_motivo:t,p_guardar:g,p_revision:r})}) }
const ieDeshacer=(o,h)=>fcVentana({titulo:'Deshacer · AMJ-'+o.ref,cliente:clName(o.cl)||'',actual:h.como==='proximo'?'Se corrige en el próximo informe':'No hace falta corregirlo',campos:()=>{},valor:()=>({}),noToca:IE_NO,rotuloTexto:'Motivo',ayudaTexto:'Por qué lo deshaces',minTexto:5,boton:'Deshacer cambio',alGuardar:pdListo,pedir:(v,g,r,m)=>rpcW('amj_admin_informe_corregir_deshacer',{p_id:h.id,p_motivo:m,p_guardar:g,p_revision:r})});
function iePasos(c){ const w=el('div','pdb2'), o=O.find(z=>z.id===c.order_id), q='· AMJ-'+c.referencia, otro=c.cambios.includes('otro_cliente'), ya=c.estado==='completed'&&o&&!otro;
  if(!c.como){ if(!otro) w.append(ieBt('Corregir en el próximo',()=>ieDecide(c,'proximo'),true,q)); if(ya) w.append(ieBt('Enviarla ahora',()=>ieDecide(c,'proximo',true),false,q)); w.append(ieBt(otro?'Ya se lo he dicho':'No hace falta',()=>ieDecide(c,'no_hace_falta'),false,q)) } else if(c.como==='proximo'&&ya) w.append(ieBt('Enviarla ahora',()=>repUna(o.ref),false,q)); return w }
const ieEstado=c=>c.como==='proximo'?el('p','fcn pdv','Sale como corrección en el próximo informe.'):c.como?el('p','fcn','No hace falta corregirlo: '+(c.motivo||'')):null;
function ieBloque(o){ if(!IE||o.test||!o.cl) return []; const w=el('section','card fcc pdb'), pinta=x=>{ w.replaceChildren(el('h3',null,'Lo que sabe el cliente')); const c=x.cambio;
    if(!x.informes.length) w.append(el('p','fcn',o.st==='completed'?'Todavía no ha salido en ningún informe enviado.':'Saldrá en un informe cuando se termine.'));
    if(c){ w.append(el('p','pda','Ha cambiado después de enviar el informe del '+fmtT(c.enviado_en)+': '+c.cambios.map(z=>IE_CAM[z]||z).join(', ')+'.'),...ieDif(c)); const e=ieEstado(c); if(e) w.append(e); w.append(iePasos(c)) }
    x.informes.forEach(e=>{ const f=el('div','fcr'), t=el('div','fch1'); t.append(el('b',null,ieNom(e)+(e.corrige?' · corrección':'')),el('span','fcn','Enviado el '+fmtT(e.enviado)+(e.para&&e.para.length?' a '+e.para.join(', '):''))); if(e.leyo&&!c) t.append(el('span',null,e.leyo.texto||''),...(e.leyo.pendiente_visto?[el('span','fcn','Pendiente: '+e.leyo.pendiente_visto)]:[])); f.append(t); if(e.clave) f.append(iePdf(e)); w.append(f) });
    x.historial.forEach(h=>{ const f=el('div','fcr'), t=el('div','fch1'); t.append(el('b',null,h.como==='proximo'?'Se corrige en el próximo informe':'No hace falta corregirlo'),el('span','fcn',[h.por,fmtT(h.en),h.motivo].filter(Boolean).join(' · '))); f.append(t); if(h.deshecho_en) t.append(el('span','fcn re','Deshecho el '+fmtT(h.deshecho_en))); else if(h.enviada_en) t.append(el('span','fcn pdv','Corregido en el informe del '+fmtT(h.enviada_en))); else if(h.vigente) f.append(ieBt('Deshacer',()=>ieDeshacer(o,h))); else t.append(el('span','fcn','Ya no se aplica: la orden cambió después de decidirlo')); w.append(f) }) };
  if(IEO[o.id]) pinta(IEO[o.id]); else { w.append(el('h3',null,'Lo que sabe el cliente'),el('p','fcn','Cargando…')); rpc('amj_admin_informados',{p_orden:o.id}).then(x=>{ if(!x||!Array.isArray(x.informes)) throw 0; IEO[o.id]=x; pinta(x) }).catch(()=>w.replaceChildren(el('h3',null,'Lo que sabe el cliente'),el('p','fcn','No se ha podido leer del servidor. Cierra la ficha y vuelve a abrirla.'))) } return [w] }
let ieMsg='';
async function ieRecupera(files){ const F=[...files], res=[]; for(const [i,f] of F.entries()){ ieMsg='Guardando '+(i+1)+' de '+F.length+'…'; renderSec(); try{ const u=new Uint8Array(await f.arrayBuffer()); let b=''; for(let k=0;k<u.length;k+=32768) b+=String.fromCharCode(...u.subarray(k,k+32768)); await repCall({accion:'recuperar_enviado',pdf_b64:btoa(b)}); res.push('✔ '+f.name) }catch(e){ res.push('✕ '+f.name+': '+e.message) } } ieMsg=res.join('\n'); await load(); if(sec==='informes') renderSec() }
function ieLista(){ if(!IE) return []; const C=IE.cambiadas, S=IE.sin_informar, E=IE.envios, faltan=E.filter(e=>!e.pdf).length, num=(id,ref,mas)=>{ const o=O.find(z=>z.id===id), b=el('button','pdk','AMJ-'+ref+(mas||'')); b.type='button'; b.onclick=()=>o&&openDr(o); return b }, bl=(t,sub)=>{ const w=el('section','card fcc pdl'); w.append(el('h3',null,t),el('p','fcm',sub)); return w }, out=[];
  const pend=C.filter(c=>!c.como);
  if(C.length){ const w=bl('Cambiadas después de enviar','El cliente leyó otra cosa. Sale lo que cambia para él: trabajo, pendiente, horas o anulación.'); C.forEach(c=>{ const f=el('div','pdf'), t=el('div','pdt'), h=el('div','fcn'); h.append(num(c.order_id,c.referencia),' · '+[c.nombre,c.inmueble,'enviado el '+fmtT(c.enviado_en)].filter(Boolean).join(' · ')); t.append(h,...ieDif(c)); const e=ieEstado(c); if(e) t.append(e); f.append(t,iePasos(c)); w.append(f) }); out.push(w) }
  if(S.length){ const w=bl('Terminadas y sin informar','No han salido en ningún informe enviado y su semana ya se informó. El informe final del mes las incluye.'); S.forEach(x=>{ const f=el('div','pdf'), t=el('div','pdt'), h=el('div','fcn'); h.append(num(x.id,x.ref),' · '+[x.nombre,x.piso,'terminada el '+fmtD(x.fin)].filter(Boolean).join(' · ')); t.append(h,el('div',null,x.trabajo||'')); f.append(t); w.append(f) }); out.push(w) }
  const w=bl('Informes enviados','Cada uno con sus órdenes y el PDF que recibió el cliente.'); E.forEach(e=>{ const f=el('div','pdf'), t=el('div','pdt'), l=el('div','pdb2'), n=e.ordenes.filter(z=>z.cambio).length; t.append(el('b',null,(e.nombre||e.cliente)+' · '+ieNom(e)),el('span','fcn','Enviado el '+fmtT(e.enviado)+' a '+(e.para||[]).join(', ')+' · '+e.ordenes.length+(e.ordenes.length===1?' orden':' órdenes'))); e.ordenes.forEach(z=>l.append(num(z.id,z.ref,z.cambio?' · cambiada':z.corrige?' · corrección':''))); t.append(l); if(n) t.append(el('span','fcn pda',n===1?'1 ha cambiado':n+' han cambiado')); f.append(t,iePdf(e)); w.append(f) });
  if(!E.length) w.append(el('div','empty','Todavía no se ha enviado ninguno desde el Panel.'));
  if(faltan){ const i=el('input'); i.type='file'; i.accept='application/pdf'; i.multiple=true; i.hidden=true; i.onchange=()=>i.files.length&&ieRecupera(i.files); const p=el('div','pdf'), t=el('div','pdt'); t.append(el('span',null,(faltan===1?'Falta el PDF de 1 informe':'Faltan los PDF de '+faltan+' informes')+', de antes de empezar a guardarlos.'),el('span','fcn','Elige los archivos de tu correo. Solo entra el PDF exacto que se envió.')); p.append(t,ieBt('Recuperar PDF enviados',()=>i.click()),i); w.append(p) }
  if(ieMsg){ const m=el('p','fcn',ieMsg); m.setAttribute('role','status'); m.style.whiteSpace='pre-line'; w.append(m) } out.push(w);
  const k=kpis([[E.length,'informes enviados'],[pend.length,'cambiadas sin decidir'],[S.length,'terminadas sin informar']]); k.id='ie'; k.style.marginTop='18px'; return [k,...out] }
/* ---------- Comercial (AMJ-ARQ-011) ----------
   Una sola lista de contactos: web, llamada, WhatsApp, correo o captación. Cada uno con su estado, su siguiente paso y su fecha. El Panel no les escribe. */
const CM_EST={por_contactar:'Por contactar',nuevo:'Nuevo',conversacion:'En conversación',propuesta:'Propuesta enviada',ganado:'Ganado',perdido:'Perdido'}, CM_ORI={web:'web',llamada:'llamada',whatsapp:'WhatsApp',correo:'correo',captacion:'lista de captación',otro:'otro'}, CM_NO='No se toca: órdenes, FINANCE, informes ni la web. No se envía nada al contacto.';
const cmL=()=>((CM||{}).contactos||[]).filter(c=>!c.es_prueba), cmNom=c=>c.empresa||c.nombre, cmToca=c=>c.estado==='nuevo'||c.vencido, cmDe=k=>{ const m=/^comercial_\w+:([0-9a-f-]{36})$/.exec(k||''); return m?cmL().find(c=>c.id===m[1]):null };
const cmResuelta=k=>{ if(!CM||!/^comercial_/.test(k||'')) return false; if(!k.includes(':')) return !cmL().some(x=>x.estado==='nuevo'); const c=cmDe(k); return !c||(/^comercial_paso/.test(k)?!c.vencido:c.estado!=='nuevo') };
let cmId=null, cmQ='', cmMsg='';
const cmListo=id=>{ if(id) cmId=id; renderSec(); const c=cmId&&cmL().find(x=>x.id===cmId); if(!$('dr').classList.contains('open')) return; if(c) cmFicha(c); else { cmId=null; closeDr() } };
const cmBt=(t,f,go,que)=>{ const b=el('button',go?'fcb go2':'fcb',t); b.type='button'; if(que) b.setAttribute('aria-label',t+' · '+que); b.onclick=e=>{ e.stopPropagation(); f() }; return b };
const cmGuarda=(id,c,v,g,r,t)=>rpcW('amj_admin_comercial_guardar',{p_id:id,p_contacto:c,p_datos:v,p_nota:t||null,p_guardar:g,p_revision:r});
function cmCampo(c,t,k,e,v,tipo,ayuda){ const l=el('label','fcdl',t), i=el(tipo==='area'?'textarea':'input'); if(tipo==='area') i.rows=3; else i.type=tipo||'text'; if(v!=null) i.value=v; if(ayuda) i.placeholder=ayuda; l.append(i); c.append(l); e[k]=i; return l }
function cmElige(c,t,k,e,ops,v){ const l=el('label','fcdl',t), s=el('select'); ops.forEach(([a,b])=>{ const o=el('option',null,b); o.value=a; s.append(o) }); s.value=v; l.append(s); c.append(l); e[k]=s; return l }
/* Siguiente paso o cierre. Cada estado pide solo lo suyo. */
function cmPaso(c,est){ const id=nuevoId(), e={}, W={}; const cambia=()=>{ const x=e.estado.value, ab=x==='conversacion'||x==='propuesta'; W.paso.style.display=W.dia.style.display=ab?'':'none'; W.motivo.style.display=x==='perdido'?'':'none'; W.cliente.style.display=W.orden.style.display=x==='ganado'?'':'none' };
  return fcVentana({titulo:cmNom(c)+' · ¿Qué toca?',cliente:[c.empresa&&c.nombre,c.ciudad,CM_ORI[c.origen]+' · '+fmtD(c.entrada_at)].filter(Boolean).join(' · '),actual:CM_EST[c.estado]+(c.paso?' · '+c.paso+', el '+fcFecha(c.paso_fecha):''),
    campos:d=>{ cmElige(d,'Estado','estado',e,Object.entries(CM_EST),est||(c.estado==='nuevo'||c.estado==='por_contactar'?'conversacion':c.estado)); W.paso=cmCampo(d,'Qué toca','paso',e,c.paso,'text','Por ejemplo: llamar para cerrar la visita'); W.dia=cmCampo(d,'Cuándo','dia',e,c.paso_fecha,'date'); e.dia.min=CM.hoy; W.motivo=cmCampo(d,'Por qué no sale adelante','motivo',e,c.motivo); W.cliente=cmElige(d,'Es este cliente','cliente',e,[['','Ninguno: es una orden suelta'],...CM.clientes.map(k=>[k.codigo,k.nombre])],c.cliente||''); W.orden=cmCampo(d,'Número de su orden','orden',e,c.orden||c.orden_propuesta||'','text','AMJ-'); e.estado.addEventListener('input',cambia); cambia() },
    valor:()=>{ const x=e.estado.value, v={estado:x}; if(x==='conversacion'||x==='propuesta'){ if(e.paso.value.trim().length<3||!e.dia.value) return null; v.paso=e.paso.value.trim(); v.paso_fecha=e.dia.value } if(x==='perdido'){ if(e.motivo.value.trim().length<3) return null; v.motivo=e.motivo.value.trim() } if(x==='ganado'){ const n=e.orden.value.replace(/\D/g,''); if(!e.cliente.value&&!n) return null; v.cliente=e.cliente.value||null; v.orden=n||null } return v },
    pista:()=>({conversacion:'Escribe qué toca y el día.',propuesta:'Escribe qué toca y el día.',perdido:'Escribe el motivo.',ganado:'Elige el cliente o escribe su orden.'})[e.estado.value],noToca:CM_NO,rotuloTexto:'Nota, solo para AMJ',ayudaTexto:'Qué se ha hablado (opcional)',minTexto:0,miraTexto:true,boton:'Guardar',alGuardar:()=>cmListo(c.id),pedir:(v,g,r,t)=>cmGuarda(id,c.id,v,g,r,t)}) }
/* Añadir un contacto o corregir sus datos. */
function cmDatos(c){ const id=nuevoId(), cid=c?c.id:nuevoId(), e={}, K=[['empresa','Empresa'],['nombre','Persona'],['telefono','Teléfono','tel'],['email','Correo','email'],['ciudad','Ciudad'],['servicio','Servicio'],['web','Web'],['mensaje','Qué necesita','area']];
  return fcVentana({titulo:c?'Datos de '+cmNom(c):'Añadir contacto',cliente:c?CM_EST[c.estado]:'Una llamada, un WhatsApp o un correo',actual:'',campos:d=>{ if(!c) cmElige(d,'Cómo ha llegado','origen',e,[['llamada','Llamada'],['whatsapp','WhatsApp'],['correo','Correo'],['captacion','Lista de captación'],['otro','Otro']],'llamada'); K.forEach(([k,t,tipo])=>cmCampo(d,t,k,e,c&&c[k],tipo)) },
    valor:()=>{ const v={}; K.forEach(([k])=>{ const x=e[k].value.trim(); if(x!==String((c&&c[k])||'').trim()) v[k]=x }); if(!c){ if(!e.empresa.value.trim()&&!e.nombre.value.trim()) return null; v.origen=e.origen.value; if(v.origen==='captacion') v.estado='por_contactar' } return Object.keys(v).length?v:null },pista:c?'Cambia algún dato.':'Escribe la empresa o la persona.',noToca:CM_NO,rotuloTexto:'Nota, solo para AMJ',ayudaTexto:'Opcional',minTexto:0,boton:'Guardar',alGuardar:()=>cmListo(cid),pedir:(v,g,r,t)=>cmGuarda(id,cid,v,g,r,t)}) }
/* Hacerlo cliente: «Añadir cliente» sale relleno; al guardarlo, el contacto queda ganado y enlazado. */
function cmCliente(c){ const id=nuevoId(); clAbrir({nombre:cmNom(c),ciudad:c.ciudad,tras:async codigo=>{ const v={estado:'ganado',cliente:codigo}, t='Cliente dado de alta desde su contacto'; cmMsg='';
    try{ const p=await cmGuarda(id,c.id,v,false,null,t); await cmGuarda(id,c.id,v,true,p.revision,t); await load() }catch(q){ cmMsg='El cliente está creado, pero su contacto no se ha enlazado. Ábrelo, elige «Ganado» y selecciona el cliente.' } }}) }
const cmDeshacer=(c,h)=>fcVentana({titulo:'Deshacer · '+cmNom(c),cliente:h.resumen,actual:'',campos:()=>{},valor:()=>({}),noToca:CM_NO,rotuloTexto:'Motivo',ayudaTexto:'Por qué lo deshaces',minTexto:5,boton:'Deshacer cambio',alGuardar:()=>cmListo(c.id),pedir:(v,g,r,m)=>rpcW('amj_admin_comercial_deshacer',{p_id:h.id,p_motivo:m,p_guardar:g,p_revision:r})});
function cmFicha(c){ cmId=c.id; drId=null; const d=$('dr'); d.innerHTML=''; const h=el('div','dh'), x=el('button','x','×'), t=el('div',null,'Contacto · '+CM_EST[c.estado]), w=el('div',null,cmNom(c)), b=el('div','dc'); x.setAttribute('aria-label','Cerrar'); x.onclick=()=>{ cmId=null; closeDr() }; t.style.cssText='font-size:12px;opacity:.8'; w.style.cssText='font-size:18px;font-weight:700;margin-top:4px'; h.append(x,t,w);
  const enlace=(v,u)=>{ const a=el('a',null,v); a.href=u; return a }, web=/^https?:\/\//.test(c.web||'')?Object.assign(enlace(c.web.replace(/^https?:\/\/(www\.)?/,'').replace(/\/$/,''),c.web),{target:'_blank',rel:'noopener noreferrer'}):c.web;
  [['Persona',c.empresa&&c.nombre],['Teléfono',c.telefono&&enlace(c.telefono,'tel:'+c.telefono.replace(/[^\d+]/g,''))],['Correo',c.email&&enlace(c.email,'mailto:'+encodeURIComponent(c.email).replace('%40','@'))],['Ciudad',c.ciudad],['Tipo',c.tipo],['Servicio',c.servicio],['Inmueble',c.inmueble],['Web',web],['LinkedIn',/^https:\/\//.test(c.linkedin||'')?Object.assign(enlace('Abrir',c.linkedin),{target:'_blank',rel:'noopener noreferrer'}):null],['Prioridad',c.prioridad],['Llegó por',CM_ORI[c.origen]+' · '+fmtT(c.entrada_at)],['Cliente',c.cliente&&((CM.clientes.find(k=>k.codigo===c.cliente)||{}).nombre||c.cliente)],['Orden',c.orden&&'AMJ-'+c.orden],['Motivo',c.motivo]].forEach(([k,v])=>{ if(!v) return; const r=el('div','row'), s=el('span'); s.append(v); r.append(el('span',null,k),s); b.append(r) });
  [c.mensaje,c.notas].forEach((z,i)=>{ if(z){ const n=el('div','note',(i?'Notas: ':'')+z); n.style.whiteSpace='pre-wrap'; b.append(n) } });
  const s=el('section','card fcc pdb'), ab=c.estado==='conversacion'||c.estado==='propuesta', bs=el('div','pdb2'), cerr=c.estado==='ganado'||c.estado==='perdido'; s.append(el('h3',null,cerr?CM_EST[c.estado]:'Siguiente paso'),el('p',c.vencido||c.sin_respuesta?'pda':null,ab?(c.paso?c.paso+' · '+fcFecha(c.paso_fecha):'En marcha y sin siguiente paso.'):cerr?(c.motivo||(c.cliente||c.orden?'Enlazado':'Sin enlazar. Para elegir el cliente o la orden, pulsa «Reabrir» y vuelve a marcarlo como ganado.')):c.sin_respuesta?'Lleva más de un día laborable sin respuesta.':'Sin anotar.'));
  if(c.orden_propuesta) s.append(el('p','pdv','Ha contratado por la web: AMJ-'+c.orden_propuesta+'. Si es su trabajo, elige «Ganado».'));
  bs.append(cmBt(cerr?'Reabrir':ab?'Cambiar siguiente paso':'Poner siguiente paso',()=>cmPaso(c,cerr?'conversacion':null),!cerr)); if(!cerr){ if(FC&&FC.some(z=>z.alta_clientes)) bs.append(cmBt('Hacerlo cliente',()=>cmCliente(c))); bs.append(cmBt('Es una orden',()=>cmPaso(c,'ganado')),cmBt('No sale adelante',()=>cmPaso(c,'perdido'))) } bs.append(cmBt('Corregir datos',()=>cmDatos(c))); s.append(bs); b.append(s);
  const H=el('section','card fcc pdb'); H.append(el('h3',null,'Qué ha pasado')); (c.historial||[]).forEach(q=>{ const f=el('div','fcr'), z=el('div','fch1'); z.append(el('b',null,q.resumen),...(q.nota?[el('span',null,q.nota)]:[]),el('span','fcn',q.por+' · '+fmtT(q.en))); f.append(z); if(q.deshecho_en) z.append(el('span','fcn re','Deshecho el '+fmtT(q.deshecho_en))); else if(q.vigente) f.append(cmBt('Deshacer',()=>cmDeshacer(c,q))); H.append(f) }); const f0=el('div','fcr'); f0.append(el('span',null,'Entró el '+fmtT(c.entrada_at)+' · '+CM_ORI[c.origen])); H.append(f0); b.append(H); d.append(h,b); d.classList.add('open'); $('sh').classList.add('on') }
async function cmImporta(){ cmMsg='Trayendo la lista de Airtable…'; renderSec(); try{ const r=await fetch(SB+'/functions/v1/amj-admin-commercial-requests',{method:'POST',headers:{...(await authHdr()),'Content-Type':'application/json'},body:JSON.stringify({accion:'importar'})}), j=await r.json().catch(()=>({})); if(!r.ok||!j.ok) throw new Error(j.error||'HTTP '+r.status); cmMsg='✔ '+j.nuevos+' contactos traídos. En Airtable no se ha borrado nada.' }catch(e){ cmMsg='No se ha traído nada: '+e.message+'.' } await load(); renderSec() }
function cmLista(){ const T=cmL(), q=cmQ.trim().toLowerCase(), L=q?T.filter(c=>[c.empresa,c.nombre,c.ciudad,c.email,c.tipo,c.servicio].some(x=>String(x||'').toLowerCase().includes(q))):T, de=e=>L.filter(c=>c.estado===e&&!cmToca(c)), por=(a,b)=>String(a.prioridad||'Z').localeCompare(String(b.prioridad||'Z'))||cmNom(a).localeCompare(cmNom(b)), dia=(a,b)=>String(a.paso_fecha).localeCompare(String(b.paso_fecha));
  const fila=c=>{ const f=el('div','pdf'), t=el('div','pdt'), h=el('div','fcn'), k=el('button','pdk',cmNom(c)), bs=el('div','pdb2'); k.type='button'; k.onclick=()=>cmFicha(c); h.append(k,' · '+[c.ciudad,c.empresa&&c.nombre,c.tipo,c.estado==='por_contactar'?c.prioridad:CM_ORI[c.origen]+' · '+fmtD(c.entrada_at)].filter(Boolean).join(' · ')); t.append(h); const m=c.mensaje||c.notas; if(m&&c.estado!=='ganado'&&c.estado!=='perdido') t.append(el('div',null,m.length>180?m.slice(0,180)+'…':m));
    if(c.paso) t.append(el('span','fcn '+(c.vencido?'pda':'pdv'),c.paso+' · '+fcFecha(c.paso_fecha))); else if(c.vencido) t.append(el('span','fcn pda','En marcha y sin siguiente paso')); else if(c.estado==='nuevo') t.append(el('span','fcn pda',c.sin_respuesta?'Más de un día laborable sin respuesta':'Sin contestar')); else if(c.estado==='perdido') t.append(el('span','fcn',c.motivo)); else if(c.estado==='ganado') t.append(el('span','fcn pdv',c.cliente?'Cliente: '+((CM.clientes.find(z=>z.codigo===c.cliente)||{}).nombre||c.cliente):c.orden?'AMJ-'+c.orden:'Sin enlazar'));
    if(c.estado!=='ganado'&&c.estado!=='perdido') bs.append(cmBt(c.estado==='por_contactar'?'Anotar contacto':c.paso?'Cambiar paso':'Poner siguiente paso',()=>cmPaso(c),cmToca(c),cmNom(c))); bs.append(cmBt('Abrir',()=>cmFicha(c),false,cmNom(c))); f.append(t,bs); return f };
  const bl=(t,sub,l)=>{ const w=el('section','card fcc pdl'); w.append(el('h3',null,t),el('p','fcm',sub),...l.map(fila)); return w }, H=L.filter(cmToca), C=de('conversacion').sort(dia), P=de('propuesta').sort(dia), N=de('por_contactar').sort(por), X=[...de('ganado'),...de('perdido')];
  const barra=el('div','cmb'), s=el('input'), a=cmBt('Añadir contacto',()=>cmDatos(null),true); s.type='search'; s.placeholder='Buscar por nombre, ciudad o correo'; s.setAttribute('aria-label','Buscar contacto'); s.value=cmQ; s.oninput=()=>{ cmQ=s.value; renderSec() }; barra.append(s,a);
  const out=[kpis([[T.filter(cmToca).length,'hay que hacer algo'],[T.filter(c=>c.estado==='conversacion'||c.estado==='propuesta').length,'en marcha'],[T.filter(c=>c.estado==='por_contactar').length,'por contactar'],[T.filter(c=>c.estado==='ganado').length,'ganados']]),barra];
  if(!CM.importado){ const w=el('section','card fcc pdl'); w.append(el('h3',null,'Tu lista de Airtable'),el('p','fcm','Trae los contactos y la lista de captación. En Airtable no se borra nada y no se escribe a nadie.'),cmBt('Traer la lista de Airtable',cmImporta,true)); out.push(w) }
  if(cmMsg){ const m=el('div','repmsg',cmMsg); m.setAttribute('role','status'); out.push(m) }
  if(H.length) out.push(bl('Hay que hacer algo','Sin contestar, o con el día de su siguiente paso cumplido.',H)); if(C.length) out.push(bl('En conversación','Con su siguiente paso. Te avisa ese día.',C)); if(P.length) out.push(bl('Propuesta enviada','Esperando su respuesta.',P)); if(N.length) out.push(bl('Por contactar','Tu lista de captación. No avisa hasta que empieces con cada una.',N)); if(X.length) out.push(bl('Ganados y perdidos','No se borran. Se pueden reabrir.',X));
  if(!L.length) out.push(el('div','empty',q?'Nada coincide con la búsqueda.':'Todavía no hay contactos.')); return out }
/* ---------- El banco y las facturas recibidas (AMJ-ARQ-012) ----------
   El extracto entra por correo o desde aquí. FINANCE reconoce lo seguro, propone el resto y pregunta lo que no sabe. Solo lee: no mueve dinero. */
const BN_NO='No se toca: pagos a técnicos, órdenes, informes ni facturas emitidas. No se mueve dinero.', bnE=ct=>(ct<0?'−':'')+eur(Math.abs(ct)/100);
const BN_MOT={NO_CUADRA:'Los saldos no cuadran.',HAY_HUECO:'Faltan días entre este extracto y el anterior. Descárgalo desde una fecha anterior.',NO_COINCIDE:'Trae días ya leídos y no coinciden con el extracto anterior. Copia el mensaje de la alerta y pégamelo en el chat.',CUENTA_DESCONOCIDA:'Es de una cuenta que FINANCE no conoce.',ANTERIOR_AL_ULTIMO:'Ya hay uno más reciente.',NO_SE_LEE:'No se ha podido leer el PDF.',SIN_MOVIMIENTOS:'No trae movimientos.'};
let bnMsg='', bnSube=false, bnAnt=false;
const bnListo=()=>{ bnMsg='✔ Guardado.'; renderSec() }, bnPdf=(b64,n)=>{ const u=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)), a=el('a'); a.href=URL.createObjectURL(new Blob([u],{type:'application/pdf'})); a.download=/\.pdf$/i.test(n)?n:n+'.pdf'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),60000) };
const bnPide=(id,m,d,g,r)=>rpcW('amj_admin_banco_decidir',{p_id:id,p_mov:m.mov,p_datos:d,p_guardar:g,p_revision:r});
const bnResuelta=k=>{ if(!BN) return false; if(/^banco_decidir:/.test(k)) return !BN.por_decidir.some(m=>m.fin===k.slice(14)); if(/^banco_rechazado:/.test(k)){ const e=BN.extractos.find(x=>x.id===k.slice(16)); return !!e&&e.estado!=='rechazado' } return k==='factura_revisar'&&!BN.revisar.length };
/* ---------- Facturas recibidas y correos sin contestar (AMJ-ARQ-014, maqueta validada por Antonio el 27/12/2026) ----------
   El servidor aplica los controles y decide el color. El Panel los enseña. Nada se paga desde aquí y ningún correo sale sin pulsar. */
let frMsg='', frSec='', frOcupa=''; const frDe=e=>FR.facturas.filter(f=>f.estado===e), frN=f=>[f.emisor||'Sin emisor',f.numero&&'n.º '+f.numero].filter(Boolean).join(' · '), frE=ct=>ct==null?'sin importe':eur(ct/100);
const frPago=p=>'del '+fcFecha(p.fecha)+(p.concepto?' · '+p.concepto:''); const FR_ROJO={posible_pago:f=>['Puede que ya esté pagada',f.posible?'Hay un pago del mismo importe '+frPago(f.posible)+'. Mira si es de esta factura.':''],cuenta_distinta:f=>['La cuenta bancaria ha cambiado','Pide cobrar en la acabada en '+f.cuenta+'. Hasta ahora era la acabada en '+f.cuenta_antes+'. Llámale antes de pagar.'],cuenta_nueva:f=>['Primera vez que vemos su cuenta','Acaba en '+f.cuenta+'. Si la das por buena, las siguientes no preguntan.'],importe:f=>['El importe no cuadra','Pide '+frE(f.total_ct)+'. '+(f.debe_ct>0?'Según AMJ se le deben '+frE(f.debe_ct)+'.':'Según AMJ no se le debe nada.')],repetida:()=>['Puede estar repetida','Ya hay otra con el mismo número de este proveedor.'],proveedor_nuevo:()=>['Es la primera factura de este proveedor','Comprueba que ese trabajo o compra es de AMJ.']};
const FR_AMAR={proforma:'Es una proforma, no una factura',receptor:'No lleva el NIF de AMJ',sin_numero:'No tiene número',sin_fecha:'No tiene fecha',sin_total:'No se lee el total',sumas:'Las sumas no cuadran'};
const FR_ERR={SIN_CORREO_DEL_PROVEEDOR:'No tenemos su correo: la factura llegó reenviada o desde una dirección que no recibe. Pídesela tú.',NO_TOCA_CORRECCION:'Ya no hace falta pedirla. Actualiza.',CORREO_YA_ENVIADO:'El correo ya salió y no se puede deshacer.',YA_PAGADA:'Ya está pagada.',YA_DECIDIDA:'Ya estaba decidida. Actualiza.',SIN_CONFIRMAR:'No sabemos si ha salido. Espera 5 minutos y vuelve a pulsar: no se envía dos veces.',NO_ENVIADO:'El correo no ha salido. Vuelve a intentarlo.',ACCESS_DENIED:'Tu usuario no puede hacer esto.'};
async function frHaz(id,hacer,bien){ if(frOcupa) return; frOcupa=id; frMsg=''; frSec=sec; renderSec(); try{ const r=await hacer(); frMsg='✔ '+(typeof bien==='function'?bien(r):bien) }catch(e){ const k=Object.keys(FR_ERR).find(x=>(e.message||'').includes(x)); frMsg=k?FR_ERR[k]:'No se ha guardado. Vuelve a intentarlo.' } frOcupa=''; await load(); renderSec() }
const frDecide=(f,a,t)=>frHaz(f.id,()=>rpcW('amj_admin_factura_control_decidir',{p_id:f.id,p_accion:a}),t);
const frEnvia=f=>frHaz(f.id,async()=>{ const r=await fetch(SB+'/functions/v1/amj-factura-correccion',{method:'POST',headers:{...(await authHdr()),'Content-Type':'application/json'},body:JSON.stringify({id:f.id})}), j=await r.json().catch(()=>({})); if(!r.ok) throw new Error(j.error||'HTTP '+r.status); return j },r=>r.estado==='prueba'?'Prueba: aquí no sale ningún correo.':'Correo enviado a '+f.remitente+'.');
async function frPdf(f){ try{ const j=await bnFac(f.bandeja,'pdf'); bnPdf(j.pdf,j.nombre||'factura.pdf') }catch(e){ frSec=sec; frMsg='No se ha podido abrir el PDF.'; renderSec() } }
const frBloque=(cl,t,sub,L,vacio)=>{ const w=el('section','card fcc pdl'), h=el('h3',null,t+' · '+L.length); if(cl) h.classList.add(cl); w.append(h); if(sub) w.append(el('p','fcm',sub)); w.append(...(L.length?L:[el('p','fcm',vacio)])); return w };
const frFila=(cab,lin,bs)=>{ const f=el('div','pdf'), t=el('div','pdt'), h=el('div'); h.append(el('b',null,cab[0]),cab[1]?' · '+cab[1]:''); t.append(h,...lin.filter(Boolean)); const w=el('div','pdb2'); bs=bs.filter(Boolean); bs.forEach(b=>{ if(frOcupa) b.disabled=true }); w.append(...bs); f.append(t,w); return f };
const frAviso=(m)=>{ const d=el('div','repmsg',m); d.setAttribute('role','status'); return d };
function frLista(){ const R=frDe('rojo'), A=frDe('amarillo'), V=frDe('verde'), Y=FR.facturas.filter(f=>f.estado==='pagada_banco'||f.estado==='sola'), P=frDe('pedida'), N=frDe('no_pagar'), out=[kpis([[R.length,'decides tú'],[A.length,'mal hechas'],[V.length,'listas para pagar'],[Y.length,'no las pagues']])];
  const cab=f=>[f.emisor||'Sin emisor',[f.numero?'n.º '+f.numero:'sin número',f.fecha&&fcFecha(f.fecha),frE(f.total_ct)].filter(Boolean).join(' · ')], pdf=f=>f.bandeja&&cmBt('Ver PDF',()=>frPdf(f),false,frN(f)), lin=(c,t)=>el('div',c,t);
  const correo=f=>{ const d=el('div','frc'); d.append(el('div','fcn',f.remitente?'Correo para '+f.remitente+':':'Texto para pedirle la corrección:'),el('div','frt',f.correo)); return d }, pide=f=>f.correo&&f.remitente&&cmBt('Enviar este correo',()=>frEnvia(f),f.estado==='amarillo',frN(f)), mal=f=>f.amarillos.map(k=>lin('pda',FR_AMAR[k]||k)), ya=f=>f.pago&&!f.sola?lin('fcn mal','Ya la pagaste el '+fcFecha(f.pago.fecha)+'. No la pagues otra vez'):f.sola?lin('fcn','Este proveedor cobra solo, por tarjeta o recibo. No la pagues'):f.parte&&lin('pda','Le has pagado '+frE(f.parte.ct)+' desde el '+fcFecha(f.parte.desde)+'. Mira si era a cuenta de esta'), otro=f=>f.pago&&!f.sola&&cmBt('No es ese pago',()=>frDecide(f,'otro_pago','Anotado. Vuelve a la lista para que la decidas.'),false,frN(f));
  if(frSec!==sec) frMsg=''; if(!FR.activo) out.push(frAviso('El control está en pausa. Las facturas siguen entrando en Banco, como siempre.')); if(frMsg) out.push(frAviso(frMsg));
  out.push(frBloque('frr','Decides tú','No pagues ninguna de estas hasta decidirla.',R.map(f=>frFila(cab(f),[...f.rojos.flatMap(k=>{ const [t,d]=(FR_ROJO[k]||(()=>[k,'']))(f); return [lin('fcn mal',t),lin(null,d)] }),...mal(f),ya(f),f.correo&&correo(f)],[pdf(f),cmBt('Es correcta',()=>frDecide(f,'buena','Factura correcta. Queda lista para pagar.'),false,frN(f)),pide(f),cmBt('No pagar',()=>frDecide(f,'no_pagar','Anotado: no se paga.'),false,frN(f))])),'✓ Nada que decidir.'));
  out.push(frBloque('fra','Mal hechas','Hay que pedir otra. El correo sale solo si lo envías tú.',A.map(f=>frFila(cab(f),[...mal(f),ya(f),f.correo_estado==='fallido'&&lin('fcn mal','El correo no salió'),f.correo&&correo(f),!f.remitente&&lin('fcn','No tenemos su correo. Pídesela tú.')],[pdf(f),pide(f),cmBt('Darla por buena',()=>frDecide(f,'buena','Factura dada por buena.'),false,frN(f)),otro(f)])),'✓ Ninguna.'));
  out.push(frBloque('frv','Correctas, listas para pagar','Pagas en el banco como siempre.'+(FR.banco_hasta?' He mirado tus pagos hasta el '+fcFecha(FR.banco_hasta)+'; los posteriores no los veo hasta el próximo extracto.':''),V.map(f=>frFila(cab(f),[ya(f),f.cuenta&&lin('fcn','Cuenta acabada en '+f.cuenta),f.decidido_en&&lin('fcn',(f.otro_pago?'Dijiste que ese pago no era de esta factura el ':'La diste por buena el ')+fmtT(f.decidido_en))],[pdf(f),f.decidido_en&&cmBt('Deshacer',()=>frDecide(f,'deshacer','Deshecho.'),false,frN(f))])),'Ninguna pendiente de pago.'));
  if(Y.length) out.push(frBloque('frv','No las pagues','Ya pagadas, o de proveedores que cobran solos. Últimos 30 días.',Y.map(f=>frFila(cab(f),[ya(f)],[pdf(f),otro(f)])),''));
  if(P.length||N.length) out.push(frBloque('','Corrección pedida y no pagadas','Últimos 30 días.',[...P,...N].map(f=>frFila(cab(f),[lin('fcn'+(f.correo_estado==='fallido'?' mal':''),f.estado==='no_pagar'?'No se paga · '+fmtT(f.decidido_en):f.correo_estado==='enviado'?'Correo enviado el '+fmtT(f.correo_en)+(f.remitente?' a '+f.remitente:''):f.correo_estado==='fallido'?'El correo no salió':'Sin confirmar si el correo salió')],[pdf(f),f.estado==='pedida'&&f.correo_estado!=='enviado'&&cmBt('Volver a enviar',()=>frEnvia(f),true,frN(f)),f.correo_estado!=='enviado'&&cmBt('Deshacer',()=>frDecide(f,'deshacer','Deshecho.'),false,frN(f))])),''));
  out.push(frBloqueQue('Qué comprueba en cada factura',['Que va a nombre de A.M.J. con su NIF, B22635239','Que base más IVA, menos retención, da el total','Que no está repetida ni pagada ya en el banco','Que es una factura y no una proforma','Que el importe cuadra con lo que AMJ debe al técnico','Que la cuenta bancaria es la de siempre'])); return out }
const frBloqueQue=(t,L)=>{ const w=el('section','card fcc pdl'), u=el('ul','frq'); u.append(...L.map(x=>el('li',null,x))); w.append(el('h3',null,t),u); return w };
const ceCierra=(c,a,t)=>frHaz(c.hilo,()=>rpcW('amj_admin_correo_cerrar',{p_hilo:c.hilo,p_accion:a}),t), ceHace=s=>{ const h=Math.floor((Date.now()-new Date(s))/36e5); return h<48?h+' horas':Math.floor(h/24)+' días' }, ceQuien=d=>(/^\s*"?([^"<]+?)"?\s*</.exec(d||'')||[])[1]||d||'Sin remitente';
const ceAbrir=c=>{ const a=el('a','fcb go2 frl','Contestar en Gmail'); a.href='https://mail.google.com/a/amjmaintenance.es/#search/'+encodeURIComponent('rfc822msgid:'+c.mid); a.target='_blank'; a.rel='noopener'; a.setAttribute('aria-label','Contestar en Gmail a '+ceQuien(c.de)); return a };
function ceLista(){ if(frSec!==sec) frMsg=''; const L=CE.correos, out=[kpis([[L.length,L.length===1?'espera respuesta':'esperan respuesta'],[CE.horas+' h','plazo antes de avisar']])]; if(!CE.activo) out.push(frAviso('La vigilancia de correos está en pausa.')); if(frMsg) out.push(frAviso(frMsg));
  out.push(frBloque(L.length?'frr':'frv','Sin contestar','Clientes y Spotahome que llevan más de '+CE.horas+' horas esperando. Al contestar, desaparecen solos.',L.map(c=>frFila([ceQuien(c.de),c.buzon==='spotahome'?'Spotahome':'Clientes'],[el('div',null,c.asunto||'Sin asunto'),c.texto&&el('div','fcn',c.texto),el('div','fcn mal','Espera desde hace '+ceHace(c.recibido)+' · '+fmtT(c.recibido))],[c.mid&&ceAbrir(c),cmBt('Ya lo hablé por teléfono',()=>ceCierra(c,'telefono','Anotado: hablado por teléfono.'),false,ceQuien(c.de)),cmBt('No necesita respuesta',()=>ceCierra(c,'no_necesita','Anotado: no necesita respuesta.'),false,ceQuien(c.de))])),'✓ Todo contestado.'));
  if(CE.cerrados.length) out.push(frBloque('','Cerrados por ti','Últimos 7 días.',CE.cerrados.map(c=>frFila([ceQuien(c.de),c.asunto||'Sin asunto'],[el('div','fcn',(c.cierre==='telefono'?'Hablado por teléfono':'No necesitaba respuesta')+' · '+fmtT(c.en))],[cmBt('Deshacer',()=>ceCierra(c,'deshacer','Deshecho.'),false,ceQuien(c.de))])),''));
  out.push(frBloqueQue('No avisa de',['Publicidad y boletines','Respuestas automáticas','Avisos de Google','Solicitudes de visita de Spotahome: ya entran como orden'])); return out }
const frResuelta=k=>k==='factura_control'?!!FR&&!frDe('rojo').length:/^correo_espera:/.test(k)?!!CE&&!CE.correos.some(c=>c.hilo===k.slice(14)):/^factura_correo_fallido:/.test(k)&&!!FR&&!FR.facturas.some(f=>f.id===k.slice(23)&&f.correo_estado!=='enviado');
/* Qué dice FINANCE de un movimiento, en una frase. */
function bnProp(m){ const p=m.propuesta, d=p&&p.datos; if(!d) return null; if(d.tipo==='cobro') return 'Propone: cobro de '+clName(d.cliente)+' · factura '+d.documento; if(d.tipo==='factura'){ const f=BN.facturas.find(x=>x.id===d.bandeja); return 'Propone: factura '+(f?[f.numero,f.emisor].filter(Boolean).join(' de '):'recibida') } if(d.tipo==='gasto') return 'Propone: gasto · '+d.proveedor; return d.texto?'Propone: '+d.texto:null }
/* Decidir un movimiento. Cada opción pide solo lo suyo y enseña qué cambia antes de guardar. */
function bnDecide(m,quiere){ const id=nuevoId(), e={}, W={}, d=(m.propuesta||{}).datos||{}, ab=m.ct>0, st=m.uso==='stripe', tipo=quiere||d.tipo||'';
  const ops=[['','Elige una'],...(ab?[['cobro','Cobro de un cliente'],['devolucion','Devolución de una compra'],['reintegro','Dinero propio']]:[...(st?[]:[['factura','Pago de una factura recibida'],['orden','Compra para una orden'],['gasto','Gasto sin factura, de empresa o personal']]),['tributo','Hacienda o Seguridad Social'],['prestamo','Préstamo o financiación'],['devuelto','Traspaso o dinero devuelto'],['empresa','Otro pago de empresa']])];
  const cobr=BN.cobrables.filter(c=>c.ct===m.ct), fact=[...BN.facturas].sort((a,b)=>(b.total_ct===-m.ct)-(a.total_ct===-m.ct)), K={cobro:['cobro'],factura:['bandeja'],orden:['orden'],gasto:['proveedor','concepto','categoria','naturaleza']};
  const cambia=()=>{ const t=e.tipo.value, v=K[t]||(t?['texto']:[]); Object.keys(W).forEach(k=>{ W[k].style.display=v.includes(k)?'':'none' }); if(W.texto) W.texto.firstChild.textContent={tributo:'Qué impuesto o pago es',devolucion:'Qué se devuelve',reintegro:'De dónde viene',prestamo:'Qué préstamo',devuelto:'Qué es',empresa:'Qué es',personal:'Qué es'}[t]||'Qué es' };
  return fcVentana({titulo:bnE(m.ct)+' · ¿Qué es?',cliente:fcFecha(m.fecha)+' · ····'+m.fin+' · '+m.concepto,actual:'Por decidir'+(m.nota?' · '+m.nota:''),noToca:BN_NO,boton:'Guardar',minTexto:0,alGuardar:bnListo,
    campos:c=>{ cmElige(c,'Qué es','tipo',e,ops,ops.some(o=>o[0]===tipo)?tipo:'');
      if(ab){ W.cobro=cmElige(c,'Qué factura paga','cobro',e,[['',cobr.length?'Elige la factura':'Ninguna factura tiene ese importe exacto'],...cobr.map(x=>[JSON.stringify([x.cliente,x.documento,x.anotado]),clName(x.cliente)+' · '+x.documento+(x.anotado?' · cobro ya anotado':' · pendiente')])],''); const v=d.tipo==='cobro'&&cobr.find(x=>x.cliente===d.cliente&&x.documento===d.documento&&x.anotado===(d.anotado==='si')); if(v&&cobr.filter(x=>x.documento===v.documento).length===1) e.cobro.value=JSON.stringify([v.cliente,v.documento,v.anotado]) }
      else { if(!st){ W.bandeja=cmElige(c,'Qué factura','bandeja',e,[['',fact.length?'Elige la factura':'No hay facturas sin pagar'],...fact.map(f=>[f.id,[f.emisor,f.numero,f.total_ct!=null&&eur(f.total_ct/100)].filter(Boolean).join(' · ')])],d.bandeja||''); W.orden=cmCampo(c,'Número de la orden','orden',e,'','text','AMJ-'); W.proveedor=cmCampo(c,'Proveedor','proveedor',e,d.proveedor); W.concepto=cmCampo(c,'Concepto','concepto',e,d.concepto); W.categoria=cmElige(c,'Categoría','categoria',e,[['','Elige una'],...BN.categorias.map(x=>[x,x])],BN.categorias.includes(d.categoria)?d.categoria:''); W.naturaleza=cmElige(c,'De quién es','naturaleza',e,[['','Elige una'],['empresa','De la empresa'],['personal','Personal tuyo']],d.naturaleza||(/personal/i.test(d.concepto||'')?'personal':'')) } }
      W.texto=cmCampo(c,'Qué es','texto',e,d.texto); e.texto.maxLength=200; e.tipo.addEventListener('input',cambia); cambia() },
    valor:()=>{ const t=e.tipo.value, x=k=>e[k].value.trim(); if(!t) return null; if(t==='cobro'){ if(!x('cobro')) return null; const [a,b,n]=JSON.parse(x('cobro')); return {tipo:t,cliente:a,documento:b,anotado:n?'si':'no'} } if(t==='factura') return x('bandeja')?{tipo:t,bandeja:x('bandeja')}:null; if(t==='orden'){ const n=x('orden').replace(/\D/g,''); return n?{tipo:t,orden:n}:null } if(t==='gasto') return x('proveedor')&&x('concepto')&&x('categoria')&&x('naturaleza')?{tipo:t,proveedor:x('proveedor'),concepto:x('concepto'),categoria:x('categoria'),naturaleza:x('naturaleza')}:null; return x('texto').length>=3?{tipo:t,texto:x('texto')}:null },
    pista:()=>({'':'Elige qué es este movimiento.',cobro:cobr.length?'Elige la factura que paga.':'Si paga varias facturas a la vez, déjalo por decidir y dímelo en el chat.',factura:'Elige la factura.',orden:'Escribe el número de la orden.',gasto:'Escribe proveedor y concepto, y elige la categoría y de quién es.'})[e.tipo.value]||'Escribe qué es.',pedir:(v,g,r)=>bnPide(id,m,v,g,r)}) }
const bnDeshacer=x=>fcVentana({titulo:'Deshacer · '+bnE(x.ct),cliente:x.resumen,actual:'',campos:()=>{},valor:()=>({}),noToca:BN_NO,rotuloTexto:'Motivo',ayudaTexto:'Por qué lo deshaces',minTexto:5,boton:'Deshacer',alGuardar:bnListo,pedir:(v,g,r,m)=>rpcW('amj_admin_banco_deshacer',{p_id:x.id,p_motivo:m,p_guardar:g,p_revision:r})});
/* Ventanas que no pasan por la vista previa del servidor: dicen ellas mismas qué cambia. */
const bnSimple=(t,sub,ef,op,hacer)=>fcVentana({titulo:t,cliente:sub,actual:'',campos:op.campos||(()=>{}),valor:op.valor||(()=>({})),pista:op.pista,noToca:BN_NO,rotuloTexto:op.motivo?'Motivo':'',ayudaTexto:op.motivo?'Por qué':'',minTexto:op.motivo?5:0,boton:op.boton,alGuardar:bnListo,pedir:async(v,g,r,m)=>g?hacer(v,m):{efecto:ef,revision:'x'}});
const bnQuitar=x=>{ const no=x.estado==='rechazado'; return bnSimple(no?'Dar por visto':'Quitar este extracto',x.nombre,no?[{area:'Alertas',texto:'Deja de avisar. El extracto no entra'}]:[{area:'Banco',texto:'Vuelve el extracto anterior. Sus '+x.nuevos+' movimientos nuevos dejan de contar'},{area:'Cobros y gastos',texto:'No cambia nada. Si ya decidiste algo con él, antes hay que deshacerlo'}],{motivo:true,boton:no?'Dar por visto':'Quitar'},(v,m)=>rpcW('amj_admin_banco_extracto_quitar',{p_id:x.id,p_motivo:m})) };
const bnFac=(id,a,d)=>rpcW('amj_admin_factura_revisar',{p_id:id,p_accion:a,p_datos:d||{}}), bnFacN=f=>[f.emisor||'Sin emisor',f.numero].filter(Boolean).join(' · ');
async function bnVer(f){ try{ const j=await bnFac(f.id,'pdf'); bnPdf(j.pdf,j.nombre||'factura.pdf'); bnMsg='' }catch(e){ bnMsg=fcErr(e)||'No se ha podido abrir el PDF.' } renderSec() }
const bnVale=f=>bnSimple(f.total_ct==null?'Vale esta factura':'Vale la de '+eur(f.total_ct/100),bnFacN(f),[{area:'Facturas',texto:'Las otras con el mismo número se guardan como copia y dejan de contar. Si te equivocas, dímelo y la recupero'},{area:'Banco',texto:'No cambia nada'}],{boton:'Vale esta'},()=>bnFac(f.id,'vale'));
function bnImporte(f){ const e={}; return bnSimple('Completar la factura',bnFacN(f),[{area:'Facturas',texto:'Queda completa y puede buscar su pago en el banco'},{area:'Banco',texto:'No se marca como pagada'}],{boton:'Guardar',pista:'Escribe el total con IVA'+(f.numero?'.':' y el número.'),campos:c=>{ cmCampo(c,'Total con IVA (€)','n',e,f.total_ct==null?'':String(f.total_ct/100).replace('.',',')); e.n.inputMode='decimal'; if(!f.numero) cmCampo(c,'Número de factura','num',e,'') },valor:()=>{ const n=fcNum(e.n.value); return n>0&&(f.numero||e.num.value.trim())?{total_ct:Math.round(n*100),...(f.numero?{}:{numero:e.num.value.trim()})}:null }},v=>bnFac(f.id,'importe',v)) }
async function bnSubir(files){ if(!files.length||bnSube) return; bnSube=true; bnMsg='Leyendo…'; renderSec(); const L=[]; for(const f of files) try{ if(f.size>5242880) throw new Error('ocupa más de 5 MB'); const u=new Uint8Array(await f.arrayBuffer()); let b=''; for(let i=0;i<u.length;i+=16384) b+=String.fromCharCode(...u.subarray(i,i+16384));
    const r=await fetch(SB+'/functions/v1/amj-banco-extracto',{method:'POST',headers:{...(await authHdr()),'Content-Type':'application/json'},body:JSON.stringify({nombre:f.name,pdf:btoa(b)})}), j=await r.json().catch(()=>({})); if(!r.ok) throw new Error(j.error||'HTTP '+r.status);
    L.push(j.estado==='leido'?'✔ '+f.name+': '+(j.nuevos===1?'1 movimiento nuevo':j.nuevos+' movimientos nuevos')+', '+(j.automaticos===1?'1 reconocido':j.automaticos+' reconocidos')+' y '+j.por_decidir+' por decidir.':j.estado==='repetido'?f.name+': ya estaba.':j.estado==='rechazado'?f.name+': no ha entrado. '+(BN_MOT[j.motivo]||'No se ha podido leer.'):f.name+': no es un extracto de Santander.') }catch(e){ L.push(f.name+': no ha entrado, '+e.message+'.') }
  bnSube=false; bnMsg=L.join('\n'); await load(); renderSec() }
function bnLista(){ const T=BN.por_decidir, prop=T.filter(m=>m.propuesta&&bnProp(m)), nada=T.filter(m=>!prop.includes(m)), op=BN.cuentas.find(c=>c.uso==='operativa')||{}, bl=(t,sub,...l)=>{ const w=el('section','card fcc pdl'); w.append(el('h3',null,t)); if(sub) w.append(el('p','fcm',sub)); w.append(...l); return w };
  const fila=(cab,lin,bs)=>{ const f=el('div','pdf'), t=el('div','pdt'), h=el('div'); h.append(el('b',null,cab[0]),' · '+cab[1]); t.append(h,...lin.filter(Boolean).map(x=>typeof x==='string'?el('div',null,x):x)); const w=el('div','pdb2'); w.append(...bs); f.append(t,w); return f };
  const mv=m=>{ const p=bnProp(m), q=bnE(m.ct)+' del '+fcFecha(m.fecha); return fila([bnE(m.ct),fcFecha(m.fecha)+(m.uso==='stripe'?' · cuenta de Stripe':'')],[m.concepto,p&&el('span','fcn pdv',p),el('span','fcn'+(p?'':' pda'),(m.propuesta||{}).por||m.nota||'No lo reconoce')],p?[cmBt('Confirmar',()=>bnDecide(m),true,q),cmBt('Es otra cosa',()=>bnDecide({...m,propuesta:null}),false,q)]:[cmBt('Decir qué es',()=>bnDecide(m),true,q),...(m.ct<0&&m.uso!=='stripe'&&((m.propuesta||{}).datos||{}).tipo!=='tributo'?[cmBt('Es de una orden',()=>bnDecide(m,'orden'),false,q)]:[])]) };
  const sub=el('input'), bs=cmBt(bnSube?'Leyendo…':'Subir extracto',()=>sub.click(),true); sub.type='file'; sub.accept='application/pdf'; sub.multiple=true; sub.hidden=true; sub.setAttribute('aria-label','Extracto en PDF'); sub.onchange=()=>bnSubir([...sub.files]); bs.disabled=bnSube; bs.style.margin='4px 0 0';
  const k=kpis([[op.real_ct==null?'Sin dato':eur(op.real_ct/100),op.hasta?'saldo real · '+fmtT(op.emitido_en):'saldo real'],[op.disponible_ct==null?'Sin dato':eur(op.disponible_ct/100),'disponible en ese momento'],[op.dias==null?'—':op.dias===0?'Hoy':op.dias===1?'1 día':op.dias+' días','desde el último extracto'],[T.length,'por decidir']]); k.style.marginTop='14px'; const out=[k];
  if(bnMsg){ const m=el('div','repmsg',bnMsg); m.style.whiteSpace='pre-line'; m.setAttribute('role','status'); out.push(m) }
  out.push(bl('Meter un extracto','Descarga en Santander el PDF de movimientos y envíalo a amjfacility@gmail.com desde esa misma cuenta. O súbelo aquí. Uno por cuenta.',...BN.cuentas.map(c=>{ const f=el('div','fcn'+(c.dias==null||c.dias>=7?' pda':'')); f.textContent='····'+c.fin+' · '+c.nombre+' · '+(c.emitido_en?'último del '+fmtT(c.emitido_en):'todavía sin extracto'); return f }),bs,sub));
  if(prop.length) out.push(bl('Propuestos · '+prop.length,'FINANCE cree que sabe qué son. Confírmalos tú.',...prop.map(mv))); if(nada.length) out.push(bl('Por decidir · '+nada.length,'No los reconoce y te pregunta.',...nada.map(mv))); if(!T.length) out.push(el('div','empty','✓ No hay movimientos por decidir'));
  if(BN.revisar.length) out.push(bl('Facturas recibidas por revisar · '+BN.revisar.length,'Del correo. Apuntar una factura no la paga.',...BN.revisar.map(f=>{ const n=bnFacN(f)+(f.total_ct!=null?' · '+eur(f.total_ct/100):''); return fila([f.emisor||'Sin emisor',[f.numero||'sin número',f.fecha&&fcFecha(f.fecha),f.total_ct!=null&&eur(f.total_ct/100)].filter(Boolean).join(' · ')],[el('span','fcn pda',{mismo_numero:'Hay otra con el mismo número. Elige cuál vale',sin_importe:'Falta el importe',sin_numero:'Falta el número'}[f.motivo])],[...(f.pdf?[cmBt('Ver PDF',()=>bnVer(f),false,n)]:[]),f.motivo==='mismo_numero'?cmBt('Vale esta',()=>bnVale(f),true,n):cmBt('Completar',()=>bnImporte(f),true,n)]) })));
  const vis=BN.decididos.filter(x=>!x.deshecho_en); if(BN.decididos.length) out.push(bl('Decididos · '+vis.length,'Los últimos. Se pueden deshacer uno a uno.',...BN.decididos.map(x=>fila([bnE(x.ct),fcFecha(x.fecha)+' · '+x.resumen],[x.concepto,el('span','fcn'+(x.deshecho_en?' re':''),x.deshecho_en?'Deshecho el '+fmtT(x.deshecho_en):x.automatico?'Reconocido solo':'Confirmado por ti')],x.deshecho_en?[]:[cmBt('Deshacer',()=>bnDeshacer(x),false,bnE(x.ct)+' del '+fcFecha(x.fecha))]))));
  if(BN.stripe.length) out.push(bl('Transferencias de Stripe','De Stripe a la cuenta ····4403.',...BN.stripe.map(x=>{ const si=x.estado==='abono_bancario_identificado'; return fila([eur(x.importe_ct/100),'llegada '+fcFecha(x.llegada)],[el('span','fcn '+(si?'pdv':'pda'),si?'Está en el banco':x.estado==='remesa_no_pagada'?'Stripe aún no la ha enviado':x.estado==='remesa_manual_requiere_desglose'?'Enviada a mano desde Stripe: falta su desglose':x.estado==='referencia_bancaria_ambigua'?'Hay más de un ingreso que podría ser':'Todavía no aparece en el extracto')],[]) })));
  if(BN.extractos.length){ const ult={}; out.push(bl('Extractos recibidos',null,...BN.extractos.map(x=>{ const pr=x.estado==='leido'&&!ult[x.fin]; if(x.estado==='leido') ult[x.fin]=1; return fila([x.nombre,fmtT(x.recibido)+' · '+(x.origen==='correo'?'por correo':'desde el Panel')],[el('span','fcn'+(x.estado==='rechazado'?' pda':''),x.estado==='leido'?'Leído · '+(x.nuevos===1?'1 movimiento nuevo':x.nuevos+' movimientos nuevos'):x.estado==='quitado'?'Quitado':'No ha entrado. '+(BN_MOT[x.motivo]||'No se ha podido leer.'))],pr?[cmBt('Quitar',()=>bnQuitar(x),false,x.nombre)]:x.estado==='rechazado'?[cmBt('Dar por visto',()=>bnQuitar(x),false,x.nombre)]:[]) }))) }
  return out }
/* ---------- Presupuestos por aprobar (AMJ-ARQ-007): el «sí» del cliente se anota una vez ----------
   Orden, informes, Materiales, FINANCE y Alertas leen la misma respuesta del servidor. Se ve qué cambia antes de guardar y se puede deshacer. */
const AP_NO='No se toca: el pago al técnico, las horas, las fotos ni las facturas emitidas.', AP_MED=[['correo','Correo'],['whatsapp','WhatsApp'],['telefono','Teléfono'],['en_persona','En persona']], apCasos=()=>(AP||{}).casos||[], apDe=o=>apCasos().find(c=>c.orden===o.id), apFin=o=>((AP||{}).finance||[]).find(q=>q.orden===o.id&&q.estado!=='rechazado');
const apClave=k=>{ const m=/^aprobacion(_espera)?:(?:AMJ-(\d+)|(.+))$/.exec(k||''); return m&&AP?{espera:!!m[1],c:apCasos().find(c=>m[2]?Number(c.ref)===Number(m[2]):c.extra===m[3])}:null }, apResuelta=k=>{ const a=apClave(k); return !!a&&(!a.c||a.c.grupo!==(a.espera?'espera':'extra')) };
const apImp=n=>n==null?'falta el importe':eur(n)+' sin IVA', apQuien=c=>c.ref?'AMJ-'+c.ref:'Sin orden';
const apNuevo=o=>({orden:o.id,extra:null,ref:o.ref,prefijo:o.cl,cliente:clName(o.cl),piso:o.piso,texto:o.work,importe:null,tipo:'trabajo',grupo:'nada',historial:[]});
function apAbrir(c){ const id=nuevoId(), cl=((AP||{}).clientes||[]).find(x=>x.prefijo===c.prefijo)||{}, vig=(c.historial||[]).find(h=>h.vigente); let re,ti,he,co,im,qu,di,me,pr,W={};
  const caja=(d,t,i,k,ayuda)=>{ const l=el('label','fcdl',t); l.append(i); if(ayuda) l.append(el('span','fcn',ayuda)); d.append(l); W[k]=l; return i }, sel=(d,t,ops,k)=>{ const s=el('select'); ops.forEach(([v,n])=>{ const o=el('option',null,n); o.value=v; s.append(o) }); return caja(d,t,s,k) }, inp=(d,t,tipo,v,k,ph,ayuda)=>{ const i=el('input'); i.type=tipo; if(v!=null) i.value=v; if(ph) i.placeholder=ph; if(tipo==='text') i.maxLength=k==='pr'?500:k==='co'?300:120; return caja(d,t,i,k,ayuda) };
  const cambia=()=>{ const r=re.value, p=r==='pedida'; ['qu','me','pr'].forEach(k=>{ W[k].style.display=!r||p?'none':'' }); if(r==='rechazada') W.pr.style.display='none'; if(he) W.he.style.display=r==='aprobada'&&(!ti||ti.value==='trabajo')?'':'none'; [...me.options].forEach(o=>{ const no=r==='aprobada'&&cl.por_escrito&&(o.value==='telefono'||o.value==='en_persona'); o.hidden=o.disabled=no; if(no&&me.value===o.value) me.value='correo' }) };
  const falta=()=>!re.value?'Elige qué ha contestado para ver qué cambia en cada área.':co.value.trim().length<3?'Escribe qué se le ha presupuestado.':'Escribe el importe sin IVA para ver qué cambia.';
  return fcVentana({titulo:apQuien(c)+' · ¿Qué ha contestado el cliente?',cliente:[c.cliente,c.piso].filter(Boolean).join(' · '),actual:vig?vig.despues+' · '+vig.concepto:'Sin aprobación anotada',
    campos:d=>{ re=sel(d,'Respuesta',[['','Elige una'],['aprobada','Sí, lo aprueba'],['rechazada','No lo aprueba'],...(vig&&vig.estado==='pedida'?[]:[['pedida','Ya se lo he pedido y espero respuesta']])],'re'); if(!c.extra&&cl.limite!=null){ ti=sel(d,'Qué aprueba',[['material','Solo el material (más de '+eur(cl.limite)+')'],['trabajo','El trabajo completo']],'ti'); ti.value=c.tipo; ti.addEventListener('input',()=>cambia()) } if(c.pedida){ re.value='pedida'; if(ti) ti.value='trabajo' } if(c.por_hacer) he=sel(d,'¿Está hecho ese trabajo?',[['','Falta hacerlo'],['1','Ya está hecho: lo pendiente es otra cosa']],'he');
      co=inp(d,'Qué se le ha presupuestado','text',c.texto,'co',null,'Si queda por hacer, el cliente lo lee así en su informe.'); im=inp(d,'Importe sin IVA (€)','text',c.importe==null?'':String(c.importe).replace('.',','),'im'); im.inputMode='decimal'; qu=inp(d,'Quién contestó','text',null,'qu','Nombre'); di=inp(d,'Qué día','date',AP.hoy,'di'); di.max=AP.hoy; me=sel(d,'Por dónde',AP_MED,'me'); pr=inp(d,'Prueba','text',null,'pr','Enlace al correo o texto del mensaje',cl.por_escrito?'Obligatoria: el contrato pide que lo apruebe por escrito.':'Si no la hay, queda anotado sin prueba.'); re.addEventListener('input',cambia); cambia() },
    valor:()=>{ const n=im.value.trim()?payNum(im.value):null, r=re.value; if(!r||co.value.trim().length<3||(r==='aprobada'&&!(n>0))||(n!=null&&!(n>0))||!di.value) return null; const p=r==='pedida'; return {r,t:ti?ti.value:'trabajo',h:!!(he&&he.value&&r==='aprobada'),c:co.value.trim(),n,q:p?null:qu.value.trim(),d:di.value,m:p?null:me.value,p:r==='aprobada'?pr.value.trim():null} },pista:falta,noToca:AP_NO,
    rotuloTexto:'Nota o motivo, solo para AMJ',ayudaTexto:'Si no lo aprueba, por qué',minTexto:()=>re.value==='rechazada'?3:0,boton:'Guardar',alGuardar:pdListo,
    pedir:(v,g,r,t)=>rpcW('amj_admin_aprobacion_guardar',{p_id:id,p_orden:c.orden,p_extra:c.orden?null:c.extra,p_tipo:v.t,p_estado:v.r,p_concepto:v.c,p_importe:v.n,p_quien:v.q,p_dia:v.d,p_medio:v.m,p_prueba:v.p,p_motivo:t,p_hecho:v.h,p_guardar:g,p_revision:r})}) }
const apDeshacer=(c,h)=>fcVentana({titulo:'Deshacer: respuesta del cliente · '+apQuien(c),cliente:h.concepto,actual:h.despues,campos:()=>{},valor:()=>({}),noToca:AP_NO,rotuloTexto:'Motivo',ayudaTexto:'Por qué lo deshaces',minTexto:5,boton:'Deshacer cambio',alGuardar:pdListo,pedir:(v,g,r,m)=>rpcW('amj_admin_aprobacion_deshacer',{p_id:h.id,p_motivo:m,p_guardar:g,p_revision:r})});
const apBoton=c=>{ const t=c.grupo==='espera'?'Anotar respuesta':'Anotar aprobación', b=el('button','fcb'+(c.grupo==='espera'?' go2':''),t); b.type='button'; b.setAttribute('aria-label',t+' de '+(c.ref?'AMJ-'+c.ref:c.texto)); b.onclick=e=>{ e.stopPropagation(); apAbrir(c) }; return b };
const apDetalle=h=>[h.quien,h.dia&&fcFecha(h.dia),h.medio&&(AP_MED.find(m=>m[0]===h.medio)||[])[1],h.estado==='aprobada'?h.prueba||'sin prueba escrita':null,h.motivo].filter(Boolean).join(' · ');
const apHist=c=>(c.historial||[]).map(h=>{ const f=el('div','fcr'), t=el('div','fch1'); t.append(el('b',null,h.despues),el('span','fcn',h.concepto),el('span','fcn',apDetalle(h)),el('span','fcn','Anotado por '+h.por+' el '+fmtT(h.en))); f.append(t); if(h.deshecho_en) t.append(el('span','fcn re','Deshecho el '+fmtT(h.deshecho_en))); else if(h.usada) t.append(el('span','fcn','Ya facturado o informado al cliente: no se deshace')); else if(h.vigente){ const b=el('button','fcb','Deshacer'); b.type='button'; b.onclick=()=>apDeshacer(c,h); f.append(b) } return f });
/* En la ficha de la orden: la misma respuesta. */
function apBloque(o){ if(!AP||!o.cl||o.test||o.st==='cancelled'||(o.oc&&o.oc.clase!=='contrato')) return []; const q=apFin(o), w=el('section','card fcc pdb');
  if(q){ w.append(el('h3',null,'Presupuesto '+q.numero),el('p','fcn',({borrador:'En borrador',preparado:'Preparado, sin enviar',enviado:'Enviado: falta la respuesta',aceptado:'Aprobado por el cliente',convertido:'Aprobado y pasado a FINANCE'})[q.estado]+' · '+eur(q.importe)+' sin IVA. Se lleva en FINANCE › Presupuestos.')); return [w] }
  const c=apDe(o)||apNuevo(o), vig=(c.historial||[]).find(h=>h.vigente); w.append(el('h3',null,vig?({pedida:'Presupuesto: esperando al cliente',aprobada:'Presupuesto aprobado por el cliente',rechazada:'Presupuesto no aprobado'})[vig.estado]:'Aprobación del cliente'));
  if(!vig) w.append(el('p','fcn'+(c.grupo==='extra'?' pda':''),c.grupo==='extra'?'El extra de '+eur(c.extra_importe)+(c.cobro==='no_se_hace'?' es de un trabajo que se cerró sin hacerlo: anúlalo en FINANCE.':c.cobro==='rechazado'?' no lo aprueba el cliente: anúlalo en FINANCE.':' no se puede facturar hasta anotarla.'):'No hay ninguna anotada.')); if(!c.cerrada) w.append(apBoton(c)); w.append(...apHist(c)); return [w] }
function apLista(){ const L=apCasos(), G=g=>L.filter(c=>c.grupo===g), W=G('espera'), P=G('pedir'), X=G('extra'), H=[...G('aprobado'),...G('rechazado')].reverse();
  const fila=(c,nota,cls)=>{ const f=el('div','pdf'), t=el('div','pdt'), o=O.find(z=>z.id===c.orden), h=el('div','fcn'); if(o){ const k=el('button','pdk','AMJ-'+c.ref); k.type='button'; k.onclick=()=>openDr(o); h.append(k) } else h.append(el('b',null,'Sin orden')); h.append(' · '+[c.cliente,c.piso].filter(Boolean).join(' · ')); t.append(h,el('div',null,c.texto+' · '+apImp(c.importe))); if(nota) t.append(el('span','fcn '+(cls||'pda'),nota)); f.append(t); return f };
  const bl=(t,sub,l)=>{ const w=el('section','card fcc pdl'); w.append(el('h3',null,t),el('p','fcm',sub),...l); return w }, con=(c,n)=>{ const f=fila(c,n); f.append(apBoton(c)); return f };
  const out=[kpis([[W.length,'esperan respuesta'],[P.length,'falta pasar el presupuesto'],[X.length,'extras sin el «sí» anotado']])];
  if(W.length) out.push(bl('Esperan respuesta','Ya se avisó al cliente. A los '+(AP.dias_espera||7)+' días sin respuesta sale en Alertas.',W.map(c=>con(c,'Desde el '+fmtD(c.desde)))));
  if(P.length) out.push(bl('Falta pasar el presupuesto','El técnico lo dejó escrito en su informe.',P.map(c=>con(c,'Visita del '+fmtD(c.desde)))));
  if(X.length) out.push(bl('Extras sin facturar','Están en FINANCE. No se pueden facturar hasta anotar quién los aprobó.',X.map(c=>con(c,c.cobro==='no_se_hace'?'El trabajo se cerró sin hacerlo: anúlalo en FINANCE':c.respuesta==='aprobada'?'Hay '+eur(c.extra_importe)+' sin facturar y no coincide con lo aprobado ('+eur(c.aprobado)+')':c.cobro==='rechazado'?'El cliente no lo aprueba: anúlalo en FINANCE':c.nota?'Nota: '+c.nota:'No consta quién lo aprobó'))));
  (AP.compras||[]).forEach(k=>{ const w=bl('Compras pequeñas · '+k.cliente,'Es otra cosa: ya están autorizadas por contrato. Un presupuesto no gasta esta cantidad.',[]); w.append(kpis([[eur(k.gastado),'gastados este mes, sin IVA'],[eur(k.quedan),'quedan de '+eur(k.limite)]])); if(Number(k.gastado)>=Number(k.limite)) w.append(el('p','pda','Se ha agotado. La siguiente compra, aunque sea pequeña, necesita aprobación previa por escrito.')); out.push(w) });
  if(H.length) out.push(bl('Contestados','La respuesta que leen la orden, el informe y FINANCE.',H.map(c=>{ const f=fila(c); f.querySelector('.pdt').append(...apHist(c)); return f })));
  return out }
function closeDr(){ $('dr').classList.remove('open'); $('sh').classList.remove('on'); drId=null }

/* ---------- ficha de la orden: fotos, materiales con tickets y pago al técnico ----------
   Solo lectura. Usa las mismas lecturas que Informes (fotos verificadas y materiales de la orden), Materiales y tickets (histórico de tickets),
   el contexto de informes (justificantes e importe del informe al cliente) y Pagos a técnicos. Todo a la vista al abrir la ficha, sin desplegables.
   Las fotos y los materiales de la ficha van en su propia memoria (DRM/DRT) para no alterar la comprobación de cambios de los informes (MED/MAT). */
/* ---------- Anotar una transferencia ya hecha (Pagos a técnicos) ----------
   Autorizado por Antonio el 26/11/2026: es la única escritura del panel.
   No mueve dinero: llama a public.amj_record_technician_bank_transfer, que SOLO anota
   en el servidor una transferencia que Antonio ya ha hecho en el banco. El servidor
   comprueba que es administrador, el tope de la orden, la fecha y la referencia, y
   rechaza las órdenes con factura externa, con factura retenida o con materiales sin revisar.
   Cada componente (mano de obra y materiales) es un pago distinto con su propio identificador,
   generado al abrir el formulario: si se pulsa dos veces, el servidor lo reconoce y no duplica. */
let payForm=null, payMsg=null, payBusy=false;
const nuevoId=()=>(crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=crypto.getRandomValues(new Uint8Array(1))[0]%16,v=c==='x'?r:(r&0x3|0x8);return v.toString(16)}));
const PAY_ERR={
  ACCESS_DENIED:'Esta cuenta no es de administración de AMJ.',
  ORDER_EXTERNALLY_INVOICED:'El técnico facturó esta orden fuera de la app: no se paga por aquí.',
  INVOICE_ON_HOLD:'La factura del técnico está retenida. Resuélvela antes de anotar el pago.',
  ORDER_ALREADY_SETTLED_BY_INVOICE:'Esta orden ya quedó liquidada por una factura pagada.',
  MATERIALS_PENDING_REVIEW:'Los materiales siguen pendientes de tu revisión en la app.',
  PAYMENT_EXCEEDS_RECORDED_AMOUNT:'El importe supera lo que queda por pagar en esta orden.',
  PAYMENT_RECORD_CONFLICT:'Ese pago ya está anotado con otros datos distintos.',
  INVALID_PAYMENT_RECORD:'Revisa el importe, la fecha y la referencia del banco.',
  INVALID_PAYMENT_ORDER:'La orden no está terminada, o la fecha es anterior al fin del trabajo.',
  INVALID_PAYMENT_CONCEPT:'Escribe el concepto de la transferencia.'};
const payErrTxt=t=>{ for(const k in PAY_ERR) if(t.indexOf(k)>=0) return PAY_ERR[k]; return 'El servidor no ha aceptado el pago. Nada se ha anotado.' };
const hoyISO=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
/* 13/12/2026 (Antonio): ciclo de pago de cada técnico: 15 días desde la primera orden recibida sin pagar. El servidor da
   cycle_due en cada orden pendiente; aquí solo se muestra: «En ciclo · vence dd/mm» o «Vencido dd/mm». */
const CICLOS=true;   /* 25/12/2026 (AMJ-ARQ-013): los ciclos de pago y las bajas se ven también en el Panel principal */
// AMJ: un apunte de transferencia no es una acreditación bancaria.
function pagoRegistradoCt(r){
  return Math.round(100*(Number(r.labor_paid??r.lp??0)+Number(r.materials_paid??r.mp??0)));
}
function pagoContraste(r){
  const c=r.cotejo_pago, registrado=pagoRegistradoCt(r);
  if(!c) return registrado>0?'sin_prueba':'sin_registro';
  if(!c.ok||![c.banco,c.historico,c.declarado].every(n=>Number.isSafeInteger(n)&&n>=0)||
    c.banco+c.historico+c.declarado!==registrado) return 'revisar';
  if(c.declarado) return 'declarado';
  if(c.banco+c.historico>0) return 'acreditado';
  return 'sin_registro';
}
function pagoEnRevision(r){
  return !!r.cotejo_pago?.revisar||pagoContraste(r)==='revisar';
}
function payBankUnverified(r){
  const a=r.labor_accounting;
  if(a?.bank_status) return a.bank_status!=='acreditado' && (Number(a.registrado_ct||0)>0 || a.bank_status==='parcial_acreditado_anticipos_sin_verificar');
  return ['revisar','sin_prueba','declarado'].includes(pagoContraste(r))||((r.external_invoice||r.ext)&&pagoContraste(r)!=='acreditado');
}
function payBankLabel(r){
  const a=r.labor_accounting;
  if(a?.bank_status){
    if(a.bank_status==='acreditado') return 'Mano de obra acreditada · '+eur(Number(a.bank_verified_labor_ct||0)/100);
    if(a.bank_status==='parcial_acreditado_anticipos_sin_verificar') return 'Factura acreditada · anticipos sin verificar';
    return payBankUnverified(r)?'Registrado · banco no verificable':'Sin acreditación bancaria';
  }
  const c=r.cotejo_pago, estado=pagoContraste(r);
  if(estado==='revisar') return 'Revisar el cruce con el banco';
  if(estado==='declarado') return 'Pagado por declaración · sin justificante bancario';
  if(estado==='acreditado') return 'Santander · '+c.pagos.map(p=>fmtD(p.dia)+' · '+eur(p.ct/100)+(p.clase==='historico'?' (histórico)':'')).join(' + ');
  if(c?.expediente) return 'Anticipo en factura · revisar saldo';
  return payBankUnverified(r)?'Sin cotejo bancario':'—';
}
function payEstado(r){ if(pagoEnRevision(r)) return badge('En revisión','s-pending'); if(!r.labor_accounting?.bank_status&&pagoContraste(r)==='declarado') return badge('Pago declarado','s-pending'); if(!r.labor_accounting?.bank_status&&payBankUnverified(r)) return badge('Sin cotejo bancario','s-pending'); if(r.ext) return badge('Factura externa','ok'); if(r.gen<=0.004) return badge('Sin importe','no'); if(payBankUnverified(r)) return badge('Registrado · banco no verificable','s-pending'); if(r.pend<=0.004) return badge(r.labor_accounting?.bank_status?'Saldo registrado · '+(r.labor_accounting.bank_status==='acreditado'?'mano de obra acreditada':'banco no verificable'):'Saldo registrado',r.labor_accounting?.bank_status&&r.labor_accounting.bank_status!=='acreditado'?'s-pending':'ok');
  if(CICLOS&&r.tech_left_at) return badge('En espera · de baja desde '+fmtD(r.tech_left_at),'no');
  if(CICLOS&&r.cycle_due) return r.cycle_due<todayStr()?badge('Vencido '+fmtD(r.cycle_due),'no'):badge('En ciclo · vence '+fmtD(r.cycle_due),'s-pending');
  return badge(r.paid>0?'Pago parcial':'Pendiente','s-pending') }
function payAbrir(r){ const ordenId=(O.find(o=>Number(o.ref)===Number(r.reference))||{}).id;
  const pl=Math.max((r.lt||0)-r.lp,0), pm=Math.max((r.mt||0)-r.mp,0);
  payForm={ revision:pagoEnRevision(r)?r.cotejo_pago?.nota||'Revisar el cruce bancario.':'',ref:r.reference, orderId:ordenId, tecnico:r.technician||'', pl:Math.round(pl*100)/100, pm:Math.round(pm*100)/100,
    hacerL:!pagoEnRevision(r)&&pl>0.004, hacerM:!pagoEnRevision(r)&&pm>0.004, impL:!pagoEnRevision(r)&&pl>0.004?pl.toFixed(2):'', impM:!pagoEnRevision(r)&&pm>0.004?pm.toFixed(2):'',
    fecha:hoyISO(), banco:'', concepto:'Pago AMJ-'+r.reference+(r.technician?' · '+r.technician:''),
    idL:nuevoId(), idM:nuevoId(), confirmando:false, error:'' };
  payMsg=null; renderSec() }
function payCerrar(){ payForm=null; renderSec() }
function payCampo(etiqueta,nodo,nota){ const w=el('div'); w.style.cssText='margin-bottom:10px';
  const l=el('label',null,etiqueta); l.style.cssText='display:block;font-size:12.5px;color:var(--muted);margin-bottom:4px'; w.append(l,nodo);
  if(nota){ const n=el('div',null,nota); n.style.cssText='font-size:11.5px;color:var(--muted);margin-top:3px'; w.append(n) } return w }
function payEntrada(valor,onin,tipo,extra){ const i=el('input'); i.type=tipo||'text'; i.value=valor==null?'':valor;
  i.style.cssText='width:100%;max-width:320px;border:1px solid var(--line);border-radius:9px;padding:9px 10px;font:inherit';
  if(extra) Object.assign(i,extra); i.oninput=()=>onin(i.value); return i }
function payLinea(f,comp){ const hay=comp==='labor'?f.pl:f.pm; if(hay<=0.004) return null;
  const w=el('div'); w.style.cssText='display:flex;align-items:center;gap:10px;margin-bottom:8px;flex-wrap:wrap';
  const c=el('input'); c.type='checkbox'; c.checked=comp==='labor'?f.hacerL:f.hacerM;
  c.onchange=()=>{ if(comp==='labor') f.hacerL=c.checked; else f.hacerM=c.checked; renderSec() };
  const t=el('span',null,(comp==='labor'?'Mano de obra':'Materiales')+' · pendiente '+eur(hay));
  const i=payEntrada(comp==='labor'?f.impL:f.impM,v=>{ if(comp==='labor') f.impL=v; else f.impM=v },'text',{inputMode:'decimal',placeholder:'0,00'});
  i.style.maxWidth='120px'; i.disabled=!c.checked;
  w.append(c,t,i,el('span',null,'€')); return w }
const payNum=v=>{ const n=Number(String(v).replace(/\s/g,'').replace(',','.')); return isFinite(n)?Math.round(n*100)/100:NaN };
function payValida(f){ const partes=[];
  if(f.hacerL){ const n=payNum(f.impL); if(!(n>0)||n>f.pl+0.004) return {error:'El importe de mano de obra debe ser mayor que cero y no pasar de '+eur(f.pl)+'.'}; partes.push({comp:'labor',id:f.idL,imp:n,txt:'Mano de obra'}) }
  if(f.hacerM){ const n=payNum(f.impM); if(!(n>0)||n>f.pm+0.004) return {error:'El importe de materiales debe ser mayor que cero y no pasar de '+eur(f.pm)+'.'}; partes.push({comp:'materials',id:f.idM,imp:n,txt:'Materiales'}) }
  if(!partes.length) return {error:'Marca al menos mano de obra o materiales.'};
  if(!f.orderId) return {error:'No encuentro la orden AMJ-'+f.ref+' entre las cargadas. Recarga el panel.'};
  if(!f.fecha||f.fecha>hoyISO()) return {error:'La fecha de la transferencia no puede ser futura.'};
  if(!f.banco.trim()) return {error:'Escribe la referencia que te da el banco.'};
  if(!f.concepto.trim()) return {error:'Escribe el concepto de la transferencia.'};
  return {partes} }
async function payEnviar(f){ const v=payValida(f); if(v.error){ f.error=v.error; f.confirmando=false; renderSec(); return }
  payBusy=true; renderSec();
  const hechos=[], repetidos=[];
  try{
    for(const parte of v.partes){
      const paid=new Date(f.fecha+'T12:00:00').toISOString();
      const res=await rpcW('amj_record_technician_bank_transfer',{p_id:parte.id,p_order:f.orderId,p_component:parte.comp,
        p_amount:parte.imp,p_paid_at:paid,p_bank_reference:f.banco.trim(),p_concept:f.concepto.trim()});
      (res&&res.duplicate?repetidos:hechos).push(parte.txt+' '+eur(parte.imp));
    }
    payMsg={ok:true,txt:'AMJ-'+f.ref+': '+(hechos.length?'anotado '+hechos.join(' y '):'')+(repetidos.length?(hechos.length?'. ':'')+'ya estaba anotado '+repetidos.join(' y '):'')+'.'};
    payForm=null; controlTecnicos=null; try{ P=await rpc('amj_admin_payouts',{}) }catch(_){ P=null }
  }catch(e){ const t=(e&&e.message)||''; f.error=payErrTxt(t)+(hechos.length?' Sí quedó anotado: '+hechos.join(' y ')+'.':''); f.confirmando=false; payBusy=false; renderSec(); return }
  payBusy=false; renderSec() }
function payPanel(){ const f=payForm; if(!f) return null;
  const c=el('div','card');
  c.append(el('h3',null,'Anotar transferencia · AMJ-'+f.ref+(f.tecnico?' · '+f.tecnico:'')));
  c.append(src('Esto NO paga nada: anota una transferencia que ya has hecho en el banco. Un registro no acredita la liquidación; en nuevas órdenes Spotahome se exige evidencia bancaria antes de darla por liquidada.'));
  if(f.revision) c.append(el('div','banner',f.revision+' Introduce únicamente importes nuevos ya transferidos y comprobados.'));
  const l=payLinea(f,'labor'), m=payLinea(f,'materials'); if(l) c.append(l); if(m) c.append(m);
  c.append(payCampo('Fecha de la transferencia',payEntrada(f.fecha,v=>{f.fecha=v},'date',{max:hoyISO()})));
  c.append(payCampo('Referencia del banco',payEntrada(f.banco,v=>{f.banco=v},'text',{placeholder:'La que figura en el movimiento',maxLength:500}),'Si repites una referencia ya anotada en esta orden, el servidor no la duplica.'));
  c.append(payCampo('Concepto',payEntrada(f.concepto,v=>{f.concepto=v},'text',{maxLength:500})));
  if(f.error){ const e=el('div',null,f.error); e.style.cssText='color:var(--no,#b4232a);font-size:13px;margin:6px 0 10px'; c.append(e) }
  const bar=el('div'); bar.style.cssText='display:flex;gap:10px;flex-wrap:wrap;margin-top:6px';
  const bot=(txt,fn,primario)=>{ const b=el('button',null,txt); b.disabled=payBusy;
    b.style.cssText='border:1px solid var(--line);border-radius:9px;padding:10px 14px;font:inherit;cursor:pointer;'+(primario?'background:var(--az,#0b3b6f);color:#fff;border-color:transparent':'background:#fff');
    b.onclick=fn; return b };
  if(!f.confirmando){ bar.append(bot(payBusy?'Anotando…':'Anotar',()=>{ const v=payValida(f); if(v.error){ f.error=v.error } else { f.error=''; f.confirmando=true } renderSec() },true),bot('Cancelar',payCerrar)) }
  else { const v=payValida(f);
    const res=el('div',null,'Se va a anotar en AMJ-'+f.ref+': '+v.partes.map(x=>x.txt+' '+eur(x.imp)).join(' y ')+', con fecha '+f.fecha.split('-').reverse().join('/')+' y referencia «'+f.banco.trim()+'». ¿Confirmas?');
    res.style.cssText='font-size:13.5px;font-weight:600;margin:4px 0 10px'; c.append(res);
    bar.append(bot(payBusy?'Anotando…':'Sí, anotar',()=>payEnviar(f),true),bot('No',()=>{ f.confirmando=false; renderSec() })) }
  c.append(bar); return c }
/* ---------- Ingresos y resultado (autorizado por Antonio el 26/11/2026, «OK INGRESOS») ----------
   Reglas de Antonio: FIJOS son las cuotas de contrato. EXTRA es todo lo que AMJ factura fuera de una cuota, a cualquier
   cliente, con contrato o sin él: no hay lista cerrada, cada extra se anota. Los MATERIALES no son extras y van aparte.
   Entradas (ingresos_fijos, ingresos_extra) y salidas (pagos a técnicos) viven en tablas distintas del servidor y aquí
   se cruzan por cliente, mes y orden. Todo SIN IVA. Nada se borra: se anula con motivo. */
let ingForm=null, ingMsg=null, ingBusy=false;
const ING_ERR={
  ACCESS_DENIED:'Esta cuenta no es de administración de AMJ.',
  INGRESO_FIJO_SOLAPADO:'Ya hay una cuota vigente de ese cliente y concepto en esas fechas. Pon fecha de fin a la anterior o cambia el concepto.',
  INGRESO_FIJO_NO_VALIDO:'Revisa el cliente, el concepto, el importe (mayor que cero, dos decimales) y las fechas.',
  INGRESO_FIJO_CON_MESES_FUERA:'Hay meses ajustados que quedarían fuera del periodo nuevo.',
  INGRESO_EXTRA_NO_VALIDO:'Revisa el cliente, el concepto, el importe (mayor que cero, dos decimales) y la fecha.',
  INGRESO_MES_NO_VALIDO:'Revisa el importe del mes y escribe el motivo.',
  MES_FUERA_DEL_PERIODO:'Ese mes está fuera del periodo de la cuota.',
  INGRESO_ANULADO:'Ese apunte está anulado y ya no se puede cambiar.',
  INGRESO_NO_ENCONTRADO:'No encuentro ese apunte. Recarga el panel.',
  FACTURA_YA_ANOTADA:'Ese número de factura ya está anotado en otro extra.',
  ORDEN_NO_ENCONTRADA:'No existe ninguna orden con ese número.',
  ORDEN_DE_PRUEBA:'Esa orden es de prueba: no admite ingresos.',
  ANULACION_NO_VALIDA:'Escribe el motivo de la anulación (al menos 5 letras).',
  COBRO_NO_VALIDO:'Revisa el importe cobrado (mayor que cero, dos decimales) y la fecha, que no puede ser futura.',
  COBRO_SUPERA_LO_FACTURADO:'Ese cobro supera lo que queda por cobrar de esa factura o cuota.',
  COBRO_CAMBIADO:'Otro administrador actualizó este cobro. Cierra el formulario, actualiza el Panel y revisa la anotación.',
  COBRO_ANULADO:'Ese cobro está anulado y ya no se puede cambiar.',
  COBRO_NO_ENCONTRADO:'No encuentro ese cobro. Recarga el panel.',
  INGRESO_CON_COBROS:'Tiene cobros anotados. Anula antes sus cobros.',
  IMPORTE_MENOR_QUE_LO_COBRADO:'El importe quedaría por debajo de lo que ya está cobrado.'};
const ingErrTxt=t=>{ for(const k in ING_ERR) if(t.indexOf(k)>=0) return ING_ERR[k]; return 'El servidor no lo ha aceptado. No se ha guardado nada.' };
const MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const mesTxt=m=>MESES[Number(m.slice(5,7))-1]+' '+m.slice(0,4);
const mesFin=m=>{ const y=Number(m.slice(0,4)), mm=Number(m.slice(5,7)); return m+'-'+String(new Date(Date.UTC(y,mm,0)).getUTCDate()).padStart(2,'0') };
const mesMas=(m,n)=>{ const d=new Date(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5,7))-1+n,1)); return d.toISOString().slice(0,7) };
const fechaTxt=d=>d?d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4):'—';
/* Importe de una cuota en un mes: el ajustado si existe; si no, la cuota entera. Un mes incompleto sin ajustar se avisa. */
function ingFijoMes(f,m,ovr){ const d0=f.desde.slice(0,7), d1=f.hasta?f.hasta.slice(0,7):null;
  if(m<d0||(d1&&m>d1)) return null; const o=ovr[f.id+'|'+m];
  const parcial=(m===d0&&f.desde.slice(8)!=='01')||(!!d1&&m===d1&&f.hasta!==mesFin(m));
  return {imp:o?Number(o.importe):Number(f.importe_mensual), ajustado:!!o, parcial:parcial&&!o, motivo:o?o.motivo:''} }
function ingCalc(){ const hoyM=todayStr().slice(0,7), desdeM=mesMas(hoyM,-11);
  const F=(ING.fijos||[]).filter(f=>!f.anulado_en), X=(ING.extras||[]).filter(x=>!x.anulado_en);
  const ovr={}; (ING.meses||[]).forEach(m=>{ ovr[m.fijo_id+'|'+String(m.mes).slice(0,7)]=m });
  const refCl={}; O.forEach(o=>{ refCl[Number(o.ref)]=clName(o.cl) });
  const cells={}, avisos=[];
  const cell=(m,c)=>{ const k=m+'|'+String(c).toLowerCase(); return cells[k]=cells[k]||{mes:m,cliente:c,fijos:0,extras:0,moCt:0,mat:0,ord:0} };
  const dentro=m=>m>=desdeM&&m<=hoyM;
  (P||[]).filter(x=>!/prueba|NO ASIGNAR/i.test(x.technician||'')).forEach(x=>{ if(!x.finished_at) return; const m=dayOf(x.finished_at).slice(0,7); if(!dentro(m)) return;
    const c=cell(m,refCl[Number(x.reference)]||'Sin cliente'); c.moCt+=finLaborBaseCents(x)??0; c.mat+=Number(x.materials_total||0); c.ord++ });
  for(let m=desdeM;m<=hoyM;m=mesMas(m,1)) F.forEach(f=>{ const r=ingFijoMes(f,m,ovr); if(!r) return; cell(m,f.cliente).fijos+=r.imp; if(r.parcial) avisos.push({f,m,imp:r.imp}) });
  X.forEach(x=>{ const m=String(x.fecha).slice(0,7); if(dentro(m)) cell(m,x.cliente).extras+=Number(x.importe) });
  const lista=Object.values(cells).map(c=>({...c,mo:c.moCt/100,entra:c.fijos+c.extras,queda:c.fijos+c.extras-c.moCt/100}));
  const porMes={}; lista.forEach(c=>{ const g=porMes[c.mes]=porMes[c.mes]||{mes:c.mes,fijos:0,extras:0,mo:0,mat:0,ord:0}; g.fijos+=c.fijos; g.extras+=c.extras; g.mo+=c.mo; g.mat+=c.mat; g.ord+=c.ord });
  const meses=Object.values(porMes).map(g=>({...g,entra:g.fijos+g.extras,queda:g.fijos+g.extras-g.mo})).sort((a,b)=>b.mes.localeCompare(a.mes));
  lista.sort((a,b)=>b.mes.localeCompare(a.mes)||a.cliente.localeCompare(b.cliente));
  return {hoyM,meses,lista,avisos,F,X} }

/* FINANCE POR CLIENTE (28/11, orden de Antonio): un bloque por cliente, sacado de su ficha.
   Cuota = tarifa plana por el periodo de cierre del cliente (día de cierre de la ficha; sin día = mes natural).
   Extras = cuando se facturen, sin atarse al cierre. Estados: pendiente de facturación → facturado → cobrado. */
let finMes={};
/* FINANCE: mantener los componentes de detalle y actualizar solo los datos que cambian. */
let finVistaFirma=null, finExpedientesVista=null, finExternasVista=null;
function firmaFinance(){ return JSON.stringify([todayStr(),WARN,!!lastOk,ING,P,CTX,HILO,CP,O.map(({tags,...o})=>o)]) }
function refrescarFinanceDetalles(){
 if(finExpedientesVista?.isConnected && finExpedientesVista.open) finExpedientesVista.amjActualizar?.();
 const f=finExternasVista;if(f?.panel.isConnected) facturasExternas(f.cod,f.d0,f.d1,f.panel);
}
function panelFacturasExternas(cod,d0,d1){
 if(!finExternasVista||finExternasVista.cod!==cod||finExternasVista.d0!==d0||finExternasVista.d1!==d1) finExternasVista={cod,d0,d1,panel:el('div')};
 const f=finExternasVista;facturasExternas(cod,d0,d1,f.panel);return f.panel;
}
const borradoresFin=new Map();
/* Conciliación de ingresos. Un apunte puede cubrir varias partidas. */
let finMesCotejo='';
function finCotejo(datos){
 const e=datos?.cotejo_bancario,fecha=f=>typeof f==='string'&&/^\d{4}-\d\d-\d\d$/.test(f)&&Number.isFinite(Date.parse(f));
 if(e?.version!=='p03-v1'||!Array.isArray(e.abonos)||!Array.isArray(datos.cobros)||!fecha(e.desde)||!fecha(e.hasta)||e.desde>e.hasta||
    !Number.isFinite(Date.parse(e.emitido_en||''))||!Number.isSafeInteger(e.abonos_ct)||!Number.isSafeInteger(e.disponible_ct)) return null;
 const activos=new Map(),porCobro=new Map(),posiciones=new Set();
 for(const c of datos.cobros){
   if(c.anulado_en)continue;
   const ct=Math.round(Number(c.importe)*100);
   if(!c.id||activos.has(c.id)||!Number.isSafeInteger(ct)||ct<=0)return null;
   activos.set(c.id,{...c,ct});
 }
 let total=0;
 for(const a of e.abonos){
   if(!Number.isSafeInteger(a?.posicion)||a.posicion<=0||posiciones.has(a.posicion)||!fecha(a.fecha)||a.fecha<e.desde||a.fecha>e.hasta||!fecha(a.valor)||
      !Number.isSafeInteger(a.ct)||a.ct<=0||!['cliente','reintegro','devolucion','pendiente'].includes(a.tipo)||!Array.isArray(a.cobros))return null;
   posiciones.add(a.posicion);total+=a.ct;
   if(a.tipo!=='cliente'){if(a.cobros.length)return null;continue}
   if(!a.cliente||!a.documento||!a.cobros.length)return null;
   let suma=0;
   for(const id of a.cobros){
     if(porCobro.has(id)||!activos.has(id))return null;
     suma+=activos.get(id).ct;porCobro.set(id,a);
   }
   if(suma!==a.ct)return null;
 }
 if(!Number.isSafeInteger(total)||total!==e.abonos_ct)return null;
 return {e,activos,porCobro};
}
function finAcreditacion(ref,mes=null,cruce=finCotejo(ING)){
 if(!cruce)return null;
 const pagos=[...cruce.activos.values()].filter(c=>mes?c.fijo_id===ref&&String(c.mes).slice(0,7)===mes:c.extra_id===ref);
 if(!pagos.length||pagos.some(c=>!cruce.porCobro.has(c.id)))return null;
 const abonos=pagos.map(c=>cruce.porCobro.get(c.id));
 return {documento:[...new Set(abonos.map(a=>a.documento))].join(' · '),fecha:abonos.map(a=>a.fecha).sort().pop(),
  ct:pagos.reduce((s,c)=>s+c.ct,0)};
}
function finCotejoMes(cruce,mes){
 const {e,activos,porCobro}=cruce;
 const abonos=e.abonos.filter(a=>a.fecha.slice(0,7)===mes);
 const cobros=[...activos.values()].filter(c=>c.fecha?.slice(0,7)===mes);
 const sumar=filas=>filas.reduce((s,x)=>s+x.ct,0);
 const clientes=abonos.filter(a=>a.tipo==='cliente'),otros=abonos.filter(a=>a.tipo==='devolucion'||a.tipo==='reintegro');
 const sinVinculo=cobros.filter(c=>!porCobro.has(c.id));
 const pendientes=abonos.filter(a=>a.tipo==='pendiente');
 return {abonos,cobros,clientes,otros,sinVinculo,pendientes,registrado:sumar(cobros),acreditado:sumar(clientes),
    excluido:sumar(otros),porVerificar:sumar(sinVinculo),porAsignar:sumar(pendientes),total:sumar(abonos)};
}
function finPanelCobros(){
 const cruce=finCotejo(ING);
 if(!cruce)return el('div','banner','Sin cotejo bancario verificable. Los cobros se muestran solo como registros de FINANCE.');
 const {e,activos,porCobro}=cruce;
 const meses=[...new Set([todayStr().slice(0,7),e.hasta.slice(0,7),...e.abonos.map(a=>a.fecha.slice(0,7)),...[...activos.values()].filter(c=>c.fecha).map(c=>c.fecha.slice(0,7))])].sort().reverse();
 const wrap=el('section','card'),linea=el('div'),select=el('select'),detalle=el('div');
 wrap.style.padding='0 14px 14px';select.style.cssText='max-width:100%;padding:7px 10px';
 linea.style.cssText='display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px';
 select.setAttribute('aria-label','Mes de conciliación de ingresos');
 for(const m of meses){const op=el('option',null,mesTxt(m));op.value=m;select.append(op)}
 select.value=meses.includes(finMesCotejo)?finMesCotejo:todayStr().slice(0,7);
 linea.append(el('h3',null,'Cobros registrados y abonos bancarios'),select);
 wrap.append(linea,detalle);
 function pintar(){
   const mes=select.value,r=finCotejoMes(cruce,mes),din=v=>eur(v/100);
   const cubierto=mes>=e.desde.slice(0,7)&&mes<=e.hasta.slice(0,7);
   const fecha=new Date(e.emitido_en).toLocaleString('es-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'});
   const v=[src(e.fuente+' · '+fecha+' (Madrid) · '+fechaTxt(e.desde)+' – '+fechaTxt(e.hasta)+' · Importes con IVA')];
   if(!cubierto)v.push(el('p','banner','El extracto disponible no cubre este mes.'));
   v.push(kpis([[din(r.registrado),'Registrado en FINANCE · '+r.cobros.length+' partidas'],
    [cubierto?din(r.acreditado):'—','Acreditado por Santander · '+r.clientes.length+' abonos de clientes'],
    [din(r.porVerificar),'Registros sin acreditar'],[cubierto?din(r.excluido):'—','Devoluciones y reintegros'],
    [cubierto?din(r.porAsignar):'—','Abonos por identificar']]));
   if(cubierto)v.push(src('Total de abonos del mes en el extracto · '+din(r.total)+'. Los cobros se agrupan por fecha de registro y los abonos por fecha bancaria. Cada transferencia se cuenta una vez.'));
   const sinFecha=[...activos.values()].filter(c=>!c.fecha&&!porCobro.has(c.id));
   if(sinFecha.length)v.push(el('p','banner','Hay '+sinFecha.length+' registros sin fecha fuera del resumen mensual.'));
   const det=el('details');det.open=!!(r.sinVinculo.length||r.pendientes.length||sinFecha.length);
   det.append(el('summary',null,'Ver abonos, facturas y fecha de registro'));
   if(cubierto)det.append(card('Detalle bancario de '+mesTxt(mes),['Abono','Fecha valor','Cliente u origen','Factura o motivo','Registro en FINANCE','Importe'],
     r.abonos.map(a=>{
       const fechas=[...new Set(a.cobros.map(id=>activos.get(id).fecha))].map(f=>f?fechaTxt(f):'Sin fecha');
       return [fechaTxt(a.fecha),fechaTxt(a.valor),a.cliente||({reintegro:'Reintegro',devolucion:'Devolución'}[a.tipo]||'Por identificar'),a.documento||'Revisar movimiento',
       a.cobros.length?fechas.join(', ')+(a.cobros.length>1?' · '+a.cobros.length+' partidas':''):'—',din(a.ct)];
     }),'El extracto no muestra abonos para este periodo.'));
   if(r.sinVinculo.length||sinFecha.length)det.append(card('Registros sin acreditar',['Registro','Referencia','Importe'],[...r.sinVinculo,...sinFecha].map(c=>[c.fecha?fechaTxt(c.fecha):'Sin fecha',c.referencia||'—',din(c.ct)])));
   v.push(det);detalle.replaceChildren(...v);
 }
 select.onchange=()=>{finMesCotejo=select.value;pintar()};pintar();return wrap;
}
const FIN_TXT={pr:['Se factura en el cierre','s-cancelled'],pf:['Pendiente de facturación','s-pending'],fp:['Facturado · pendiente de cobro','s-active'],fx:['Registro parcial','s-active'],co:['Cobro registrado','s-active']};
function finPer(dia,ym){ if(!dia) return [ym+'-01',mesFin(ym)]; return [mesMas(ym,-1)+'-'+String(dia+1).padStart(2,'0'), ym+'-'+String(dia).padStart(2,'0')] }
function finMesHoy(dia){ const t=todayStr(), ym=t.slice(0,7); return dia&&Number(t.slice(8))>dia?mesMas(ym,1):ym }
/* Posición económica. La fecha del banco y la de las órdenes son independientes. */
function finReglaMaterial(cod,desde,hasta,fm){
 const reglas=ING?.posicion_economica?.sustituciones;
 if(!Array.isArray(reglas))return null;
 const r=reglas.find(x=>x.cliente===cod&&x.desde===desde&&x.hasta===hasta);
 if(!r)return null;
 const refs=fm.refs.map(t=>Number(String(t).replace(/^AMJ-/,''))).sort((a,b)=>a-b);
 const emitida=ING.extras.filter(x=>!x.anulado_en&&x.cliente===cod&&Number(x.orden_ref)===r.orden&&x.numero_factura===r.factura);
 const acreditado=emitida.length===1&&finAcreditacion(emitida[0].id);
 const ok=r.vigente&&acreditado&&acreditado.ct===Math.round(ingExtraTotal(emitida[0])*100)&&
   Math.round(fm.base*100)===r.base_ct&&Math.round((fm.base+fm.iva)*100)===r.total_ct&&
   JSON.stringify(refs)===JSON.stringify(r.referencias);
 return {...r,ok:!!ok};
}
function finPosicionBanco(datos){
 const e=datos?.posicion_economica,cruce=finCotejo(datos),corte=finSaldoExtractoOficial(e);
 if(!cruce||!corte||e.version!==5||!e.banco_ok||!e.desglose_ok||!Array.isArray(e.meses)||!e.meses.length||!Array.isArray(e.clases)||
    !Number.isSafeInteger(e.antes?.neto)||!Number.isSafeInteger(e.antes?.n)||e.antes.ingresos!==0||
    Date.parse(corte.emitido_en)!==Date.parse(e.emitido)||Date.parse(e.emitido)!==Date.parse(cruce.e.emitido_en)||
    corte.desde!==cruce.e.desde||corte.hasta!==cruce.e.hasta||corte.disponibleCt!==cruce.e.disponible_ct||
    Math.round(corte.abonos*100)!==cruce.e.abonos_ct||!e.inicio||e.inicio<corte.desde||e.inicio>corte.hasta)return null;
 const sum=a=>a.reduce((n,x)=>n+x.ct,0);
 const claves=new Set(),meses=new Set(),conceptos=new Map(),resumen=[];
 for(const fila of e.clases){
   const clave=fila.mes+'|'+fila.tipo;
   if(!Number.isSafeInteger(fila.ct)||fila.ct<=0||!fila.tipo||claves.has(clave))return null;
   claves.add(clave);conceptos.set(fila.tipo,(conceptos.get(fila.tipo)||0)+fila.ct);
 }
 const apertura=Math.round(corte.apertura*100)+e.antes.neto;
 let anterior=apertura,cargos=0,abonos=0,salidas=0,entradas=0,clientes=0;
 for(const m of e.meses){
   if(meses.has(m.mes)||!/^\d{4}-\d{2}$/.test(m.mes)||![m.apertura,m.cierre,m.salidas,m.entradas,m.cargos,m.abonos].every(Number.isSafeInteger)||
       m.apertura!==anterior||m.cierre!==m.apertura+m.entradas-m.salidas||sum(e.clases.filter(x=>x.mes===m.mes))!==m.salidas)return null;
   const a=finCotejoMes(cruce,m.mes);
   if(m.entradas!==a.total||m.abonos!==a.abonos.length)return null;
   meses.add(m.mes);anterior=m.cierre;cargos+=m.cargos;abonos+=m.abonos;salidas+=m.salidas;entradas+=m.entradas;clientes+=a.acreditado;
   resumen.push({...m,clientes:a.acreditado,otros:a.total-a.acreditado});
 }
 if(anterior!==(corte.cierre_movimientos==='real'?corte.realCt:corte.consolidadoCt)||abonos+cargos+e.antes.n!==corte.numero||
    entradas!==cruce.e.abonos_ct||salidas-e.antes.neto!==Math.round(corte.cargos*100)||sum(e.clases)!==salidas)return null;
 const sinCruce=cruce.activos.size!==cruce.porCobro.size||cruce.e.abonos.some(a=>a.tipo==='pendiente');
 return {e,corte,apertura,cargos,abonos,salidas,entradas,clientes,conceptos,resumen,sinCruce};
}
function finPosicionPagos(e,pagos,clientes){
 if(!e||!Array.isArray(pagos)||!Array.isArray(e.anticipos)||!Array.isArray(e.documentos))return null;
 const incluidos=new Set(clientes.flatMap(c=>c.costes.map(p=>Number(p.reference)))),refs=new Set(),saldos=new Map();
 const v={app:0,regular:0,vencido:0,baja:0,revision:0,sustituido:0,documental:0,condicionado:0,plazos:0,posterior:0,
    faltan:[],fuera:[],ciclos:new Map(),detalles:[],n:0};
 for(const a of e.anticipos){
   if(!a.vigente||!a.mismo_corte||!a.expediente||saldos.has(a.expediente)||!Number.isSafeInteger(a.pagado_ct)||a.pagado_ct<0)return null;
   if(a.total_ct==null){if(a.saldo_ct!=null||a.ref)return null}
   else if(!Number.isSafeInteger(a.total_ct)||a.total_ct-a.pagado_ct!==a.saldo_ct||a.saldo_ct<0)return null;
   saldos.set(a.expediente,a);
   if(!a.ref&&a.saldo_ct!=null)v.condicionado+=a.saldo_ct;
 }
 const documentos=new Set();
 for(const d of e.documentos){
   const clave=JSON.stringify([d.emisor,d.numero,d.fecha]);
   if(!d.vigente||documentos.has(clave)||!Number.isSafeInteger(d.total_ct)||!Number.isSafeInteger(d.pagado_ct)||d.pagado_ct<0||d.total_ct<d.pagado_ct)return null;
   documentos.add(clave);
   if(d.expediente){
     const a=saldos.get(d.expediente);if(!a||!a.ref||a.total_ct!==d.total_ct||a.pagado_ct!==d.pagado_ct)return null;
   }else if(d.fraccionado) v.plazos+=d.total_ct-d.pagado_ct;
   else return null;
 }
 const usadas=new Set();
 for(const r of pagos){
   if(/prueba|NO ASIGNAR/i.test(r.technician||''))continue;
   const ref=Number(r.reference),importe=Number(r.pending_gross),ct=Math.round(importe*100),c=r.cotejo_pago;
   if(!ref||refs.has(ref)||r.pending_gross==null||!Number.isSafeInteger(ct)||ct<0||Math.abs(importe*100-ct)>0.0001||!Number.isFinite(Date.parse(r.finished_at)))return null;
   refs.add(ref);
   if(c&&(!c.ok||pagoContraste(r)==='revisar'))return null;
   if(c?.expediente){
     const a=saldos.get(c.expediente);
     if(!c.revisar||!a||a.ref!==ref||usadas.has(c.expediente)||pagoRegistradoCt(r)>0||ct===0||
        !e.documentos.some(d=>d.expediente===c.expediente))return null;
     usadas.add(c.expediente);v.documental+=a.saldo_ct;v.sustituido+=ct;
   }
   if(r.materials_needs_amj||r.labor_total==null)v.faltan.push(ref);
   if(!ct)continue;
   v.n++;v.app+=ct;
   if(Date.parse(r.finished_at)>Date.parse(e.emitido))v.posterior+=ct;
   if(!incluidos.has(ref))v.fuera.push(ref);
   if(c?.expediente)continue;
   if(c?.revisar){v.revision+=ct;v.detalles.push([ref,ct,c.nota]);continue}
   if(r.tech_left_at){v.baja+=ct;continue}
   v.regular+=ct;
   const dia=r.cycle_due||'';
   v.ciclos.set(dia,(v.ciclos.get(dia)||0)+ct);
   if(dia&&dia<todayStr())v.vencido+=ct;
 }
 if([...saldos.values()].some(a=>a.ref&&!usadas.has(a.expediente))||v.regular+v.revision+v.baja+v.sustituido!==v.app)return null;
 v.ajustado=v.app-v.sustituido+v.documental;
 v.reserva=v.ajustado+v.condicionado+v.plazos;
 return v;
}
function finDatos(){
  const F=(ING.fijos||[]).filter(f=>!f.anulado_en), X=(ING.extras||[]).filter(x=>!x.anulado_en);
  const ovr={}; (ING.meses||[]).forEach(m=>{ ovr[m.fijo_id+'|'+String(m.mes).slice(0,7)]=m });
  const cobF={}, cobX={}; (ING.cobros||[]).filter(c=>!c.anulado_en).forEach(c=>{ if(c.tipo==='fijo'){ const k=c.fijo_id+'|'+String(c.mes).slice(0,7); cobF[k]=(cobF[k]||0)+Number(c.importe) } else cobX[c.extra_id]=(cobX[c.extra_id]||0)+Number(c.importe) });
  const fichas={}; (ING.fichas||[]).forEach(f=>{ fichas[f.codigo]=f });
  const refCl={}; O.forEach(o=>{ refCl[Number(o.ref)]=clName(o.cl) });
  const conOrd=new Set(O.filter(o=>!o.test).map(o=>clName(o.cl)));
  const codes=new Set([...F.map(f=>f.cliente),...X.map(x=>x.cliente)]); (ING.fichas||[]).forEach(f=>{ if(Number(f.cuota_mensual)>0||conOrd.has(f.codigo)) codes.add(f.codigo) });
  const est=(tot,fac,cob)=>tot>0&&cob>=tot-0.004?'co':fac?(cob>0.004?'fx':'fp'):'pf';
  return [...codes].sort((a,b)=>a.localeCompare(b)).map(cod=>{
    const fi=fichas[cod]||{codigo:cod,nombre:cod}, dia=fi.dia_cierre?Number(fi.dia_cierre):null, hoyM=finMesHoy(dia), items=[],sustituciones=[];
    F.filter(f=>f.cliente===cod).forEach(f=>{ for(let m=f.desde.slice(0,7); m<=hoyM&&(!f.hasta||m<=f.hasta.slice(0,7)); m=mesMas(m,1)){ const r=ingFijoMes(f,m,ovr); if(!r) continue;
      const mr=ovr[f.id+'|'+m]||{}, tot=ingR2(r.imp*(1+Number(f.iva_pct)/100)), cob=ingR2(cobF[f.id+'|'+m]||0), fac=mr.numero_factura||null, fin=finPer(dia,m)[1];
      let e=est(tot,fac,cob); if(e==='pf'&&fin>=todayStr()) e='pr';
      items.push({clase:'fijo',ref:f.id,mes:m,orden:fin,cierre:fin,cuando:'Cuota de '+mesTxt(m),tipo:'Tarifa plana',diaFactura:fi.dia_emision_factura,concepto:f.concepto+(fi.materiales_por_sociedad&&fi.pagador_cuota?' · '+fi.pagador_cuota:''),base:r.imp,tot,cob,pend:ingR2(tot-cob),fac,ffac:mr.fecha_factura||null,doc:fac||'—',e,titulo:cod+' · '+f.concepto+' · '+mesTxt(m)}) } });
    X.filter(x=>x.cliente===cod).forEach(x=>{ const tot=ingExtraTotal(x), cob=ingR2(cobX[x.id]||0), fac=x.numero_factura||null;
      items.push({clase:'extra',ref:x.id,mes:null,fecha:String(x.fecha),orden:String(x.fecha),cuando:fechaTxt(x.fecha),tipo:'Extra',concepto:x.concepto+(x.orden_ref?' · AMJ-'+x.orden_ref:'')+(fi.materiales_por_sociedad&&x.pagador_nif?' · '+(x.pagador_nombre||x.pagador_nif):''),base:Number(x.importe),tot,cob,pend:ingR2(tot-cob),fac,ffac:x.fecha_factura||null,doc:fac||'—',e:est(tot,fac,cob),titulo:cod+' · '+x.concepto,x}) });
    /* Órdenes con presupuesto aceptado o urgencia (misma regla que el informe mensual): mientras no estén en Ingresos con su orden,
       salen como «pendiente de facturación»; al anotar la factura se crean como ingreso extra con esa orden. */
    if(CTX){ const refsX=new Set(X.filter(x=>x.cliente===cod).map(x=>Number(x.orden_ref)).filter(Boolean));
      real().forEach(o=>{ const x=CTX[o.id], c=repCli(o); if(!x||!c||clName(c)!==cod||o.st!=='completed'||!o.fa||x.presupuesto_estado!=='aceptado'||x.presupuesto_importe==null||refsX.has(Number(o.ref))) return;
        const b=Number(x.presupuesto_importe), tot=Math.round(b*121)/100, f=dayOf(o.fa), tipo=x.urgente?'Urgencia':x.fuera_horario?'Fuera de horario':'Presupuesto';
        items.push({clase:'ord',ref:'orden:'+o.ref,mes:null,fecha:f,orden:f,cuando:fechaTxt(f),tipo,concepto:'AMJ-'+o.ref+' · '+(o.work||'').replace(/\.$/,'')+' · '+finPiso(o),
          base:b,tot,cob:0,pend:tot,fac:null,ffac:null,doc:'—',e:'pf',titulo:cod+' · AMJ-'+o.ref+' · '+tipo,cod,d1:f,oref:Number(o.ref),texto:tipo+' · '+(o.work||'').replace(/\.$/,'')+' · '+finPiso(o)}) }) }
    /* Materiales del cliente por periodo de cierre (desde octubre de 2026, inicio del piloto). Si ya se anotó su factura, sale como extra. */
    for(let m='2026-10'; m<=hoyM; m=mesMas(m,1)){
      const [p0,p1]=finPer(dia,m), tag='materiales:'+cod+':'+m;
      const anotados=new Set(X.filter(x=>x.cliente===cod).map(x=>String(x.notas||'').split(' · ')[0]));
      if(anotados.has(tag)) continue; // Facturación conjunta histórica del periodo.
      for(const fm of finMat(cod,p0,p1,fi.materiales_por_sociedad)){
        const ref=fm.nif?tag+':'+fm.nif:tag;
        if(!fm.base||anotados.has(ref)) continue;
        const cambio=finReglaMaterial(cod,p0,p1,fm);
        if(cambio){sustituciones.push(cambio);continue}
        const destinatario=fm.nombre||fm.nif||(fi.materiales_por_sociedad?'Sociedad pendiente de identificar':'');
        const concepto='Materiales a precio de compra · '+fm.refs.join(', ')+(destinatario?' · '+destinatario:'');
        items.push({clase:'mat',ref,mes:m,orden:p1,cierre:p1,cuando:'Materiales '+fechaTxt(p0).slice(0,5)+'–'+fechaTxt(p1).slice(0,5),tipo:'Materiales',
          concepto,base:fm.base,tot:ingR2(fm.base+fm.iva),cob:0,pend:ingR2(fm.base+fm.iva),fac:null,ffac:null,doc:'—',
          e:p1>=todayStr()?'pr':'pf',titulo:cod+' · materiales '+fechaTxt(p0)+'–'+fechaTxt(p1)+(destinatario?' · '+destinatario:''),
          refs:fm.refs,cod,d1:p1,diaFactura:fi.dia_emision_factura,faltaPagador:fi.materiales_por_sociedad&&!fm.nif});
      }
    }
    items.sort((a,b)=>b.orden.localeCompare(a.orden));
    const costes=(P||[]).filter(x=>x.finished_at&&!/prueba|NO ASIGNAR/i.test(x.technician||'')&&refCl[Number(x.reference)]===cod);
    return {cod,fi,dia,hoyM,items,costes,sustituciones} }) }
/* 28/11/2026 (Antonio: «¿dónde están los materiales que me tienen que pagar?»): los materiales de las órdenes del cliente
   en su periodo se le facturan a precio de compra (base del ticket) + 21 % de IVA. Mismo cálculo que el informe del Panel (repMat):
   lo que llegó tarde a un periodo cerrado lo asume AMJ y no sale; lo ya informado sale por el importe informado. */
const finPiso=o=>stripCatalogCode(o.piso||o.ad||'—',o.cl);
function finMat(cod,d0,d1,porSociedad){
  if(!CTX||!HILO) return [];
  const grupos=new Map();
  for(const o of real()){
    const cliente=repCli(o);
    if(!cliente||clName(cliente)!==cod||o.st!=='completed'||!o.fa||dayOf(o.fa)<d0||dayOf(o.fa)>d1) continue;
    const lineas=repMat(o); if(!lineas.length) continue;
    const ficha=CTX[o.id]||{}, nif=porSociedad?(ficha.pagador_nif||''):'';
    if(!grupos.has(nif)) grupos.set(nif,{nif,nombre:porSociedad?ficha.pagador_nombre:'',base:0,iva:0,refs:[]});
    const grupo=grupos.get(nif);grupo.refs.push('AMJ-'+o.ref);
    for(const l of lineas){ grupo.base+=Math.round(l.subtotal*100); grupo.iva+=Math.round(l.iva*100) }
  }
  return [...grupos.values()].map(g=>({...g,base:g.base/100,iva:g.iva/100}));
}
function finContrasteExtra(i){
 const panel=el('span'), info=el('span');
 info.style.display='block';
 const boton=ingMini('Ver órdenes y cierres',async()=>{
   if(!info.hidden){info.hidden=true;return}
   info.hidden=false; boton.disabled=true; info.textContent='Consultando…';
   try{
     const datos=await rpc('amj_admin_contraste_extra',{p_extra:i.ref});
     if(!datos||!session) throw Error();
     info.textContent='';
     const mostrar=t=>info.append(el('p',null,t));
     function abrir(id,ref){
       const o=O.find(x=>x.id===id);
       if(o) info.append(ingMini('AMJ-'+o.ref,()=>openDr(o)));
       else mostrar((ref?'AMJ-'+ref:'Orden vinculada')+' fuera de la vista actual');
     }
     if(datos.directa) abrir(datos.directa,i.x.orden_ref);
     if(!datos.directa&&!datos.cierres.length) mostrar('Sin vínculo directo ni cierre asociado. Revisa el documento antes de asignar el ingreso.');
     for(const c of datos.cierres){
       mostrar('Cierre '+c.desde+' a '+c.hasta+' · Base '+eur(c.total_base)+' · Extra '+eur(datos.base));
       if(Math.round(c.suma*100)!==Math.round(c.total_base*100)) mostrar('Revisar la suma de las líneas.');
       if(Math.round(c.total_base*100)!==Math.round(datos.base*100)) mostrar('Bases distintas. Comprueba el periodo y las partidas antes de atribuir el ingreso.');
       for(const o of c.ordenes){
         abrir(o.id,o.ref);
         info.append(el('span',null,' '+eur(o.base)+' '));
         if(o.otra) mostrar('Otra factura para AMJ-'+o.ref+' · '+o.otra);
       }
     }
   }catch(_){ info.textContent='No se pudo consultar el vínculo. Cierra y vuelve a abrir el detalle.' }
   finally{ boton.disabled=false }
 });
 info.hidden=true;panel.append(boton,info);return panel;
}
function finFila(i){ const acc=el('span');
  if((i.e==='pf'||i.e==='pr')&&!i.faltaPagador) acc.append(ingMini('Anotar factura',()=>ingAbrir('factura',i)));
  if(i.e==='fp'||i.e==='fx') acc.append(ingMini('Anotar cobro',()=>ingAbrir('cobro',i)));
  if(i.clase==='mat'&&i.refs&&i.refs.length) acc.append(el('span','muted',' '+i.refs.length+' órdenes'));
  if(i.clase==='extra'&&i.x?.partida_externa) acc.append(finContrasteExtra(i));
  else if(i.clase==='extra') acc.append(finContrasteExtra(i),ingMini('Corregir',()=>ingAbrir('extra',i.x)),ingMini('Anular',()=>ingAbrir('anular',{que:'extra',id:i.x.id,titulo:i.titulo+' · '+eur(i.base)})));
  const verificado=(i.e==='co'||i.e==='fx')&&finAcreditacion(i.ref,i.clase==='fijo'?i.mes:null);
  const t=verificado&&verificado.ct===Math.round(i.cob*100)
    ?[i.e==='co'?'Acreditado · '+fechaTxt(verificado.fecha):'Abono parcial · '+eur(verificado.ct/100),i.e==='co'?'ok':'s-active']:FIN_TXT[i.e];
  const factura=verificado&&verificado.documento!==i.fac?verificado.documento+(i.fac?' · original '+i.fac:''):i.fac;
  return [i.cuando,i.tipo,i.concepto,eur(i.base),eur(i.tot),factura?factura+(i.ffac?' · '+fechaTxt(i.ffac):''):'—',badge(i.e==='pr'?(i.diaFactura?'Periodo en curso · emisión el día '+i.diaFactura:t[0]+' del '+fechaTxt(i.cierre)):t[0],t[1]),acc] }
function finCobertura(costes,ordenes,items){
  const filas=new Map(), sinEnlace=[];
  const valido=v=>v!=null&&v!==''&&Number.isFinite(Number(v));
  function fila(ref){
    const n=Number(ref);
    if(!filas.has(n)) filas.set(n,{ref:n,pagos:[],ingresos:[],problemas:[]});
    return filas.get(n);
  }
  for(const o of ordenes) fila(o.ref).orden=o;
  for(const x of costes) fila(x.reference).pagos.push(x);
  for(const i of items){
    if(i.clase==='fijo'||i.clase==='mat') continue;
    const r=i.clase==='ord'?i.oref:i.x&&i.x.orden_ref;
    if(!r) sinEnlace.push(i);
    else fila(r).ingresos.push(i);
  }
  let incompleto=false;
  for(const f of filas.values()){
    const x=f.pagos[0];
    if(!f.orden&&!x){f.problemas.push('Revisar periodo de la orden');incompleto=true;continue}
    if(!x) f.problemas.push('Sin liquidación · comprobar si procede coste');
    else{
      if(f.pagos.length!==1) f.problemas.push('Varias liquidaciones');
      if(!valido(x.labor_total)) f.problemas.push('Mano de obra sin determinar');
      if(!valido(x.materials_total)||x.materials_needs_amj) f.problemas.push('Materiales por revisar');
      if(x.external_invoice) f.problemas.push('Contrastar factura externa');
      if(x.cotejo_pago?.revisar) f.problemas.push('Verificar importe de liquidación');
    }
    if(f.problemas.length) incompleto=true;
  }
  return {filas:[...filas.values()].sort((a,b)=>b.problemas.length-a.problemas.length||a.ref-b.ref),incompleto,sinEnlace};
}
function finDesglose(control){
  const detalle=el('details');
  const alertas=control.filas.filter(f=>f.problemas.length).length;
  detalle.append(el('summary',null,'Costes por orden · '+control.filas.length+' referencias · '+alertas+' por revisar · '+control.sinEnlace.length+(control.sinEnlace.length===1?' extra sin orden directa':' extras sin orden directa')));
  detalle.append(src('Importes sin IVA. Las cuotas y los materiales agrupados quedan en el cliente. Los extras sin orden directa pueden tener un cierre asociado. Compruébalos en Ver órdenes y cierres.'));
  const importe=v=>v==null||v===''||!Number.isFinite(Number(v))?'Pendiente':eur(Number(v)/1.21);
  const rows=control.filas.map(f=>{
    const o=f.orden||O.find(o=>Number(o.ref)===f.ref),x=f.pagos.length===1?f.pagos[0]:null;
    const boton=o?ingMini('AMJ-'+f.ref,()=>openDr(o)):'AMJ-'+f.ref;
    return [boton,x&&x.technician||'—',finLaborBase(x)==null?'Pendiente':eur(finLaborBase(x)),importe(x?.materials_total),
      f.ingresos.length?eur(f.ingresos.reduce((sum,i)=>sum+Number(i.base),0)):'—',
      f.problemas.join(' · ')||'Costes disponibles'];
  });
  detalle.append(card('Detalle del periodo',['Orden','Técnico','Mano de obra','Materiales','Extras directos','Control'],rows));
  if(control.sinEnlace.length) detalle.append(card('Extras sin orden directa',['Concepto','Base','Documento'],control.sinEnlace.map(i=>[i.concepto,eur(i.base),i.fac||'Sin número'])));
  return detalle;
}
function finTerritorio(control,items,localizar,materiales){
 const zonas=new Map(),pisos=new Map(),sin='Sin asignar';
 const toma=(map,key,nombre)=>{if(!map.has(key))map.set(key,{nombre,n:0,cuota:0,extras:0,mat:0,coste:0,alertas:0,refs:[]});return map.get(key)};
 const normal=v=>String(v||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const zona=v=>{const t=normal(v);return t?t[0].toUpperCase()+t.slice(1):sin};
 const deTexto=v=>{const z=[...new Set(normal(v).match(/\b(madrid|valencia|barcelona)\b/g)||[])];return z.length===1?zona(z[0]):sin};
 const indice=new Map();
 for(const f of control.filas){
   const o=f.orden||localizar(f.ref);
   const city=zona(o?.loc), piso=o?.piso||o?.ad||sin;
   const grupos=[toma(zonas,city,city),toma(pisos,city+'|'+piso,city+' · '+piso)];
   indice.set(Number(f.ref),grupos);
   const coste=finLaborSum(f.pagos)+f.pagos.reduce((s,p)=>s+Number(p.materials_total||0)/1.21,0);
   for(const g of grupos){g.n++;g.refs.push(f.ref);g.coste+=coste;if(f.problemas.length)g.alertas++}
 }
 for(const i of items){
   const base=Number(i.base);
   if(i.clase==='fijo'){const z=deTexto(i.concepto);toma(zonas,z,z).cuota+=base;continue}
   if(i.clase==='mat'){
     const partes=(i.refs||[]).map(r=>Number(String(r).replace(/^AMJ-/,''))).map(r=>[indice.get(r),materiales(r)]);
     if(partes.some(([g,b])=>!g||!Number.isFinite(b))||Math.abs(partes.reduce((s,[,b])=>s+b,0)-base)>0.004){toma(zonas,sin,sin).mat+=base;continue}
     for(const [gg,b] of partes)for(const g of gg)g.mat+=b;
     continue
   }
   const rep=i.x?.reparto_verificado;
   if(Array.isArray(rep)&&rep.length&&rep.every(v=>v.ciudad&&v.inmueble&&Number.isSafeInteger(v.base_ct))&&rep.reduce((n,v)=>n+v.base_ct,0)===Math.round(base*100)){
     for(const v of rep){
       const z=zona(v.ciudad),nombre=z+' · '+v.inmueble,valor=v.base_ct/100;
       toma(zonas,z,z).extras+=valor;
       const coincidencias=[...pisos.values()].filter(g=>g.nombre===nombre||g.nombre===z+' · '+(i.x.cliente==='HELPHOUSING'?'HELP':i.x.cliente)+'-'+v.inmueble);
       const g=coincidencias.length===1?coincidencias[0]:toma(pisos,z+'|'+v.inmueble,nombre);
       g.extras+=valor
     }
     continue
   }
   const gg=indice.get(Number(i.clase==='ord'?i.oref:i.x?.orden_ref));
   if(gg){for(const g of gg)g.extras+=base}
   else{const z=deTexto(i.concepto);toma(zonas,z,z).extras+=base}
 }
 const ordenar=m=>[...m.values()].sort((a,b)=>b.coste-a.coste||a.nombre.localeCompare(b.nombre));
 return {zonas:ordenar(zonas),pisos:ordenar(pisos)}
}
function finDireccion(control,items,parcial){
 const det=el('details'),buscar=r=>O.find(o=>Number(o.ref)===r&&!o.test);
 const a=finTerritorio(control,items,buscar,r=>{const o=buscar(r);return o?repMat(o).reduce((s,l)=>s+Number(l.subtotal),0):NaN});
 det.append(el('summary',null,'Margen por ciudad y costes por inmueble · '+a.pisos.length+' ubicaciones'));
 const filas=a.zonas.map(g=>[g.nombre,String(g.n),eur(g.cuota),eur(g.extras),eur(g.mat),eur(g.coste),parcial||g.alertas||g.nombre==='Sin asignar'?'Revisar':eur(g.cuota+g.extras+g.mat-g.coste)]);
 det.append(src('Importes sin IVA según el periodo elegido. El margen de ciudad descuenta mano de obra y materiales de técnicos. No incluye gastos generales ni costes de proveedores sin vincular. Los importes sin ciudad se muestran aparte.'));
 det.append(card('Resultado directo por ciudad',['Ciudad','Órdenes','Cuota','Extras','Materiales','Coste técnico','Margen estimado'],filas));
 det.append(src('La cuota común no se reparte entre pisos. Un ingreso por dirección no atribuye el trabajo a una orden. El coste medio incluye solo intervenciones con coste conocido y se oculta si hay incidencias. Pulsa una orden para revisar su expediente.'));
 det.append(card('Inmuebles por coste técnico',['Inmueble','Órdenes','Coste','Coste medio','Extras directos','Materiales al cliente','Expedientes'],a.pisos.map(g=>{
   const enlaces=el('div');for(const r of g.refs){const o=buscar(r);enlaces.append(o?ingMini('AMJ-'+r,()=>openDr(o)):el('span',null,'AMJ-'+r+' '))}
   return [g.nombre,String(g.n),eur(g.coste),!g.n?'—':g.alertas?'Revisar':eur(g.coste/g.n),eur(g.extras),eur(g.mat),enlaces]
 })));
 return det;
}
function finEscenario(clientes){
 const filas=[],sum=[0,0,0,0];let faltan=false;
 for(const c of clientes){
   const row=[0,0,0,0];for(const i of c.items){
     if(!['pf','pr','fp','fx'].includes(i.e))continue;
     row[i.e==='pf'?1:i.e==='pr'?2:0]+=Math.round(i.pend*100);
   }
   for(const p of c.costes){if(p.pending_gross==null||p.materials_needs_amj||p.cotejo_pago?.revisar)faltan=true;if(p.pending_gross!=null)row[3]+=Math.round(Number(p.pending_gross)*100)}
   if(row.some(x=>x!==0)){filas.push([c.cod,...row]);row.forEach((v,j)=>sum[j]+=v)}
 }
 return {filas,sum,faltan}
}
function finPosicionVista(clientes){
 const panel=el('section','card'),espacio=el('div'),b=finPosicionBanco(ING),esc=finEscenario(clientes);
 panel.append(el('h3',null,'Posición económica · AMJ'),espacio);
 espacio.style.cssText='padding:12px 14px;font-size:13px;line-height:1.55';
 const texto=t=>{const p=el('p',null,t);p.style.margin='6px 0 12px';return p};
 const euros=ct=>eur(ct/100),hora=x=>new Date(x).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short',timeZone:TZ});
 const bloque=(titulo,...contenido)=>{
   const d=el('details'),s=el('summary',null,titulo);s.style.cssText='padding:10px 0;font-weight:600;cursor:pointer';
   d.style.cssText='border-top:1px solid var(--line);overflow-wrap:anywhere';d.append(s,...contenido);espacio.append(d);
 };
 if(!b){espacio.append(texto('No se puede validar la posición con las fuentes recibidas. Consulta el último extracto y comprueba la conciliación antes de proyectar saldos.'));return panel}
 const {e,corte,clientes:ingresados}=b,v=finPosicionPagos(e,P,clientes),tr=clientes.flatMap(c=>c.sustituciones||[]);
 const vigente=!!CTX&&!!HILO&&tr.every(x=>x.ok)&&!clientes.some(c=>c.items.some(i=>i.faltaPagador));
 const titulos={tecnico:'Técnicos y colaboradores',proveedor:'Proveedores especializados',empresa:'Otros cargos de AMJ y comisiones',facturas:'Otras compras y servicios con factura',
   devuelto:'Cargos íntegramente reintegrados',fraccionado:'Cuotas de financiación pagadas',prestamo:'Préstamos entregados',anticipo:'Anticipos recuperables',
   personal:'Movimientos personales',tributos:'Impuestos cargados',revision:'Operaciones en revisión',sin_clasificar:'Naturaleza por confirmar'};
 const porCobrar=b.sinCruce?null:esc.sum[0];
 espacio.append(texto('Santander · '+e.origen+' · '+hora(e.emitido)+' (Madrid). El saldo actual no está verificado. Los cobros acreditados y las retenciones ya están incluidos en el disponible.'),
 kpis([[euros(corte.disponibleCt),'disponible al corte'],[porCobrar==null?'Por verificar':euros(porCobrar),'facturas de clientes por cobrar'],
   [v?euros(v.ajustado):'Por verificar','previsión de pagos a técnicos con ajustes'],['Sin cerrar','beneficio neto']]));
 if(v)espacio.append(texto('La previsión de técnicos incluye '+euros(v.baja)+' de bajas y '+euros(v.revision)+' en revisión. No implica autorización para pagar.'));
 if(b.sinCruce)espacio.append(texto('Hay abonos o cobros sin verificar. No se calcula un saldo futuro con ellos.'));
 const pendiente=(b.conceptos.get('revision')||0)+(b.conceptos.get('sin_clasificar')||0);
 if(pendiente)espacio.append(texto(euros(pendiente)+' en cargos ya descontados del saldo que necesitan una clasificación definitiva.'));
 const caja=b.resumen.map(m=>[mesTxt(m.mes),euros(m.apertura),euros(m.clientes),euros(m.otros),euros(m.salidas),euros(m.cierre)]);
 const desglose=[...b.conceptos.entries()].sort((a,b)=>b[1]-a[1]).map(([tipo,ct])=>[titulos[tipo]||tipo,...b.resumen.map(m=>euros(e.clases.find(c=>c.mes===m.mes&&c.tipo===tipo)?.ct||0)),euros(ct)]);
 desglose.push(['Total de salidas',...b.resumen.map(m=>euros(m.salidas)),euros(b.salidas)]);
 bloque('Caja · '+b.abonos+' abonos y '+b.cargos+' cargos desde el '+fechaTxt(e.inicio),
   texto('Saldo de apertura '+euros(b.apertura)+' + entradas '+euros(b.entradas)+' − salidas '+euros(b.salidas)+' = '+euros(corte.realCt)+'. Restando '+euros(corte.retencionesCt)+' de retenciones quedan '+euros(corte.disponibleCt)+' disponibles.'),
   card('Movimientos de la cuenta',['Mes','Apertura','Clientes','Otros abonos','Cargos','Cierre'],caja),
   texto('El saldo real varió en '+euros(b.entradas-b.salidas)+'. De los abonos, '+euros(ingresados)+' corresponden a clientes y '+euros(b.entradas-ingresados)+' a otros conceptos. '+(e.antes.n?'Los '+e.antes.n+' movimientos anteriores al inicio contable ya están en la apertura.':'')),
   card('Salidas sin duplicar',['Concepto',...b.resumen.map(m=>mesTxt(m.mes)),'Total'],desglose),
   texto('Los cargos de técnicos que figuran también en gastos extra se incluyen una sola vez. Las compras mixtas se reparten por importe.'),
   ...e.notas.map(n=>texto(fechaTxt(n.dia)+' · '+euros(n.ct)+' · '+n.motivo)));
 if(v){
   const cuota=[...v.ciclos.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([dia,ct])=>[dia?fechaTxt(dia):'Sin fecha',euros(ct),dia&&dia<todayStr()?'Ciclo vencido':'Previsión según ciclo']);
   const pagos=[
   ['Órdenes activas con importe conocido',euros(v.regular),'Incluye '+euros(v.vencido)+' con ciclo vencido.'],
   ['Técnicos de baja',euros(v.baja),'Pendiente de revisar. La baja no cancela el saldo.'],
   ...v.detalles.map(([ref,ct,nota])=>['AMJ-'+ref,euros(ct),nota]),
   ...e.anticipos.map(a=>[a.operacion,a.saldo_ct==null?'En revisión':euros(a.saldo_ct),euros(a.pagado_ct)+' ya transferidos. '+(a.ref?'El saldo de factura sustituye a la estimación de la orden.':a.saldo_ct==null?'Falta confirmar cómo se aplica el anticipo. Sin deuda adicional supuesta.':'Condicionado a la finalización del trabajo.')]),
   ...e.documentos.filter(d=>d.fraccionado&&!d.expediente).map(d=>[d.emisor+' · '+d.numero,euros(d.total_ct-d.pagado_ct),'Cuotas aplicadas por '+euros(d.pagado_ct)+' de '+euros(d.total_ct)+'. Sin calendario confirmado.'])];
   bloque('Obligaciones y vencimientos · '+euros(v.reserva)+' si se reserva todo lo identificado',
     texto('La app registra '+euros(v.app)+' pendientes en '+v.n+' órdenes. En la previsión se sustituyen '+euros(v.sustituido)+' estimados por '+euros(v.documental)+' pendientes según factura.'),
     card('Importes conocidos y saldos en revisión',['Origen','Importe','Alcance'],pagos),
     card('Fechas de las órdenes activas',['Vencimiento','Importe conocido','Situación'],cuota),
     texto('Se incluyen '+euros(v.posterior)+' de órdenes terminadas después del corte bancario.'+(v.fuera.length?' Órdenes sin ficha de cliente incluidas en el total · '+v.fuera.map(n=>'AMJ-'+n).join(', ')+'.':'')+
       (v.faltan.length?' Faltan costes por validar en '+v.faltan.map(n=>'AMJ-'+n).join(', ')+'. El importe conocido de esas órdenes sí está incluido.':'')),
     ingMini('Ver pagos a técnicos',()=>document.querySelector('.nav[data-sec="pagos"]')?.click()));
   bloque('Simulación de tesorería · '+euros(corte.disponibleCt-v.reserva)+' tras reservar los importes conocidos',
     card('Escenarios sin añadir ingresos futuros',['Hipótesis','Reserva acumulada','Resto del saldo al corte'],[
       ['Órdenes activas y saldos de factura que sustituyen estimaciones',euros(v.regular+v.documental),euros(corte.disponibleCt-v.regular-v.documental)],
       ['También bajas y órdenes en revisión',euros(v.ajustado),euros(corte.disponibleCt-v.ajustado)],
       ['También trabajos condicionados y financiación completa',euros(v.reserva),euros(corte.disponibleCt-v.reserva)]]),
     texto('La última fila supone que todos los importes se pagan, incluso los que no han vencido. Quedan fuera futuros impuestos, gastos recurrentes sin vencimiento, costes sin validar y movimientos bancarios posteriores al corte. No se ha apartado dinero en la cuenta.'));
 }else espacio.append(texto('Pagos y previsión por verificar. No hay suficientes datos coincidentes para calcular una reserva.'));
 const tarifas=clientes.flatMap(c=>c.items).filter(i=>i.e==='pr'&&i.clase==='fijo').reduce((n,i)=>n+Math.round(i.pend*100),0);
 bloque('Facturación y resultado · '+(vigente?euros(esc.sum[1])+' por facturar y '+euros(esc.sum[2])+' en curso':'datos parciales'),
   texto('Solo las facturas emitidas con saldo pendiente cuentan como derechos de cobro. Los periodos en curso incluyen '+euros(tarifas)+' en cuotas y '+euros(esc.sum[2]-tarifas)+' en otras partidas. Son importes previstos con IVA.'),
   ...tr.map(r=>texto(r.ok?r.cliente+' · '+euros(r.total_ct)+' en materiales excluidos de la previsión. El extra AMJ-'+r.orden+' ya se cobró en la factura '+r.factura+'.':'Revisar el cierre de materiales de '+r.cliente+' antes de volver a facturar.')),
   texto('La variación del banco incluye IVA, operaciones personales, financiación y devoluciones. El margen por cliente descuenta los costes directos registrados. Falta cerrar gastos generales, costes externos, impuestos y ajustes del periodo para determinar el beneficio neto.'));
 const s=e.stripe;
 if(s&&[s.cobros,s.devoluciones,s.costes,s.neto,s.abonado].every(Number.isSafeInteger)&&s.cobros-s.devoluciones-s.costes===s.neto&&!s.incidencias&&!s.pendientes){
   bloque('Stripe · '+euros(s.neto)+' netos en el periodo',
   texto('Desde el '+fechaTxt(s.desde)+' hasta el '+hora(s.instante)+' (Madrid) · '+euros(s.cobros)+' cobrados − '+euros(s.devoluciones)+' devueltos − '+euros(s.costes)+' de costes. Abonos cotejados con el banco · '+euros(s.abonado)+'. No se suma Stripe al disponible de Santander.'));
 }else espacio.append(texto('Stripe pendiente de verificación. No se añade al saldo bancario.'));
 return panel;
}
function finPrevision(clientes){
 const det=el('details'),a=finEscenario(clientes);
 det.append(el('summary',null,'Tesorería · cobros, facturación y pagos a técnicos por cliente'));
 det.append(src('Importes con IVA de los periodos abiertos y anteriores. Las cuotas en curso son previsiones. La última columna muestra la estimación original de las órdenes, incluidas las que siguen en revisión. Consulta los ajustes en Posición económica.'));
 const refAsignadas=new Set(clientes.flatMap(c=>c.costes.map(r=>Number(r.reference))));
 const sinFicha=(P||[]).filter(r=>!/prueba|NO ASIGNAR/i.test(r.technician||'')&&!refAsignadas.has(Number(r.reference)));
 const pendienteFuera=sinFicha.reduce((n,r)=>n+Math.round(Number(r.pending_gross||0)*100),0);
 if(pendienteFuera){a.filas.push(['Órdenes sin ficha',0,0,0,pendienteFuera]);a.sum[3]+=pendienteFuera}
 const rows=[...a.filas,['Total',...a.sum]].map(([c,...v])=>[c,...v.map(x=>eur(x/100))]);
 det.append(card('Previsión de tesorería',['Cliente','Por cobrar','Por facturar','En curso','Estimación original de la app'],rows));
 if(!P||!CTX||!HILO||a.faltan)det.append(src('Datos parciales. Hay costes o materiales sin confirmar.'))
 else det.append(src('El total excluye los proveedores externos. No sumar esta tabla a las reservas.'));
 return det;
}
function finBloque(C){
  /* Del día siguiente al cierre a fin de mes se abre el periodo que acaba de cerrar, que es el que toca facturar. */
  const ym=finMes[C.cod]||(C.dia&&Number(todayStr().slice(8))>C.dia?mesMas(C.hoyM,-1):C.hoyM), [d0,d1]=finPer(C.dia,ym), fi=C.fi;
  if(fi.materiales_por_sociedad&&(!CTX||!HILO)){
    const c=el('div','card');c.append(el('h3',null,(fi.nombre||C.cod)+' · '+C.cod),src('Consultando las órdenes, sus sociedades de facturación y sus materiales en el servidor.'));
    return c;
  }
  const enP=i=>i.clase==='fijo'||i.clase==='mat'?i.mes===ym:(i.fecha>=d0&&i.fecha<=d1);
  const delP=C.items.filter(enP), antes=C.items.filter(i=>!enP(i)&&i.e!=='co'&&(i.clase==='fijo'||i.clase==='mat'?i.mes<ym:i.fecha<d0));
  const cost=C.costes.filter(x=>{ const d=dayOf(x.finished_at); return d>=d0&&d<=d1 });
  const mo=finLaborSum(cost), mat=cost.reduce((t,x)=>t+Number(x.materials_total||0),0), pt=cost.reduce((t,x)=>t+Number(x.pending_gross||0),0);
  const entra=delP.reduce((t,i)=>t+i.base,0), vis=delP.concat(antes);
  const pf=vis.filter(i=>i.e==='pf').reduce((t,i)=>t+i.tot,0), pc=vis.filter(i=>i.e==='fp'||i.e==='fx').reduce((t,i)=>t+i.pend,0);
  const heads=['Fecha','Tipo','Concepto','Base','Con IVA','Factura','Estado',''];
  const c=card((fi.nombre||C.cod)+(fi.nombre&&fi.nombre!==C.cod?' · '+C.cod:''),heads,delP.map(finFila),'Nada anotado en este periodo.');
  const top=el('div'); top.style.cssText='display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:-4px 0 6px';
  const per=el('b',null,(C.dia?'Cierre del '+fechaTxt(d0)+' al '+fechaTxt(d1):'Mes de '+mesTxt(ym))+(ym===C.hoyM?' · en curso':''));
  top.append(ingMini('‹ Anterior',()=>{ finMes[C.cod]=mesMas(ym,-1); renderSec() }),per);
  if(ym<C.hoyM) top.append(ingMini('Siguiente ›',()=>{ finMes[C.cod]=mesMas(ym,1); renderSec() }));
  top.append(ingMini('Presupuestos',async()=>{
    try{
      const {abrir}=await import(location.pathname.includes('/beta/')?'../facturas/presupuestos.mjs?v=20261216c':'./facturas/presupuestos.mjs?v=20261216c');
      await abrir({codigo:C.cod,nueva:nwOpen,api:(p_accion,p_datos)=>rpcW('amj_admin_presupuestos',{p_cliente:C.cod,p_accion,p_datos}),
        pdf:async(p_accion,p_datos)=>{
          const r=await fetch(SB+'/functions/v1/amj-finance-presupuestos',{method:'POST',headers:{...await authHdr(),'Content-Type':'application/json'},body:JSON.stringify({p_cliente:C.cod,p_accion,p_datos})});
          if(!r.ok||!r.headers.get('Content-Type')?.includes('application/pdf'))throw Error('PDF');
          return r.blob()
        },actualizar:async()=>{ING=await rpc('amj_admin_ingresos',{});renderSec()}
      })
    }catch(e){ingMsg='No se pudieron abrir los presupuestos. Actualiza el panel.';renderSec()}
  }));
  top.append(ingMini('Crear factura',async()=>{
    try{
      const {abrir}=await import(location.pathname.includes('/beta/')?'../facturas/generador.mjs?v=modelo61-2':'./facturas/generador.mjs?v=modelo61-2');
      await abrir({codigo:C.cod,mes:ym,items:delP,fi,rpc:rpcW,
        pdf:async b=>{
          const r=await fetch(SB+'/functions/v1/amj-finance-facturas',{method:'POST',headers:{...await authHdr(),'Content-Type':'application/json'},body:JSON.stringify(b)});
          if(!r.ok)throw new Error(r.status===409?'VISTA_DESACTUALIZADA':'HTTP '+r.status);
          return r.blob();
        },
        actualizar:async()=>{ING=await rpc('amj_admin_ingresos',{});renderSec();}
      });
    }catch(e){ingMsg='No se pudo abrir el generador de facturas. Actualiza la página y vuelve a intentarlo.';renderSec();}
  }));
  const ficha=[]; if(fi.dia_emision_factura) ficha.push('facturación el día '+fi.dia_emision_factura); if(fi.limite_compra_material_mes!=null) ficha.push('materiales autorizados hasta '+eur(fi.limite_compra_material_mes)+' sin IVA al mes entre ambas sociedades'); if(Number(fi.cuota_mensual)>0) ficha.push('Tarifa plana '+eur(fi.cuota_mensual)+' + IVA'); if(fi.cupo_mensual) ficha.push('cupo '+fi.cupo_mensual+' avisos');
  if(fi.tarifa_hora_bloque) ficha.push(eur(fi.tarifa_hora_bloque)+'/h'+(fi.tarifa_hora_fuera_horario?' ('+eur(fi.tarifa_hora_fuera_horario)+'/h fuera de horario)':''));
  ficha.push(C.dia?'cierre el día '+C.dia:'cierre a fin de mes'); if(fi.contrato_fin) ficha.push('contrato hasta el '+fechaTxt(fi.contrato_fin));
  const cuotaF=delP.filter(i=>i.clase==='fijo').reduce((t,i)=>t+i.base,0);
  const nodos=[top,src('Ficha del cliente: '+ficha.join(' · ')+'.')];
  for(const r of C.sustituciones||[])if(r.hasta===d1)nodos.push(el('p',r.ok?'muted':'banner',r.ok?'Materiales del cierre incluidos en el extra AMJ-'+r.orden+' · factura '+r.factura+'. Se conservan los costes.':'Revisar el cruce de materiales antes de facturar este periodo.'));
  if(!ENSAYO&&!LOCAL)nodos.push(panelFacturasExternas(C.cod,d0,d1))
  const ajusteVigente=(ING.meses||[]).some(a=>String(a.mes).slice(0,7)===ym&&delP.some(i=>i.clase==='fijo'&&i.ref===a.fijo_id));
  if(Number(fi.cuota_mensual)>0&&!ajusteVigente&&ym===todayStr().slice(0,7)&&Math.abs(cuotaF-Number(fi.cuota_mensual))>0.004) nodos.push(src('⚠ La tarifa plana de la ficha ('+eur(fi.cuota_mensual)+') no coincide con la cuota anotada en FINANCE para este periodo ('+eur(cuotaF)+'). Revisa cuál es la buena.'));
  const matT=mat/1.21;
  const control=finCobertura(cost,real().filter(o=>o.st==='completed'&&o.fa&&dayOf(o.fa)>=d0&&dayOf(o.fa)<=d1&&clName(o.cl)===C.cod),delP);
  const parcial=!P||!CTX||!HILO||control.incompleto;
  if(parcial) nodos.push(src('Margen pendiente. Faltan datos de ingresos o costes. Consulta el detalle por orden. Las cifras de coste muestran únicamente los importes disponibles.'));
  nodos.push(finDesglose(control),finDireccion(control,delP,parcial));
  nodos.push(kpis([[eur(entra),'Importe del periodo sin IVA (cuota, extras y materiales)'],[eur(mo),'mano de obra de técnicos (sin IVA)'],[eur(matT),'coste de materiales de técnicos (sin IVA)'],[parcial?'Pendiente':eur(entra-mo-matT),'Margen estimado antes de gastos generales'],[eur(pf),'pendiente de facturación'],[eur(pc),'pendiente de cobro']]));
  nodos.push(src('El margen incluye importes pendientes de facturar o cobrar. Se calcula con las bases del periodo y descuenta la mano de obra y los materiales de los técnicos.'));
  if(!CTX||!HILO) nodos.push(src('Materiales: comprobando importes…'));
  const tb=c.querySelector('table'); nodos.forEach(n=>c.insertBefore(n,tb));
  const bar=el('div'); bar.style.cssText='margin:10px 0 4px'; bar.append(ingMini('＋ Extra de '+(fi.nombre||C.cod),()=>ingAbrir('extra',{soloCliente:C.cod})),ingMini('＋ Cuota fija',()=>ingAbrir('fijo',{soloCliente:C.cod}))); c.append(bar);
  if(antes.length){ const a=card('De periodos anteriores, sin facturar o sin cobrar',heads,antes.map(finFila)); const t2=a.querySelector('table'); c.append(a.querySelector('h3'),t2) }
  const misF=(ING.fijos||[]).filter(f=>f.cliente===C.cod&&!f.anulado_en);
  if(misF.length){ const fc=card('Cuota fija anotada en FINANCE',['Concepto','Al mes sin IVA','Con IVA','Desde','Hasta',''],misF.map(f=>{ const a=el('span'); a.append(ingMini('Corregir',()=>ingAbrir('fijo',f)),ingMini('Importe de un mes',()=>ingAbrir('mes',{f,m:ym})),ingMini('Anular',()=>ingAbrir('anular',{que:'fijo',id:f.id,titulo:C.cod+' · '+f.concepto})));
      return [f.concepto,eur(f.importe_mensual),eur(Number(f.importe_mensual)*(1+Number(f.iva_pct)/100)),fechaTxt(f.desde),f.hasta?fechaTxt(f.hasta):'vigente',a] })); c.append(fc.querySelector('h3'),fc.querySelector('table')) }
  const ids=new Set(C.items.map(i=>i.ref)), cobs=(ING.cobros||[]).filter(k=>!k.anulado_en&&ids.has(k.tipo==='fijo'?k.fijo_id:k.extra_id));
  if(cobs.length){ const tit={}; C.items.forEach(i=>{ tit[i.ref+'|'+(i.mes||'')]=i.titulo });
    const cruzados=finCotejo(ING);
    const kc=card('Cobros registrados',['Registro','Importe','De qué','Referencia','Abono en Santander',''],cobs.slice().reverse().map(k=>{ const de=tit[(k.tipo==='fijo'?k.fijo_id:k.extra_id)+'|'+(k.tipo==='fijo'?String(k.mes).slice(0,7):'')]||'—';
      const acciones=el('span');
      acciones.append(ingMini('Corregir cobro',()=>ingAbrir('corregirCobro',{cobro:k,titulo:de})),
        ingMini('Anular cobro',()=>ingAbrir('anular',{que:'cobro',id:k.id,titulo:'cobro de '+eur(k.importe)+' · '+de})));
      const a=cruzados?.porCobro.get(k.id);
      const estado=a?badge(fechaTxt(a.fecha)+' · '+a.documento+(a.cobros.length>1?' · abono agrupado':''),'ok'):badge('Sin acreditar en el extracto','s-pending');
      return [k.fecha?fechaTxt(k.fecha):'Sin fecha',eur(k.importe),de,k.referencia||'—',estado,acciones] }));
    c.append(kc.querySelector('h3'),kc.querySelector('table')) }
  const ptAntes=C.costes.filter(x=>dayOf(x.finished_at)<d0).reduce((t,x)=>t+Number(x.pending_gross||0),0);
  const cc=card('Lo que cuesta en el periodo',['Órdenes hechas por técnicos','Mano de obra sin IVA','Materiales','Estimación de la app (este periodo)','Estimación de la app (periodos anteriores)'],[[cost.length,eur(mo),eur(mat),eur(pt),eur(ptAntes)]]);
  c.append(cc.querySelector('h3'),cc.querySelector('table'));
  if(CTX&&HILO){
    const porFacturar=C.items.filter(i=>i.e==='pf').reduce((s,i)=>s+i.tot,0);
    const porCobrar=C.items.filter(i=>i.e==='fp'||i.e==='fx').reduce((s,i)=>s+i.pend,0);
    c.append(src('Todos los periodos · '+eur(porFacturar)+' pendientes de facturación · '+eur(porCobrar)+' pendientes de cobro.'));
  }
  return c }
/* Los registros internos incluyen IVA. El cotejo bancario se comprueba por separado. */
const ingSuma=a=>(a||[]).reduce((t,c)=>t+Number(c.importe),0);
const ingR2=v=>Math.round(v*100)/100;
/* Una factura emitida usa el total documental devuelto por FINANCE; el cálculo de base e IVA es solo el fallback. */
const ingExtraTotal=x=>x.total_con_iva!=null&&Number.isFinite(Number(x.total_con_iva))?ingR2(Number(x.total_con_iva)):ingR2(Number(x.importe)*(1+Number(x.iva_pct)/100));
function ingDeuda(R){ const porF={}, porX={}; (ING.cobros||[]).filter(c=>!c.anulado_en).forEach(c=>{
    if(c.tipo==='fijo'){ const k=c.fijo_id+'|'+String(c.mes).slice(0,7); (porF[k]=porF[k]||[]).push(c) } else (porX[c.extra_id]=porX[c.extra_id]||[]).push(c) });
  const ovr={}; (ING.meses||[]).forEach(m=>{ ovr[m.fijo_id+'|'+String(m.mes).slice(0,7)]=m });
  const lista=[], tope=mesMas(R.hoyM,-11);
  R.F.forEach(f=>{ let m=f.desde.slice(0,7); if(m<tope) m=tope;
    for(;m<=R.hoyM&&(!f.hasta||m<=f.hasta.slice(0,7));m=mesMas(m,1)){ const r=ingFijoMes(f,m,ovr); if(!r) continue;
      const tot=ingR2(r.imp*(1+Number(f.iva_pct)/100)), cob=ingR2(ingSuma(porF[f.id+'|'+m]));
      lista.push({clase:'fijo',orden:m+'-00',cuando:mesTxt(m),cliente:f.cliente,concepto:f.concepto,doc:r.motivo||'—',tot,cob,pend:ingR2(tot-cob),ref:f.id,mes:m,titulo:f.cliente+' · '+f.concepto+' · '+mesTxt(m)}) } });
  R.X.forEach(x=>{ const tot=ingExtraTotal(x), cob=ingR2(ingSuma(porX[x.id]));
    lista.push({clase:'extra',orden:String(x.fecha),cuando:fechaTxt(x.fecha),cliente:x.cliente,concepto:x.concepto,doc:x.numero_factura||'—',tot,cob,pend:ingR2(tot-cob),ref:x.id,mes:null,titulo:x.cliente+' · '+(x.numero_factura?'factura '+x.numero_factura:x.concepto)}) });
  lista.sort((a,b)=>b.orden.localeCompare(a.orden)||a.cliente.localeCompare(b.cliente));
  const sum=cl=>lista.filter(d=>!cl||d.clase===cl).reduce((a,d)=>({tot:a.tot+d.tot,cob:a.cob+d.cob,pend:a.pend+d.pend}),{tot:0,cob:0,pend:0});
  return {lista,fijo:sum('fijo'),extra:sum('extra'),todo:sum('')} }
const ingEstadoCobro=d=>d.pend<=0.004?(finAcreditacion(d.ref,d.mes)?.ct===Math.round(d.cob*100)?badge('Acreditado por Santander','ok'):badge('Cobro registrado','s-active')):badge(d.cob>0.004?'Registro parcial':'Pendiente de cobro','s-pending');
function ingAbrir(tipo,dato){ ingMsg=null;
  if(dato&&dato.soloCliente){ const c=dato.soloCliente; dato=null; ingAbrir(tipo,null); ingForm.cliente=c; renderSec(); return }
  if(tipo==='factura') ingForm={tipo,que:dato.clase,item:dato,ref:dato.ref,mes:dato.mes,titulo:dato.titulo,total:dato.tot,factura:dato.fac||'',fecha:dato.ffac||hoyISO(),error:''};
  else if(tipo==='fijo') ingForm={tipo,id:dato?dato.id:nuevoId(),nuevo:!dato,cliente:dato?dato.cliente:'',concepto:dato?dato.concepto:'Cuota mensual',importe:dato?String(dato.importe_mensual):'',iva:dato?String(Number(dato.iva_pct)):'21',desde:dato?dato.desde:'',hasta:dato&&dato.hasta?dato.hasta:'',notas:dato&&dato.notas?dato.notas:'',error:''};
  else if(tipo==='extra') ingForm={tipo,id:dato?dato.id:nuevoId(),nuevo:!dato,cliente:dato?dato.cliente:'',fecha:dato?dato.fecha:hoyISO(),concepto:dato?dato.concepto:'',importe:dato?String(dato.importe):'',iva:dato?String(Number(dato.iva_pct)):'21',orden:dato&&dato.orden_ref?String(dato.orden_ref):'',factura:dato&&dato.numero_factura?dato.numero_factura:'',notas:dato&&dato.notas?dato.notas:'',error:''};
  else if(tipo==='mes') ingForm={tipo,f:dato.f,mes:dato.m||todayStr().slice(0,7),importe:dato.imp!=null?String(dato.imp):'',motivo:'',error:''};
  else if(tipo==='corregirCobro'){
    const cobro=dato.cobro;
    ingForm={tipo,original:cobro,titulo:dato.titulo,fecha:cobro.fecha||'',referencia:cobro.referencia||'',notas:cobro.notas||'',error:''};
  }
  else if(tipo==='cobro') ingForm={tipo,id:nuevoId(),que:dato.clase,ref:dato.ref,mes:dato.mes,titulo:dato.titulo,total:dato.tot,pend:dato.pend,importe:dato.pend.toFixed(2),fecha:'',referencia:dato.doc&&dato.doc!=='—'?(dato.clase==='extra'?'Factura '+dato.doc:dato.doc):'',notas:'',error:''};
  else ingForm={tipo:'anular',que:dato.que,id:dato.id,titulo:dato.titulo,motivo:'',error:''};
  renderSec(); const b=$('obody'); if(b&&b.scrollIntoView) b.scrollIntoView({block:'start'}) }
function ingCerrar(){ ingForm=null; renderSec() }
async function ingEnviar(){ const f=ingForm; let nombre, args, hecho;
  const imp=payNum(f.importe), iva=f.iva===undefined?21:payNum(f.iva);
  if(f.tipo==='fijo'){
    if(!f.cliente.trim()) return ingFallo('Escribe el cliente.'); if(!f.concepto.trim()) return ingFallo('Escribe el concepto, por ejemplo «Cuota mensual» y la ciudad.');
    if(!(imp>0)) return ingFallo('El importe mensual sin IVA debe ser mayor que cero.'); if(!(iva>=0&&iva<=100)) return ingFallo('El IVA debe estar entre 0 y 100.');
    if(!f.desde) return ingFallo('Pon desde qué fecha vale esta cuota.'); if(f.hasta&&f.hasta<f.desde) return ingFallo('La fecha de fin no puede ser anterior al inicio.');
    nombre='amj_admin_ingreso_fijo_guardar'; args={p_id:f.id,p_cliente:f.cliente.trim(),p_concepto:f.concepto.trim(),p_importe:imp,p_iva:iva,p_desde:f.desde,p_hasta:f.hasta||null,p_notas:f.notas.trim()||null};
    hecho='Cuota de '+f.cliente.trim()+' · '+f.concepto.trim()+': '+eur(imp)+' al mes + IVA.' }
  else if(f.tipo==='extra'){
    if(!f.cliente.trim()) return ingFallo('Escribe el cliente.'); if(!f.concepto.trim()) return ingFallo('Escribe qué trabajo se factura.');
    if(!(imp>0)) return ingFallo('El importe sin IVA debe ser mayor que cero.'); if(!(iva>=0&&iva<=100)) return ingFallo('El IVA debe estar entre 0 y 100.');
    if(!f.fecha) return ingFallo('Pon la fecha.'); const ord=f.orden.trim().replace(/^AMJ-?/i,'');
    if(ord&&!/^\d+$/.test(ord)) return ingFallo('El número de orden son solo cifras, por ejemplo 430.');
    nombre='amj_admin_ingreso_extra_guardar'; args={p_id:f.id,p_cliente:f.cliente.trim(),p_fecha:f.fecha,p_concepto:f.concepto.trim(),p_importe:imp,p_iva:iva,p_orden:ord?Number(ord):null,p_factura:f.factura.trim()||null,p_notas:f.notas.trim()||null};
    hecho='Extra de '+f.cliente.trim()+': '+eur(imp)+' + IVA · '+f.concepto.trim()+'.' }
  else if(f.tipo==='mes'){
    if(!/^\d{4}-\d{2}$/.test(f.mes)) return ingFallo('Elige el mes.'); if(!(imp>=0)) return ingFallo('Escribe el importe real de ese mes, sin IVA. Puede ser 0 si no se facturó.');
    if(f.motivo.trim().length<3) return ingFallo('Escribe el motivo, por ejemplo «mes partido».');
    nombre='amj_admin_ingreso_fijo_mes'; args={p_fijo:f.f.id,p_mes:f.mes+'-01',p_importe:imp,p_motivo:f.motivo.trim()};
    hecho=f.f.cliente+' · '+f.f.concepto+': '+mesTxt(f.mes)+' queda en '+eur(imp)+'.' }
  else if(f.tipo==='factura'){
    if(!f.factura.trim()) return ingFallo('Escribe el número de factura, por ejemplo 075/26/57.');
    if(!f.fecha) return ingFallo('Pon la fecha de la factura.'); if(f.fecha>hoyISO()) return ingFallo('La fecha de la factura no puede ser futura.');
    if(f.que==='mat'||f.que==='ord'){ const id=crypto.randomUUID(), it=f.item; ingBusy=true; renderSec();
      const args0=f.que==='mat'?{p_id:id,p_cliente:it.cod,p_fecha:it.d1,p_concepto:'Materiales del '+it.titulo.split('materiales ')[1]+' (a precio de compra)',p_importe:it.base,p_iva:21,p_orden:null,p_factura:f.factura.trim(),p_notas:it.ref+' · '+it.refs.join(', ')}
        :{p_id:id,p_cliente:it.cod,p_fecha:it.d1,p_concepto:it.texto,p_importe:it.base,p_iva:21,p_orden:it.oref,p_factura:f.factura.trim(),p_notas:'Presupuesto aceptado en la app (AMJ-'+it.oref+')'};
      rpcW('amj_admin_ingreso_extra_guardar',args0)
        .then(()=>rpcW('amj_admin_ingreso_facturar',{p_tipo:'extra',p_ref:id,p_mes:null,p_factura:f.factura.trim(),p_fecha:f.fecha}))
        .then(()=>{ ingMsg='Facturado: '+f.titulo+' · factura '+f.factura.trim()+'.'; ingForm=null; return rpc('amj_admin_ingresos',{}).then(r=>{ ING=r }) })
        .catch(e=>{ f.error=ingErrTxt((e&&e.message)||'') }).finally(()=>{ ingBusy=false; renderSec() }); return }
    nombre='amj_admin_ingreso_facturar'; args={p_tipo:f.que,p_ref:f.ref,p_mes:f.mes?f.mes+'-01':null,p_factura:f.factura.trim(),p_fecha:f.fecha};
    hecho='Facturado: '+f.titulo+' · factura '+f.factura.trim()+'.' }
  else if(f.tipo==='corregirCobro'){
    if(f.fecha&&f.fecha>hoyISO()) return ingFallo('La fecha del cobro no puede ser futura.');
    const original=f.original;
    nombre='amj_admin_cobro_conciliar';
    args={p_id:original.id,p_fecha_previa:original.fecha||null,p_referencia_previa:original.referencia||null,
      p_notas_previas:original.notas||null,p_fecha:f.fecha||null,
      p_referencia:f.referencia.trim()||null,p_notas:f.notas.trim()||null};
    hecho='Cobro actualizado: '+eur(original.importe)+' · '+f.titulo+'.';
  }
  else if(f.tipo==='cobro'){
    if(!(imp>0)) return ingFallo('Escribe lo cobrado, IVA incluido.'); if(imp>f.pend+0.004) return ingFallo('No puedes anotar más de lo que queda por cobrar: '+eur(f.pend)+'.');
    if(f.fecha&&f.fecha>hoyISO()) return ingFallo('La fecha del cobro no puede ser futura.');
    nombre='amj_admin_ingreso_cobro_guardar'; args={p_id:f.id,p_tipo:f.que,p_ref:f.ref,p_mes:f.mes?f.mes+'-01':null,p_importe:imp,p_fecha:f.fecha||null,p_referencia:f.referencia.trim()||null,p_notas:f.notas.trim()||null};
    hecho='Cobro anotado: '+eur(imp)+' · '+f.titulo+'.' }
  else { if(f.motivo.trim().length<5) return ingFallo('Escribe el motivo de la anulación.');
    nombre='amj_admin_ingreso_anular'; args={p_tipo:f.que,p_id:f.id,p_motivo:f.motivo.trim()}; hecho='Anulado: '+f.titulo+'.' }
  ingBusy=true; f.error=''; renderSec();
  try{ await rpcW(nombre,args); ingMsg=hecho; ingForm=null;
    /* Se vuelve a leer del servidor en el acto: lo que se ve es lo que ha quedado guardado. */
    try{ ING=await rpc('amj_admin_ingresos',{}) }catch(_){ ING=null }
    ingBusy=false; renderSec() }
  catch(e){ ingBusy=false; f.error=ingErrTxt((e&&e.message)||''); renderSec() } }
/* Histórico · último extracto importado. El último extracto es común a todos los clientes y periodos de facturación. */
let banco={estado:'inicial',extracto:null,detalle:false};
const eurosBanco=new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR',useGrouping:'always'});
function centimosBanco(valor){
  if((typeof valor!=='number'&&typeof valor!=='string')||!/^[-+]?\d+(?:\.\d{1,2})?$/.test(String(valor))) throw new Error('EXTRACTO_INVALIDO');
  const centimos=Math.round(Number(valor)*100);
  if(!Number.isSafeInteger(centimos)) throw new Error('EXTRACTO_INVALIDO');
  return centimos;
}
function leerExtracto(datos){
  if(!datos||!Object.hasOwn(datos,'extracto')) throw new Error('EXTRACTO_INVALIDO');
  if(datos.extracto===null) return null;
  const e=datos.extracto;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(e.desde)||!/^\d{4}-\d{2}-\d{2}$/.test(e.hasta)||e.desde>e.hasta||
     !/(?:Z|[+-]\d{2}:\d{2})$/i.test(e.emitido_en)||!Number.isFinite(Date.parse(e.emitido_en))) throw new Error('EXTRACTO_INVALIDO');
  const resultado={desde:e.desde,hasta:e.hasta,emitido_en:e.emitido_en};
  for(const campo of ['saldo_apertura','entradas','salidas','saldo_contable','saldo_disponible','retenciones']){
    resultado[campo]=centimosBanco(e[campo]);
  }
  if(resultado.entradas<0||resultado.salidas<0||resultado.retenciones<0) throw new Error('EXTRACTO_INVALIDO');
  for(const campo of ['numero_entradas','numero_salidas']){
    if(!Number.isSafeInteger(e[campo])||e[campo]<0) throw new Error('EXTRACTO_INVALIDO');
    resultado[campo]=e[campo];
  }
  if(e.saldo_consolidado!=null) resultado.saldo_consolidado=centimosBanco(e.saldo_consolidado);
  if(e.puente!=null){
    try{
      const p={};
      for(const campo of ['cobros_panel','otros_abonos','gastos_extra','otras_salidas']){
        p[campo]=centimosBanco(e.puente[campo]);
        if(p[campo]<0) throw new Error('DESGLOSE_INVALIDO');
      }
      for(const campo of ['abonos_cliente_sin_vinculo','devoluciones','pagos_tecnicos']){
        if(e.puente[campo]==null) continue;
        p[campo]=centimosBanco(e.puente[campo]);
        if(p[campo]<0) throw new Error('DESGLOSE_INVALIDO');
      }
      if((p.abonos_cliente_sin_vinculo||0)+(p.devoluciones||0)>p.otros_abonos||(p.pagos_tecnicos||0)>p.otras_salidas) throw new Error('DESGLOSE_INVALIDO');
      p.cotejado_en=e.puente.cotejado_en;
      if(p.cobros_panel+p.otros_abonos!==resultado.entradas||p.gastos_extra+p.otras_salidas!==resultado.salidas) throw new Error('DESGLOSE_INVALIDO');
      resultado.puente=p;
    }catch(_){ resultado.errorDesglose=true }
  }
  return resultado;
}
async function cargarSaldoBanco(){
  const solicitud=banco;
  if(solicitud.estado==='cargando') return;
  solicitud.estado='cargando'; solicitud.extracto=null;
  function actualizar(){const tarjeta=$('saldo-cuenta-amj'); if(solicitud===banco&&tarjeta) tarjeta.replaceWith(vistaSaldoBanco())}
  actualizar();
  try{ solicitud.extracto=leerExtracto(await rpc('amj_admin_saldo_bancario',{})); solicitud.estado='listo' }
  catch(error){ solicitud.estado=error.message==='ACCESS_DENIED'?'denegado':'error' }
  actualizar();
}
// FINANCE: control de pagos, solo lectura
let periodoPagos='', desplegadosPago=new Set();
function resumenTransferencias(grupos,mes){
  const filas=grupos.filter(g=>g.clase==='tecnico'&&(!mes||g.dia.slice(0,7)===mes));
  const ok=filas.filter(g=>g.ok), app=ok.filter(g=>g.partidas>0);
  const suma=a=>a.reduce((n,g)=>n+g.ct,0);
  return {filas,n:ok.length,total:suma(ok),app:suma(app),externo:suma(ok)-suma(app),
    lotes:app.length,partidas:app.reduce((n,g)=>n+g.partidas,0),
    ordenes:new Set(app.flatMap(g=>g.ordenes.map(o=>o.ref))).size};
}
function vistaCrucePagos(c,orden,principal){
  const raiz=el('div'), grupos=c.grupos, valor=ct=>eur(ct/100);
  const nota=t=>{const p=el('p',null,t);p.style.cssText='font-size:13px;line-height:1.55;margin:7px 0';return p};
  const plegable=(titulo,id)=>{
    const d=el('details'),s=el('summary',null,titulo);
    s.style.cssText='cursor:pointer;padding:9px 0;font-weight:600;line-height:1.5';
    d.style.cssText='border-top:1px solid var(--line);font-size:13px';
    d.append(s);
    if(id){d.open=desplegadosPago.has(id);d.ontoggle=()=>{if(d.isConnected){if(d.open) desplegadosPago.add(id);else desplegadosPago.delete(id)}}}
    return d;
  };
  const vinculo=(o,texto)=>{
    const item=O.find(x=>Number(x.ref)===Number(o.ref));
    if(!item) return el('span',null,texto);
    const b=el('button','out',texto); b.type='button'; b.onclick=()=>openDr(item);
    b.style.cssText='padding:5px 8px;font-size:12px;margin:2px';return b;
  };
  const linea=(g,contenedor,unica)=>{
    const ref=unica&&g.ordenes.find(o=>Number(o.ref)===Number(unica.ref));
    const a=plegable([g.ok?'':'Revisar',g.clase==='declarado'?'Declaración del '+fmtD(g.dia):fmtD(g.dia),g.nombre,
      valor(ref?ref.ct:g.ct),g.documento?'Doc. '+g.documento:g.clase==='declarado'?'Sin justificante':'Factura por vincular',g.partidas>0&&!ref?g.ordenes.length+' órdenes':''].filter(Boolean).join(' · '),
      unica?null:'mov-'+g.clase+g.dia+g.nombre+g.documento+g.ct);
    if(!g.ok) a.append(nota('El documento, el cargo o su reparto ha cambiado. Importe excluido del total verificado.'));
    a.append(nota(g.nota));
    if(ref) a.append(nota('Parte de la orden · '+valor(ref.mo)+' en mano de obra y '+valor(ref.mat)+' en materiales. Total del lote · '+valor(g.ct)+'.'));
    else g.ordenes.forEach(o=>a.append(vinculo(o,'AMJ-'+o.ref+' · '+valor(o.ct)+(o.mat?' (materiales '+valor(o.mat)+')':''))));
    contenedor.append(a);
  };
  raiz.style.cssText='padding:6px 14px 12px;line-height:1.45';
  if(orden){
    const ficha=c.ordenes[orden.ref];if(!ficha) return raiz;
    if(ficha.nota) raiz.append(nota(ficha.nota));
    grupos.filter(g=>(ficha.expediente&&g.expediente===ficha.expediente)||g.ordenes.some(o=>Number(o.ref)===Number(orden.ref))).forEach(g=>linea(g,raiz,orden));
    return raiz;
  }
  const seccion=principal?raiz:plegable('Ver el desglose de transferencias a técnicos','resumen');
  if(!principal) raiz.append(seccion);
  const fecha=new Date(c.emitido).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short',timeZone:TZ});
  seccion.append(nota('Santander · '+c.origen+' · '+fmtD(c.desde)+' al '+fmtD(c.hasta)+' · corte del '+fecha+' (Madrid). Los movimientos se cuentan una sola vez, aunque ya figuren en gastos o liquidaciones.'));
  const meses=[...new Set(grupos.filter(g=>g.clase==='tecnico').map(g=>g.dia.slice(0,7)))].sort().reverse();
  if(!meses.includes(periodoPagos)) periodoPagos='';
  const barra=el('div'), detalle=el('div');
  barra.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin:10px 0';
  seccion.append(barra,detalle);
  function actualizar(){
    const t=resumenTransferencias(grupos,periodoPagos);
    const lista=plegable('Ver '+t.filas.length+' transferencias y sus justificantes','lista-'+periodoPagos);
    t.filas.forEach(g=>linea(g,lista));
    detalle.replaceChildren(kpis([[valor(t.total),t.n+' transferencias a técnicos'],[valor(t.app),t.lotes+' pagos vinculados a órdenes'],[valor(t.externo),'otros pagos y anticipos a técnicos'],[t.ordenes,'órdenes · '+t.partidas+' partidas']]),
      nota(t.ordenes+' órdenes distintas. Si una orden se paga en varias transferencias, se muestra el reparto en cada una.'),lista);
    if(t.filas.length!==t.n) detalle.prepend(nota('Hay movimientos pendientes de verificar. Quedan fuera de los importes conciliados.'));
    for(const b of barra.children){const sel=b.value===periodoPagos;b.setAttribute('aria-pressed',String(sel));b.style.background=sel?'#123e64':'#fff';b.style.color=sel?'#fff':'#123e64'}
  }
  for(const m of ['',...meses]){
    const b=el('button','out',m?mesTxt(m):'Todo el extracto');b.type='button';b.value=m;b.style.margin='0';
    b.onclick=()=>{periodoPagos=m;actualizar()};barra.append(b);
  }
  actualizar();
  const esp=plegable('Anticipos y saldos documentales al corte · todos los meses','anticipos');
  for(const exp of new Set(grupos.map(g=>g.expediente).filter(Boolean))){
    const pagos=grupos.filter(g=>g.expediente===exp), sum=pagos.reduce((n,g)=>n+g.ct,0), doc=pagos.find(g=>g.total_doc);
    const saldo=doc?doc.total_doc-sum:null;
    const texto=pagos.every(g=>g.ok)&&(!doc||saldo>=0)?valor(sum)+' transferidos'+(doc?' de '+valor(doc.total_doc)+' · saldo documental '+valor(saldo):' · pendiente de regularización documental'):'Revisar justificantes';
    esp.append(nota(pagos[0].operacion+' · '+texto));
  }
  esp.append(nota('Los anticipos ya están incluidos en las salidas. Estos saldos no se suman a las previsiones de las órdenes.'));
  seccion.append(esp);
  const otros=plegable('Histórico, declaraciones y proveedores fuera del total de técnicos','otros');
  for(const g of grupos.filter(g=>g.clase!=='tecnico')){
    otros.append(nota(g.clase==='proveedor'?'Proveedor · incluido en gastos extra':g.clase==='declarado'?'Pago declarado · sin movimiento bancario':'Santander · extracto anterior'));
    linea(g,otros);
  }
  seccion.append(otros);
  const alertas=Object.entries(c.ordenes).filter(([,v])=>v.nota||!v.ok);
  if(alertas.length){
    const av=plegable('Revisiones de órdenes y justificantes · '+alertas.length+' órdenes','alertas');
    for(const [ref,v] of alertas){
      const p=nota('');p.append(vinculo({ref},'AMJ-'+ref),document.createTextNode(' '+(v.nota||'Revisar el cruce con el banco.')));av.append(p);
    }
    seccion.append(av);
  }
  return raiz;
}
function contrastePago(f,datos){
  const alertas=f.ordenes.filter(o=>o.prueba).map(o=>'AMJ-'+o.ref+' marcada como prueba');
  if(!f.cuadra&&!alertas.length) alertas.push('Revisar órdenes, importes o liquidaciones');
  f.ordenes.filter(o=>o.fuera).forEach(o=>alertas.push('AMJ-'+o.ref+' fuera del informe del cliente · conserva su pago'));
  let banco='Fuente bancaria no disponible';
  if(Array.isArray(datos.cargos)){
    const candidatos=datos.cargos.filter(s=>s.numero===f.numero);
    const s=candidatos[0];
    if(!f.numero||datos.facturas.filter(i=>i.numero===f.numero).length!==1||candidatos.length>1) banco='Referencia ambigua · revisar';
    else if(!s) banco=f.cubierto?'Sin cargo vinculado · revisar':'Pendiente de extracto';
    else if(s.importe!==f.total||s.extra!==0||!s.dia||!f.dia||(!s.verificado&&(s.dia<f.dia||Date.parse(s.dia)-Date.parse(f.dia)>7*86400000))) banco='Revisar importe, comisión o fecha';
    else banco=(s.verificado?'Conciliada con Santander · ':'Cargo vinculado por factura e importe · ')+s.dia;
  }
  const grupo=datos.cotejo?.grupos?.find(g=>g.documento===f.numero&&g.partidas>0);
  if(grupo&&(!grupo.ok||grupo.ct!==f.total||!f.cuadra)) banco='Revisar conciliación del lote';
  return ['Pago registrado',banco,...alertas].join(' · ');
}
let controlTecnicos=null;
function controlPagos(orden,principal=false){
  const c=el('section','card'); c.control=[orden,principal];
  c.append(el('h3',null,principal?'Santander · pagos a técnicos':'FINANCE · Pagos a técnicos'));
  const boton=el('button','out','Actualizar');
  boton.type='button';
  boton.onclick=()=>{ controlTecnicos=null; c.replaceWith(controlPagos(orden,principal)) };
  const cuerpo=el('div');
  c.append(boton,cuerpo);
  if(!controlTecnicos||controlTecnicos.hasta<Date.now()){
    controlTecnicos={hasta:Date.now()+30000,promesa:rpc('amj_admin_control_pagos_tecnicos',{})};
  }
  const actual=controlTecnicos;
  cuerpo.textContent='Consultando pagos registrados…';
  actual.promesa.then(datos=>{
    if(actual!==controlTecnicos||!session) return;
    c.visto=JSON.stringify(datos);
    const filas=datos.facturas.filter(f=>!orden||f.ordenes.some(o=>o.id===orden.id));
    const valido=datos.cotejo?.version===4&&datos.cotejo?.grupos?.length>0;
    cuerpo.textContent=filas.length||valido&&(orden?datos.cotejo.ordenes[orden.ref]:true)?'':'Sin facturas de mantenimiento pagadas vinculadas.';
    if(valido) cuerpo.append(vistaCrucePagos(datos.cotejo,orden,principal));
    else if(principal) cuerpo.append(el('p',null,'Sin desglose bancario disponible.'));
    if(valido&&filas.length) cuerpo.append(el('h3',null,'Facturas de mantenimiento registradas · incluidas en el desglose'));
    filas.forEach(f=>{
      const detalle=el('details');if(detalle.style) detalle.style.cssText='padding:8px 14px;cursor:pointer;font-size:13px';
      detalle.append(el('summary',null,[f.numero,f.dia,eur(f.total/100),contrastePago(f,datos)].join(' · ')));
      detalle.append(el('p',null,f.lineas+' líneas · '+f.ordenes.length+' órdenes · Liquidaciones vinculadas '+(f.registrado==null?'sin verificar':eur(f.registrado/100))));
      if(!orden) f.ordenes.slice().sort((a,b)=>a.ref-b.ref).forEach(o=>{
        const item=O.find(x=>x.id===o.id);
        const b=el('button','out','AMJ-'+o.ref+(o.prueba?' · prueba':'')+(o.fuera?' · excluida del informe':'')+(item?'':' · fuera de la vista'));
        b.type='button'; b.disabled=!item;
        if(item) b.onclick=()=>openDr(item);
        detalle.append(b);
      });
      cuerpo.append(detalle);
    });
  }).catch(()=>{ if(actual===controlTecnicos) cuerpo.textContent='No se pudo verificar el pago. Actualiza para reintentar.' });
  return c;
}
// Fin del control de pagos
/* La sección ya no se redibuja sola: este cuadro, que lee aparte, se relee cada 30 s y solo se cambia si trae algo distinto o antes había fallado. */
async function refrescarControl(){
  if(controlTecnicos&&controlTecnicos.hasta>Date.now()) return;
  const c=[...$('obody').querySelectorAll('section.card')].find(x=>x.control); if(!c) return;
  const nuevo={hasta:Date.now()+30000,promesa:rpc('amj_admin_control_pagos_tecnicos',{})};
  let visto; try{ visto=JSON.stringify(await nuevo.promesa) }catch(e){ return }
  if(!session||!c.isConnected) return;
  controlTecnicos=nuevo; if(visto!==c.visto) c.replaceWith(controlPagos(...c.control));
}
function urlBancoValida(value){
 return typeof value==='string'&&/^https:\/\/(accounting|connect)\.igdrasil\.se\/(bank-connect|bank-connections|connect-bank|connect|bank)\/[A-Za-z0-9._~-]+(?:[?#][^\s\\]*)?$/.test(value);
}
function clasificarApunte(m,celda){
 const b=ingMini('Clasificar gasto',()=>{
   const detalle=el('div'), aviso=el('p'), proveedor=el('input'), concepto=el('input');
   proveedor.placeholder='Proveedor o beneficiario';concepto.placeholder='Concepto';
   const nombre=m.concepto.match(/A FAVOR DE (.+?) CONCEPTO/i)?.[1];
   proveedor.value=nombre||'';proveedor.maxLength=120;concepto.maxLength=300;
   const cat=seleccionGasto([['','Categoría'],...categoriasGasto.map(c=>[c,c])],'',()=>{});
   const personal=ingMini('Personal de Antonio',()=>{if(!cat.value)cat.value='Otros';concepto.value=gastoMarcarConcepto(concepto.value,'personal');if(!proveedor.value)proveedor.value='Antonio'});
   const empresa=ingMini('Gasto de AMJ',()=>{concepto.value=gastoMarcarConcepto(concepto.value,'empresa')});
   const guardar=ingMini('Guardar gasto',async()=>{
     if(!proveedor.value.trim()||!concepto.value.trim()||!cat.value){aviso.textContent='Completa categoría, beneficiario y concepto.';return}
     guardar.disabled=true;
     try{
       const r=await rpcW('amj_admin_banco_gasto',{p_clave:m.clave,p_proveedor:proveedor.value.trim(),p_concepto:concepto.value.trim(),p_categoria:cat.value});
       if(!r?.id)throw Error();
       gastos=nuevoEstadoGastos();
       await refrescarDetalleBanco();
     }catch(e){aviso.textContent=/DUPLICADO/.test(e.message)?'Revisa el posible gasto duplicado.':'No se pudo confirmar. Actualiza antes de repetir.';guardar.disabled=false}
   });
   detalle.append(el('strong',null,fechaTxt(m.fecha)+' · '+eur(-m.ct/100)),cat,proveedor,concepto,personal,empresa,guardar,ingMini('Cancelar',()=>celda.replaceChildren(b)),aviso);
   celda.replaceChildren(detalle);
 });
 celda.append(b)
}
let refrescarDetalleBanco=async()=>{};
async function facturasExternas(cod,d0,d1,panel){
 if(panel.amjOcupado||panel.amjEscribiendo)return;panel.amjOcupado=true;
 try{
   const lista=await rpc('amj_admin_facturas_externas',{p_cliente:cod,p_desde:d0,p_hasta:d1});
   if(!session||!panel.isConnected)return;
   const firma=JSON.stringify(lista);if(firma===panel.amjFirma){panel.querySelector(':scope > .amj-fin-error')?.remove();return}
   const abiertos=new Set([...panel.querySelectorAll('details[open] > summary')].map(e=>e.textContent));
   const salida=document.createDocumentFragment();
   if(lista.length>1&&lista.every(x=>Number.isSafeInteger(x.pendiente_ct))){
     const total=lista.reduce((n,x)=>n+x.pendiente_ct,0);
     salida.append(src('Pendiente según los documentos externos · '+eur(total/100)+' · Las partidas en revisión se excluyen del margen y del pendiente de gestión.'));
   }
   for(const x of lista){
     const estado=({'Cobrada':'Cobro registrado','Cobro parcial':'Registro parcial'})[x.estado]||x.estado||'Revisar vínculo';
     salida.append(card('Factura '+x.numero+' · '+fechaTxt(x.fecha)+' · '+estado,['Fecha','Base','IVA','Total','Registrado','Pendiente'],[[fechaTxt(x.fecha),eur(x.base_ct/100),eur(x.iva_ct/100),eur(x.total_ct/100),x.cobrado_ct==null?'—':eur(x.cobrado_ct/100),x.pendiente_ct==null?'—':eur(x.pendiente_ct/100)]]));
     salida.append(src([x.razon_cliente,x.nif_cliente,x.forma_pago?'Forma de pago · '+x.forma_pago:null,x.vinculada?'Vinculada al ingreso existente':'Base vinculada a FINANCE · '+eur((x.base_enlazada_ct||0)/100)].filter(Boolean).join(' · ')));
     if(x.revision)salida.append(src(x.revision));
     if(x.por_integrar){
       const msg=el('p'), b=ingMini('Integrar partidas verificadas del '+fechaTxt(x.fecha),async()=>{
         b.disabled=true;panel.amjEscribiendo=true;
         try{
           await rpcW('amj_admin_integrar_externa',{p_cliente:cod,p_numero:x.numero,p_fecha:x.fecha,p_total:x.total_ct});
           ING=await rpc('amj_admin_ingresos',{});renderSec();
         }catch(e){msg.textContent='Revisar integración de partidas. '+e.message;b.disabled=false}
         finally{panel.amjEscribiendo=false;facturasExternas(cod,d0,d1,panel)}
       });salida.append(b,msg)
     }
     if(Array.isArray(x.partidas)&&x.partidas.length){
       const det=el('details');det.append(el('summary',null,'Ver partidas de '+x.numero+' del '+fechaTxt(x.fecha)),card('Detalle de la factura',['Concepto','Cantidad','Base'],x.partidas.map(p=>[p.concepto+(p.orden?' · AMJ-'+p.orden:'')+(p.revision?' · '+p.revision:''),String(p.cantidad),eur(p.base_ct/100)])));salida.append(det)
     }else if(x.detalle)salida.append(src(x.detalle))
   }
   panel.replaceChildren(salida);panel.amjFirma=firma;
   for(const e of panel.querySelectorAll('details > summary'))if(abiertos.has(e.textContent))e.parentElement.open=true;
 }catch{if(session&&panel.isConnected&&!panel.querySelector(':scope > .amj-fin-error'))panel.append(el('p','amj-fin-error','No se pudo actualizar el registro de facturas externas; se mantienen los últimos datos disponibles.'))}
 finally{panel.amjOcupado=false}
}
function resumenCierre(c){
 const n=c.filas.length,abonos=c.filas.reduce((t,m)=>t+Math.max(0,m.ct),0),cargos=c.filas.reduce((t,m)=>t+Math.max(0,-m.ct),0);
 const diferencia=c.cierre-c.apertura-abonos+cargos;
 return {diferencia,ok:n===c.numero&&abonos===c.abonos&&cargos===c.cargos&&diferencia===0,pendientes:c.filas.filter(f=>!f.doc&&!f.gasto).length};
}

function finDocApi(p_accion,p_datos={}){
 return (['listar','archivo','descargar'].includes(p_accion)?rpc:rpcW)('amj_admin_documental',{p_accion,p_datos})
}
async function finDocDescargar(id){
 const r=await finDocApi('descargar',{id});if(!session)return;
 const a=el('a'),url=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.pdf),x=>x.charCodeAt(0))],{type:'application/pdf'}));a.href=url;a.download='Factura-'+id+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)
}
function finDocImporte(d){
 if(!d||d.total_original_ct==null)return 'Revisar';
 return d.moneda==='USD'?new Intl.NumberFormat('es-ES',{style:'currency',currency:'USD'}).format(d.total_original_ct/100):eur(d.total_original_ct/100)
}
function finDocPagos(d){
 const p=d?.pagos||[],origen={tecnico:'Técnico pagado',extracto:'Extracto',historico:'Tesorería anterior',live:'Lectura Santander'};
 return p.map(x=>fechaTxt(x.fecha)+' · '+eur(x.ct/100)+' · '+(origen[x.origen]||x.origen)).join(' / ')
}
function finDocSaldo(d){
 if(!d||(!d.pago_fraccionado&&Number(d.anticipo_descontado_ct)<=0))return '';
 const total=Number(d.total_original_ct),pagado=Number(d.pagado_ct),saldo=Number(d.saldo_pendiente_ct);
 if(![total,pagado,saldo].every(Number.isSafeInteger)||total<=0||pagado<0||saldo<0||pagado+saldo!==total)return 'Revisar saldo documental';
 return 'Total '+eur(total/100)+' · Pagado '+eur(pagado/100)+' · Pendiente '+eur(saldo/100)
}
function finDocListo(d){
 if(!d||d.tipo_documento==='anticipo'||d.pago_fraccionado||Number(d.anticipo_descontado_ct)>0||!d.disponible||d.confirmado||d.ambiguo||!d.pagos?.length)return false;
 const suma=d.pagos.reduce((n,x)=>n+Number(x.ct),0);
 return d.moneda==='EUR'?suma===Number(d.total_original_ct):d.moneda==='USD'&&d.pagos.length===1&&Number(d.total_original_ct)>0
}

function finBandeja(panel){
 const box=el('div','card'),estado=el('p'),tabla=el('div'),archivo=el('div'),input=el('input');
 const api=(p_accion,p_datos={})=>(p_accion==='listar'||p_accion==='descargar'?rpc:rpcW)('amj_admin_bandeja',{p_accion,p_datos});
 input.type='file';input.accept='application/pdf';input.multiple=true;input.setAttribute('aria-label','Seleccionar facturas PDF');
 let desde=0,desdeArchivo=0;
 const accion=(nombre,fn)=>{const boton=ingMini(nombre,async()=>{boton.disabled=true;try{await fn()}catch(e){estado.textContent=/IMPORTE_NO_COINCIDE|PAGOS_CAMBIARON|REVISAR_EVIDENCIA|YA_VINCULADO/.test(e.message)?'El vínculo no se ha confirmado: revisa los pagos y actualiza la bandeja.':'Operación sin confirmar. Actualiza la bandeja y revisa los datos.'}finally{boton.disabled=false}});return boton};
 async function cargar(){
 const docs=await api('listar',{desde});if(!session)return;
 let revisiones=new Map(),apiNueva=false;
 try{const vs=await finDocApi('listar',{ids:docs.map(d=>d.id)});if(!session)return;revisiones=new Map(vs.map(v=>[v.id,v]));apiNueva=true}catch{estado.textContent='Vinculación ampliada no disponible. El circuito ordinario sigue accesible.'}
 tabla.replaceChildren(card('Documentos recibidos',['Origen','Documento','Total','Contraste bancario','Acciones'],docs.map(d=>{
 const origen=el('div'),acciones=el('div'),info=el('div'),lista=d.cruces||[],ok=lista.filter(x=>x.apto),revision=revisiones.get(d.id),pagos=revision?.pagos||[],live=revision?.live_pagos||[],anticipo=d.tipo_documento==='anticipo'||revision?.tipo_documento==='anticipo';
 if(d.mensaje&&/^[a-f0-9]{12,32}$/.test(d.mensaje)){
 const link=el('a',null,'Abrir en Gmail');link.href='https://mail.google.com/mail/u/?authuser=amjfacility%40gmail.com#all/'+d.mensaje;link.target='_blank';link.rel='noopener noreferrer';origen.append(link)
 }else origen.append('Carga manual');
 origen.append(src(d.nombre));
 info.append(d.emisor||'Falta identificar emisor',src([d.numero,d.fecha&&fechaTxt(d.fecha)].filter(Boolean).join(' · ')));
 if(anticipo)info.append(src('Recibo de anticipo · factura '+(revision?.numero_factura_relacionada||'relacionada')));
 if(d.base_ct!=null&&d.iva_ct!=null)info.append(src('Base '+eur(d.base_ct/100)+' · IVA '+eur(d.iva_ct/100)));
 if(revision?.anticipo_descontado_ct>0){info.append(src('Anticipo descontado según PDF: '+eur(revision.anticipo_descontado_ct/100)),src(finDocSaldo(revision)));}
 if(revision?.pago_fraccionado)info.append(src('Factura única · pagos fraccionados'),src(finDocSaldo(revision)));
 if(d.archivo)acciones.append(accion('Descargar original',async()=>{
 const r=await api('descargar',{id:d.id});if(!session)return;
 const a=el('a'),url=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.pdf),x=>x.charCodeAt(0))],{type:'application/pdf'}));a.href=url;a.download='Factura-'+d.id+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)
 }));
 if(!d.mensaje&&!anticipo&&!revision?.anticipo_descontado_ct&&!revision?.pago_fraccionado){
 const form=el('details');form.append(el('summary',null,'Datos del PDF'));
 const campo=(titulo,v,tipo='text')=>{const x=el('input');x.type=tipo;x.placeholder=titulo;x.setAttribute('aria-label',titulo);x.value=v||'';form.append(x);return x};
 const e=campo('Emisor tal como aparece en el gasto',d.emisor),n=campo('N.º factura',d.numero),f=campo('Fecha',d.fecha,'date'),t=campo('Total con IVA',d.total_ct?d.total_ct/100:'');
 form.append(accion('Buscar pago',async()=>{if(!e.value.trim()||!n.value.trim()||!f.value||!/^\d+([.,]\d{1,2})?$/.test(t.value.trim())){estado.textContent='Revisa emisor, número, fecha e importe.';return}
 await api('datos',{id:d.id,emisor:e.value,numero:n.value,fecha:f.value,total_ct:Math.round(Number(t.value.replace(',','.'))*100)});await cargar()}));acciones.append(form)
 }
 if(apiNueva&&revision?.disponible&&d.archivo&&!anticipo&&!revision.confirmado&&!revision.anticipo_descontado_ct&&!revision.pago_fraccionado){
 const form=el('details');form.append(el('summary',null,'Validar factura con anticipo descontado'));
 const campo=(titulo,v,tipo='text')=>{const x=el('input');x.type=tipo;x.placeholder=titulo;x.setAttribute('aria-label',titulo);x.value=v??'';form.append(x);return x};
 form.append(src('Recoge la base e IVA completos, el anticipo indicado expresamente en el PDF y el importe restante. El pago se acreditará solo con el movimiento bancario.'));
 const em=campo('Emisor de la factura',d.emisor),nif=campo('NIF del emisor',d.nif),num=campo('Número de factura',d.numero),fecha=campo('Fecha de factura',d.fecha,'date'),base=campo('Base completa',d.base_ct==null?'':d.base_ct/100),iva=campo('IVA completo',d.iva_ct==null?'':d.iva_ct/100),total=campo('Total antes del anticipo',''),anticipoCampo=campo('Anticipo descontado en PDF',''),resto=campo('Importe restante en PDF',d.total_ct==null?'':d.total_ct/100);
 const nota=el('textarea');nota.setAttribute('aria-label','Evidencia de validación de factura');nota.placeholder='Constancia de revisión del PDF y aprobación';nota.maxLength=1500;nota.rows=3;
 const ct=x=>/^\d+([.,]\d{1,2})?$/.test(x.value.trim())?Math.round(Number(x.value.trim().replace(',','.'))*100):NaN;
 form.append(nota,accion('Registrar factura con anticipo',async()=>{
 const b=ct(base),i=ct(iva),t=ct(total),a=ct(anticipoCampo),r=ct(resto),evidencia=nota.value.trim();
 if(!em.value.trim()||!nif.value.trim()||!num.value.trim()||!fecha.value||!(b>0)||!(i>=0)||b+i!==t||!(a>0)||!(r>0)||a+r!==t||evidencia.length<12){estado.textContent='Comprueba datos fiscales, importes y evidencia. Base más IVA y anticipo más resto deben cuadrar.';return}
 if(!confirm('¿Confirmas la factura original? Total '+eur(t/100)+' · anticipo indicado '+eur(a/100)+' · importe restante '+eur(r/100)+'. No se marcará como pagada.'))return;
 const v=await finDocApi('validar_factura_anticipo',{id:d.id,emisor:em.value.trim(),nif:nif.value.trim(),numero:num.value.trim(),fecha:fecha.value,base_ct:b,iva_ct:i,total_ct:t,anticipo_ct:a,resto_ct:r,evidencia,confirmo:true});
 if(!v.ok||Number(v.estado?.anticipo_descontado_ct)!==a)throw Error('REVISAR_EVIDENCIA');await cargar();estado.textContent='Factura validada. Falta acreditar el anticipo mediante el cargo correspondiente.';
 }));acciones.append(form);
 }
 if(apiNueva&&revision?.disponible&&d.archivo&&!anticipo&&!revision.confirmado&&!revision.anticipo_descontado_ct&&!revision.pago_fraccionado){
 const form=el('details');form.append(el('summary',null,'Clasificar recibo de anticipo'));
 const fac=el('select');fac.setAttribute('aria-label','Factura del mismo trabajo');const placeholder=el('option',null,'Seleccionar factura conciliada');placeholder.value='';fac.append(placeholder);
 let desdeFac=0,cargandoFac=false,hayMasFac=true;
 const cargarFac=async()=>{if(cargandoFac||!hayMasFac)return;cargandoFac=true;try{const docs=await finDocApi('archivo',{desde:desdeFac});if(!session)return;for(const f of docs){if(f.documental?.confirmado&&f.documental?.tipo_documento!=='anticipo'&&f.documental?.moneda==='EUR'&&f.emisor&&f.numero){const opt=el('option',null,f.emisor+' · '+f.numero+' · '+fechaTxt(f.fecha));opt.value=f.id;fac.append(opt)}}desdeFac+=docs.length;hayMasFac=docs.length===100;mas.hidden=!hayMasFac}catch{estado.textContent='No se pudo consultar el archivo de facturas.'}finally{cargandoFac=false}};
 const mas=accion('Cargar más facturas',cargarFac);mas.hidden=true;
 form.addEventListener('toggle',()=>{if(form.open&&!desdeFac)cargarFac()});
 const campo=(titulo,v,tipo='text')=>{const x=el('input');x.type=tipo;x.placeholder=titulo;x.setAttribute('aria-label',titulo);x.value=v??'';return x};
 const num=campo('Número de recibo',d.numero),fecha=campo('Fecha del anticipo',d.fecha,'date'),base=campo('Base del recibo',d.base_ct==null?'':d.base_ct/100),iva=campo('IVA del recibo',d.iva_ct==null?'':d.iva_ct/100),total=campo('Total del recibo',d.total_ct==null?'':d.total_ct/100);
 const nota=el('textarea');nota.setAttribute('aria-label','Justificación del vínculo');nota.placeholder='Confirma mismo proveedor y trabajo; indica evidencia';nota.maxLength=1500;nota.rows=3;
 const ct=x=>/^\d+([.,]\d{1,2})?$/.test(x.value.trim())?Math.round(Number(x.value.trim().replace(',','.'))*100):NaN;
 form.append(src('No es una segunda factura. Selecciona la factura del mismo proveedor y trabajo, coteja el recibo y conserva el anticipo como pago separado.'),fac,mas,num,fecha,base,iva,total,nota,accion('Registrar clasificación de anticipo',async()=>{
 const b=ct(base),i=ct(iva),t=ct(total),evidencia=nota.value.trim();
 if(!fac.value||!num.value.trim()||!fecha.value||!(b>0)||!(i>=0)||b+i!==t||evidencia.length<12){estado.textContent='Comprueba factura relacionada, fecha, recibo, importes y evidencia.';return}
 if(!confirm('¿Confirmas que el recibo original corresponde al mismo proveedor y al mismo trabajo de la factura seleccionada? Se archivará como anticipo, no como factura.'))return;
 const r=await finDocApi('clasificar_anticipo',{id:d.id,factura_id:fac.value,numero:num.value.trim(),fecha:fecha.value,base_ct:b,iva_ct:i,total_ct:t,evidencia,confirmo:true});
 if(!r.ok||r.estado?.tipo_documento!=='anticipo')throw Error('REVISAR_EVIDENCIA');await cargar();estado.textContent='Recibo clasificado como anticipo. Verifica el cargo Santander para conciliarlo.';
 }));acciones.append(form)
 }
 if(apiNueva&&revision?.disponible&&d.archivo&&!anticipo&&!revision.confirmado&&!revision.anticipo_descontado_ct&&!revision.pago_fraccionado&&revision.moneda==='EUR'&&d.emisor&&d.numero&&d.fecha&&Number(d.total_ct)>0){
  const form=el('details');form.append(el('summary',null,'Habilitar pagos fraccionados'));
  const nota=el('textarea');nota.setAttribute('aria-label','Evidencia de financiación o pagos fraccionados');nota.placeholder='Confirma que los cargos corresponden a esta única factura';nota.maxLength=1500;nota.rows=3;
  form.append(src('Una única factura por '+eur(d.total_ct/100)+'. Los cargos se vinculan de uno en uno desde Santander o el histórico; no se registra otro gasto.'),nota,accion('Habilitar fraccionamiento',async()=>{
   const evidencia=nota.value.trim();if(evidencia.length<12){estado.textContent='Indica la evidencia comprobada del fraccionamiento.';return}
   if(!confirm('¿Confirmas que el PDF original recoge la factura completa y que los cargos son cuotas de esa misma compra?'))return;
   const r=await finDocApi('habilitar_fraccionado',{id:d.id,evidencia,confirmo:true});if(!r.ok||!r.estado?.pago_fraccionado)throw Error('REVISAR_EVIDENCIA');await cargar();estado.textContent='Factura habilitada para pagos fraccionados; aún no se ha registrado otro cargo.';
  }));acciones.append(form);
 }
 if(apiNueva&&!anticipo&&revision?.disponible&&d.total_ct==null&&d.mensaje&&d.numero&&d.archivo){
 const detalles=el('details');detalles.append(el('summary',null,'Factura en USD (importe del PDF)'));
 const campo=el('input');campo.type='text';campo.inputMode='decimal';campo.setAttribute('aria-label','Total original en dólares');campo.placeholder='Total USD';campo.value=revision.moneda==='USD'?String(revision.total_original_ct/100):'';
 detalles.append(campo,accion('Registrar moneda original',async()=>{
   const value=campo.value.trim().replace(',','.');
   if(!/^\d+(\.\d{1,2})?$/.test(value)||Number(value)<=0){estado.textContent='Introduce el importe en USD que figura en el PDF.';return}
   if(!confirm('¿Confirmas que has comprobado el PDF original y el total está en dólares? No se creará ningún gasto ni se convertirá a euros.'))return;
   await finDocApi('anotar_usd',{id:d.id,total_original_ct:Math.round(Number(value)*100),confirmo:true});await cargar()
 }));acciones.append(detalles)
 }
 if(finDocListo(revision))acciones.append(accion('Confirmar vínculo documental',async()=>{
   if(!confirm('¿Has cotejado el original con estos pagos? '+finDocPagos(revision)+'. Solo se vincula documentación: no se emite otro pago ni se crea otro gasto.'))return;
   const r=await finDocApi('confirmar',{id:d.id,pagos:pagos.map(x=>x.id),confirmo:true});if(!r.ok)throw Error('REVISAR_EVIDENCIA');await refrescarDetalleBanco()
 }));
 if(revision?.pago_fraccionado&&revision.disponible&&!revision.confirmado){
  if(revision.cuotas_pendientes?.length)acciones.append(formCuotaAnterior(d,revision));
  if(live.length)acciones.append(formPagoLive(d,revision,false));
 }else if(!pagos.length&&!ok.length&&live.length&&revision?.disponible&&!revision.confirmado){
 acciones.append(formPagoLive(d,revision,anticipo));
 }
 if(!anticipo&&!revision?.pago_fraccionado&&!revision?.anticipo_descontado_ct&&!pagos.length&&ok.length===1)acciones.append(accion('Adjuntar al pago sin verificar',async()=>{
 if(!confirm('¿Adjuntar este PDF a '+ok[0].nota+' del '+fechaTxt(ok[0].fecha)+' por '+eur(ok[0].ct/100)+'? El cotejo queda pendiente.'))return;
 await api('vincular',{id:d.id,clave:ok[0].clave});await refrescarDetalleBanco()
 }));
 const detalle=lista.map(x=>fechaTxt(x.fecha)+' · '+eur(x.ct/100)+' · '+x.nota).join(' / ');
 const contraste=revision?.pago_fraccionado?finDocSaldo(revision)+' · '+(live.length+(revision.cuotas_pendientes?.length||0))+' cargos posibles pendientes de cotejo':pagos.length?(finDocListo(revision)?'Propuesta documental · ':revision.ambiguo?'Coincidencia ambigua · ':'Pendiente de cuadrar · ')+finDocPagos(revision):live.length?(revision?.anticipo_descontado_ct>0?'Coincidencia del anticipo en lectura Santander · ':'Coincidencia exacta en lectura Santander · ')+live.map(p=>fechaTxt(p.fecha)+' · '+eur(p.ct/100)+' · '+p.referencia).join(' / ')+' · pendiente de cotejo':revision?.moneda==='USD'?'Pendiente de cargo EUR identificado':null;
 return [origen,info,revision?.moneda==='USD'?finDocImporte(revision):d.total_ct?eur(d.total_ct/100):'Revisar',contraste||(d.pagado?'Pago de técnico ya conciliado · '+fechaTxt(d.pagado):!lista.length?'Sin pago pendiente del mismo emisor':(ok.length===1?'Propuesta · ':ok.length>1?'Varios pagos · ':lista.every(x=>x.ct!==d.total_ct)?'Importe distinto · ':'Revisar fecha, original o duplicado · ')+detalle),acciones]
 }),'Sin documentos recibidos.'));
 if(desde)tabla.append(accion('Anteriores',async()=>{desde-=100;await cargar()}));
 if(docs.length===100)tabla.append(accion('Siguientes',async()=>{desde+=100;await cargar()}));
 if(apiNueva)await cargarArchivo()
 }
 function formPagoLive(d,revision,anticipo){
 const live=revision.live_pagos||[],parcial=!!revision.pago_fraccionado||Number(revision.anticipo_descontado_ct)>0;
 const form=el('details');form.append(el('summary',null,revision.pago_fraccionado?'Conciliar cuota de Santander':parcial?(revision.confirmado?'Conciliar segundo pago de la factura':'Conciliar anticipo descontado en factura'):'Conciliar movimiento de lectura bancaria'));
 const select=el('select');select.setAttribute('aria-label','Cargo Santander correspondiente');
 const vacio=el('option',null,'Seleccionar cargo comprobado');vacio.value='';select.append(vacio);
 for(const p of live){const opt=el('option',null,fechaTxt(p.fecha)+' · '+eur(p.ct/100)+' · '+p.referencia);opt.value=p.id;select.append(opt)}
 if(live.length===1)select.value=live[0].id;
 const nota=el('textarea');nota.setAttribute('aria-label','Evidencia de correspondencia');nota.placeholder=anticipo?'Recibo, beneficiario y justificación de la correspondencia':'Factura, beneficiario y justificación de la correspondencia';nota.maxLength=1500;nota.rows=3;
 form.append(src(anticipo?'Comprueba el recibo, su vínculo con la factura y el beneficiario del cargo. No se suma como factura ni se crea otro gasto.':'Comprueba el PDF y que el beneficiario corresponde al proveedor o al financiador acreditado. No se crea otro gasto ni se cierra el banco.'),select,nota,accion(revision.pago_fraccionado?'Conciliar cuota seleccionada':parcial?(revision.confirmado?'Conciliar importe restante':'Registrar pago parcial acreditado'):anticipo?'Conciliar anticipo sin cerrar banco':'Conciliar factura sin cerrar banco',async()=>{
 const p=live.find(x=>x.id===select.value),evidencia=nota.value.trim();
 if(!p||evidencia.length<12){estado.textContent='Selecciona el cargo y registra la evidencia comprobada.';return}
 if(!confirm('¿Confirmas '+(anticipo?'el recibo de anticipo':'la factura original')+' y su correspondencia con el cargo de '+eur(p.ct/100)+' del '+fechaTxt(p.fecha)+'? No se emitirá ningún pago.'))return;
 const r=await finDocApi('confirmar_live',{id:d.id,movimiento:p.id,lectura_en:p.lectura_en,evidencia,tipo_documento:anticipo?'anticipo':'factura',pago_parcial:parcial,confirmo:true});
 if(!r.ok||!r.estado?.confirmado)throw Error('REVISAR_EVIDENCIA');
 await cargar();if(archivo.firstElementChild)archivo.firstElementChild.open=true;
 estado.textContent=(parcial?(Number(r.estado.saldo_pendiente_ct)>0?'Pago parcial conciliado. '+finDocSaldo(r.estado):'Factura liquidada. '+finDocSaldo(r.estado)):anticipo?'Anticipo conciliado.':'Factura conciliada.')+' El cierre general conserva su estado.';
 await cargarGastos()
 }));return form
 }
 function formCuotaAnterior(d,revision){
  const candidatos=revision.cuotas_pendientes||[],form=el('details');form.append(el('summary',null,'Conciliar cuota del histórico o extracto cerrado'));
  const select=el('select');select.setAttribute('aria-label','Apunte anterior correspondiente');
  const vacio=el('option',null,'Seleccionar apunte comprobado');vacio.value='';select.append(vacio);
  for(const p of candidatos){const opt=el('option',null,fechaTxt(p.fecha)+' · '+eur(p.ct/100)+' · '+(p.origen==='historico'?'Histórico':'Extracto cerrado')+' · '+p.referencia);opt.value=p.id;select.append(opt)}
  const nota=el('textarea');nota.setAttribute('aria-label','Evidencia de cuota anterior');nota.placeholder='Confirma factura, cargo y beneficiario';nota.maxLength=1500;nota.rows=3;
  form.append(src('Reutiliza el apunte real; no crea otra salida ni otra factura.'),select,nota,accion('Vincular cuota comprobada',async()=>{
   const p=candidatos.find(x=>x.id===select.value),evidencia=nota.value.trim();
   if(!p||evidencia.length<12){estado.textContent='Elige un apunte y justifica su correspondencia con el PDF.';return}
   if(!confirm('¿Confirmas que '+eur(p.ct/100)+' del '+fechaTxt(p.fecha)+' corresponden a la factura original?'))return;
   const r=await finDocApi('confirmar_cuota',{id:d.id,fuente_id:p.id,origen:p.origen,evidencia,confirmo:true});if(!r.ok||!r.estado?.confirmado)throw Error('REVISAR_EVIDENCIA');
   await cargar();if(archivo.firstElementChild)archivo.firstElementChild.open=true;
   estado.textContent=(Number(r.estado.saldo_pendiente_ct)>0?'Cuota conciliada. ':'Factura liquidada. ')+finDocSaldo(r.estado);await cargarGastos();
  }));return form;
 }
 async function cargarArchivo(){
 try{
 const docs=await finDocApi('archivo',{desde:desdeArchivo});if(!session)return;
 const det=el('details');det.append(el('summary',null,'Archivo de vínculos documentales'+(docs.length?' · '+docs.length:'') ));
 det.append(card('Documentación vinculada',['Documento','Total original','Pagos existentes','Estado','Original'],docs.map(d=>{
   const a=el('div');a.append(accion('Descargar PDF',()=>finDocDescargar(d.id)));
   const parcial=!!d.documental.pago_fraccionado||Number(d.documental.anticipo_descontado_ct)>0;
   const pendiente=parcial&&Number(d.documental.saldo_pendiente_ct)>0;
   if(pendiente&&d.documental.live_pagos?.length)a.append(formPagoLive(d,d.documental,false));
    if(pendiente&&d.documental.pago_fraccionado&&d.documental.cuotas_pendientes?.length)a.append(formCuotaAnterior(d,d.documental));
   const control=el('div',null,!d.documental.vigente?'Revisar cambio en apunte':pendiente?'Pago parcial conciliado · saldo pendiente':['live','mixto'].includes(d.documental.modo)?(d.documental.cierre_verificado?'Conciliada · cierre validado':d.documental.tipo_documento==='anticipo'?'Anticipo conciliado · cierre general pendiente':'Conciliada · cierre general pendiente'):'Vinculado · cotejado');
   if(parcial){control.append(src(finDocSaldo(d.documental)));if(d.documental.pago_fraccionado)control.append(src('Factura única · pagos fraccionados'),src(d.documental.fraccionamiento_nota||''));if(d.documental.validacion_factura_nota)control.append(src(d.documental.validacion_factura_nota));if(pendiente&&!d.documental.live_pagos?.length&&!d.documental.cuotas_pendientes?.length)control.append(src('Sin otro cargo acreditado para esta factura.'))}
   return [[d.emisor,(d.documental.tipo_documento==='anticipo'?'Recibo anticipo ':'')+d.numero,d.fecha&&fechaTxt(d.fecha),d.documental.tipo_documento==='anticipo'?'Factura relacionada '+d.documental.numero_factura_relacionada:null].filter(Boolean).join(' · '),finDocImporte(d.documental),finDocPagos(d.documental),control,a]
 }),'Aún no hay documentos vinculados por este mecanismo.'));
 if(desdeArchivo)det.append(accion('Anteriores',async()=>{desdeArchivo-=100;await cargarArchivo();archivo.firstElementChild.open=true}));
 if(docs.length===100)det.append(accion('Siguientes',async()=>{desdeArchivo+=100;await cargarArchivo();archivo.firstElementChild.open=true}));
 archivo.replaceChildren(det)
 }catch{archivo.replaceChildren(src('Archivo documental no disponible. Reintenta al actualizar la bandeja.'))}
 }
 const subir=accion('Cargar lote',async()=>{
 const files=Array.from(input.files);if(!files.length){estado.textContent='Selecciona uno o varios PDF.';return}
 let nuevos=0,duplicados=0;const fallos=[];input.disabled=true;
 try{for(const f of files){if(!session)return;try{
 estado.textContent='Leyendo '+f.name;if(!f.size||f.size>5242880)throw Error();
 const bytes=new Uint8Array(await f.arrayBuffer());let raw='';
 for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
 const r=await api('subir',{nombre:f.name,pdf:btoa(raw)});if(r.id)nuevos++;else duplicados++
 }catch{fallos.push(f.name)}}}finally{input.disabled=false}
 estado.textContent=nuevos+' nuevos · '+duplicados+' duplicados'+(fallos.length?' · Revisar '+fallos.join(', '):'');input.value='';desde=0;await cargar()
 });
 estado.setAttribute('role','status');
 box.append(el('h3',null,'Bandeja automática de facturas'),src('Gmail y carga múltiple de PDF de hasta 5 MB por archivo. El cruce propone pagos de los extractos cerrados y cargos exactos de la lectura bancaria. Verifica el documento y beneficiario antes de confirmar. Los recibos de anticipos se clasifican y vinculan a la factura del mismo trabajo, sin computar como otra factura. Si el PDF descuenta un anticipo, el pago se acredita por separado y se mantiene el saldo pendiente. La conciliación documental no exige cerrar el saldo general.'),input,subir,accion('Actualizar bandeja',async()=>{desde=0;await cargar()}),estado,tabla,archivo);panel.append(box);
 cargar().catch(()=>{estado.textContent='Bandeja no disponible. El cierre bancario se mantiene accesible.'})
}
function finSoporte(m){
 const cel=el('div'),estado=el('p'),s=m.soporte;
 if(m.documental){
 const d=m.documental;cel.append(src([d.emisor,(d.tipo_documento==='anticipo'?'Recibo anticipo ':'')+d.numero,d.tipo_documento==='anticipo'?'Factura relacionada '+d.numero_factura_relacionada:null,d.fecha&&fechaTxt(d.fecha),finDocImporte(d)].filter(Boolean).join(' · ')),
 ingMini('Descargar PDF',async()=>{try{await finDocDescargar(d.id)}catch{estado.textContent='No se pudo recuperar el PDF original.'}}),estado);return cel
 }
 const accion=async(tipo,datos,b)=>{
   b.disabled=true;estado.textContent='Comprobando…';
   try{
     const r=await rpcW('amj_admin_soporte',{p_clave:m.clave,p_accion:tipo,p_datos:datos});
     if(!session)return;
     if(tipo==='descargar'){
       const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.pdf),x=>x.charCodeAt(0))],{type:'application/pdf'}));
       const a=el('a');a.download='Factura-'+m.fecha+'-'+m.num+'.pdf';a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);estado.textContent='PDF descargado para revisión.';
     }else if(r.ok)await refrescarDetalleBanco();
     else throw Error();
   }catch(e){estado.textContent=/DUPLICADO/.test(e.message)?'Ya existe ese PDF o factura. Revisa antes de continuar.':'No se confirmó la operación. Revisa el archivo, la fecha y el importe.'}
   finally{b.disabled=false}
 };
 if(!s){
   const f=el('input');f.type='file';f.accept='application/pdf';f.setAttribute('aria-label','PDF de factura '+m.num);
   const guardar=ingMini('Adjuntar PDF',async()=>{
     const file=f.files[0];if(!file||file.size>5242880){estado.textContent='Selecciona un PDF de hasta 5 MB.';return}
     guardar.disabled=true;
     try{const bytes=new Uint8Array(await file.arrayBuffer());let raw='';
       for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
       await accion('adjuntar',{pdf:btoa(raw)},guardar)
     }catch{estado.textContent='No se pudo leer el PDF.'}finally{guardar.disabled=false}
   });
   cel.append(f,guardar);
 }else{
   const descargar=ingMini('Descargar PDF',()=>accion('descargar',{},descargar));cel.append(descargar);
   if(s.verificado)cel.append(src(s.emisor+' · '+s.numero+' · '+fechaTxt(s.fecha)+' · Verificada'));
   else{
     const form=el('details');form.append(el('summary',null,'Comprobar factura'));
     const input=(nombre,tipo='text')=>{const x=el('input');x.type=tipo;x.placeholder=nombre;x.setAttribute('aria-label',nombre);form.append(x);return x};
     const prov=input('Emisor'),n=input('Número de factura'),d=input('Fecha de factura','date'),v=input('Total del PDF con IVA');
     const ok=ingMini('Confirmo que he cotejado el PDF',()=>{
       const imp=v.value.trim().replace(',','.'),ct=Math.round(Number(imp)*100);
       if(!/^\d+(\.\d{1,2})?$/.test(imp)||ct!==-m.ct||!n.value.trim()||!d.value||!prov.value.trim()){estado.textContent='Completa los campos y comprueba que el importe coincide con el cargo.';return}
       accion('verificar',{numero:n.value.trim(),fecha:d.value,ct,emisor:prov.value.trim(),huella:s.huella},ok)
     });form.append(ok);cel.append(form);
   }
 }
 cel.append(estado);return cel
}
function finDocumentos(c,panel){
 const lista=c.filas.filter(m=>m.ct<0&&m.clave&&(m.documental||(m.gasto&&(/factura recibida/i.test(m.nota||'')||m.soporte))));
 if(!lista.length)return;
 const sin=lista.filter(m=>m.documental?!m.documental.vigente:!m.soporte?.verificado),det=el('details');
 det.append(el('summary',null,'Facturas recibidas · '+sin.length+' por comprobar · '+eur(sin.reduce((n,m)=>n-m.ct,0)/100)));
 det.append(src('El pago ya está registrado. Adjuntar y comprobar el original no genera otro gasto. El archivo conserva el original, incluso cuando una factura corresponde a varios cargos. Hasta 5 MB por PDF.'));
 det.append(card('Documentación del cierre',['N.º','Fecha','Proveedor','Importe','Control','Factura'],lista.map(m=>['#'+m.num,fechaTxt(m.fecha),(m.proveedor||m.concepto)+' · '+(m.nota||''),eur(-m.ct/100),m.documental?(m.documental.vigente?'Vinculado · cotejado':'Revisar cambio en apunte'):m.soporte?.verificado?'Verificada':m.soporte?'Falta cotejo':'Falta PDF',finSoporte(m)])));
 panel.append(det)
}
function vistaCierresBanco(panel,d){
 panel.replaceChildren();
 finBandeja(panel);
 if(!d){panel.append(src('Sin lecturas registradas.'));return}
 const dinero=v=>v==null?'Sin dato':eur(v);
 panel.append(card('Santander · datos recibidos',['Cuenta','Fecha contable','Saldo contable','Disponible comunicado (no necesariamente actual)'],d.cuentas.map(a=>['•• '+(a.fin||'—')+(a.fin===d.fin?' · operativa':''),a.fecha||'—',dinero(a.saldo),dinero(a.disponible)]))); const origen=d.cuentas.find(a=>a.fin===d.fin)||{};const horaOrigen=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('es-ES',{timeZone:'Europe/Madrid'}):'No verificada';panel.append(src('Origen de movimientos: '+horaOrigen(origen.banco_movimientos_en)+' · Origen del saldo contable: '+horaOrigen(origen.banco_saldo_en)+' · Origen del disponible: '+horaOrigen(origen.banco_disponible_en)+' · '+(origen.actualizacion_banco==='confirmada'?'Refresco confirmado':'Sin confirmación de actualización bancaria')));
 const t=d.contraste;
 if(t){
   const alarma=t.cambios||t.duplicados||t.desfase||t.diferencia!==0;
   panel.append(src('Lectura del '+new Date(d.instante).toLocaleString('es-ES',{timeZone:'Europe/Madrid'})+' · '+(alarma?'Revisar extracto':'Extracto contrastado con el cierre del '+fechaTxt(t.hasta))+' · '+t.nuevos+' movimientos nuevos sin cerrar · '+t.cambios+' diferencias en apuntes anteriores · diferencia de saldo '+dinero(t.diferencia==null?null:t.diferencia/100)+(t.desfase?' · Revisar fechas':'')+(t.duplicados?' · Identificadores duplicados':'')));
 }
 if(d.stripe){
   const a=d.stripe;
   panel.append(card('Stripe · corte desde '+fechaTxt(a.desde)+' hasta '+new Date(a.instante).toLocaleString('es-ES',{timeZone:'Europe/Madrid'}),['Cobros','Devoluciones','Costes','Neto','Remesas a banco'],[[eur(a.cobros/100),eur(a.devoluciones/100),eur(a.costes/100),eur(a.neto/100),String(a.remesas)]]),src(a.automatico?((Date.now()-Date.parse(a.instante)>75*60000?'Lectura retrasada. Revisa la sincronización. ':'Lectura automática cada hora. ')+a.movimientos+' movimientos de saldo · '+eur(a.abonado_ct/100)+' en remesas pagadas según Stripe · '+a.pendientes+' pendientes · '+a.incidencias+' incidencias'+(a.incidencias?' · Revisar antes de usar el neto, hay operaciones fuera del cálculo.':'')+' El neto excluye las remesas. El abono en Santander se verifica por separado.'):'Corte manual de Stripe.'));
 }
 for(const c of d.cierres){
   const r=resumenCierre(c),f=ct=>eur(ct/100);
   panel.append(el('h3',null,'Conciliación · •• '+d.fin+' · '+fechaTxt(c.desde)+' – '+fechaTxt(c.hasta)),kpis([[f(c.apertura),'Saldo inicial'],[f(c.abonos),'Abonos'],[f(c.cargos),'Cargos'],[f(c.cierre),'Saldo final'],[f(r.diferencia),'Diferencia']]));
   panel.append(src((r.ok?'Saldo cuadrado':'Revisar cierre')+' · '+c.numero+' movimientos · '+c.filas.filter(m=>m.doc).length+' con documento · '+c.filas.filter(m=>m.gasto).length+' gastos clasificados · '+r.pendientes+' pendientes de justificar.'));
   finDocumentos(c,panel);
   for(const pendiente of ['Pendientes de justificar','Con documento','Gastos clasificados']){
     const filas=c.filas.filter(m=>(m.doc?'Con documento':m.gasto?'Gastos clasificados':'Pendientes de justificar')===pendiente);
     if(!filas.length)continue;
     const det=el('details');det.append(el('summary',null,pendiente+' · '+filas.length+' · '+f(filas.reduce((s,m)=>s+m.ct,0))));
     det.append(card('Apuntes de Santander',['N.º','Fecha','Concepto','Importe','Documento'],filas.map(m=>{
       const celda=el('div');
       if(m.doc&&/^[a-f0-9]{12,24}$/.test(m.fuente)){
         const a=el('a',null,m.doc);a.href='https://mail.google.com/mail/u/0/#all/'+m.fuente;a.target='_blank';a.rel='noopener noreferrer';celda.append(a,src(m.nota));
       }else if(m.gasto)celda.textContent=m.nota;else if(m.ct<0&&m.clave)clasificarApunte(m,celda);else celda.textContent=m.doc||'Pendiente';
       if(m.documental)celda.append(src(m.documental.vigente?'PDF vinculado · '+finDocImporte(m.documental):'Revisar vínculo documental'));
       return [m.num?'#'+m.num:'—',fechaTxt(m.fecha),m.concepto,f(m.ct),celda];
     })));panel.append(det);
   }
 }
}
function finBancoCuentaEfectiva(d){
  const c=d?.cuenta_operativa||{},i=d?.ultimo_intento||{};
  return i.estado==='error'||i.estado==='ejecutando'?{...c,estado:'no_verificada',actualizacion_banco:'no_verificada'}:c;
}
function finBancoLimites(error){
  if(typeof error!=='string'||!error.includes('limite_bancario_vigente'))return null;
  const m=error.match(/mov_(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)/),s=error.match(/saldo_(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)/);
  if(!m||!s)return null;
  const mov=Date.parse(m[1]),saldo=Date.parse(s[1]);if(!Number.isFinite(mov)||!Number.isFinite(saldo))return null;
  return {mov, saldo, hasta:Math.max(mov,saldo)};
}
function finBancoMensaje(d,ahora=Date.now()){
  const i=d?.ultimo_intento||{},c=finBancoCuentaEfectiva(d),lim=finBancoLimites(i.error);
  const h=t=>new Date(t).toLocaleString('es-ES',{timeZone:'Europe/Madrid'});
  if(!d?.programado)return 'Sincronización automática no programada';
  if(i.estado==='ejecutando')return 'Refresco bancario en curso; la última lectura queda como histórica.';
  if(i.estado==='error'){
   if(lim&&lim.hasta>ahora)return 'Santander limita las lecturas automáticas hasta '+h(lim.hasta)+'. No se ha actualizado la cuenta; no se fuerzan los límites.';
   if(lim)return 'El límite bancario comunicado venció a las '+h(lim.hasta)+'. Pendiente de nueva comprobación real.';
   if(/consentimiento_no_confirmado|sin_enlace/.test(i.error||''))return 'Conexión bancaria no confirmada; revisar autorización.';
   return 'Actualización bancaria no confirmada: '+(i.error||'revisar control')+'. Se mantiene la última lectura acreditada.';
  }
  if(c.actualizacion_banco!=='confirmada')return 'Hora de origen no verificada.';
  const mov=Date.parse(c.banco_movimientos_en||''),saldo=Date.parse(c.banco_saldo_en||'');
  return !Number.isFinite(mov)||!Number.isFinite(saldo)||ahora-Math.min(mov,saldo)>5*60000?'Última lectura histórica acreditada; el proveedor no garantiza actualización instantánea.':'Movimientos y saldo contable confirmados.';
}
function finSaldoDisponibleEstado(c,ahora=Date.now()){
 const tiene=c?.disponible!==null&&c?.disponible!==undefined&&/^[-]?\d+(\.\d+)?$/.test(String(c.disponible));
 const origen=c?.banco_disponible_en,ts=Date.parse(origen||'');
 const vigente=tiene&&Number.isFinite(ts)&&ts<=ahora+60000&&ahora-ts<=5*60000&&c?.estado==='active';
 return {tiene,vigente,origen:tiene&&Number.isFinite(ts)?origen:null,importe:tiene?Number(c.disponible):null};
}
function finSaldoDisponibleKpi(c){
 const v=finSaldoDisponibleEstado(c);
 return [v.vigente?eur(v.importe):'No verificado','Saldo disponible actual'];
}
function finSaldoDisponibleAviso(c){
 const v=finSaldoDisponibleEstado(c),h=x=>new Date(x).toLocaleString('es-ES',{timeZone:'Europe/Madrid'});
 return !v.tiene?'Santander, mediante Igdrasil, no comunica el saldo disponible. El saldo contable NO es el dinero disponible.':!v.vigente?'Saldo disponible actual no verificado. Último disponible comunicado: '+eur(v.importe)+(v.origen?' · '+h(v.origen):' · origen sin verificar')+'. Solicita un refresco.':'Disponible comunicado por el banco: '+h(v.origen)+'.';
}
function finSaldoExtractoOficial(d){
 const e=d?.extracto_oficial;
 if(!e||e.verificado_aritmetico!==true||!Number.isFinite(Date.parse(e.emitido_en||'')))return null;
 const n=x=>x!==null&&x!==undefined&&/^[-]?\d+(\.\d{1,2})?$/.test(String(x))?Math.round(Number(x)*100):null;
 const valores=[e.saldo_disponible,e.saldo_real,e.retenciones,e.saldo_consolidado,e.apertura,e.abonos,e.cargos].map(n);
 const cierre=e.cierre_movimientos??'consolidado';
 if(!['consolidado','real'].includes(cierre)||valores.some(x=>!Number.isSafeInteger(x))||valores[1]-valores[2]!==valores[0]||
    valores[4]+valores[5]-valores[6]!==valores[cierre==='real'?1:3]||!Number.isInteger(e.numero)||e.numero<=0)return null;
 return {...e,disponibleCt:valores[0],realCt:valores[1],retencionesCt:valores[2],consolidadoCt:valores[3]};
}
function finTarjetaExtractoOficial(d){
 const e=finSaldoExtractoOficial(d);
 if(!e)return src('Sin extracto oficial cotejado disponible.');
 const fecha=new Date(e.emitido_en).toLocaleString('es-ES',{timeZone:'Europe/Madrid'});
 const c=el('section','card');
 c.append(el('h3',null,'Santander · último extracto oficial'),src('Extracto emitido el '+fecha+' (Madrid). El saldo corresponde a ese momento.'),
   kpis([[eur(e.disponibleCt/100),'Disponible en el extracto'],[eur(e.realCt/100),'Saldo real en el extracto'],[eur(e.retencionesCt/100),'Retenciones'],[eur(e.consolidadoCt/100),'Saldo consolidado']]),
   src(e.numero+' movimientos cotejados aritméticamente · '+fechaTxt(e.desde)+' a '+fechaTxt(e.hasta)+' · Último movimiento del '+fechaTxt(e.ultimo_movimiento)+(e.cierre_movimientos==='real'?' · Los movimientos cuadran con el saldo real. El consolidado excluye los apuntes del último día.':' · Los movimientos cuadran con el saldo consolidado.')));
 return c;
}
function vistaSaldoSantanderActual(){
 const c=el('section','card'),contenido=el('div'),b=ingMini('Ver detalle bancario',()=>document.querySelector('.nav[data-sec="banco"]')?.click());
 c.append(el('h3',null,'Santander · saldo disponible'),contenido,b);
 contenido.append(src('Consultando el último dato de origen bancario…'));
 const ses=session;rpc('amj_admin_santander_sync_estado',{}).then(d=>{
   if(session!==ses)return;
   if(d?.programado===false){
     contenido.replaceChildren(src('Sincronización automática desactivada. El saldo disponible en este momento no está verificado.'),finTarjetaExtractoOficial(d));
     return;
   }
   const a=finBancoCuentaEfectiva(d),v=finSaldoDisponibleEstado(a),ts=Date.parse(a.banco_saldo_en||'');
   contenido.replaceChildren(kpis([finSaldoDisponibleKpi(a)]),el('p',v.vigente?'src':'banner',finSaldoDisponibleAviso(a)),src(finBancoMensaje(d)),
     src('Saldo informado por Igdrasil (no disponible): '+(a.saldo==null?'No informado':eur(Number(a.saldo)))+' · origen: '+(Number.isFinite(ts)?new Date(ts).toLocaleString('es-ES',{timeZone:'Europe/Madrid'}):'No verificado')),finTarjetaExtractoOficial(d));
 }).catch(()=>{if(session===ses)contenido.replaceChildren(el('p','banner','Saldo disponible actual no verificado. No se muestran importes de memoria ni del extracto histórico.'));});
 return c;
}
let bancoIg=null, refrescarBancoProgramado=()=>{};
function finBancoDirecto(){
 if(bancoIg){refrescarBancoProgramado();return bancoIg;}
 const caja=el('section','card'),salida=el('div'),acciones=el('div'),estadoSync=el('div');
 const fechaSync=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('es-ES',{timeZone:'Europe/Madrid'}):'No verificada';
 let firmaCierre=null,firmaSync=null,consultaCierre=null,consultaSync=null,ultimaConsultaPanel=0,renovacion=false,conexionRegistrada=false;
  caja.append(el('h3',null,BN?'Facturas, cierres y movimientos anteriores':'Santander · Igdrasil'),estadoSync,src(BN?'La lectura directa del banco está retirada. Los datos entran con el extracto.':'La fecha de la lectura bancaria puede diferir de la fecha de consulta en FINANCE. El extracto y las lecturas automáticas se muestran por separado.'),salida,acciones);
 const cierres=el('div');caja.insertBefore(cierres,salida);
 async function actualizarCierre(){
   if(consultaCierre)return consultaCierre;
   consultaCierre=(async()=>{try{
     const x=await rpc('amj_admin_cierre_banco',{});
     if(bancoIg!==caja||!session)return;
     const f=JSON.stringify(x);
     if(f!==firmaCierre){
       const abiertos=new Set([...cierres.querySelectorAll('details[open] > summary')].map(e=>e.textContent));
       vistaCierresBanco(cierres,x);firmaCierre=f;
       for(const e of cierres.querySelectorAll('details > summary'))if(abiertos.has(e.textContent))e.parentElement.open=true;
     }
     cierres.querySelector(':scope > .amj-banco-error')?.remove();return x;
   }catch{if(bancoIg===caja&&session&&!cierres.querySelector(':scope > .amj-banco-error'))cierres.append(el('p','amj-banco-error','No se pudo actualizar la conciliación; se mantiene la última información disponible.'))}})();
   try{return await consultaCierre}finally{consultaCierre=null}
 }
 async function actualizarEstado(){
   if(consultaSync)return consultaSync;
   consultaSync=(async()=>{try{
     const d=await rpc('amj_admin_santander_sync_estado',{});
     if(bancoIg!==caja||!session)return;
     if(!d||typeof d.programado!=='boolean')throw Error('CONTROL_INCOMPLETO');
     const c=finBancoCuentaEfectiva(d),i=d.ultimo_intento||{},hora=d.ultimo_exito,lectura=d.ultima_lectura;
     const atraso=!c.banco_movimientos_en||!c.banco_saldo_en||Date.now()-Math.min(Date.parse(c.banco_movimientos_en),Date.parse(c.banco_saldo_en))>5*60000,anterior=!!c.fecha&&c.fecha<todayStr();
     const fresca=c.actualizacion_banco==='confirmada';
     const incid=!d.programado||i.estado==='error'||atraso||!fresca;
     renovacion=i.estado==='error'&&/consentimiento_no_confirmado|sin_enlace/.test(i.error||'');alta.hidden=conexionRegistrada&&!renovacion;
     const msg=finBancoMensaje(d);
     const disponible=finSaldoDisponibleEstado(c);const firma=JSON.stringify([d,atraso,anterior,disponible.vigente]);if(firma===firmaSync)return d;
     const movimientos=el('details','amj-movimientos-banco');movimientos.open=!!estadoSync.querySelector('.amj-movimientos-banco')?.open;
     movimientos.append(el('summary',null,'Movimientos recibidos · '+String(d.numero_movimientos??0)+(d.numero_movimientos>100?' (últimos 100)':'')),card('Última lectura de la cuenta operativa',['Fecha','Concepto','Importe','Estado'],(d.movimientos_operativa||[]).map(m=>[fechaTxt(m.fecha),m.concepto,eur(Number(m.importe)),m.fecha>d.extracto_oficial?.hasta?'Fecha posterior al corte del extracto; no consta consolidado en él':(m.estado||'—')]),'No hay movimientos registrados.'));
     estadoSync.replaceChildren(
       kpis([finSaldoDisponibleKpi(c),[c.saldo==null?'No informado':eur(Number(c.saldo)),'Saldo informado por Igdrasil (no disponible)']]),
       el('p',disponible.vigente?'src':'banner',d.programado?finSaldoDisponibleAviso(c):'Sin lectura en directo. Los datos de Igdrasil son históricos.'),
       el('p',incid?'banner':'src',msg),
       src('Movimientos informados por el banco: '+fechaSync(c.banco_movimientos_en)+' · Saldo informado por el banco: '+fechaSync(c.banco_saldo_en)+' · Refresco: '+(c.refresco_estado||'No verificado')+' '+(c.refresco_cuenta_estado||'')),
       src('Último intento FINANCE: '+fechaSync(i.inicio)+' · Registro en FINANCE: '+fechaSync(lectura)+' · Fecha contable: '+(c.fecha||'No informada')+(anterior?' · El banco no ha comunicado un saldo con fecha de hoy.':'')),finTarjetaExtractoOficial(d),movimientos
     );
     if(Array.isArray(c.pendientes_no_contabilizados)&&c.pendientes_no_contabilizados.length){const pend=el('details');pend.append(el('summary',null,'Movimientos pendientes del banco · no contabilizados'),src('Origen: '+fechaSync(c.banco_pendientes_en)+' · No se concilian hasta que el banco los contabilice.'),card('Pendientes',['Fecha','Concepto','Importe','Estado'],c.pendientes_no_contabilizados.map(m=>[fechaTxt(m.fecha),m.concepto,eur(Number(m.importe)),m.estado||'—'])));estadoSync.append(pend)}
     if(BN) [...estadoSync.children].forEach(x=>{ if(!x.matches('.amj-movimientos-banco')) x.style.display='none' });
     firmaSync=firma;return d;
   }catch{if(bancoIg===caja&&session){firmaSync=null;if(!estadoSync.querySelector(':scope > .amj-banco-error'))estadoSync.append(el('p','amj-banco-error','No se pudo verificar el control de sincronización; los datos anteriores no se consideran actualizados.'))}}})();
   try{return await consultaSync}finally{consultaSync=null}
 }
 function actualizarPanelBanco(forzar=false){
   if(!forzar&&Date.now()-ultimaConsultaPanel<60000)return;
   ultimaConsultaPanel=Date.now();return Promise.all([actualizarCierre(),actualizarEstado()]);
 }
 const aviso=el('p',null,'Igdrasil obtiene y almacena los datos de las cuentas elegidas mediante Enable Banking y los comunica a AMJ para el control financiero. Selecciona solo la cuenta de empresa. ');
 for(const [txt,url] of [['Condiciones de conexión','https://igdrasil.se/en/developers/pricing/bank-connections/terms/2.2'],['Privacidad','https://igdrasil.se/privacy/']]){
   const a=el('a',null,txt+' ');a.href=url;a.rel='noopener noreferrer';a.target='_blank';aviso.append(a)
 }
 caja.append(aviso);
 const alta=ingMini('Preparar enlace de Santander',()=>consultar('enlazar'));
 const leer=ingMini('Actualizar desde Santander',async()=>{
   leer.disabled=true;salida.textContent='Solicitando actualización bancaria a Igdrasil…';
   try{
     const inicio=Date.now(),solicitud=await rpcW('amj_admin_santander_refrescar',{});
     if(!solicitud||!['solicitado','en_curso'].includes(solicitud.estado))throw Error('SOLICITUD_NO_CONFIRMADA');
     for(let k=0;k<15&&session&&bancoIg===caja;k++){
       await new Promise(resolve=>setTimeout(resolve,2000));
       const res=await actualizarPanelBanco(true),d=res?.[1],i=d?.ultimo_intento||{},c=d?.cuenta_operativa||{};
       if((solicitud.estado==='en_curso'||Date.parse(i.inicio)>=inicio-3000)&&['ok','error'].includes(i.estado)&&i.fin){
         salida.textContent=i.estado==='ok'&&c.actualizacion_banco==='confirmada'?'Movimientos y saldo contable actualizados. Movimientos: '+fechaSync(c.banco_movimientos_en)+' · '+finSaldoDisponibleAviso(c):'No se ha podido confirmar toda la actualización bancaria. Revisa las horas de origen y el estado.';
         const det=estadoSync.querySelector('.amj-movimientos-banco');if(det)det.open=true;return;
       }
     }
     salida.textContent='Solicitud en curso. El panel mostrará el resultado cuando finalice; no damos por actualizados los movimientos.';
   }catch(e){salida.textContent='No se pudo confirmar la solicitud de actualización bancaria. Los datos guardados no se consideran una nueva lectura.'}
   finally{leer.disabled=false}
 });
 const actualizarVista=ingMini('Actualizar vista bancaria',()=>actualizarPanelBanco(true));
 acciones.append(actualizarVista,leer,alta);
 async function consultar(action){
   if(!['estado','enlazar'].includes(action))return;
   if(action==='enlazar'&&!confirm('Se generará o renovará un enlace de consentimiento de Banco Santander para AMJ. No se ordena ningún pago ni se contrata un plan desde esta acción. ¿Continuar?'))return;
   leer.disabled=alta.disabled=true;salida.textContent='Consultando…';
   try{
     const r=await fetch(SB+'/functions/v1/amj-finance-igdrasil',{method:'POST',headers:{...await authHdr(),'Content-Type':'application/json'},body:JSON.stringify({action}),cache:'no-store',redirect:'error'});
     const d=await r.json();
     if(bancoIg!==caja||!session)return;
     if(!r.ok){salida.textContent='No se pudo completar la operación. Revisa '+(d.error||'el acceso')+(d.codigo?' ('+d.codigo+')':'')+'.';return}
     if(action==='estado'){salida.textContent=d.enlace?'Conexión registrada. La lectura automática se ejecuta en el servidor. «Actualizar desde Santander» solicita un refresco bancario y muestra su resultado.':'Sin conexión bancaria registrada.';conexionRegistrada=!!d.enlace;leer.hidden=!d.enlace;alta.hidden=conexionRegistrada&&!renovacion;return !!d.enlace}
     if(action==='enlazar'){
       if(!urlBancoValida(d.url))throw Error();
       leer.hidden=false;
       const link=el('a',null,'Continuar a Santander mediante Igdrasil');link.href=d.url;link.referrerPolicy='no-referrer';link.rel='noreferrer';
       salida.replaceChildren(link,src('Enlace de un solo uso. Ábrelo en los próximos 30 minutos.'));return;
     }
     return;
   }catch(_){salida.textContent='Consulta no disponible. El extracto registrado no ha cambiado.'}
   finally{leer.disabled=alta.disabled=false}
 }
 if(BN) [salida,acciones,aviso].forEach(x=>{ x.hidden=true });
 bancoIg=caja;refrescarDetalleBanco=()=>actualizarPanelBanco(true);
 refrescarBancoProgramado=()=>actualizarPanelBanco();
 actualizarPanelBanco(true);if(!BN)consultar('estado');return caja;
}
function vistaSaldoBanco(){
  const c=el('section','card banco'); c.id='saldo-cuenta-amj';
  c.setAttribute('aria-labelledby','titulo-saldo-cuenta');
  const cabecera=el('div','banco-cab'), titulo=el('h3',null,'Histórico · último extracto importado'); titulo.id='titulo-saldo-cuenta';
  cabecera.append(titulo); c.append(cabecera);
  if(banco.estado==='inicial') cargarSaldoBanco();
  if(banco.estado!=='cargando'){
    const boton=el('button','banco-actualizar','Consultar extracto histórico'); boton.type='button'; boton.onclick=cargarSaldoBanco; cabecera.append(boton);
  }
  const e=banco.extracto;
  if(!e){
    const mensajes={cargando:'Consultando el último extracto…',listo:'Aún no hay un extracto bancario registrado.',denegado:'Tu cuenta no tiene permiso para consultar el extracto.',error:'No se pudo verificar el extracto. Vuelve a consultarlo.'};
    const problema=banco.estado==='error'||banco.estado==='denegado';
    const aviso=el('p',problema?'gasto-error':'muted',mensajes[banco.estado]); aviso.setAttribute('role',problema?'alert':'status'); c.append(aviso); return c;
  }
  const fechaHora=instante=>new Date(instante).toLocaleString('es-ES',{timeZone:TZ,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const formato=cents=>eurosBanco.format(cents/100);
  const fila=(nombre,valor)=>{const f=el('div');f.append(el('dt',null,nombre),el('dd',null,formato(valor)));return f};
  c.append(el('p','banco-fuente','Último extracto del '+fechaHora(e.emitido_en)+' (Madrid). Actualización por extracto.'));
  const saldos=el('dl','banco-saldos');
  saldos.append(fila('Saldo contable',e.saldo_contable),fila('Saldo disponible histórico (no actual)',e.saldo_disponible),fila('Retenciones',e.retenciones)); c.append(saldos);
  c.append(el('h4',null,'Movimientos del '+fechaTxt(e.desde)+' al '+fechaTxt(e.hasta)));
  const suma=e.saldo_apertura+e.entradas-e.salidas;
  const mov=el('dl','banco-movimientos');
  mov.append(fila('Saldo de apertura',e.saldo_apertura),fila('Entradas ('+e.numero_entradas+')',e.entradas),fila('Salidas ('+e.numero_salidas+')',-e.salidas),fila('Saldo calculado',suma));
  c.append(mov);
  const diferencia=suma-e.saldo_contable;
  const contraste=el('p',diferencia?'banco-diferencia':'banco-cuadra','Diferencia con el saldo contable del extracto: '+formato(diferencia));
  if(diferencia) contraste.setAttribute('role','alert');
  c.append(contraste);
  if(e.errorDesglose){
    const aviso=el('p','banco-diferencia','El desglose de movimientos vinculados a FINANCE requiere revisión.'); aviso.setAttribute('role','alert'); c.append(aviso);
  }
  if(e.puente||e.saldo_consolidado!=null){
    const detalle=el('details','banco-detalle'); detalle.open=banco.detalle;
    detalle.ontoggle=()=>{if(detalle.isConnected) banco.detalle=detalle.open};
    detalle.append(el('summary',null,'Ver detalle del extracto'));
    const lista=el('dl','banco-desglose');
    if(e.puente){
      const p=e.puente, fechaCotejo=/(?:Z|[+-]\d{2}:\d{2})$/i.test(p.cotejado_en)&&Number.isFinite(Date.parse(p.cotejado_en));
      detalle.append(el('p','banco-fuente','Cobros y gastos vinculados al revisar este extracto'+(fechaCotejo?' el '+fechaHora(p.cotejado_en)+' (Madrid).':'.')));
      const otrosAbonos=fila('Otros abonos bancarios',p.otros_abonos), otrasSalidas=fila('Otras salidas bancarias',p.otras_salidas);
      const abonos=[];
      if(p.abonos_cliente_sin_vinculo>0) abonos.push('cobros de clientes pendientes de vincular ('+formato(p.abonos_cliente_sin_vinculo)+')');
      if(p.devoluciones>0) abonos.push('devoluciones ('+formato(p.devoluciones)+')');
      if(abonos.length) otrosAbonos.firstElementChild.append(el('small',null,'Incluye '+abonos.join(' y ')+'.'));
      if(p.pagos_tecnicos>0) otrasSalidas.firstElementChild.append(el('small',null,'Incluye pagos a técnicos ('+formato(p.pagos_tecnicos)+').'));
      lista.append(fila('Cobros del Panel conciliados',p.cobros_panel),otrosAbonos,fila('Gastos extra conciliados',p.gastos_extra),otrasSalidas);
    }
    if(e.saldo_consolidado!=null) lista.append(fila('Saldo consolidado indicado por el banco',e.saldo_consolidado));
    detalle.append(lista);c.append(detalle);
  }
  return c;
}

/* Gastos generales de AMJ. Los periodos y los importes corresponden al movimiento de salida. */
const categoriasGasto=['Banco y comisiones','Seguros','Tributos y tasas','Servicios profesionales',
  'Tecnología y software','Publicidad','Telefonía e internet','Suministros','Transporte','Otros'];
function nuevoEstadoGastos(){
  return {mes:todayStr().slice(0,7),inicio:'',vista:'extra',categoria:'',naturaleza:'',listado:null,peticion:0,cargando:false,
    errorLectura:'',mensaje:'',formulario:null,enviando:false};
}
let gastos=nuevoEstadoGastos();
const naturalezasGasto=[['empresa','Salidas identificadas de AMJ'],['personal','Movimientos personales'],['sin_clasificar','Naturaleza pendiente de confirmar']];
function gastoClasificacionValida(datos){
  if(datos?.clasificacion_version!=='p0.2-v1'||!Array.isArray(datos.gastos))return false;
  const sumas={empresa:0,personal:0,sin_clasificar:0}, numeros={empresa:0,personal:0,sin_clasificar:0};
  const ids=new Set();
  for(const g of datos.gastos){
    if(!g?.id||ids.has(g.id)||!Object.hasOwn(sumas,g.naturaleza))return false;
    const ct=Math.round(Number(g.importe)*100);
    if(!Number.isSafeInteger(ct)||ct<=0)return false;
    ids.add(g.id);sumas[g.naturaleza]+=ct;numeros[g.naturaleza]++;
  }
  return naturalezasGasto.every(([k])=>datos['total_'+k]!=null&&datos['numero_'+k]!=null&&
    Math.round(Number(datos['total_'+k])*100)===sumas[k]&&Number(datos['numero_'+k])===numeros[k])&&
    Object.values(sumas).reduce((a,b)=>a+b,0)===Math.round(Number(datos.total)*100);
}
function gastoMarcarConcepto(texto,naturaleza){
  const previo=String(texto||'').trim().replace(/^(?:Gasto personal de Antonio|Gasto de AMJ)(?:\s*·\s*|$)/i,'');
  const marca=naturaleza==='personal'?'Gasto personal de Antonio':'Gasto de AMJ';
  return previo?marca+' · '+previo:marca;
}
function actualizarVistaGastos(){ if(sec==='gastos'&&session) renderSec() }
async function cargarGastos(){
  const estado=gastos, peticion=++estado.peticion;
  estado.cargando=true; estado.errorLectura=''; estado.listado=null;
  try{
    const primero=estado.mes+'-01';
    const desde=estado.inicio>primero?estado.inicio:primero;
    const datos=await rpc('amj_admin_gastos_extra_listar',{p_desde:desde,p_hasta:mesFin(estado.mes)});
    if(!/^\d{4}-\d{2}-\d{2}$/.test(datos?.inicio_contable)||!Array.isArray(datos.gastos)||
       datos.gastos.some(g=>!g?.fecha_operacion||g.fecha_operacion<datos.inicio_contable)||
       Number(datos.numero)!==datos.gastos.length||!Number.isFinite(Number(datos.total))||
       Math.round(Number(datos.total)*100)!==datos.gastos.reduce((c,g)=>c+Math.round(Number(g.importe)*100),0)||!gastoClasificacionValida(datos))
      throw new Error('LISTADO_INCOMPLETO');
    if(estado!==gastos||estado.peticion!==peticion) return;
    estado.inicio=datos.inicio_contable;
    if(estado.mes<estado.inicio.slice(0,7)){
      estado.mes=estado.inicio.slice(0,7);
      return await cargarGastos();
    }
    estado.listado=datos;
  }catch(error){
    if(estado===gastos&&estado.peticion===peticion) estado.errorLectura=error.message==='ACCESS_DENIED'?
      'Tu cuenta no tiene permiso para consultar los gastos.':'No se pudieron leer todos los gastos del periodo. Pulsa «Actualizar» para reintentar.';
  }finally{
    if(estado===gastos&&estado.peticion===peticion){ estado.cargando=false; actualizarVistaGastos() }
  }
}
function campoGasto(nombre,control){
  const etiqueta=el('label','gasto-campo');
  control.setAttribute('aria-label',nombre);
  etiqueta.append(el('span',null,nombre),control);
  return etiqueta;
}
function seleccionGasto(opciones,actual,alCambiar){
  const selector=el('select');
  for(const [valor,nombre] of opciones) selector.add(new Option(nombre,valor));
  selector.value=actual;
  selector.onchange=()=>alCambiar(selector.value);
  return selector;
}
function abrirGasto(){
  if(!gastos.listado||todayStr()<gastos.inicio) return;
  gastos.formulario={id:nuevoId(),fecha:todayStr(),valor:'',categoria:'',proveedor:'',concepto:'',
    importe:'',referencia:'',origen:'manual',error:'',verificar:false};
  gastos.mensaje=''; actualizarVistaGastos();
}
function errorGasto(error){
  const mensaje=String(error.message||'');
  if(/ACCESS_DENIED|NO_SESSION/.test(mensaje)) return 'La sesión no permite registrar este gasto. Revisa el acceso de administración.';
  if(mensaje.includes('GASTO_ANTERIOR_AL_INICIO_CONTABLE')) return 'La fecha de operación es anterior al inicio contable de FINANCE.';
  if(mensaje.includes('GASTO_YA_ARCHIVADO')) return 'Este movimiento ya figura en el archivo anterior al inicio de FINANCE. Comprueba su fecha y referencia.';
  if(mensaje.includes('GASTO_DUPLICADO_CON_DATOS_DISTINTOS')) return 'La referencia o el apunte ya están registrados con otros datos. Revisa el movimiento existente.';
  if(/GASTO_/.test(mensaje)) return 'El servidor ha rechazado los datos del gasto. Revisa la fecha, categoría, importe y referencia.';
  return '';
}
async function guardarGasto(){
  const estado=gastos, f=estado.formulario;
  if(!f||estado.enviando) return;
  const importe=Number(f.importe.trim().replace(',','.'));
  let fallo='';
  if(!f.fecha||f.fecha>todayStr()||!estado.inicio) fallo='Revisa la fecha de operación.';
  else if(f.fecha<estado.inicio) fallo='La fecha de operación debe ser igual o posterior al '+fechaTxt(estado.inicio)+'.';
  else if(f.valor&&f.valor<'2015-01-01') fallo='Revisa la fecha valor.';
  else if(!categoriasGasto.includes(f.categoria)||!f.proveedor.trim()||!f.concepto.trim()) fallo='Indica la categoría, el proveedor y el concepto.';
  else if(!/^\d+(?:[.,]\d{1,2})?$/.test(f.importe.trim())||!(importe>0&&importe<10000000)) fallo='Indica un importe positivo con un máximo de dos decimales.';
  else if(f.origen==='extracto'&&!f.referencia.trim()) fallo='Los gastos de extracto necesitan una referencia de movimiento.';
  if(fallo){ f.error=fallo; actualizarVistaGastos(); return }
  estado.enviando=true; f.error=''; actualizarVistaGastos();
  try{
    const resultado=await rpcW('amj_admin_gasto_extra_guardar',{p_id:f.id,p_fecha_operacion:f.fecha,p_fecha_valor:f.valor||null,
      p_categoria:f.categoria,p_proveedor:f.proveedor.trim(),p_concepto:f.concepto.trim(),p_importe:importe,
      p_referencia:f.referencia.trim()||null,p_origen:f.origen});
    if(!resultado?.id||!['creado','sin_cambios'].includes(resultado.resultado)) throw new Error('RESPUESTA_INESPERADA');
    if(gastos!==estado) return;
    estado.mensaje=resultado.resultado==='sin_cambios'?'El gasto ya estaba registrado.':'Gasto registrado.';
    estado.formulario=null; estado.mes=f.fecha.slice(0,7); estado.categoria='';
    await cargarGastos();
  }catch(error){
    if(gastos!==estado) return;
    const conocido=errorGasto(error);
    f.verificar=!conocido;
    f.error=conocido||'No se ha podido confirmar el registro. Pulsa «Reintentar» para comprobar el mismo gasto.';
  }finally{
    if(gastos===estado){ estado.enviando=false; actualizarVistaGastos() }
  }
}
function formularioGasto(f){
  const formulario=el('form','card gasto-form');
  formulario.append(el('h3',null,'Registrar gasto'));
  const campos=el('fieldset','gasto-campos');
  campos.disabled=gastos.enviando||f.verificar;
  const entrada=(clave,tipo,atributos={})=>payEntrada(f[clave],v=>{f[clave]=v},tipo,atributos);
  const referencia=entrada('referencia','text',{maxLength:140});
  const origen=seleccionGasto([['manual','Manual'],['extracto','Extracto bancario']],f.origen,v=>{
    f.origen=v; referencia.required=v==='extracto';
  });
  referencia.required=f.origen==='extracto';
  campos.append(campoGasto('Origen',origen),
    campoGasto('Fecha de operación',entrada('fecha','date',{required:true,min:gastos.inicio,max:todayStr()})),
    campoGasto('Fecha valor (opcional)',entrada('valor','date',{min:'2015-01-01'})),
    campoGasto('Categoría',seleccionGasto([['','Seleccionar categoría'],...categoriasGasto.map(c=>[c,c])],f.categoria,v=>{f.categoria=v})),
    campoGasto('Proveedor',entrada('proveedor','text',{required:true,maxLength:120})),
    campoGasto('Concepto',entrada('concepto','text',{required:true,maxLength:300})),
    campoGasto('Importe en euros',entrada('importe','text',{required:true,inputMode:'decimal',placeholder:'0,00'})),
    campoGasto('Referencia del movimiento',referencia));
  const marcas=el('div','gasto-acciones');
  for(const [k,etiqueta] of [['personal','Personal de Antonio'],['empresa','Gasto de AMJ']]){
    const b=ingMini(etiqueta,()=>{f.concepto=gastoMarcarConcepto(f.concepto,k);if(k==='personal'&&!f.categoria)f.categoria='Otros';actualizarVistaGastos()});
    b.type='button'; b.disabled=gastos.enviando||f.verificar; marcas.append(b);
  }
  formulario.append(campos,marcas);
  if(f.error){ const error=el('p','gasto-error',f.error); error.setAttribute('role','alert'); formulario.append(error) }
  const acciones=el('div','gasto-acciones');
  const guardar=el('button','gasto-primario',gastos.enviando?'Guardando…':f.verificar?'Reintentar':'Guardar gasto');
  guardar.type='submit'; guardar.disabled=gastos.enviando;
  const cancelar=ingMini('Cancelar',()=>{gastos.formulario=null; actualizarVistaGastos()});
  cancelar.type='button'; cancelar.disabled=gastos.enviando;
  acciones.append(guardar,cancelar); formulario.append(acciones);
  formulario.onsubmit=ev=>{ev.preventDefault(); guardarGasto()};
  return formulario;
}
function vistaAnticiposPagados(datos,idsFacturas){
  if(!Array.isArray(datos.anticipos_pagados)||datos.importe_anticipos_pagados==null)return [src('Desglose de anticipos no disponible.')];
  const anticipos=datos.anticipos_pagados, ids=new Set(idsFacturas);let total;
  try{
    total=centimosBanco(datos.importe_anticipos_pagados);let suma=0;
    for(const a of anticipos){const ct=centimosBanco(a.importe);if(!a.id||ids.has(a.id)||!a.recibo||!a.factura_id||!a.factura_relacionada||!a.proveedor||!/^\d{4}-\d{2}-\d{2}$/.test(a.fecha)||a.fecha<datos.inicio_contable||a.fecha.slice(0,7)!==gastos.mes||ct<=0)throw Error('ANTICIPO_INVALIDO');ids.add(a.id);suma+=ct}
    if(total!==suma)throw Error('TOTAL_ANTICIPOS_INVALIDO');
  }catch{return [src('Desglose de anticipos incoherente. Actualiza el periodo.')]}
  if(!anticipos.length)return [];
  const filas=anticipos.map(a=>{
    const recibo=el('div',null,a.recibo);recibo.append(ingMini('Descargar recibo',async()=>{try{await finDocDescargar(a.id)}catch{recibo.append(src('No se pudo descargar el recibo.'))}}));
    const factura=el('div',null,a.factura_relacionada);factura.append(ingMini('Ver factura relacionada',async()=>{try{await finDocDescargar(a.factura_id)}catch{factura.append(src('No se pudo descargar la factura.'))}}));
    const estado=el('div',null,a.vigente?(a.cierre_verificado?'Anticipo conciliado · cierre validado':'Anticipo conciliado · cierre general pendiente'):'Revisar lectura bancaria');
    estado.append(src('Pendiente de regularización documental · no computa como segunda factura'));
    if(a.nota)estado.append(src(a.nota));if(a.evidencia)estado.append(src(a.evidencia));
    return [fechaTxt(a.fecha),a.proveedor,recibo,factura,eur(Number(a.importe)),estado];
  });
  const tabla=card('Anticipos de materiales pagados',['Fecha','Proveedor','Recibo','Factura relacionada','Importe pagado','Control'],filas);
  tabla.classList.add('gasto-lista');
  return [kpis([[eur(total/100),'Anticipos pagados del mes'],[anticipos.length,'Recibos de anticipo']]),tabla];
}
function vistaPagosConFactura(datos){
  const pagos=datos.pagos_con_factura;
  const aviso=texto=>{const p=el('p','muted',texto); p.setAttribute('role','status'); return [p]};
  if(!Array.isArray(pagos)||datos.importe_con_factura==null)
    return aviso('El desglose de pagos con factura todavía no está disponible para este periodo.');
  const ids=new Set();
  let total;
  try{
    total=centimosBanco(datos.importe_con_factura);
    let suma=0;
    for(const pago of pagos){
      const importe=centimosBanco(pago.importe), banco=centimosBanco(pago.importe_bancario), comision=centimosBanco(pago.comision_extra), tienda=centimosBanco(pago.compra_tienda??0);
      if(!pago.id||ids.has(pago.id)||!pago.factura||!pago.proveedor||!/^\d{4}-\d{2}-\d{2}$/.test(pago.fecha_operacion)||
          pago.fecha_operacion<datos.inicio_contable||pago.fecha_operacion.slice(0,7)!==gastos.mes||
          importe<=0||comision<0||tienda<0||importe+comision+tienda!==banco) throw new Error('PAGO_INVALIDO');
      ids.add(pago.id); suma+=importe;
    }
    if(suma!==total) throw new Error('TOTAL_INVALIDO');
  }catch{
    return aviso('Hay una diferencia en el desglose de pagos con factura. Actualiza el periodo para volver a consultarlo.');
  }
  const filas=pagos.map(pago=>{
    const referencia=el('div',null,pago.factura);
    if(pago.documental_id) referencia.append(ingMini('Descargar PDF',async()=>{try{await finDocDescargar(pago.documental_id)}catch{referencia.append(src('No se pudo recuperar el PDF original.'))}}));
    if(pago.evidencia) referencia.append(el('div','muted',pago.evidencia));
    if(pago.saldo_pendiente_ct!=null)referencia.append(src('Total factura '+eur(pago.factura_total_ct/100)+' · Pagado '+eur(pago.pagado_ct/100)+' · Pendiente '+eur(pago.saldo_pendiente_ct/100)));
    if(pago.fuente){
      try{
        const u=new URL(pago.fuente);
        if(u.protocol==='https:'&&!u.username&&!u.password&&['drive.google.com','docs.google.com','mail.google.com','chatgpt.com','airtable.com','www.airtable.com'].includes(u.hostname)){
          const a=el('a',null,'Ver documento'); a.href=u.href; a.target='_blank'; a.rel='noopener noreferrer'; referencia.append(a);
        }
      }catch{}
    }
    const operacion=el('div',null,fechaTxt(pago.fecha_operacion));
    if(pago.fecha_valor&&pago.fecha_valor!==pago.fecha_operacion) operacion.append(el('div','muted','Valor '+fechaTxt(pago.fecha_valor)));
    const posicion=/^(\d+)\.(\d+)$/.exec(pago.apunte||'');
    if(posicion) operacion.append(el('small','muted','Extracto pág. '+posicion[1]+', fila '+Number(posicion[2])));
    const banco=el('div',null,pago.proveedor);
    if(pago.concepto&&pago.concepto!==pago.proveedor) banco.append(el('div','muted',pago.concepto));
    const extra=el('div');
    if(Number(pago.comision_extra)>0) extra.append(el('div',null,'Comisión · '+eur(pago.comision_extra)));
    if(Number(pago.compra_tienda)>0) extra.append(el('div',null,'Tienda · '+eur(pago.compra_tienda)));
    if(!extra.childElementCount) extra.textContent='—';
    return [operacion,banco,referencia,pago.motivo||'—',eur(pago.importe),extra,eur(pago.importe_bancario)];
  });
  const tabla=card('Pagos con factura',['Apunte bancario','Proveedor y concepto','Factura y soporte','Motivo anotado','Importe con factura','Otros importes del cargo','Cargo bancario'],filas,
    'No hay pagos con factura en este mes.');
  tabla.classList.add('gasto-lista');
  return [kpis([[eur(total/100),'Importe con factura del mes'],[pagos.length,'Pagos con factura']]),tabla,...vistaAnticiposPagados(datos,ids)];
}
function vistaGastos(){
  if(!gastos.listado&&!gastos.cargando&&!gastos.errorLectura) cargarGastos();
  const barra=el('div','card gasto-filtros'), mes=el('input');
  mes.type='month'; mes.value=gastos.mes; mes.min=gastos.inicio.slice(0,7); mes.disabled=!gastos.inicio;
  mes.onchange=()=>{if(/^\d{4}-\d{2}$/.test(mes.value)){
    gastos.mes=mes.value<mes.min?mes.min:mes.value; gastos.mensaje=''; cargarGastos(); actualizarVistaGastos();
  }};
  const categoria=seleccionGasto([['','Todas las categorías'],...categoriasGasto.map(c=>[c,c])],gastos.categoria,v=>{
    gastos.categoria=v; actualizarVistaGastos();
  });
  const actualizar=ingMini('Actualizar',()=>{cargarGastos(); actualizarVistaGastos()});
  actualizar.disabled=gastos.cargando;
  const vista=seleccionGasto([['extra','Gastos extra'],['factura','Pagos con factura']],gastos.vista,v=>{
    gastos.vista=v; actualizarVistaGastos();
  });
  barra.append(campoGasto('Mes',mes),campoGasto('Vista',vista));
  if(gastos.vista==='extra'){
    const naturaleza=seleccionGasto([['','Todas las naturalezas'],...naturalezasGasto],gastos.naturaleza,v=>{
      gastos.naturaleza=v; actualizarVistaGastos();
    });
    barra.append(campoGasto('Naturaleza',naturaleza),campoGasto('Filtrar por categoría',categoria));
  }
  barra.append(actualizar);
  if(gastos.vista==='extra'&&!gastos.formulario){
    const nuevo=ingBoton('Registrar gasto',abrirGasto,true);
    nuevo.disabled=!gastos.listado||todayStr()<gastos.inicio; barra.append(nuevo);
  }
  const nodos=[...(!ENSAYO&&!LOCAL?[vistaSaldoSantanderActual()]:[]),barra];
  if(gastos.inicio) nodos.push(el('p','muted','FINANCE contabiliza gastos con fecha de operación desde el '+fechaTxt(gastos.inicio)+', inclusive.'));
  if(gastos.mensaje){ const aviso=el('p',null,gastos.mensaje); aviso.setAttribute('role','status'); nodos.push(aviso) }
  if(gastos.formulario&&gastos.vista==='extra') nodos.push(formularioGasto(gastos.formulario));
  if(!gastos.listado){
    const aviso=el('p',gastos.errorLectura?'gasto-error':'muted',gastos.errorLectura||'Consultando los gastos del periodo…');
    aviso.setAttribute('role',gastos.errorLectura?'alert':'status'); nodos.push(aviso); return nodos;
  }
  if(gastos.vista==='factura') return nodos.concat(vistaPagosConFactura(gastos.listado));
  const datos=gastos.listado,{gastos:registros,total}=datos;
  const visibles=registros.filter(g=>(!gastos.categoria||g.categoria===gastos.categoria)&&(!gastos.naturaleza||g.naturaleza===gastos.naturaleza));
  const cifras=[[eur(Number(total)),'Total de gastos extra y movimientos del mes'],
    [eur(Number(datos.total_empresa)),'Salidas identificadas de AMJ'],
    [eur(Number(datos.total_personal)),'Personales (excluidos del gasto empresarial)'],
    [eur(Number(datos.total_sin_clasificar)),'Pendientes de clasificación']];
  if(gastos.categoria||gastos.naturaleza){
    const centimos=visibles.reduce((sum,g)=>sum+Math.round(Number(g.importe)*100),0);
    cifras.push([eur(centimos/100),'Total del filtro']);
  }
  nodos.push(kpis(cifras),src('Los movimientos personales permanecen en el historial de salidas, pero se muestran separados de AMJ. Los importes sin naturaleza acreditada quedan pendientes; no se presumen gastos empresariales. Este desglose no es una cuenta de resultados ni acredita el saldo bancario.'));
  for(const [k,titulo] of naturalezasGasto){
    if(gastos.naturaleza&&gastos.naturaleza!==k)continue;
    const filas=visibles.filter(g=>g.naturaleza===k);
    const tabla=card(titulo,['Operación','Fecha valor','Categoría','Proveedor','Concepto','Importe','Referencia','Origen'],
      filas.map(g=>[fechaTxt(g.fecha_operacion),g.fecha_valor?fechaTxt(g.fecha_valor):'—',g.categoria,g.proveedor,
        g.concepto,eur(Number(g.importe)),g.referencia||'—',g.origen==='extracto'?'Extracto bancario':'Manual']),
      'No hay movimientos de esta naturaleza con el filtro seleccionado.');
    tabla.classList.add('gasto-lista'); nodos.push(tabla);
  }
  return nodos;
}

function ingFallo(t){ ingForm.error=t; renderSec() }
function ingBoton(txt,fn,primario){ const b=el('button',null,txt); b.disabled=ingBusy;
  b.style.cssText='border:1px solid var(--line);border-radius:9px;padding:9px 13px;font:inherit;cursor:pointer;'+(primario?'background:var(--az,#0b3b6f);color:#fff;border-color:transparent':'background:#fff');
  b.onclick=ev=>{ ev.stopPropagation(); fn() }; return b }
function ingMini(txt,fn){ const b=ingBoton(txt,fn); b.style.padding='5px 9px'; b.style.fontSize='12.5px'; b.style.marginRight='6px'; return b }
function ingPanel(clientes){ const f=ingForm; if(!f) return null; const c=el('div','card'), fila=el('div'); fila.style.cssText='display:flex;gap:14px;flex-wrap:wrap';
  const campo=(et,nodo,nota)=>{ const w=payCampo(et,nodo,nota); w.style.flex='1 1 200px'; return w };
  const cli=()=>{ const i=payEntrada(f.cliente,v=>{f.cliente=v},'text',{placeholder:'Elige uno o escribe uno nuevo',maxLength:120}); i.setAttribute('list','ingcl');
    const dl=el('datalist'); dl.id='ingcl'; clientes.forEach(n=>{ const o=el('option'); o.value=n; dl.append(o) }); const w=campo('Cliente',i); w.append(dl); return w };
  if(f.tipo==='fijo'){ c.append(el('h3',null,f.nuevo?'Añadir cuota fija':'Corregir cuota fija'));
    c.append(src('Una cuota por cada contrato o ciudad. Importe SIN IVA. Si la cuota sigue vigente, deja «Hasta» vacío. Cuando cambie el importe, pon fecha de fin a esta y añade la nueva.'));
    fila.append(cli(),campo('Concepto',payEntrada(f.concepto,v=>{f.concepto=v},'text',{maxLength:200,placeholder:'Cuota mensual'})),
      campo('Importe al mes, sin IVA',payEntrada(f.importe,v=>{f.importe=v},'text',{inputMode:'decimal',placeholder:'0,00'})),campo('IVA %',payEntrada(f.iva,v=>{f.iva=v},'text',{inputMode:'decimal'})),
      campo('Desde',payEntrada(f.desde,v=>{f.desde=v},'date')),campo('Hasta (vacío = sigue vigente)',payEntrada(f.hasta,v=>{f.hasta=v},'date')),campo('Notas',payEntrada(f.notas,v=>{f.notas=v},'text',{maxLength:1000}))) }
  else if(f.tipo==='extra'){ c.append(el('h3',null,f.nuevo?'Añadir ingreso extra':'Corregir ingreso extra'));
    c.append(src('Extra es cualquier trabajo que AMJ factura fuera de una cuota, a cualquier cliente. Importe SIN IVA y SIN materiales: los materiales van aparte. Si pones el número de orden, el panel lo cruza con lo que costó ese trabajo.'));
    fila.append(cli(),campo('Fecha',payEntrada(f.fecha,v=>{f.fecha=v},'date')),campo('Trabajo facturado',payEntrada(f.concepto,v=>{f.concepto=v},'text',{maxLength:300,placeholder:'Qué trabajo se factura'})),
      campo('Importe, sin IVA',payEntrada(f.importe,v=>{f.importe=v},'text',{inputMode:'decimal',placeholder:'0,00'})),campo('IVA %',payEntrada(f.iva,v=>{f.iva=v},'text',{inputMode:'decimal'})),
      campo('Orden AMJ (opcional)',payEntrada(f.orden,v=>{f.orden=v},'text',{inputMode:'numeric',placeholder:'430'})),campo('N.º de factura (opcional)',payEntrada(f.factura,v=>{f.factura=v},'text',{maxLength:60})),campo('Notas',payEntrada(f.notas,v=>{f.notas=v},'text',{maxLength:1000}))) }
  else if(f.tipo==='mes'){ c.append(el('h3',null,'Importe real de un mes · '+f.f.cliente+' · '+f.f.concepto));
    c.append(src('Para un mes que no se facturó por la cuota entera ('+eur(f.f.importe_mensual)+'): mes partido, descuento o mes sin facturar. Escribe lo que facturaste de verdad, sin IVA.'));
    fila.append(campo('Mes',payEntrada(f.mes,v=>{f.mes=v},'month')),campo('Importe real de ese mes, sin IVA',payEntrada(f.importe,v=>{f.importe=v},'text',{inputMode:'decimal'})),campo('Motivo',payEntrada(f.motivo,v=>{f.motivo=v},'text',{maxLength:500,placeholder:'Mes partido, descuento…'}))) }
  else if(f.tipo==='factura'){ c.append(el('h3',null,'Anotar factura · '+f.titulo));
    c.append(src('Total con IVA: '+eur(f.total)+'. Al anotar la factura pasa de «Pendiente de facturación» a «Facturado». El cobro se anota después, cuando entre el dinero.'));
    fila.append(campo('N.º de factura',payEntrada(f.factura,v=>{f.factura=v},'text',{maxLength:60,placeholder:'075/26/57'})),campo('Fecha de la factura',payEntrada(f.fecha,v=>{f.fecha=v},'date'))) }
  else if(f.tipo==='corregirCobro'){
    c.append(el('h3',null,'Corregir cobro · '+f.titulo),src('Importe registrado: '+eur(f.original.importe)+'.'));
    fila.append(campo('Fecha del cobro (opcional)',payEntrada(f.fecha,v=>{f.fecha=v},'date',{ariaLabel:'Fecha del cobro'})),
      campo('Referencia',payEntrada(f.referencia,v=>{f.referencia=v},'text',{ariaLabel:'Referencia',maxLength:120})),
      campo('Notas',payEntrada(f.notas,v=>{f.notas=v},'text',{ariaLabel:'Notas',maxLength:1000})));
  }
  else if(f.tipo==='cobro'){ c.append(el('h3',null,'Anotar cobro · '+f.titulo));
    c.append(src('El registro queda pendiente de acreditación bancaria. Total facturado con IVA · '+eur(f.total)+' · queda por cobrar: '+eur(f.pend)+'. Si te pagan en dos veces, anota cada cobro por separado. La fecha puede quedar vacía si ahora no la sabes.'));
    fila.append(campo('Importe registrado, IVA incluido',payEntrada(f.importe,v=>{f.importe=v},'text',{inputMode:'decimal'})),campo('Fecha del cobro (opcional)',payEntrada(f.fecha,v=>{f.fecha=v},'date')),
      campo('Referencia (factura, transferencia…)',payEntrada(f.referencia,v=>{f.referencia=v},'text',{maxLength:120})),campo('Notas',payEntrada(f.notas,v=>{f.notas=v},'text',{maxLength:1000}))) }
  else { c.append(el('h3',null,'Anular · '+f.titulo));
    c.append(src('No se borra: deja de contar en los totales y queda en el historial como anulado, con tu motivo.'));
    fila.append(campo('Motivo de la anulación',payEntrada(f.motivo,v=>{f.motivo=v},'text',{maxLength:500}))) }
  c.append(fila);
  if(f.error){ const e=el('div',null,f.error); e.style.cssText='color:var(--no,#b4232a);font-size:13px;margin:4px 0 10px'; c.append(e) }
  const bar=el('div'); bar.style.cssText='display:flex;gap:10px;flex-wrap:wrap;margin-top:4px';
  bar.append(ingBoton(ingBusy?'Guardando…':(f.tipo==='anular'?'Anular':'Guardar'),ingEnviar,true),ingBoton('Cancelar',ingCerrar)); c.append(bar); return c }
const DRM={}, DRT={}, DRV={}; let drId=null;
/* Vídeos de la orden (Antonio, 29/12/2026): solo en la ficha, nunca en los informes. Se piden aparte de las fotos (si fallan, las fotos siguen) y
   cada vídeo se descarga solo al pulsarlo. */
const VIDU={};
const vidNombre=(m,ref)=>'AMJ-'+ref+'-'+String(m.id).slice(0,8)+(m.content_type==='video/quicktime'?'.mov':'.mp4');
function vidArchivo(m,ref){ return VIDU[m.id]||(VIDU[m.id]=(async()=>{ /* por el almacén, como las fotos: la función amj-service-media solo atiende a la app, no a un navegador (29/12/2026) */ const r=await fetch(SB+'/storage/v1/object/authenticated/amj-service-media/'+m.object_path.split('/').map(encodeURIComponent).join('/'),{headers:await authHdr()}); if(!r.ok) throw new Error('vídeo '+r.status);
  return new File([await r.blob()],vidNombre(m,ref),{type:m.content_type}) })().catch(e=>{ delete VIDU[m.id]; throw e })) }
function vidBloque(o,m,i){ const c=el('div','vid'), msg=el('div','dsn'), bs=el('div','vidb'), hora=new Date(m.created_at).toLocaleString('es-ES',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}), tam=m.byte_count?' · '+(m.byte_count/1e6).toFixed(1).replace('.',',')+' MB':'';
  const quien=m.uploader_id&&o.tid?(m.uploader_id===o.tid?'del técnico':'del cliente o AMJ'):''; c.append(el('div','vidt','Vídeo '+(i+1)+(quien?' '+quien:'')+' · '+hora+tam)); if(m.caption) c.append(el('div','dsn',m.caption));
  const bt=(t,f)=>{ const b=ingBoton(t,()=>{}); b.disabled=false; b.type='button'; b.onclick=async()=>{ if(b.disabled) return; b.disabled=true; msg.textContent='Cargando el vídeo…'; try{ msg.textContent=await f()||'' }catch(e){ msg.textContent=e.name==='AbortError'?'':'No se ha podido cargar el vídeo. Vuelve a pulsar.' } b.disabled=false }; bs.append(b); return b };
  const url=f=>f._u||(f._u=URL.createObjectURL(f));
  const baja=f=>{ const a=el('a'); a.href=url(f); a.download=f.name; document.body.append(a); a.click(); a.remove(); return 'Descargado: '+f.name+'. Ya puedes adjuntarlo en un correo o en WhatsApp.' };
  const ver=bt('▶ Ver',async()=>{ const f=await vidArchivo(m,o.ref); let v=c.querySelector('video'); if(!v){ v=el('video'); v.controls=true; v.playsInline=true; v.src=url(f); v.onerror=()=>{ v.remove(); ver.hidden=false; msg.textContent='Este navegador no puede reproducir el formato del vídeo. Descárgalo y ábrelo en el ordenador.' }; bs.before(v) } ver.hidden=true; v.play().catch(()=>{}) });
  bt('Descargar',async()=>baja(await vidArchivo(m,o.ref)));
  if(navigator.canShare&&navigator.canShare({files:[new File(['x'],'x.mp4',{type:'video/mp4'})]})) bt('Reenviar',async()=>{ const f=await vidArchivo(m,o.ref); try{ await navigator.share({files:[f],title:'AMJ-'+o.ref}) }catch(e){ if(e.name==='NotAllowedError') return 'Vídeo listo. Pulsa «Reenviar» otra vez.'; throw e } });
  c.append(bs,msg); return c }
function drBloque(c,titulo){ c.append(el('h4','dsh',titulo)); const b=el('div','dsb'); c.append(b); return b }
function drFila(b,k,v,cls){ const r=el('div','row'+(cls?' '+cls:'')), s=el('span'); if(v instanceof Node) s.append(v); else s.textContent=v; r.append(el('span',null,k),s); b.append(r) }
function drTabla(b,head,rows){ const t=el('table','dtb'), tr=el('tr'); head.forEach(x=>tr.append(el('th',null,x))); t.append(tr);
  rows.forEach(r=>{ const f=el('tr'); if(r.tot) f.className='tot'; (r.c||r).forEach(v=>{ const td=el('td'); if(v instanceof Node) td.append(v); else td.textContent=v; f.append(td) }); t.append(f) }); b.append(t) }
const DR_EST={approved:['Aprobado','ok'],validated:['Validado','ok'],rejected:['Rechazado','no'],withdrawn:['Retirado','no'],pending_review:['Por revisar','s-pending']};
const drEstado=s=>{ const e=DR_EST[s]||[s||'—','no']; return badge(e[0],e[1]) };
function drExtra(o,c){ c.textContent='';
  /* --- fotos */
  const F=DRM[o.id], bf=drBloque(c,'Fotos del trabajo'+(Array.isArray(F)&&F.length?' · '+F.length:''));
  if(F===undefined) bf.append(el('div','muted','Cargando fotos…'));
  else if(F===null) bf.append(el('div','muted','No se han podido cargar las fotos. Cierra la ficha y vuelve a abrirla.'));
  else if(!F.length) bf.append(el('div','muted','Esta orden no tiene fotos.'));
  else { const w=el('div','rph'); F.forEach(m=>w.append(repThumb(m))); bf.append(w,el('div','dsn','Pulsa una foto para verla en grande.')) }
  /* --- vídeos */
  const V=DRV[o.id]; if(V===null||V&&V.length){ const bv=drBloque(c,'Vídeos'+(V?' · '+V.length:'')); if(V===null) bv.append(el('div','muted','No se han podido cargar los vídeos. Cierra la ficha y vuelve a abrirla.')); else V.forEach((m,i)=>bv.append(m._n||(m._n=vidBloque(o,m,i)))) }
  /* --- materiales: lo declarado por el técnico, sus tickets y lo que entra en el informe al cliente */
  const L=DRT[o.id], x=CTX&&CTX[o.id], bm=drBloque(c,'Materiales');
  if(L===undefined) bm.append(el('div','muted','Cargando materiales…'));
  else if(L===null) bm.append(el('div','muted','No se han podido cargar los materiales. Cierra la ficha y vuelve a abrirla.'));
  else {
    const cant=q=>String(Number(q==null?1:q)).replace('.',',');
    const mt=x&&x.material; if(mt&&MATE[mt.estado]&&mt.estado!=='sin_material') drFila(bm,'Estado',matEstado(mt));
    /* lo que escribió el técnico, sin sumarle nada: el importe que vale es el del ticket */
    if(L.length) drTabla(bm,['Declarado por el técnico','Cant.','Precio que escribió'],[...L.map(m=>[m.description||'—',cant(m.quantity),m.subtotal!=null?eur(m.subtotal):'—']),
      ...(L.length>1?[{tot:true,c:['Suma','',eur(L.reduce((a,m)=>a+Number(m.subtotal||0),0))]}]:[])]);
    else bm.append(el('div','muted','El técnico no ha declarado materiales.'));
    const tk=(RH||[]).filter(r=>r.order_id===o.id&&r.status!=='withdrawn'), js=x&&Array.isArray(x.justificantes)?x.justificantes:null;
    if(tk.length) drTabla(bm,['Ticket','Fecha','Total','Aceptado','Estado'],tk.map(r=>[r.vendor_name||'Sin proveedor',r.receipt_date?fmtD(r.receipt_date):'—',r.total!=null?eur(r.total):'—',r.accepted_total!=null?eur(r.accepted_total):'—',drEstado(r.status)]));
    else if(js&&js.length) drTabla(bm,['Ticket','Total','Aceptado','Estado'],js.map((r,i)=>['Ticket '+(i+1),r.total!=null?eur(r.total):'—',r.aceptado!=null?eur(r.aceptado):'—',drEstado(r.estado)]));
    else if(L.length) bm.append(el('div','dsn',RH===null||CTX===undefined?'Comprobando tickets…':'Sin ticket presentado.'));
    const mi=x&&x.mat_informe;
    if(mt&&mt.estado==='cancelada') bm.append(el('div','dsn','Orden cancelada: su material no se cobra, no es coste y no gasta el límite del contrato.'));
    else if(mi&&mi.fuente&&mi.fuente!=='sin_materiales') drFila(bm,'En el informe al cliente',mi.fuente==='pendiente'?(mt&&mt.falta?'Sale como «falta instalar», sin sumarlo':'No entra: falta ticket aprobado o autorización de AMJ'):eur(mi.total)+(mi.fuente==='ticket'?' · ticket aprobado':' · autorizado por AMJ, sin ticket'),'tot');
  }
  /* --- pago al técnico: lo mismo que la sección «Pagos a técnicos», para esta orden */
  const bp=drBloque(c,'Pago al técnico');
  if(o.test) bp.append(el('div','muted','Orden de prueba: no genera pago.'));
  else if(o.st==='cancelled') bp.append(el('div','muted','Orden cancelada: sin pago.'));
  else if(o.st!=='completed') bp.append(el('div','muted','Se calcula cuando la orden esté terminada.'));
  else if(!P) bp.append(el('div','muted','Cargando pagos…'));
  else { const r=P.find(p=>Number(p.reference)===Number(o.ref));
    if(!r) bp.append(el('div','muted','No consta desglose en liquidaciones. Consulta los honorarios reconocidos de FINANCE en el expediente integral.'));
    else { const lt=r.labor_total==null?null:Number(r.labor_total), mt=r.materials_total==null?null:Number(r.materials_total), lp=Number(r.labor_paid||0), mp=Number(r.materials_paid||0);
      const gen=(lt||0)+(mt||0), paid=lp+mp;
      const pend=r.pending_gross!=null?Number(r.pending_gross):Math.max((lt||0)-lp,0)+Math.max((mt||0)-mp,0);
      drFila(bp,'Horas a pagar',(r.billable_minutes!=null?dur(r.billable_minutes):'—')+(r.adjusted?' · ajustadas por AMJ':''));
      if(EA&&r.billable_minutes!=null&&paid<0.005&&r.external_invoice!==true&&!r.invoiced){ const w=el('div','pdb2'); w.style.margin='4px 0 8px'; w.append(cmBt('Corregir las horas',()=>hoAbrir(o),false,'AMJ-'+o.ref)); if(r.adjusted) w.append(cmBt('Volver a las de la app',()=>hoAbrir(o,true),false,'AMJ-'+o.ref)); bp.append(w) }
      drFila(bp,'Mano de obra, IVA incluido',lt===null?'Sin tarifa':eur(lt));
      drFila(bp,'Materiales, IVA incluido',mt===null?(r.materials_needs_amj?'Por revisar':'—'):eur(mt));
      drFila(bp,'Total de la orden',eur(gen),'tot');
      drFila(bp,'Pago registrado',eur(paid)+(r.last_paid_at?' · '+fmtD(r.last_paid_at):''));
      if(r.labor_accounting?.bank_status||r.cotejo_pago||paid>0) drFila(bp,'Acreditación bancaria',payBankLabel(r));
      if(r.cotejo_pago?.nota) bp.append(el('div','dsn',r.cotejo_pago.nota));
      drFila(bp,pagoEnRevision(r)?'Estimación en revisión':'Pendiente de pagar',eur(pend),'tot');
      drFila(bp,'Estado',payEstado({...r,ext:r.external_invoice===true,gen,paid,pend}));
      if(r.external_invoice===true) bp.append(el('div','dsn','El técnico la facturó fuera de la app: no genera pendiente en la app y no se vuelve a pagar por aquí.'));
      else if(r.invoiced) bp.append(el('div','dsn','Incluida en una factura del técnico.')) } }
}
function drCarga(o,c){ drId=o.id; const pinta=()=>{ if(drId===o.id&&$('dr').classList.contains('open')) drExtra(o,c) }; pinta();
  rest('amj_service_media?select=id,object_path,content_type,created_at,caption,uploader_id,byte_count&state=eq.verified&content_type=like.video%2F*&order_id=eq.'+o.id+'&order=created_at')
   .then(v=>{ if(!Array.isArray(v)) throw new Error('respuesta incompleta'); const antes=DRV[o.id]||[]; DRV[o.id]=v.map(x=>antes.find(y=>y.id===x.id)||x) }).catch(()=>{ if(!Array.isArray(DRV[o.id])) DRV[o.id]=null }).then(pinta);
  const inl='('+o.id+')';
  Promise.all([rest('amj_service_media?select=id,order_id,object_path,content_type,created_at,caption&state=eq.verified&content_type=like.image%2F*&order_id=in.'+inl+'&order=created_at'),
    rest('amj_order_materials?select=order_id,position,description,quantity,unit_price,subtotal,iva,total&order_id=in.'+inl+'&order=position')])
   .then(([m,t])=>{ if(!Array.isArray(m)||!Array.isArray(t)) throw new Error('respuesta incompleta'); DRM[o.id]=m; DRT[o.id]=t })
   .catch(()=>{ if(!Array.isArray(DRM[o.id])) DRM[o.id]=null; if(!Array.isArray(DRT[o.id])) DRT[o.id]=null }).then(pinta);
  if(CTX===undefined){ repCtx(); if(ctxP) ctxP.then(pinta,pinta) } }

/* ---------- gráficos (SVG propio, sin librerías externas) ---------- */
const PAL=['#13385f','#1bb3d9','#16a36a','#e0a100','#d33','#7b5cd6','#0b7593','#b0581b','#556070','#c2185b'];
const NS='http://www.w3.org/2000/svg';
function sv(tag,attrs,txt){ const e=document.createElementNS(NS,tag); for(const k in attrs) e.setAttribute(k,attrs[k]); if(txt!=null) e.textContent=txt; return e }
function chartCard(title){ const c=el('div','card'); c.style.marginTop='14px'; c.append(el('h3',null,title)); const b=el('div'); b.style.padding='12px 14px'; c.append(b); return [c,b] }
function legend(items){ const l=el('div'); l.style.cssText='display:flex;gap:14px;flex-wrap:wrap;font-size:12px;margin-bottom:6px'; items.forEach(([n,c])=>{ const s=el('span'); s.innerHTML=''; const d=el('span'); d.style.cssText='display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px;background:'+c; s.append(d,n); l.append(s) }); return l }
function lineChart(title,days,series){
  const [c,b]=chartCard(title); const keys=Object.keys(days).sort();
  if(!keys.length){ b.append(el('div','empty','Sin datos en el periodo.')); return c }
  // rellenar días sin datos
  const all=[]; for(let d=new Date(keys[0]+'T12:00:00Z'); d<=new Date(keys[keys.length-1]+'T12:00:00Z'); d=new Date(d.getTime()+864e5)) all.push(d.toISOString().slice(0,10));
  const W=1000,H=240,L=34,Bm=26,T=10, max=Math.max(1,...all.map(k=>Math.max(...series.map(([s])=>(days[k]||{})[s]||0))));
  const x=i=>L+(all.length===1?0:(i*(W-L-10)/(all.length-1))), y=v=>T+(H-T-Bm)*(1-v/max);
  const svg=sv('svg',{viewBox:`0 0 ${W} ${H}`,width:'100%',style:'display:block'});
  for(let g=0;g<=4;g++){ const v=Math.round(max*g/4); svg.append(sv('line',{x1:L,x2:W-10,y1:y(v),y2:y(v),stroke:'#e3e8ef'}), sv('text',{x:L-6,y:y(v)+4,'text-anchor':'end','font-size':10,fill:'#6b7686'},v)) }
  const step=Math.max(1,Math.ceil(all.length/14)); all.forEach((k,i)=>{ if(i%step===0) svg.append(sv('text',{x:x(i),y:H-8,'text-anchor':'middle','font-size':10,fill:'#6b7686'},new Date(k+'T12:00:00Z').toLocaleDateString('es-ES',{day:'2-digit',month:'short'}))) });
  series.forEach(([s,,col])=>{ svg.append(sv('polyline',{points:all.map((k,i)=>x(i)+','+y((days[k]||{})[s]||0)).join(' '),fill:'none',stroke:col,'stroke-width':2,'stroke-linejoin':'round'})) });
  all.forEach((k,i)=>{ const r=sv('rect',{x:x(i)-(W/all.length)/2,y:T,width:W/all.length,height:H-T-Bm,fill:'transparent'}); r.append(sv('title',{},new Date(k+'T12:00:00Z').toLocaleDateString('es-ES')+' · '+series.map(([s,n])=>n+': '+((days[k]||{})[s]||0)).join(' · '))); svg.append(r) });
  b.append(legend(series.map(([,n,col])=>[n,col])),svg); return c }
function donut(title,entries){
  const [c,b]=chartCard(title); c.style.marginTop='0'; const tot=entries.reduce((a,[,v])=>a+v,0);
  if(!tot){ b.append(el('div','empty','Sin datos en el periodo.')); return c }
  const svg=sv('svg',{viewBox:'0 0 200 200',width:'180',height:'180',style:'display:block;margin:0 auto'}); let a0=-Math.PI/2;
  entries.forEach(([k,v],i)=>{ const a1=a0+2*Math.PI*v/tot, large=a1-a0>Math.PI?1:0, R=90,r=58;
    const p=(ang,rad)=>[100+rad*Math.cos(ang),100+rad*Math.sin(ang)];
    const [x0,y0]=p(a0,R),[x1,y1]=p(a1,R),[x2,y2]=p(a1,r),[x3,y3]=p(a0,r);
    const path=entries.length===1?`M100 10 A90 90 0 1 1 99.99 10 L99.99 42 A58 58 0 1 0 100 42 Z`:`M${x0} ${y0} A${R} ${R} 0 ${large} 1 ${x1} ${y1} L${x2} ${y2} A${r} ${r} 0 ${large} 0 ${x3} ${y3} Z`;
    const s=sv('path',{d:path,fill:PAL[i%PAL.length],stroke:'#fff','stroke-width':2}); s.append(sv('title',{},k+': '+v)); svg.append(s); a0=a1 });
  svg.append(sv('text',{x:100,y:100,'text-anchor':'middle','font-size':30,'font-weight':700,fill:'#1b2533'},tot),sv('text',{x:100,y:120,'text-anchor':'middle','font-size':11,fill:'#6b7686'},'órdenes'));
  const lg=el('div'); lg.style.cssText='margin-top:10px;font-size:12.5px';
  entries.forEach(([k,v],i)=>{ const r=el('div'); r.style.cssText='display:flex;justify-content:space-between;padding:3px 0'; const n=el('span'); const d=el('span'); d.style.cssText='display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;background:'+PAL[i%PAL.length]; n.append(d,k); r.append(n,el('span',null,v+' · '+Math.round(100*v/tot)+' %')); lg.append(r) });
  b.append(svg,lg); return c }
function barChart(title,byT){
  const [c,b]=chartCard(title); const rows=Object.entries(byT).sort((a,b)=>(b[1].a+b[1].r+b[1].x)-(a[1].a+a[1].r+a[1].x));
  if(!rows.length){ b.append(el('div','empty','Sin datos en el periodo.')); return c }
  const max=Math.max(...rows.map(([,g])=>g.a+g.r+g.x)); b.append(legend([['Activas','#e0a100'],['Resueltas','#16a36a'],['Canceladas','#d33']]));
  rows.forEach(([k,g])=>{ const r=el('div'); r.style.cssText='display:grid;grid-template-columns:170px 1fr 170px;gap:10px;align-items:center;padding:5px 0;font-size:13px';
    const bar=el('div'); bar.style.cssText='display:flex;height:16px;border-radius:4px;overflow:hidden;background:#f0f3f7';
    [['a','#e0a100'],['r','#16a36a'],['x','#d33']].forEach(([s,col])=>{ if(g[s]){ const p=el('div'); p.style.cssText=`width:${100*g[s]/max}%;background:${col}`; p.title=g[s]; bar.append(p) } });
    r.append(el('span',null,k),bar,el('span',null,g.r+' resueltas · '+g.a+' activas · '+g.x+' canc. · '+(g.m?dur(g.m):'0 h'))); b.append(r) });
  return c }

/* ---------- Informe de trabajos de un técnico (se arma en el momento con lo que devuelve el servidor) ---------- */
const payWrap=docs=>{ const w=el('div','repdoc rfw'); docs.forEach(d=>w.append(d)); return w };
function payInforme(tec,rt){
  const MESL=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const MESC=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  const iso=s=>new Date(s).toLocaleDateString('sv-SE',{timeZone:TZ});
  const dLargo=d=>(+d.slice(8))+' de '+MESL[+d.slice(5,7)-1]+' de '+d.slice(0,4);
  const dCorto=d=>d.slice(8)+'/'+d.slice(5,7);
  const r2=v=>Math.round(v*100)/100, bs=v=>r2(v/1.21);
  const hrs=m=>(m/60).toLocaleString('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2});
  const H=t=>el('h2','rf-h2',t);
  const tabla=(heads,filas)=>{ const tb=el('table','rf-tb'), hr=el('tr'); heads.forEach((h,i)=>{ const th=el('th',null,h); if(i) th.style.textAlign='right'; hr.append(th) });
    const th=el('thead'); th.append(hr); const bd=el('tbody');
    filas.forEach(f=>{ const cells=f.cells||f, tr=el('tr',f.tot?'tot':null); cells.forEach((c,j)=>tr.append(el('td',j?'r':null,c==null?'—':String(c)))); bd.append(tr) });
    tb.append(th,bd); return tb };
  const L=rt.slice().sort((a,b)=>(a.finished_at||'').localeCompare(b.finished_at||'')||a.reference-b.reference);
  const pen=L.filter(r=>r.pend>0.004), pag=L.filter(r=>r.pend<=0.004);
  const sum=(a,f)=>a.reduce((x,r)=>x+f(r),0);
  const mins=sum(L,r=>r.billable_minutes||0), mo=r2(sum(L,r=>r.lt||0)), mat=r2(sum(L,r=>r.mt||0));
  const penMin=sum(pen,r=>r.billable_minutes||0), penMo=r2(sum(pen,r=>Math.max((r.lt||0)-r.lp,0))), penMat=r2(sum(pen,r=>Math.max((r.mt||0)-r.mp,0)));
  const pagMo=r2(mo-penMo), pagMat=r2(mat-penMat), pagMin=mins-penMin;
  const total=r2(mo+mat), pagado=r2(pagMo+pagMat), pendiente=r2(penMo+penMat), sinAcreditar=L.filter(payBankUnverified), fin=!pen.length&&!sinAcreditar.length&&!L.some(pagoEnRevision);
  const d0=iso(L[0].finished_at), d1=iso(L[L.length-1].finished_at);
  const periodo=d0.slice(0,7)===d1.slice(0,7)?'Del '+(+d0.slice(8))+' al '+dLargo(d1):'Del '+(+d0.slice(8))+' de '+MESL[+d0.slice(5,7)-1]+' al '+dLargo(d1);
  const doc=el('div','rf');
  doc.append(documentosAMJ.cabecera('Informe de trabajos'+(fin?' · finalizado':''),tec,periodo));
  doc.append(el('div','rf-sub','Emitido el '+dLargo(iso(Date.now()))));
  const kp=el('div','rf-kp rf-kpi');
  [[eur(pagado),'sin saldo contable pendiente'],[eur(pendiente),'pendiente contable'],[eur(total),'generado en el periodo'],[String(L.length),'órdenes cerradas']]
    .forEach(([v,t])=>{ const k=el('div'); k.append(el('b',null,v),el('span',null,t)); kp.append(k) });
  doc.append(kp);
  if(L.some(pagoEnRevision)){doc.append(H('Estimaciones en revisión · incluidas en el saldo contable'));
    for(const r of L.filter(pagoEnRevision)) doc.append(el('p','rf-nt','AMJ-'+r.reference+' · '+eur(r.pend)+' · '+(r.cotejo_pago?.nota||'Revisar justificantes antes de liquidar.')))}
  doc.append(H('Horas, materiales y total'));
  doc.append(tabla(['Concepto','Horas','Base sin IVA','IVA 21 %','Total'],[
    ['Mano de obra',hrs(mins),eur(bs(mo)),eur(r2(mo-bs(mo))),eur(mo)],
    ['Materiales','—',eur(bs(mat)),eur(r2(mat-bs(mat))),eur(mat)],
    {cells:['Total generado',hrs(mins),eur(bs(total)),eur(r2(total-bs(total))),eur(total)],tot:1},
    ['Sin saldo contable pendiente',hrs(pagMin),eur(bs(pagado)),eur(r2(pagado-bs(pagado))),eur(pagado)],
    {cells:['Pendiente contable',hrs(penMin),eur(bs(pendiente)),eur(r2(pendiente-bs(pendiente))),eur(pendiente)],tot:1}]));
  doc.append(el('p','rf-nt','La mano de obra se paga por las horas registradas en cada orden a la tarifa del técnico. Los materiales, por la base del ticket más su IVA, sin recargo.'));
  if(pag.length){ const fp=pag.map(r=>r.last_paid_at).filter(Boolean).sort();
    doc.append(H('Órdenes sin saldo contable pendiente'));
    doc.append(tabla(['Orden','Fecha','Horas','Mano de obra','Materiales','Total'],
      pag.map(r=>['AMJ-'+r.reference,dCorto(iso(r.finished_at)),hrs(r.billable_minutes||0),eur(r2(r.lt||0)),(r.mt||0)>0.004?eur(r2(r.mt||0)):'—',eur(r2(r.gen))])
        .concat([{cells:['Total',pag.length+' órdenes',hrs(pagMin),eur(pagMo),eur(pagMat),eur(pagado)],tot:1}])));
    if(fp.length) doc.append(el('p','rf-nt','Fechas de transferencias registradas'+(fp[0]===fp[fp.length-1]?' el '+dLargo(iso(fp[0])):' entre el '+dLargo(iso(fp[0]))+' y el '+dLargo(iso(fp[fp.length-1])))+'.')) }
  if(sinAcreditar.length){ doc.append(H('Registros sin acreditación bancaria completa')); doc.append(tabla(['Orden','Importe registrado','Evidencia'],sinAcreditar.map(r=>['AMJ-'+r.reference,eur(Number(r.labor_accounting?.registrado_ct??pagoRegistradoCt(r))/100),payBankLabel(r)]))); doc.append(el('p','rf-nt','Un registro sin justificante bancario no implica que haya que repetir el pago.')); }
  if(pen.length){ doc.append(H('Órdenes con saldo contable pendiente'));
    doc.append(tabla(['Orden','Fecha','Horas','Mano de obra','Materiales','Total'],
      pen.map(r=>['AMJ-'+r.reference,dCorto(iso(r.finished_at)),hrs(r.billable_minutes||0),eur(r2(Math.max((r.lt||0)-r.lp,0))),(r.mt||0)-r.mp>0.004?eur(r2((r.mt||0)-r.mp)):'—',eur(r2(r.pend))])
        .concat([{cells:['Total',pen.length+' órdenes',hrs(penMin),eur(penMo),eur(penMat),eur(pendiente)],tot:1}]))) }
  doc.append(H('Tu progreso'));
  const sem={}; L.forEach(r=>{ const d=new Date(iso(r.finished_at)+'T12:00:00'); d.setDate(d.getDate()-((d.getDay()+6)%7)); const k=d.toLocaleDateString('sv-SE');
    const g=sem[k]=sem[k]||{n:0,m:0,mo:0,mat:0}; g.n++; g.m+=r.billable_minutes||0; g.mo+=r.lt||0; g.mat+=r.mt||0 });
  const claves=Object.keys(sem).sort(); let acum=0; const filasSem=[], barras=[];
  claves.forEach(k=>{ const g=sem[k]; acum+=g.mo+g.mat;
    const ini=k<d0?d0:k, f=new Date(k+'T12:00:00'); f.setDate(f.getDate()+6); let finS=f.toLocaleDateString('sv-SE'); if(finS>d1) finS=d1;
    const etq=(+ini.slice(8))+'–'+(+finS.slice(8))+' '+MESC[+finS.slice(5,7)-1];
    filasSem.push([etq,String(g.n),hrs(g.m),eur(r2(g.mo)),eur(r2(g.mat)),eur(r2(g.mo+g.mat)),eur(r2(acum))]); barras.push([etq,r2(acum)]) });
  filasSem.push({cells:['Total',String(L.length),hrs(mins),eur(mo),eur(mat),eur(total),eur(total)],tot:1});
  doc.append(tabla(['Semana','Órdenes','Horas','Mano de obra','Materiales','Generado','Acumulado'],filasSem));
  if(barras.length>1){ const mx=Math.max(...barras.map(b=>b[1])), bs2=el('div','rf-bars');
    barras.forEach(([t,v])=>{ const r=el('div'), b=el('i'), f=el('u'); f.style.width=Math.round(v/mx*100)+'%'; b.append(f); r.append(el('span',null,t),b,el('em',null,eur(v))); bs2.append(r) });
    doc.append(bs2); doc.append(el('p','rf-nt','Las barras muestran el acumulado: lo que llevas generado desde el primer trabajo del periodo.')) }
  const sv={}; L.forEach(r=>{ const k=r.service||'Sin clasificar'; const g=sv[k]=sv[k]||{n:0,v:0}; g.n++; g.v+=(r.lt||0)+(r.mt||0) });
  doc.append(H('Reparto por tipo de trabajo'));
  doc.append(tabla(['Tipo de trabajo','Órdenes','Generado'],Object.entries(sv).sort((a,b)=>b[1].v-a[1].v).map(([k,g])=>[k,String(g.n),eur(r2(g.v))])
    .concat([{cells:['Total',String(L.length),eur(total)],tot:1}])));
  const rv=(RV||[]).filter(r=>r.technician===tec);
  if(rv.length){ const media=Math.round(rv.reduce((a,r)=>a+Number(r.stars),0)/rv.length*10)/10;
    doc.append(H('Valoración de tus trabajos'));
    doc.append(el('p','rf-vl','★'.repeat(Math.round(media))+'☆'.repeat(5-Math.round(media))+'  '+media.toLocaleString('es-ES',{minimumFractionDigits:1,maximumFractionDigits:1})+' de 5 · '+rv.length+' valoraciones registradas')) }
  const nombre=String(tec).split(' ')[0];
  doc.append(el('p','rf-mg',fin
    ? nombre+', en este periodo has cerrado '+L.length+' órdenes y no figura saldo contable pendiente; consulta la acreditación bancaria cuando corresponda. Gracias por tu trabajo; contamos contigo para los próximos encargos.'
    : nombre+', en este periodo has cerrado '+L.length+' órdenes. Tu trabajo nos permite responder con la rapidez que se nos pide. Esperamos que recibas más encargos y que tus ingresos con AMJ sigan creciendo en los próximos meses.'));
  const ft=el('div','rf-ft'); ft.append(el('span',null,'A.M.J. MAINTENANCE SERVICES CORP. S.L. · ASSET MAINTENANCE JUST IN TIME'),el('span',null,'Datos del sistema de AMJ en el momento de emitir el informe'));
  doc.append(ft);
  return doc }

/* ---------- secciones (solo datos reales del servidor; nada inventado) ---------- */
const real=()=>O.filter(o=>!o.test);
const daysAgo=s=>s?(Date.now()-new Date(s))/864e5:Infinity;
const fmtD=s=>s?new Date(s).toLocaleDateString('es-ES',{timeZone:TZ,day:'2-digit',month:'2-digit'}):'—';
const clName=c=>c==='HELP'?'HELPHOUSING':(c||'');
function kpis(list){ const w=el('div','kp'); list.forEach(([v,l])=>{ const k=el('div','k'); k.append(el('b',null,v),el('span',null,l)); w.append(k) }); return w }
function card(title,head,rows,emptyTxt){ const c=el('div','card'); c.append(el('h3',null,title));
  const tb=el('table'), th=el('tr'); head.forEach(h=>th.append(el('th',null,h))); const thead=el('thead'); thead.append(th); tb.append(thead);
  const body=el('tbody'); if(!rows.length){ const tr=el('tr'),td=el('td','empty',emptyTxt||'Sin datos'); td.colSpan=head.length; tr.append(td); body.append(tr) }
  rows.forEach(r=>{ const tr=el('tr'); if(r.onclick){ tr.className='r'; tr.onclick=r.onclick } (r.cells||r).forEach(v=>{ const td=el('td'); if(v instanceof Node) td.append(v); else td.textContent=v==null?'—':v; tr.append(td) }); body.append(tr) });
  tb.append(body); c.append(tb); return c }
const badge=(txt,cls)=>el('span','b '+cls,txt);
const statusBadge=o=>{ const s=STATUS[o.st]||[o.st,'s-active']; return badge(s[0],s[1]) };
const src=t=>el('div','src',t);
const eur=v=>Number(v).toLocaleString('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
const RANGE='Todas las órdenes reales del servidor, sin órdenes de prueba.';

/* Revisión de tickets y excepciones de material (igual que el Panel principal, 06/12/2026) */
const pendingReceiptApprovals=new Set();
let receiptApprovalStatus='';
/* Motivos de revisión en palabras (AMJ-ARQ-027). Un código nuevo sale tal cual: nunca se oculta. */
const TICKET_MOTIVO={AI_UNAVAILABLE:'La IA no pudo leerlo',UNREADABLE:'No se lee bien',DATE_MISMATCH:'La fecha no es la de la orden',TECHNICIAN_TAX_ID_MISSING:'Falta el NIF del técnico',NOT_IN_TECHNICIAN_NAME:'No está a nombre del técnico',DUPLICATE:'⚠ Ticket repetido: ya se presentó antes',NO_QUOTE:'Sin material declarado',EXCEEDS_QUOTE:'Supera lo declarado'};
const ticketMotivos=i=>[...(i||[])].sort((a,b)=>(b==='DUPLICATE')-(a==='DUPLICATE')).map(c=>TICKET_MOTIVO[c]||c).join(' · ')||'—';
function receiptApprovalButton(receipt){
  const button=el('button','out','Aprobar');
  button.type='button';
  const amount=Number(receipt.total);
  button.disabled=pendingReceiptApprovals.has(receipt.id);
  if(!receipt.id||!Number.isFinite(amount)||amount<=0) return 'Corrige el total en la app';
  button.onclick=async()=>{
    if(!session||pendingReceiptApprovals.has(receipt.id)) return;
    if(!window.confirm(((receipt.issues||[]).includes('DUPLICATE')?'ATENCIÓN: este ticket ya se presentó antes. Si lo apruebas, puede pagarse dos veces.\n\n':'')+'¿Aprobar '+eur(amount)+' del ticket de la orden AMJ-'+receipt.reference+'?')) return;
    pendingReceiptApprovals.add(receipt.id);
    button.disabled=true;
    receiptApprovalStatus='';
    try{
      await rpcW('amj_admin_review_receipt',{p_id:receipt.id,p_approve:true,p_amount:amount,p_note:null});
      receiptApprovalStatus='Ticket aprobado para AMJ-'+receipt.reference+'.';
      M={...M,receipts:(M?.receipts||[]).filter(row=>row.id!==receipt.id)};
      if(RH) RH=RH.map(row=>row.id===receipt.id?{...row,status:'approved',accepted_total:amount}:row);
    }catch(error){
      receiptApprovalStatus='No se pudo confirmar la aprobación de AMJ-'+receipt.reference+'. '+error.message;
    }finally{
      pendingReceiptApprovals.delete(receipt.id);
      if(sec==='materiales') renderSec();
      await load();
    }
  };
  return button;
}

function orderMaterialsAction(order){
  const state=order.materials_state||{};
  if(!['NO_QUOTE','EXCEEDS_QUOTE'].includes(state.reason)) return 'Requiere revisión';
  if(state.frozen_by_invoice) return 'Orden facturada';
  // El total aceptado del ticket conserva el redondeo del comercio.
  const amount=Number(state.rule==='validado'?state.ticket_total:(state.ticket_total??state.receipts_total));
  if(!Number.isSafeInteger(Math.round(amount*100))||Math.abs(amount*100-Math.round(amount*100))>1e-6)return 'Importe pendiente de revisión';
  if(!order.id||!Number.isFinite(amount)||amount<=0) return 'Importe pendiente de revisión';
  const key='order:'+order.id, label='AMJ-'+order.reference;
  const button=el('button','out','Autorizar '+eur(amount));
  button.type='button';
  button.disabled=pendingReceiptApprovals.has(key);
  button.onclick=async()=>{
    if(!session||pendingReceiptApprovals.has(key)) return;
    const box=el('div'), reason=el('textarea'), error=el('p');
    reason.placeholder='Motivo de la autorización';reason.maxLength=500;
    reason.setAttribute('aria-label','Motivo de la autorización');
    const save=el('button','out','Confirmar '+eur(amount)), cancel=el('button','out','Cancelar');
    save.type=cancel.type='button';
    box.append(el('strong',null,label+' · Materiales · '+eur(amount)),reason,save,cancel,error);
    button.replaceWith(box);reason.focus();
    cancel.onclick=()=>box.replaceWith(button);
    save.onclick=async()=>{
    if(!session||pendingReceiptApprovals.has(key))return;
    const note=reason.value;
    if(note.trim().length<10){
      error.textContent='Escribe un motivo de al menos 10 caracteres.';reason.focus();
      return;
    }
    pendingReceiptApprovals.add(key);
    save.disabled=cancel.disabled=true;
    try{
      const result=await rpcW('amj_admin_material_exception',{p_order:order.id,p_amount:amount,p_reason:note.trim()});
      receiptApprovalStatus=result?.state?.needs_amj===false
        ?'Materiales autorizados para '+label+'.'
        :'La decisión se registró, pero la orden '+label+' sigue pendiente de revisión.';
      if(result?.state?.needs_amj===false){
        M={...M,orders:(M?.orders||[]).filter(row=>row.id!==order.id)};
        P=null;
        CTX=undefined;
      }
    }catch(error){
      receiptApprovalStatus='No se pudo confirmar la autorización de '+label+'. '+error.message;
    }finally{
      pendingReceiptApprovals.delete(key);
      if(sec==='materiales') renderSec();
      await load();
    }
    };
  };
  return button;
}


/* ---------- Alertas con acciones (08/12/2026) · en todo el Panel desde AMJ-ARQ-013 (25/12/2026) ----------
   El servidor dice de quién es cada aviso (clase) y qué va primero (prioridad); aquí se enseña y se resuelve. Lo técnico va aparte y no cuenta.
   Las que dependen de un dato desaparecen al cambiarlo; las informativas, al marcarlas. Escrituras: amj_admin_alerta_decidir y las ventanas de cada área. */
let EA;   /* estado de AMJ: undefined = sin leer, null = el servidor aún no lo tiene */
const INF_SRV=true;   /* 13/12/2026: informes con el PDF y el texto del servidor, en el Panel principal y en beta/ */
let DEC=null, alMsg='';
/* claves marcadas como vistas en esta sesión: el vigilante tarda unos minutos en cerrarlas; mientras, no se vuelven a mostrar */
const ALHIDE=new Set();
const alGo=s=>{ const n=document.querySelector('.nav[data-sec="'+s+'"]'); if(n) n.click() };
function alTel(o){ const t=(T||[]).find(x=>x.id===o.tid); return t&&t.phone?String(t.phone).replace(/[^\d+]/g,''):'' }
const AL_G={dinero:'Dinero',clientes:'Clientes',ordenes:'Órdenes',tecnico:'Claude'};
function alItems(){
  const out=[], byRef=Object.fromEntries(real().map(o=>[String(o.ref),o])), dec=DEC||new Set();
  const ordenDe=k=>{ const m=/AMJ-(\d+)/.exec(k); return m?byRef[m[1]]:null };
  (Array.isArray(VIG)?VIG:[]).filter(a=>!ALHIDE.has(a.clave)&&!bnResuelta(a.clave||'')&&!frResuelta(a.clave||'')).forEach(a=>{
    const k=a.clave||'', o=ordenDe(k), base={key:k,desde:a.desde,texto:a.detalle||k,o};
    if(a.clase==='tecnico') out.push({...base,g:'Claude',n:'t',tipo:'',titulo:'',acc:[]});
    else if(/^horas:/.test(k)) out.push({...base,g:'Dinero',n:'u',tipo:'Horas por revisar',titulo:'AMJ-'+k.slice(10)+(o?' · '+(o.tc||'')+' · '+clName(o.cl):''),acc:o&&o.st==='completed'?[...(/no se pueden cambiar/.test(base.texto||'')?[]:['horas']),'horas_ok','abrir']:o?['llamar','whatsapp','abrir']:['pagos']});
    /* uso irregular de la app (láminas 65 y 66): un aviso por orden con todos sus motivos. Solo lo ve AMJ */
    else if(/^uso:/.test(k)) out.push({...base,g:'Órdenes',n:'u',uso:o&&o.st==='completed'?'fin':'ya',tipo:'Uso irregular de la app',titulo:'AMJ-'+k.slice(8)+(o?' · '+(o.tc||'')+' · '+clName(o.cl)+(o.piso?' · '+o.piso:''):''),acc:!o?['claude']:o.st==='completed'?[...(/no se pueden cambiar/.test(base.texto)?[]:['horas']),'uso_ok','llamar',...(/inició (a [\d,]+ k?m de|en un piso sin punto)/.test(base.texto)?['ubi_punto']:[]),'abrir']:['llamar',/El tiempo está parado/.test(base.texto)?'uso_seguir':'uso_parar','abrir']});
    else if(/^ubicacion:/.test(k)) out.push({...base,g:'Órdenes',n:'u',tipo:'Ubicación por revisar',titulo:'AMJ-'+k.slice(14)+(o?' · '+(o.tc||'')+' · '+clName(o.cl):''),acc:o&&o.st==='completed'?['horas',...(/inició (a [\d,]+ k?m de|en un piso sin punto)/.test(base.texto)?['ubi_punto']:[]),'ubi_ok','abrir']:o?['llamar','whatsapp','abrir']:['claude']});
    else if(/^pago_tecnico_/.test(k)) out.push({...base,g:'Dinero',n:'d',tipo:'Pago a técnico',titulo:(a.detalle||'').split(':')[0],acc:['pagos']});
    else if(o&&o.oc&&o.oc.corregible&&/^(aviso_op_sin_cliente|informe_orden):/.test(k)) out.push({...base,g:'Órdenes',n:'d',tipo:'Orden sin cliente',titulo:'AMJ-'+o.ref+' · '+o.work,acc:['dueno','abrir']});
    else if(o&&/^aviso_op_pendiente_visita:/.test(k)) out.push({...base,g:'Órdenes',n:'d',tipo:'Trabajo pendiente',titulo:'AMJ-'+o.ref+' · '+clName(o.cl)+(o.piso?' · '+o.piso:''),acc:['pendiente','abrir']});
    else if(o&&/^informe_cambiado:/.test(k)){ const c=ieCam(o), otro=c&&c.cambios.includes('otro_cliente'), ya=o.st==='completed'&&!otro; out.push({...base,g:'Órdenes',n:'d',tipo:'El cliente leyó otra cosa',titulo:'AMJ-'+o.ref+' · '+clName(o.cl)+(o.piso?' · '+o.piso:''),acc:c&&!c.como?[...(otro?[]:['corregir']),...(ya?['corregir_ya']:[]),'no_corregir','abrir']:[...(ya?['corregir_ya']:[]),'abrir']}) }
    else if(/^comercial_/.test(k)){ const c=cmDe(k); out.push({...base,o:null,c,g:'Comercial',n:/_paso/.test(k)?'d':'u',tipo:/_paso/.test(k)?'Toca un siguiente paso':/_correo/.test(k)?'Contacto de la web sin correo':'Contacto sin respuesta',titulo:c?cmNom(c):'Contactos de la web',acc:c?['contacto','contacto_abrir']:['contactos']}) }
    else if(k==='factura_sin_control') out.push({...base,o:null,g:'Dinero',n:'d',tipo:'Facturas sin controlar',titulo:'Facturas recibidas',acc:['banco','claude']});
    else if(/^factura_(control$|correo_fallido:)/.test(k)) out.push({...base,o:null,g:'Dinero',n:'d',tipo:k==='factura_control'?'Facturas por decidir':'Correo que no ha salido',titulo:'Facturas recibidas',acc:FR?['recibidas']:['claude']});
    else if(/^correo_espera:/.test(k)){ const c2=CE&&CE.correos.find(c=>c.hilo===k.slice(14)); out.push({...base,o:null,g:'Clientes',n:'u',tipo:'Correo sin contestar',titulo:c2?ceQuien(c2.de)+' · '+(c2.asunto||'sin asunto'):'Correo de un cliente',acc:CE?['correos']:['claude']}) }
    else if(/^banco_|^factura_(revisar|lector|error)$/.test(k)) out.push({...base,o:null,g:'Dinero',n:'d',...(([t,ti,x])=>({tipo:t,titulo:ti,acc:x}))(/^banco_decidir/.test(k)?['Movimientos por decidir','Banco ····'+k.slice(14),['banco']]:/^banco_extracto/.test(k)?['Falta el extracto','Banco ····'+k.slice(15),['banco_subir']]:/^banco_rechazado/.test(k)?['Extracto que no ha entrado','Extracto de Santander',['banco_subir','banco_visto','claude']]:/^banco_cobro/.test(k)?['Cobro que no está en el banco','Cobro anotado sin su ingreso',['finance','banco','claude']]:/^banco_stripe/.test(k)?['Transferencia de Stripe sin llegar','Stripe · ····4403',['banco_subir','claude']]:k==='factura_revisar'?['Facturas por revisar','Facturas recibidas',['banco_fac']]:['Lector de facturas','Facturas del correo',['claude']])});
    else if(/^informe_sin_copia:/.test(k)) out.push({...base,g:'Órdenes',n:'d',tipo:'Informe enviado sin su copia',titulo:(a.detalle||'').split(':')[0]+' · informe enviado',acc:['informes','visto']});
    else if(o&&/^aprobacion_cobro:/.test(k)) out.push({...base,g:'Dinero',n:'d',tipo:'Trabajo aprobado sin su cobro',titulo:'AMJ-'+o.ref+' · '+clName(o.cl)+(o.piso?' · '+o.piso:''),acc:['finance','abrir']});
    else if(/^aprobacion(_espera)?:/.test(k)) out.push({...base,g:'Dinero',n:'d',tipo:/_espera/.test(k)?'El cliente no contesta':'Falta la aprobación del cliente',titulo:o?'AMJ-'+o.ref+' · '+clName(o.cl)+(o.piso?' · '+o.piso:''):(a.detalle||'').split(':')[0]+' · extra sin orden',acc:o?['aprobar','abrir']:['aprobar','finance']});
    else if(/^aviso_cliente/.test(k)) out.push({...base,g:'Órdenes',n:'u',tipo:/apagado|codigo/.test(k)?'Avisos de clientes':'Aviso de un cliente por decidir',titulo:o?'AMJ-'+o.ref:/apagado/.test(k)?'Avisos apagados':/codigo/.test(k)?'El código no llega por correo':'Aviso '+(k.split(':')[1]||''),acc:['avisos']});
    else if(/^aviso_sin_(aceptar|iniciar)/.test(k)&&o) out.push({...base,g:'Órdenes',n:'u',tipo:'Orden sin aceptar',titulo:'AMJ-'+o.ref+' · '+(o.tc||'sin técnico'),acc:['llamar','whatsapp','reasignar','abrir']});
    /* a alguien le falla la app (29/12/2026): si es técnico, se le llama desde aquí. Se cierra solo cuando le funciona. De momento solo en beta/. */
    else if(k.startsWith('movil_aviso:')){ const t=(T||[]).find(x=>String(x.id).startsWith(k.split(':')[2])); out.push({...base,o:o||(t&&{tid:t.id}),g:'Órdenes',n:'d',tipo:'No le funciona la app',titulo:(a.detalle||'').split(':')[0],acc:t?['llamar','whatsapp','claude']:['claude']}); }
    else if(k.startsWith('hilo_material_sin_decidir')) out.push({...base,g:'Dinero',n:'d',tipo:'Material sin decidir',titulo:k.replace('hilo_material_sin_decidir:',''),acc:['materiales','abrir']});
    else if(k.startsWith('hilo_asumido:')) out.push({...base,g:'Dinero',n:'i',tipo:'Informativo',titulo:(a.detalle||'').split(':')[0],acc:['visto']});
    else if(k.startsWith('contrato_ficha:')) out.push({...base,g:'Dinero',n:'d',tipo:'Datos de cliente que no coinciden',titulo:k.replace('contrato_ficha:',''),cli:k.replace('contrato_ficha:',''),acc:['cliente','claude']});
    else if(k.startsWith('contrato_vence')) out.push({...base,g:'Dinero',n:'d',tipo:'Contrato que vence',titulo:k.replace('contrato_vence:',''),cli:k.replace('contrato_vence:',''),acc:['cliente','finance','claude']});
    else if(k.startsWith('factura_')) out.push({...base,g:'Dinero',n:'d',tipo:'Factura de técnico',titulo:(a.detalle||'').slice(0,60),acc:['pagos','claude']});
    else if(/^hilo_|^informe_/.test(k)) out.push({...base,g:'Dinero',n:'d',tipo:'Cierres e informes',titulo:(a.detalle||'').split(':')[0],acc:[k.startsWith('informe_')?'informes':'finance','abrir','claude']});
    else if(o) out.push({...base,g:'Órdenes',n:'d',tipo:'Aviso de orden',titulo:'AMJ-'+o.ref,acc:['abrir','reasignar','claude']});
    else out.push({...base,g:'Órdenes',n:'d',tipo:'Aviso',titulo:(a.detalle||k).split(':')[0].slice(0,80),acc:['claude']});   /* sin clasificar, a la vista */
    const u=out[out.length-1]; if(a.clase) u.g=AL_G[a.clase]||'Órdenes'; else if(/Comercial/.test(u.g)) u.g='Clientes'; if(a.clase&&a.clase!=='tecnico') u.n=a.prioridad===1?'u':u.n==='u'?'d':u.n;
  });
  real().filter(o=>o.st!=='cancelled').forEach(o=>o.tags.forEach(([t,l])=>{
    if(t==='wait'&&!out.some(x=>x.o===o&&/^aviso_(sin_|op_sin_tecnico)/.test(x.key))) out.push({key:'panel:wait:'+o.id,g:'Órdenes',n:'u',tipo:'Sin técnico',titulo:'AMJ-'+o.ref+' · '+clName(o.cl),texto:l+' · '+o.work,o,acc:['reasignar','abrir']});
    /* varias en un piso: solo mientras sirve para juntar la visita, con dos o más sin terminar */
    if(t==='piso'&&!['completed','cancelled'].includes(o.st)&&!dec.has('panel:piso:'+o.id)&&real().some(p=>p!==o&&p.piso===o.piso&&p.day===o.day&&p.ref<o.ref&&!['completed','cancelled'].includes(p.st))) out.push({key:'panel:piso:'+o.id,g:'Órdenes',n:'d',tipo:'Varias órdenes en un piso',titulo:'AMJ-'+o.ref+' · '+clName(o.cl)+' · '+o.piso,texto:l+' · '+o.work,o,acc:['abrir','revisado']});
  }));
  znFalta().forEach(t=>out.push({key:'panel:zona:'+t.id,g:'Órdenes',n:'d',tipo:'Técnico sin localidad',titulo:t.name,texto:'No consta en qué ciudad trabaja. Elígela en Técnicos para que salga junto a su nombre.',acc:['zona']}));
  return out;
}
const alMias=()=>alItems().filter(x=>x.g!=='Claude');
const AL_ACC={
  horas:['Corregir las horas','',true],
  horas_ok:['Son correctas','',false],
  uso_ok:['Es correcto','Queda anotado; no vuelve a salir',false],
  uso_parar:['Parar el tiempo','Deja de contar; al técnico le sale en la app',false],
  uso_seguir:['Que siga contando','Vuelve a contar; al técnico le sale en la app',false],
  ubi_ok:['Es correcto','Queda anotado; no vuelve a salir',false],
  ubi_punto:['Sí estaba: corregir el punto','El sitio donde inició pasa a ser el punto de este piso',false],
  contacto:['Anotar qué toca','Estado, siguiente paso y día; ves qué cambia antes de guardar',true],
  banco:['Abrir Banco','Los propuestos se confirman; los demás te los pregunta',true],
  banco_subir:['Subir el extracto','En Banco, arriba. También vale enviarlo por correo',true],
  banco_visto:['Dar por visto','El extracto no entra y deja de avisar',false],
  recibidas:['Ver las facturas','Decides las rojas; cada una dice qué le pasa',true],
  correos:['Ver el correo','Contestar, o decir que ya está hablado',true],
  banco_fac:['Revisar las facturas','En Banco: ver el PDF, elegir cuál vale o completar',true],
  contactos:['Ver los contactos','Están en Comercial, en «Hay que hacer algo»',true],
  contacto_abrir:['Abrir el contacto','Qué pidió, cómo localizarlo y qué ha pasado',false],
  corregir:['Corregir en el próximo informe','Lleva la frase «Corrige lo informado el…»; ves qué cambia antes de guardar',true],
  corregir_ya:['Enviar la corrección ahora','Abre el informe de esta orden; lo revisas y lo envías tú',false],
  no_corregir:['No hace falta corregirlo','Escribes por qué y deja de avisar',false],
  aprobar:['Anotar la respuesta del cliente','Quién lo aprobó y cuándo; ves qué cambia antes de guardar',true],
  pendiente:['Resolver el pendiente','Dices cómo se resolvió; ves qué cambia antes de guardar',true],
  dueno:['Elegir de quién es','Cliente, particular o interna; ves qué cambia antes de guardar',true],
  llamar:['📞 Llamar al técnico','En el iPhone llama directo; en el Mac, a través del iPhone',true],
  whatsapp:['💬 WhatsApp al técnico','Abre el chat con el técnico',false],
  reasignar:['🔁 Asignar o cambiar técnico','Elige técnico; le llega el aviso en la app',true],
  zona:['Elegir su localidad','En Técnicos, en la columna «Localidad»',true],
  abrir:['Abrir la orden','Ficha con fotos, materiales y pago',false],
  materiales:['Decidir en Materiales y tickets','Autorizar o rechazar el importe',true],
  visto:['👁 Marcar como visto','Queda anotado quién y cuándo',true],
  revisado:['✓ Revisado, es correcto','Queda anotado; no vuelve a salir',true],
  cliente:['Abrir la ficha del cliente','Contrato, cuota, cupo y pisos',true],
  avisos:['Abrir Avisos de clientes','Ahí lo decides con un toque',true],
  finance:['Abrir FINANCE por cliente','Cuotas, extras y cierres',false],
  pagos:['Abrir Pagos a técnicos','',false],
  informes:['Abrir Informes','',false],
  claude:['📋 Copiar mensaje para Claude','Para pedírmelo en el chat',false]
};
async function alDo(it,a){
  const o=it.o;
  if(a==='llamar'){ const t=alTel(o); if(t) location.href='tel:'+t; else alMsg='Este técnico no tiene teléfono en su ficha.'; }
  if(a==='whatsapp'){ const t=alTel(o).replace(/^\+/,''); if(t) window.open('https://wa.me/'+(t.length===9?'34'+t:t),'_blank','noopener'); else alMsg='Este técnico no tiene teléfono en su ficha.'; }
  if(a==='reasignar'&&o){ if(window.AMJGestion) window.AMJGestion.asignar({id:o.id,reference:o.ref,revision:null},()=>{ const m=document.getElementById('gx'); if(m) m.hidden=true; load() }); else alMsg='La gestión de órdenes aún no ha cargado. Recarga la página.'; }
  if(a==='abrir'&&o) openDr(o);
  if(a==='horas'&&o){ hoAbrir(o); return }
  if(a==='dueno'&&o){ ocAbrir(o); return }
  if(a==='pendiente'&&o){ const x=pdDe(o.ref); if(x&&x.abierto){ x.candidatas?openDr(o):pdAbrir(x); return } alMsg='Este pendiente ya está resuelto. La alerta se quita sola en unos minutos.' }
  if(a==='banco_visto'){ const x=BN&&BN.extractos.find(z=>z.id===it.key.slice(16)); if(x&&x.estado==='rechazado'){ bnQuitar(x); return } alMsg='Ya está visto. La alerta se quita sola en unos minutos.' }
  if(a==='recibidas'||a==='correos'){ frMsg=''; alGo(a); return }
  if(a==='avisos'){ alGo('avisos'); return }
  if(/^banco/.test(a)){ alGo('banco'); return }
  if(/^contacto/.test(a)){ if(!it.c){ alGo('comercial'); return } if(a==='contacto') cmPaso(it.c); else cmFicha(it.c); return }
  if(/corregir/.test(a)&&o){ const c=ieCam(o); if(c&&!c.como){ ieDecide(c,a==='no_corregir'?'no_hace_falta':'proximo',a==='corregir_ya'); return } if(c&&a==='corregir_ya'){ repUna(o.ref); return } alMsg='Ya está decidido. La alerta se quita sola en unos minutos.' }
  if(a==='aprobar'){ const z=apClave(it.key); if(z&&z.c){ apAbrir(z.c); return } alMsg='Esta respuesta ya está anotada. La alerta se quita sola en unos minutos.' }
  if(a==='materiales') alGo('materiales');
  if(a==='zona'){ alGo('tecnicos'); return }
  if(a==='cliente'){ pestanasClientes.elegir?.('clientes',it.cli); alGo('clientes') }
  if(a==='finance') alGo('ingresos');
  if(a==='pagos') alGo('pagos');
  if(a==='informes') alGo('informes');
  if(a==='claude'){ const t='Revisa la alerta del Panel «'+it.key+'»: '+it.texto; try{ await navigator.clipboard.writeText(t); alMsg='Mensaje copiado. Pégamelo en el chat.' }catch(e){ alMsg=t } }
  /* cambia el punto con el que se mide a todos en ese piso: se pregunta antes */
  if(a==='ubi_punto'&&o){ if(!confirm('¿Seguro que el técnico estaba en el piso? Desde ahora, '+(o.piso||'este piso')+' se medirá desde donde inició AMJ-'+o.ref+'.')) return;
    try{ await rpcW('amj_admin_ubicacion',{p_accion:'punto_desde_orden',p_valor:{orden:o.ref}}); if(!it.uso) ALHIDE.add(it.key); alMsg='✔ Punto corregido. '+(it.uso?'El aviso se pone al día solo en unos minutos; si tenía más motivos, sigue con ellos.':(it.titulo||'La alerta')+' ya no sale en la lista.') }
    catch(e){ alMsg=/POSICION_IMPRECISA/.test(e.message)?'El GPS de ese inicio no era preciso. Usa otra orden de este piso.':'No se ha podido guardar: '+e.message } }
  /* para o reanuda el reloj de una orden abierta: el técnico lo ve en su app, así que se pregunta antes */
  if((a==='uso_parar'||a==='uso_seguir')&&o){ const para=a==='uso_parar';
    if(!confirm(para?'¿Parar el tiempo de AMJ-'+o.ref+'? Deja de contar desde ahora y al técnico le sale en la app que AMJ ha parado el trabajo. La orden no se cierra. Se deshace con «Que siga contando».':'¿Que el tiempo de AMJ-'+o.ref+' siga contando? Al técnico le sale en la app que puede continuar.')) return;
    try{ await (para?rpcW('amj_pagos_parar_trabajo',{p_order:o.id,p_motivo:'techo'}):rpcW('amj_order_resume',{p_order:o.id}));
      const v=(VIG||[]).find(x=>x.clave===it.key); if(v) v.detalle=String(v.detalle).replace(/ (La orden sigue abierta|El tiempo está parado)[^]*$/,para?' El tiempo está parado.':' La orden sigue abierta: llámale.');
      alMsg=para?'✔ Tiempo parado en AMJ-'+o.ref+'. Sigue sin cerrar: el aviso se queda hasta que se cierre.':'✔ El tiempo de AMJ-'+o.ref+' vuelve a contar.' }
    catch(e){ alMsg=/INVALID_TRANSITION/.test(e.message)?'Esta orden ya no está abierta. Recarga la página.':/NOT_STOPPED/.test(e.message)?'El tiempo ya estaba contando.':'No se ha podido guardar: '+e.message } }
  if(a==='visto'||a==='revisado'||a==='horas_ok'||a==='ubi_ok'||a==='uso_ok'){
    try{ await rpcW('amj_admin_alerta_decidir',{p_clave:it.key,p_accion:a==='visto'?a:'revisado',p_nota:null});
      if(a!=='revisado'){ ALHIDE.add(it.key); if(Array.isArray(VIG)) VIG=VIG.filter(x=>x.clave!==it.key) }
      if(a==='revisado'){ DEC=DEC||new Set(); DEC.add(it.key) }
      alMsg='✔ Hecho. '+(it.titulo||'La alerta')+' ya no sale en la lista.';
    }catch(e){ alMsg='No se ha podido guardar: '+e.message }
  }
  renderSec();
}
/* Corregir las horas que se pagan. El servidor enseña el importe antes de guardar; se puede volver a las de la app. */
const hoPago=o=>(P||[]).find(p=>Number(p.reference)===Number(o.ref));
function hoAbrir(o,volver){ const r=hoPago(o); let h;
  return fcVentana({titulo:(volver?'Volver a las horas de la app · ':'Corregir las horas · ')+'AMJ-'+o.ref,cliente:[o.tc,clName(o.cl),o.piso,o.work].filter(Boolean).join(' · '),actual:r&&r.billable_minutes!=null?dur(r.billable_minutes)+' a pagar':null,
    campos:d=>{ if(volver) return; const l=el('label','fcdl','Horas de trabajo'); h=el('input'); h.type='text'; h.inputMode='decimal'; h.placeholder='Por ejemplo: 2 o 1,5'; l.append(h,el('span','fcn','De cuarto en cuarto de hora: 0,25 · 0,5 · 0,75')); d.append(l) },
    valor:()=>{ if(volver) return {h:null}; const n=Number(h.value.trim().replace(',','.')); return n>0&&n<=200&&n*4===Math.trunc(n*4)?{h:n}:null }, pista:'Escribe las horas para ver cómo queda el pago.',
    noToca:'No se toca: la hora de inicio y fin de la app, el informe al cliente, los materiales ni las facturas.',rotuloTexto:'Motivo, solo para AMJ',ayudaTexto:volver?'Por qué vuelves a las de la app':'Por ejemplo: la app siguió contando entre dos visitas',minTexto:5,boton:volver?'Volver a esas horas':'Guardar las horas',
    alGuardar:()=>{ ['horas:AMJ-','uso:AMJ-'].forEach(k=>volver?ALHIDE.delete(k+o.ref):ALHIDE.add(k+o.ref)); if($('dr').classList.contains('open')){ const x=O.find(z=>z.id===o.id); if(x) openDr(x) } if(sec==='alertas'){ alMsg='✔ Guardado. AMJ-'+o.ref+' ya no sale en la lista.'; renderSec() } },
    pedir:(v,g,rv,t)=>rpcW('amj_admin_horas_corregir',{p_orden:o.id,p_horas:v.h,p_motivo:t,p_guardar:g,p_revision:rv})}) }
/* el aviso del servidor empieza por la orden o el nombre que ya está en el título */
const alTexto=x=>{ const m=/^([^:]{1,90}): (.+)$/s.exec(x.texto||''), a=m&&m[1].split(' · ')[0]; return m&&x.titulo.includes(a)?m[2][0].toUpperCase()+m[2].slice(1):x.texto };
/* quién repite este mes y en qué órdenes: cada orden, con un toque, abre su ficha */
const US_M={corta:'de menos de 10 minutos',horas:'de más de 2 horas',vez:'con otra abierta a la vez',ubicacion:'fuera de ubicación o sin darla',fotos:'con menos de 2 fotos',ticket:'sin ticket ni factura'};
function usMes(){ const L=((US&&US.por_tecnico)||[]).filter(x=>x.con_algo); if(!L.length) return null;
  const w=el('section','card fcc pdl alb'), hoy=new Date().toLocaleDateString('es-ES',{timeZone:TZ,day:'numeric',month:'long'}).split(' de '); w.append(el('h3',null,'Por técnico, este mes'),el('p','fcm','Del 1 al '+hoy[0]+' de '+hoy[1]+'. Un aviso suelto puede tener explicación; la repetición, no. Toca una orden para abrirla.'));
  L.forEach(x=>{ const f=el('div','pdf'), t=el('div','pdt'), h=el('div'), n=el('div','usn'); h.append(el('b',null,x.nombre+' · '+x.con_algo+' de '+x.ordenes+(x.ordenes===1?' orden':' órdenes')));
    t.append(h,el('div',null,Object.entries(US_M).filter(([k])=>x.motivos[k]).sort((a,b)=>x.motivos[b[0]]-x.motivos[a[0]]).map(([k,v])=>x.motivos[k]+' '+v).join(' · ')));
    x.casos.forEach(c=>{ const o=O.find(z=>Number(z.ref)===Number(c.orden)), b=el('button','pdk','AMJ-'+c.orden), l=el('div','usl'); b.type='button'; if(o) b.onclick=()=>openDr(o); else b.disabled=true; l.append(b,el('span',null,c.motivos)); n.append(l) }); t.append(n); f.append(t); w.append(f) });
  return w }
const AL_TEC={migracion_sin_registrar:'cambios del servidor sin anotar en el registro',codigo_cambiado:'comprobaciones de código por poner al día',fallo_repetido:'llamadas del servidor que fallan varias veces',cron_parado:'tareas paradas',cron_fallo:'tareas que fallan',pagina_caida:'páginas que no responden',contrato_piso_airtable:'pisos por llegar a Airtable'};
function alertasAcc(){
  const T=alItems(), L=T.filter(x=>x.g!=='Claude'), C=T.filter(x=>x.g==='Claude'), out=[], bl=(t,sub,...l)=>{ const w=el('section','card fcc pdl alb'); w.append(el('h3',null,t)); if(sub) w.append(el('p','fcm',sub)); w.append(...l); return w };
  const fila=x=>{ const f=el('div','pdf'), t=el('div','pdt'), h=el('div'); h.append(el('b',null,x.titulo)); t.append(h,el('div',null,alTexto(x))); const pie=[x.tipo,x.desde&&'desde el '+fmtD(x.desde)].filter(Boolean).join(' · '); if(pie) t.append(el('span','fcn'+(x.n==='u'?' pda':''),pie));
    const w=el('div','pdb2'); w.append(...x.acc.filter(a=>!/^(llamar|whatsapp)$/.test(a)||alTel(x.o||{})).slice(0,4).map((a,i)=>cmBt(AL_ACC[a][0],()=>alDo(x,a),i===0,x.titulo))); f.append(t,w); return f };
  const k=kpis([[L.length,L.length===1?'asunto para ti':'asuntos para ti'],[L.filter(x=>x.n==='u').length,'urgentes'],[C.length,'los lleva Claude']]); k.style.marginTop='14px'; out.push(k);
  if(alMsg){ const m=el('div','repmsg',alMsg); m.setAttribute('role','status'); out.push(m) }
  if(!Array.isArray(VIG)) out.push(el('div','repmsg','No se ha podido leer la vigilancia del servidor. Recarga la página: puede faltar algún aviso.'));
  const ya=L.filter(x=>x.uso==='ya'), fin=L.filter(x=>x.uso==='fin'); if(ya.length) out.push(bl('Está pasando ahora · '+ya.length,'La orden sigue abierta: puedes llamar. El técnico no recibe este aviso',...ya.map(fila)));
  const pri=L.filter(x=>x.n==='u'&&!x.uso); if(pri.length) out.push(bl('Primero · '+pri.length,'No pueden esperar',...pri.map(fila)));
  if(fin.length) out.push(bl('Para revisar antes de pagar · '+fin.length,'Un aviso por orden, con todo lo que tenga. Solo lo ves tú',...fin.map(fila)));
  ['Dinero','Clientes','Órdenes'].forEach(g=>{ const G=L.filter(x=>x.g===g&&x.n!=='u'&&!x.uso); if(G.length) out.push(bl(g+' · '+G.length,null,...G.map(fila))) });
  if(!L.length&&Array.isArray(VIG)) out.push(el('div','empty','✓ No tienes nada que decidir'));
  const mes=usMes(); if(mes) out.push(mes);
  if(C.length) out.push(bl('Lo lleva Claude · '+C.length,'No cuenta en el número rojo',...Object.entries(C.reduce((m,x)=>{ const k=x.key.split(':')[0]; (m[k]=m[k]||[]).push(x); return m },{})).map(([k,l])=>{ const f=el('div','pdf'); f.append(el('div','pdt',l.length===1?l[0].texto:l.length+' '+(AL_TEC[k]||'avisos iguales. Uno de ellos: '+l[0].texto))); return f })));
  const viejos=C.filter(x=>x.desde&&Date.now()-new Date(x.desde)>864e5); if(viejos.length) out.push(bl('Técnico, sin arreglar desde hace más de un día · '+viejos.length,'Claude no se entera solo: pégale el mensaje en el chat.',cmBt('Copiar mensaje para Claude',()=>alDo({key:'avisos técnicos',texto:viejos.slice(0,12).map(x=>x.key+' · '+x.texto).join(' / ')},'claude'),true)));
  return out }
/* El estado de AMJ en una pantalla (AMJ-ARQ-013). Una línea por conexión; con un toque se va a donde se resuelve. */
const EA_VA=[,'clientes','ordenes','pendientes','aprobaciones','materiales','ordenes','informes','comercial','pagos','alertas'];
function estadoAmj(){ if(!EA) return [el('div','empty','El servidor todavía no tiene esta pantalla.')];
  const bl=(t,sub,...l)=>{ const w=el('section','card fcc pdl alb'); w.append(el('h3',null,t)); if(sub) w.append(el('p','fcm',sub)); w.append(...l); return w }, out=[];
  if(!EA.vigilante_ok) out.push(el('div','repmsg','La vigilancia no se ejecuta'+(EA.vigilante?' desde el '+fmtT(EA.vigilante):'')+'. Lo que ves puede no estar al día. Avisa a Claude.'));
  const linea=(cl,t,d,n,f)=>{ const b=el(f?'button':'div','eal'); if(f){ b.type='button'; b.onclick=f } b.append(badge(t,cl),el('span',null,d),el('span','fcn'+(cl==='fcfa'?' pda':''),n)); return b };
  out.push(bl('Las diez conexiones','Verde, funciona. Ámbar, hay algo que decidir. Azul, lo lleva Claude.',...EA.conexiones.map(c=>linea(c.para_ti?'fcfa':c.tecnicas?'fcre':'fcok',c.n+' · '+c.nombre,c.que,c.para_ti?(c.para_ti===1?'1 por decidir':c.para_ti+' por decidir'):c.tecnicas?'Lo lleva Claude':'Bien',()=>alGo(c.para_ti||c.tecnicas?'alertas':EA_VA[c.n])))));
  out.push(bl('Lo que se vigila solo',null,...(EA.vigilado||[]).map(v=>linea(v.ok==null?'fcno2':v.ok?'fcok':'fcno',v.nombre,v.detalle||'',v.ok==null?'Aún sin comprobar':(v.ok?'Bien':'No funciona')+(v.cuando?' · '+fmtT(v.cuando):'')))));
  return out }

/* ---------- ficha única de cliente (23/12/2026, AMJ-ARQ-001 pasos 1 y 2) ----------
   Una sola lectura (amj_admin_ficha_clientes) con lo que usan las demás áreas. Qué falta o no coincide lo decide el servidor
   con la misma regla que la vigilancia (F.control); aquí solo se muestra. FC: undefined = sin leer, null = el servidor aún no la tiene. */
const FC_AREAS={'Operación':'ordenes','Informes':'informes','FINANCE':'ingresos','KPI':'kpi','Vigilancia':'alertas','Materiales':'materiales','Comercial':null};
const fcFecha=s=>s?String(s).slice(0,10).split('-').reverse().join('/'):null;
const fcEur=v=>v==null?null:(Number.isInteger(Number(v))?Number(v).toLocaleString('es-ES',{useGrouping:'always'})+' €':eur(v));
const fcHoras=v=>v==null?null:String(v).replace('.',',')+(Number(v)===1?' hora':' horas');
const FC_CAD={semanal:'Semanal',quincenal:'Quincenal',mensual:'Mensual',cierre27:'Cierre del día 27'};
function fcBloques(F){
  const c=F.contrato,f=F.facturacion,s=F.servicio,t=F.tarifas,i=F.informes,a=t.adicionales||{},cfT=c.cuotas_finance||[], cf=cfT.filter(x=>!x.desde||x.desde<=todayStr()), prox=cfT.filter(x=>x.desde&&x.desde>todayStr()),na=k=>(F.no_aplica||[]).includes(k), NA=k=>na(k)?'No aplica':null;
  const cuota=c.cuota!=null?fcEur(c.cuota):cf.length?cf.map(x=>fcEur(x.importe)+' '+x.concepto.split(' · ').pop()).join(' + '):null;
  const cont=[['contrato_inicio','Inicio',fcFecha(c.inicio)],['contrato_fin','Fin',fcFecha(c.fin)||(na('contrato_fin')?'Sin fecha de fin':null)],['cuota_mensual','Cuota mensual',cuota,[cuota?'Sin IVA':'',...prox.map(x=>'Desde el '+fcFecha(x.desde)+': '+fcEur(x.importe)+' '+x.concepto.split(' · ').pop())].filter(Boolean).join(' · ')],
    ['','Periodo de la cuota',c.mes_natural===true?'Mes natural':f.dia_cierre?'Del '+(f.dia_cierre+1)+' al '+f.dia_cierre:null],
    ['','Límite de compras sin permiso',c.limite_compras!=null?fcEur(c.limite_compras)+' al mes':'Sin límite apuntado',c.limite_compras!=null&&f.sociedades.length>1?'Entre las '+f.sociedades.length+' sociedades':'']];
  const soc=f.por_sociedad&&f.sociedades.length?f.sociedades.map(x=>[x.nif===f.nif?'razon_social':'',(x.nif===f.nif?'Cuota y materiales de ':'Materiales de ')+x.pisos+(x.pisos===1?' piso':' pisos'),x.nombre||x.nif,x.nombre?x.nif:'']):[['razon_social','Sociedad',f.razon_social,f.nif]];
  const fac=[...soc,...(!f.nif&&F.alta_clientes?[['nif','NIF',null]]:[]),['domicilio_fiscal','Domicilio',f.domicilio,f.por_sociedad?f.razon_social:''],...(f.dia_cierre?[['','Cierre de factura','Día '+f.dia_cierre]]:[]),...(f.dia_emision?[['','Emisión de factura','Día '+f.dia_emision]]:[]),['forma_pago','Forma de pago',f.pago,f.pago&&f.vence_fin_mes!=null?(f.vence_fin_mes?'Vence a fin de mes':'Vence al recibirla'):'']];
  const ser=[['cupo_mensual','Avisos al mes',s.cupo!=null?String(s.cupo):na('cupo_mensual')?'Sin cupo':null],['plazo_llegada_horas','Llegada en visitas ordinarias',s.llegada_horas!=null?fcHoras(s.llegada_horas):na('plazo_llegada_horas')?'Sin hora fija':null],
    ['plazo_urgencia_horas','Plazo de urgencia',fcHoras(s.urgencia_horas)||NA('plazo_urgencia_horas')],['','Horario',s.hora_inicio&&s.hora_fin?'De '+s.hora_inicio+' a '+s.hora_fin:null],['festivos','Festivos',s.festivos]];
  const tar=[...(a.bloque!=null?[['','Bloque de ampliación',fcEur(a.bloque),(a.avisos_bloque||'—')+' avisos y '+(a.horas_bloque||'—')+' horas']]:[]),
    ['tarifa_hora_bloque',a.bloque!=null?'Hora que excede el bloque':'Hora de bloque',fcEur(t.hora_bloque)||NA('tarifa_hora_bloque')],['tarifa_hora_fuera_horario','Hora fuera de horario',fcEur(t.hora_fuera_horario)||NA('tarifa_hora_fuera_horario')],
    ...(a.hora_urgente!=null?[['','Asistencia urgente',(a.salida!=null?fcEur(a.salida)+' por salida + ':'')+fcEur(a.hora_urgente)+' la hora']]:[]),...(a.llaves!=null?[['','Llaves de noche o fin de semana',fcEur(a.llaves)+' + la copia']]:[])];
  const inf=[['correos_informe','Informes a',(i.correos||[]).join(', ')||null],['calendario_informes','Calendario de informes',[...new Set((i.calendario||[]).map(x=>FC_CAD[x.cadencia]||x.cadencia))].join(' · ')||NA('calendario_informes')],['aviso_camino','Aviso «técnico en camino»',i.camino||NA('aviso_camino')]];
  return [['Contrato y cuota',['Operación','Informes','FINANCE','Vigilancia'],cont],['Sociedades y facturación',['FINANCE','Comercial'],fac],['Servicio y cupo',['Operación','Informes','KPI'],ser],
    ['Tarifas fuera de cuota',['FINANCE','Informes','KPI'],tar],['Informes y avisos',['Informes','Vigilancia'],inf]].map(([titulo,areas,filas])=>({titulo,areas,filas:filas.map(([dato,rotulo,valor,nota])=>({dato,rotulo,valor:valor||null,nota:nota||''}))}));
}
function fcIr(area,codigo){ const s=FC_AREAS[area]; if(!s) return; if(s==='ingresos') pestanasClientes.elegir?.('ingresos',codigo); alGo(s) }
function fichaCliente(F){
  const ctl=F.control||[], n=t=>ctl.filter(x=>x.tipo===t).length, cab=el('section','card fccab'), h=el('div','fch');
  h.append(el('h2',null,F.nombre),el('span','fcm',F.ciudad||''));
  const falta=n('falta'),rev=n('revisar'),con=n('contradice');
  if(con) h.append(badge(con===1?'1 dato no coincide':con+' datos no coinciden','fcno'));
  if(falta) h.append(badge(falta===1?'Falta 1 dato':'Faltan '+falta+' datos','fcfa'));
  if(rev) h.append(badge(rev+' por revisar','fcre'));
  if(!ctl.length) h.append(badge('Ficha completa','fcok'));
  cab.append(h);
  const usados=new Set(), red=el('div','fcg');
  const notas=(dato,cont)=>ctl.filter(x=>x.dato===dato&&x.tipo!=='falta').forEach(x=>cont.append(el('span',x.tipo==='contradice'?'fcn mal':'fcn re',x.detalle)));
  fcBloques(F).forEach(b=>{ const c=el('section','card fcc'); c.append(el('h3',null,b.titulo));
    const u=el('div','fcu','Lo usan: '); b.areas.forEach(a=>{ if(!FC_AREAS[a]){ u.append(el('span',null,a)); return } const k=el('button',null,a); k.type='button'; k.title='Abrir '+a; k.onclick=()=>fcIr(a,F.codigo); u.append(k) }); c.append(u);
    b.filas.forEach(r=>{ const w=el('div','fcr'), v=el('span','fcv'); if(r.dato) usados.add(r.dato);
      v.append(r.valor?el('b',null,r.valor):el('span','b fcfa','Sin dato')); if(r.nota) v.append(el('span','fcn',r.nota)); if(r.dato) notas(r.dato,v);
      if(fcPuede(F,r.dato)){ const k=el('button','fcb','Cambiar'); k.type='button'; k.setAttribute('aria-label','Cambiar '+r.rotulo); k.onclick=()=>fcAbrir(F,r.dato,r.rotulo,r.valor); v.append(k) }
      w.append(el('span','fcl',r.rotulo),v); c.append(w) });
    red.append(c) });
  /* Nada de lo que diga el control puede quedarse sin mostrar (pisos y cualquier dato futuro). */
  const resto=ctl.filter(x=>!usados.has(x.dato)); resto.forEach(x=>{ const p=el('div',x.tipo==='contradice'?'fcn mal':'fcn re',x.detalle); cab.append(p) });
  return [cab,red,...(F.historial?[fcHistorial(F)]:[])];
}
/* ---------- cambiar un dato de la ficha (AMJ-ARQ-002, paso 2) ----------
   El servidor simula el cambio y devuelve qué pasa en cada área (amj_admin_ficha_cambiar con p_guardar=false); aquí solo se enseña.
   Guardar exige haber visto esa misma vista previa (revision). Deshacer sigue el mismo camino. Solo aparece si el servidor lo admite (F.historial). */
const FC_ED={contrato_inicio:{k:'fecha'},contrato_fin:{k:'fecha',na:'Sin fecha de fin'},cuota_mensual:{k:'cuota',mes:1},cupo_mensual:{k:'num',na:'Sin cupo',mes:1,u:'avisos al mes'},
  plazo_llegada_horas:{k:'num',na:'Sin hora fija',u:'horas'},plazo_urgencia_horas:{k:'num',na:'No aplica',u:'horas'},tarifa_hora_bloque:{k:'num',na:'No aplica',u:'€ por hora, sin IVA'},tarifa_hora_fuera_horario:{k:'num',na:'No aplica',u:'€ por hora, sin IVA'},
  correos_informe:{k:'correos'},aviso_camino:{k:'correo',na:'Este cliente no recibe este aviso'},calendario_informes:{k:'cal',na:'Este cliente no recibe informes'},razon_social:{k:'texto'},domicilio_fiscal:{k:'texto'},nif:{k:'texto'},forma_pago:{k:'pago'}};
const FC_NOM={contrato_inicio:'Inicio de contrato',contrato_fin:'Fin de contrato',cuota_mensual:'Cuota mensual',cupo_mensual:'Avisos al mes',plazo_llegada_horas:'Plazo de llegada',plazo_urgencia_horas:'Plazo de urgencia',tarifa_hora_bloque:'Hora de bloque',tarifa_hora_fuera_horario:'Hora fuera de horario',
  correos_informe:'Correos de los informes',aviso_camino:'Aviso «técnico en camino»',calendario_informes:'Calendario de informes',razon_social:'Razón social',domicilio_fiscal:'Domicilio fiscal',nif:'NIF',forma_pago:'Forma de pago',cliente:'Cliente'};
const FC_ERR={INVOICED_OR_PAID:'Esta orden ya está pagada o facturada: sus horas no se pueden cambiar desde aquí.',ORDER_NOT_COMPLETED:'La orden sigue abierta. Primero hay que terminarla.',FIXED_PRICE_ACTIVE:'Esta orden tiene un precio cerrado, no va por horas.',INVALID_HOURS:'Escribe las horas de cuarto en cuarto: 1, 1,25, 1,5…',SIN_CAMBIOS:'Ya tiene esas horas. No hay nada que cambiar.',NO_TECHNICIAN_EARNINGS:'Esta orden no genera pago al técnico.',ORDEN_SIN_TERMINAR:'La orden sigue contando: no se puede dar por buena todavía.',MOVIMIENTO_REPETIDO:'El banco trae dos ingresos iguales ese día y con el mismo saldo. Déjalo por decidir y dímelo en el chat.',ELIGE_COBRO:'Esa factura tiene un cobro igual ya anotado. Elige si es ese o uno nuevo.',MOVIMIENTO_NO_EXISTE:'Ese movimiento ya no está en el último extracto. Recarga el Panel.',FACTURA_NO_PENDIENTE:'Esa factura ya no está pendiente. Recarga el Panel.',IMPORTE_NO_COINCIDE:'El importe no es el de esa factura.',COBRO_CAMBIADO:'El cobro de esa factura ha cambiado. Recarga el Panel.',FALTA_TEXTO:'Escribe qué es.',SOLO_CUENTA_PRINCIPAL:'Eso solo se puede elegir en la cuenta principal.',FALTA_GASTO:'Escribe proveedor, concepto y categoría.',REVISAR_POSIBLE_DUPLICADO:'Ya hay un gasto de ese día con ese importe. Compruébalo antes en Gastos.',HAY_DECISIONES:'Ya has decidido movimientos con este extracto. Deshazlos antes.',HAY_UN_EXTRACTO_POSTERIOR:'Hay un extracto más reciente. Quita antes ese.',YA_VINCULADA:'Esa factura ya está enlazada con un pago.',IMPORTE_NO_VALIDO:'Revisa el importe.',DECISION_DATOS:'Falta algún dato. Revísalo.',CONTACTO_ENLAZADO:'Este cliente viene de un contacto. Antes, reabre ese contacto en Comercial.',FECHA_LEJANA:'Esa fecha queda demasiado lejos: revisa el año.',FALTA_PASO:'Escribe qué toca y el día.',FALTA_CLIENTE:'Elige el cliente o escribe el número de su orden.',CLIENTE_NO_EXISTE:'Ese cliente ya no está en la lista.',ORDEN_NO_EXISTE:'No existe una orden con ese número.',FALTA_NOMBRE:'Escribe la empresa o la persona.',CORREO_NO_VALIDO:'Revisa el correo: no está bien escrito.',TEXTO_EN_REDACCION:'Se está redactando el texto para el cliente. Vuelve a probar en unos minutos.',ES_DE_OTRO_CLIENTE:'La orden es de otro cliente: no se corrige en el informe de este.',SIN_CAMBIOS_QUE_CORREGIR:'Hoy dice lo mismo que leyó el cliente: no hay nada que corregir.',YA_DECIDIDO:'Ya está decidido. Para cambiarlo, deshazlo antes: en la ficha de la orden o, si es del banco, en «Decididos».',YA_ENVIADA:'La corrección ya salió en un informe: no se puede deshacer.',YA_TIENE_VISITA:'Este pendiente ya tiene una nueva visita en marcha.',VA_EN_SU_ORDEN:'Este trabajo tiene presupuesto aprobado: va en su propia orden.',SIN_PISO:'Esta orden no tiene cliente y piso. Corrígelo antes en su ficha.',VISITA_TERMINADA:'Esa visita ya terminó. Deshaz el cierre del pendiente en su historial.',OUTSIDE_CONTRACT_DATES:'La fecha está fuera del contrato del cliente.',BCN_CONTRACT_NOT_IN_FORCE:'El servicio de Barcelona debe estar vigente hoy y en la fecha elegida.',HELP_PROPERTY_PENDING_OPENING:'Este piso está pendiente de apertura o de baja.',HELP_PROPERTY_NOT_FOUND:'Este piso no está en el catálogo del cliente.',SIN_CAMBIOS:'Es el mismo valor que ya tiene.',CAMBIA_HISTORICO:'No se puede guardar: cambiaría mediciones o facturas de meses anteriores.',DEJA_DATOS_DISTINTOS:'No se puede guardar: dos áreas quedarían con datos distintos.',VISTA_DESACTUALIZADA:'Algo ha cambiado mientras tanto. Revisa otra vez qué va a cambiar.',
  FECHA_PASADA:'La fecha no puede ser anterior a hoy ni al inicio del contrato.',FECHA_MES:'Elige un mes a partir del actual.',FECHA_HOY:'Ha cambiado el día. Cierra y vuelve a abrir.',CONTRATO_NECESITA_FECHA:'Este contrato necesita fecha de fin.',INICIO_BLOQUEADO:'El inicio ya está fijado y no se cambia desde aquí.',INICIO_POSTERIOR_A_CUOTA:'El inicio no puede ser posterior a la primera cuota de FINANCE.',
  CUOTA_YA_FACTURADA:'Ese mes ya está facturado o cobrado. Elige un mes posterior.',CUOTA_NO_VIGENTE:'Esa cuota no está vigente en ese mes. Si ya hay un cambio programado, deshazlo antes; si el contrato termina antes, renuévalo primero.',CUOTA_PROGRAMADA_DESPUES:'Hay un cambio de cuota programado para después de esa fecha. Deshazlo antes.',INFORMES_PENDIENTES:'Hay un informe de este cliente sin enviar. Envíalo antes de cambiar su calendario.',CAMBIO_DUPLICADO:'Este cambio ya se envió con otros datos. Cierra y vuelve a abrir.',AVISO_SIN_CONEXION:'El aviso automático no está conectado para este cliente.',AVISO_EN_USO:'Este aviso está en marcha: no se puede quitar desde aquí.',INGRESO_FIJO_NO_VALIDO:'FINANCE no admite esas fechas o ese importe.',AJUSTE_MANUAL:'Hay un ajuste de mes anotado a mano en FINANCE desde esa fecha. Revísalo antes en FINANCE.',INGRESO_FIJO_SOLAPADO:'Ya hay otro cambio de esta cuota para esas fechas.',INGRESO_FIJO_CON_MESES_FUERA:'Hay meses ya anotados o facturados después de esa fecha.',INGRESO_CON_COBROS:'Hay cobros anotados después de esa fecha.',
  IMPORTE_MENOR_QUE_LO_COBRADO:'El importe quedaría por debajo de lo ya cobrado.',CUPO_CON_PERIODOS:'Este cliente ya tiene cupo en marcha: no se puede quitar desde aquí.',CORREO_NO_VALIDO:'Revisa los correos: alguno no está bien escrito.',NUMERO_NO_VALIDO:'Revisa el número.',TEXTO_NO_VALIDO:'Revisa el texto.',IMPORTE_NO_VALIDO:'Revisa el importe.',FECHA_NO_VALIDA:'Revisa la fecha: no puede ser futura.',FALTA_ACUERDO:'Escribe el acuerdo que respalda el cambio.',FALTA_MOTIVO:'Escribe el motivo.',
  CAMBIADO_DESPUES:'Este dato se ha vuelto a cambiar después. Deshaz primero el cambio más reciente.',YA_DESHECHO:'Este cambio ya está deshecho.',CALENDARIO_EN_USO:'Este cliente ya tiene informes programados.',ACCESS_DENIED:'Esta cuenta no es de administración.',CAMBIO_DATOS:'Faltan datos.',
  CODIGO_REPETIDO:'Ese código ya existe en AMJ. Añade o cambia algo para distinguirlo.',CODIGO_NO_VALIDO:'El código lleva letras, el número del portal y, si hace falta, _ y el piso. En HELPHOUSING Valencia, detrás de _ solo números.',DIRECCION_NO_VALIDA:'Revisa la dirección y el código postal.',CIUDAD_NO_VALIDA:'Los pisos de este cliente son de Barcelona.',SOCIEDAD_NO_VALIDA:'Esa sociedad no es de este cliente.',PISO_NO_ENCONTRADO:'Ese piso ya no está en la lista. Recarga el Panel.',
  PISO_CON_ORDENES_ABIERTAS:'Este piso tiene una orden sin cerrar. Ciérrala antes: su dirección y su estado los usan el técnico y su pago.',PISO_CON_PRESUPUESTO:'Hay un presupuesto en marcha para este piso. Ciérralo antes de cambiarlo.',PISO_CON_HISTORIA:'Este piso ya tiene órdenes o presupuestos: no se puede quitar. Dalo de baja.',CLIENTE_SIN_PISOS:'Este cliente todavía no admite pisos desde el Panel.',CLIENTE_NO_ENCONTRADO:'No se encuentra el cliente.',
  FALTA_APROBACION:'Falta anotar la aprobación del cliente.',POR_ESCRITO:'En Barcelona tiene que aprobarlo por escrito: correo o WhatsApp.',FALTA_PRUEBA:'Pega el enlace al correo o el texto del mensaje: el contrato lo exige.',FALTA_QUIEN:'Escribe quién contestó.',FALTA_CONCEPTO:'Escribe qué se le ha presupuestado.',YA_FACTURADO:'Ya está facturado o informado al cliente: no se cambia desde aquí.',YA_EN_PRESUPUESTOS:'Esta orden ya tiene un presupuesto en FINANCE. Anota allí la respuesta.',YA_APROBADO:'El cliente ya lo ha aprobado. Cámbialo en «Presupuestos por aprobar».',SIN_LIMITE:'Este cliente no tiene límite de compras: elige «El trabajo completo».',SIN_CLIENTE:'Esta orden no es de un cliente con contrato.',
  SIN_PENDIENTE:'Esa orden ya no tiene nada pendiente. Recarga el Panel.',YA_RESUELTO:'Este pendiente ya está resuelto. Recarga el Panel.',ORDEN_DE_OTRO_PISO:'Esa orden no es del mismo cliente y piso.',ORDEN_NO_RESUELVE:'Esa orden no pudo resolverlo: es anterior, no está terminada o no se pudo hacer.',
  ORDEN_CON_CLIENTE:'Esta orden ya tiene cliente. Recarga el Panel.',ORDEN_NO_CORREGIBLE:'Esta orden no se corrige desde aquí: entró a nombre de la persona que la pidió.',ORDEN_PRUEBA:'Es una orden de prueba: solo puede quedar como interna de AMJ.',INFORME_YA_ENVIADO:'El informe de ese periodo ya se envió al cliente. No se puede cambiar desde aquí.',ORDEN_CON_MATERIALES:'Esta orden lleva materiales. Pasarla a un cliente cambiaría lo que se le cobra: pide antes a Claude que lo revise.',BCN_ASSET_BILLING_MISMATCH:'Ese piso de Barcelona no tiene su sociedad. Complétala en «Clientes y contratos».',ORDEN_CON_INGRESO:'Esta orden ya tiene un ingreso anotado en FINANCE. No se puede cambiar desde aquí.',OUTSIDE_CONTRACT_DATES:'La orden está fuera de las fechas del contrato de ese cliente.',PISO_DE_BAJA:'Ese piso está de baja o pendiente de apertura.',
  NOMBRE_NO_VALIDO:'Revisa el nombre y la ciudad.',CODIGO_CLIENTE_NO_VALIDO:'El código del cliente son de 3 a 10 letras, sin números, espacios ni acentos.',CODIGO_PALABRA:'Ese código es una palabra corriente y se confundiría con el texto de otros avisos. Elige uno propio del cliente.',CODIGO_EN_USO:'Ya hay órdenes cuyo texto empieza así. Elige otro código.',CLIENTE_REPETIDO:'Ya hay un cliente con ese nombre o ese código.',INICIO_NO_VALIDO:'La fecha de inicio no puede estar a más de un año.',FALTA_INICIO:'Para poner cuota o avisos hace falta la fecha de inicio.',HORARIO_NO_VALIDO:'Revisa el horario: el fin va después del inicio.',NIF_NO_VALIDO:'Revisa el NIF.',NIF_BLOQUEADO:'El NIF ya está puesto y no se cambia desde aquí.',CUOTA_YA_EXISTE:'Este cliente ya tiene una cuota en FINANCE.',FECHA_FUERA_DE_CONTRATO:'Esa fecha es posterior al fin del contrato.',CLIENTE_CON_HISTORIA:'Este cliente ya tiene pisos, órdenes, presupuestos, cuentas o facturas: no se puede quitar.'};
const fcErr=e=>{ const m=String(e&&e.message||''); for(const k in FC_ERR) if(m.includes(k)) return FC_ERR[k]; return null };
const fcCuotas=F=>(F.contrato.cuotas_finance||[]).filter(x=>x.id&&(!x.desde||x.desde<=todayStr()));
const fcSinCuota=F=>!!F.alta_clientes&&!(F.contrato.cuotas_finance||[]).length;
function fcPuede(F,d){ if(!F.historial||!FC_ED[d]) return false; if(d==='contrato_inicio') return !F.contrato.inicio; if(d==='cuota_mensual') return fcCuotas(F).length>0||fcSinCuota(F); if(d==='forma_pago') return !!F.alta_clientes; if(d==='nif') return !!F.alta_clientes&&!F.facturacion.nif; return true }
function fcNa(F,d){ const t=FC_ED[d].na; if(!t) return null; if(d==='contrato_fin') return !F.facturacion.por_sociedad&&F.servicio.cupo==null?t:null; if(d==='cupo_mensual') return F.servicio.cupo==null?t:null; if(d==='aviso_camino') return F.camino_conectado?null:t; if(d==='calendario_informes') return (F.informes.calendario||[]).length?null:t; return t }
const fcMeses=n=>{ const [a,m]=todayStr().split('-').map(Number); return Array.from({length:n},(_,i)=>{ const d=new Date(Date.UTC(a,m-1+i,1)); return [d.toISOString().slice(0,10),d.toLocaleDateString('es-ES',{timeZone:'UTC',month:'long',year:'numeric'})] }) };
const fcLunes=()=>{ const d=new Date(todayStr()+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+((8-(d.getUTCDay()||7))%7||7)); return d.toISOString().slice(0,10) };
const fcNum=t=>{ const v=String(t).trim().replace(/\s|€/g,''); if(!/^\d{1,3}(\.\d{3})+(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(v)) return null; return Number(/^\d{1,3}(\.\d{3})+(,|$)/.test(v)?v.replace(/\./g,'').replace(',','.'):v.replace(',','.')) };
/* Ventana común de cambiar y deshacer. pedir(guardar,revision,texto) llama al servidor; valor() devuelve null si falta algo. */
function fcVentana({titulo,cliente,actual,campos,valor,pista,pedir,rotuloTexto,ayudaTexto,minTexto,boton,alVer,alGuardar,noToca,miraTexto}){
  document.getElementById('fcd')?.remove();
  const D=el('dialog','fcd'); D.id='fcd'; const T=el('h2',null,titulo); T.id='fcdt'; D.setAttribute('aria-labelledby','fcdt'); D.append(T,el('p','fcm',cliente)); if(actual) D.append(el('p','fcda','Ahora: '+actual));
  const cuerpo=el('div','fcdc'); campos(cuerpo); const lt=el('label','fcdl',rotuloTexto), tx=el('input'); tx.type='text'; tx.maxLength=300; tx.placeholder=ayudaTexto; lt.append(tx); if(rotuloTexto) cuerpo.append(lt);
  const ef=el('section','fcde'), er=el('p','fcdx'); ef.setAttribute('aria-live','polite'); er.setAttribute('role','alert');
  const pie=el('div','fcdp'), si=el('button','go',boton), no=el('button',null,'Cancelar'); si.type=no.type='button'; si.disabled=true; pie.append(si,no); D.append(cuerpo,ef,er,pie); document.body.append(D);
  let turno=0, visto=null, espera=0, guardando=false; const cerrar=()=>{ if(guardando) return; clearTimeout(espera); turno++; D.close(); D.remove() };
  const listo=()=>{ si.disabled=guardando||!visto||tx.value.trim().length<(typeof minTexto==='function'?minTexto():minTexto) };
  const pinta=j=>{ ef.replaceChildren(el('h3',null,alVer||'Qué va a cambiar si lo guardas')); if(j.antes||j.despues) ef.append(el('p','fcdv',(j.antes||'Sin dato')+' → '+(j.despues||'Sin dato')));
    (j.efecto||[]).forEach(x=>{ const f=el('div','fcdf'); if(x.estado){ f.classList.add('fcde3'); f.append(el('b',null,x.area),badge(x.estado,{Listo:'fcok',Falta:'fcfa'}[x.estado]||'fcre'),el('span',null,x.texto)) } else f.append(el('b',null,x.area),el('span',null,x.texto)); ef.append(f) }); ef.append(el('p','fcdn',noToca||'No se toca: facturas emitidas, informes enviados ni pagos a técnicos.')) };
  const mira=async()=>{ const t=++turno, v=valor(); visto=null; er.textContent=''; listo(); if(!v){ ef.replaceChildren(el('p','fcm',(typeof pista==='function'?pista():pista)||'Rellena el dato para ver qué cambia en cada área.')); return }
    ef.replaceChildren(el('p','fcm','Comprobando qué cambia…')); try{ const j=await pedir(v,false,null,tx.value.trim()); if(t!==turno) return; visto={v,r:j.revision}; pinta(j) }catch(e){ if(t!==turno) return; ef.replaceChildren(); er.textContent=fcErr(e)||'No se ha podido comprobar con el servidor. No se ha guardado nada.' } listo() };
  cuerpo.addEventListener('input',e=>{ if(e.target===tx&&!miraTexto){ listo(); return } turno++; visto=null; listo(); clearTimeout(espera); espera=setTimeout(mira,400) });
  si.onclick=async()=>{ if(!visto||guardando) return; guardando=true; listo(); no.disabled=true; er.textContent=''; try{ await pedir(visto.v,true,visto.r,tx.value.trim()); guardando=false; cerrar(); FC=undefined; await load(); alGuardar?.(visto?.v); if(sec==='clientes') renderSec() }
    catch(e){ guardando=false; no.disabled=false; const m=fcErr(e)||(e.status&&e.status<500?'El servidor no ha aceptado el cambio. No se ha guardado nada.':'Se ha cortado la conexión y no sabemos si se ha guardado. Pulsa otra vez: no se duplica.'); if(/VISTA_DESACTUALIZADA/.test(e.message||'')) await mira(); er.textContent=m; listo() } };
  no.onclick=cerrar; D.addEventListener('cancel',e=>{ e.preventDefault(); cerrar() }); D.showModal(); mira(); return D }
function fcAbrir(F,d,rotulo,actual){ const E=FC_ED[d], id=nuevoId(), na=fcNa(F,d), solo=d==='aviso_camino'&&!F.camino_conectado&&!F.alta_clientes, ent={}; let marca=null, mes=null, desde=null;
  const campo=(c,t,tipo,v,u)=>{ const l=el('label','fcdl',t), i=el('input'); i.type=tipo; if(v!=null) i.value=v; if(u) i.placeholder=u; l.append(i); c.append(l); return i };
  const elegir=(c,t,ops,v)=>{ const l=el('label','fcdl',t), s=el('select'); ops.forEach(([a,b])=>{ const o=el('option',null,b); o.value=a; s.append(o) }); s.value=v; l.append(s); c.append(l); return s };
  const campos=c=>{ const s=F.servicio,t=F.tarifas;
    if(na){ const l=el('label','fcdk'); marca=el('input'); marca.type='checkbox'; if(solo||(F.no_aplica||[]).includes(d)) marca.checked=true; l.append(marca,' '+na); if(solo) c.append(el('p','fcm','El aviso automático solo está conectado para HELPHOUSING. Aquí puedes dejar anotado que este cliente no lo recibe.')); c.append(l) }
    if(!solo){ const n={cupo_mensual:s.cupo,plazo_llegada_horas:s.llegada_horas,plazo_urgencia_horas:s.urgencia_horas,tarifa_hora_bloque:t.hora_bloque,tarifa_hora_fuera_horario:t.hora_fuera_horario}[d];
      if(E.k==='fecha'){ ent.v=campo(c,'Fecha nueva','date',(d==='contrato_fin'?F.contrato.fin:F.contrato.inicio)||''); if(d==='contrato_fin') ent.v.min=todayStr() }
      if(E.k==='num'){ ent.v=campo(c,'Valor nuevo ('+E.u+')','text',n==null?'':String(n).replace('.',',')); ent.v.inputMode='decimal' }
      if(E.k==='pago'){ ent.v=campo(c,'Forma de pago','text',F.facturacion.pago,'Transferencia bancaria'); ent.f=elegir(c,'Vence',[['1','A fin de mes'],['','Al recibirla']],F.facturacion.vence_fin_mes?'1':'') }
      if(E.k==='cuota'&&fcSinCuota(F)){ ent.v=campo(c,'Cuota (€ al mes, sin IVA)','text',''); ent.v.inputMode='decimal' }
      else if(E.k==='cuota') ent.q=fcCuotas(F).map(x=>{ const i=campo(c,x.concepto.split(' · ').pop()+' (€ al mes, sin IVA)','text',String(x.importe).replace('.',',')); i.inputMode='decimal'; return [x.id,i] });
      if(E.k==='texto') ent.v=campo(c,'Texto nuevo','text',{razon_social:F.facturacion.razon_social,domicilio_fiscal:F.facturacion.domicilio,nif:F.facturacion.nif}[d]);
      if(E.k==='correo') ent.v=campo(c,'Correo nuevo','email',F.informes.camino);
      if(E.k==='correos') ent.v=campo(c,'Correos, separados por comas','text',(F.informes.correos||[]).join(', '));
      if(E.k==='cal'){ const h=k=>(F.informes.calendario||[]).find(x=>x.tipo===k)?.cadencia||'', ci=F.facturacion.dia_cierre===27?'cierre27':'mensual', o=[['','No se envía'],['semanal','Cada semana'],['quincenal','Cada quincena'],['mensual','Cada mes']];
        ent.c={servicio:elegir(c,'Informe de trabajos',o,h('servicio')),materiales:elegir(c,'Informe de materiales',o,h('materiales')),cierre_mensual:elegir(c,'Informe de cierre',[['','No se envía'],[ci,ci==='cierre27'?'El día 27':'A fin de mes']],h('cierre_mensual'))}; desde=campo(c,'Vale desde','date',fcLunes()); desde.min=todayStr() } }
    if(E.mes) mes=elegir(c,'Vale desde el 1 de',fcMeses(13),fcMeses(2)[1][0]); else if(E.k!=='cal') c.append(el('p','fcm','Vale desde hoy, '+fcFecha(todayStr())+'.')) };
  const valor=()=>{ const hoy=todayStr(), vd=mes?mes.value:desde&&desde.value||hoy; if(marca) [ent.v,...Object.values(ent.c||{})].forEach(i=>{ if(i) i.disabled=marca.checked });
    if(marca&&marca.checked) return {valor:{no_aplica:true},desde:E.k==='cal'?hoy:vd}; if(solo) return null; const x=ent.v?ent.v.value.trim():'';
    if(E.k==='fecha') return x?{valor:{fecha:x},desde:vd}:null; if(E.k==='num'){ const n=fcNum(x); return n==null?null:{valor:{numero:n},desde:vd} }
    if(E.k==='pago') return x.length>2?{valor:{texto:x,fin_de_mes:!!ent.f.value},desde:vd}:null;
    if(E.k==='cuota'&&!ent.q){ const n=fcNum(x); return n==null?null:{valor:{nueva:n},desde:vd} }
    if(E.k==='cuota'){ const q=ent.q.map(([i,c])=>({fijo:i,importe:fcNum(c.value)})); return q.some(y=>y.importe==null)?null:{valor:{cuotas:q},desde:vd} }
    if(E.k==='texto') return x.length>2?{valor:{texto:x},desde:vd}:null; if(E.k==='correo') return x?{valor:{correo:x},desde:vd}:null;
    if(E.k==='correos'){ const l=x.split(/[,;\s]+/).filter(Boolean); return l.length?{valor:{correos:l},desde:vd}:null }
    const o={}; for(const k in ent.c) if(ent.c[k].value) o[k]=ent.c[k].value; return Object.keys(o).length&&vd?{valor:o,desde:vd}:null };
  fcVentana({titulo:'Cambiar: '+FC_NOM[d],cliente:F.nombre,actual:actual||'Sin dato',campos,valor,pista:E.k==='num'||E.k==='cuota'?'Escribe un número válido, por ejemplo 2.100,50, para ver qué cambia en cada área.':'',rotuloTexto:'Acuerdo que lo respalda',ayudaTexto:'Contrato, correo del cliente o decisión tuya, con su fecha',minTexto:3,boton:'Guardar cambio',
    pedir:(v,g,r,t)=>rpcW('amj_admin_ficha_cambiar',{p_id:id,p_cliente:F.codigo,p_dato:d,p_valor:v.valor,p_desde:v.desde,p_soporte:t,p_guardar:g,p_revision:r})}) }
/* ---------- pisos del cliente (AMJ-ARQ-003, conexión 1 paso 3) ----------
   Una sola lista: la del servidor (F.pisos). Añadir, cambiar o dar de baja usa la misma ventana, historial y deshacer que la ficha.
   Solo aparece si el servidor ya devuelve el estado de cada piso; si no, se enseña el catálogo de siempre. */
const PZ_EST={activo:'Activo',propietaria:'Avisar antes a la propietaria',pendiente:'Pendiente de apertura',baja:'De baja'};
const pzListo=F=>!!(F&&F.historial&&((F.pisos||[]).some(p=>p.estado)||F.alta_clientes&&!(F.pisos||[]).length));
const pzPartes=p=>{ const m=String(p.direccion||'').match(/^(.*?)(?:,\s*(\d{5}))?(?:,\s*([^,\d]+))?$/)||[], cp=m[2]||'', resto=(m[1]||'').replace(/\s*,\s*$/,''); return {calle:p.calle||resto,puerta:p.calle?p.puerta||'':'',cp,ciudad:p.localidad||''} };
/* Código AMJ: iniciales de la calle + portal + _ + piso y puerta. En HELPHOUSING Valencia, tras el guion bajo solo números. */
function pzCodigo(F,calle,puerta){ const q=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase(), c=q(calle), num=(c.match(/\d+/)||[''])[0];
  const ini=c.replace(/\d.*$/,'').split(/[^A-Z]+/).filter(x=>x.length>1&&!['CALLE','CARRER','AVENIDA','AV','AVDA','PLAZA','PLACA','PASEO','RONDA','DE','DEL','LA','LAS','LOS','EL','ELS','LES','DELS','NTRA'].includes(x)).map(x=>x[0]).join('');
  if(!ini||!num) return ''; let p=q(puerta).replace(/\bBAJO\b/g,'BJ').replace(/\bPRINCIPAL\b/g,'PR').replace(/\bENTRESUELO\b/g,'E').replace(/\bEXTERIOR\b/g,'EXT').replace(/\bINTERIOR\b/g,'INT').replace(/\bDCHA?\b/g,'DCH').replace(/[^A-Z0-9]/g,''); if(F.prefijo==='HELP') p=p.replace(/\D/g,''); return ini+num+(p?'_'+p.slice(0,8):'') }
function pzAbrir(F,p){ const id=nuevoId(), alta=!p, f=F.facturacion, d=alta?{calle:'',puerta:'',cp:'',ciudad:F.prefijo==='ENSO'?'':F.ciudad||''}:pzPartes(p), e={}; let tocado=false;
  const campo=(c,t,v,u)=>{ const l=el('label','fcdl',t), i=el('input'); i.type='text'; i.value=v||''; if(u) i.placeholder=u; l.append(i); c.append(l); return i }, elegir=(c,t,ops,v)=>{ const l=el('label','fcdl',t), s=el('select'); ops.forEach(([a,b])=>{ const o=el('option',null,b); o.value=a; s.append(o) }); s.value=v; l.append(s); c.append(l); return s };
  const campos=c=>{ e.calle=campo(c,'Calle y número',d.calle,'Calle y número'); e.puerta=campo(c,'Piso y puerta',d.puerta,'Vacío si es el edificio entero'); e.cp=campo(c,'Código postal',d.cp); e.cp.inputMode='numeric'; e.cp.maxLength=5; e.ciudad=campo(c,'Ciudad',d.ciudad);
    if(alta){ e.codigo=campo(c,'Código','','Se propone solo'); e.codigo.autocapitalize='characters'; e.codigo.addEventListener('input',()=>{ tocado=!!e.codigo.value.trim() }); [e.calle,e.puerta].forEach(i=>i.addEventListener('input',()=>{ if(!tocado) e.codigo.value=pzCodigo(F,e.calle.value,e.puerta.value) })) }
    e.estado=elegir(c,'Estado',Object.entries(PZ_EST).filter(([k])=>!alta||k!=='baja'),alta?'activo':p.estado);
    if(f.por_sociedad) e.soc=elegir(c,'Factura los materiales a',[...(alta?[['','Elige la sociedad']]:[]),...f.sociedades.map(s=>[s.nif,s.nombre||s.nif])],alta?'':p.sociedad_nif||'') };
  const valor=()=>{ const t=k=>e[k].value.trim(), v={}, dir=['calle','puerta','cp','ciudad']; if(alta||dir.some(k=>t(k)!==String(d[k]).trim())){ if(!t('calle')||!/^\d{5}$/.test(t('cp'))||!t('ciudad')) return null; dir.forEach(k=>v[k]=t(k)) }
    if(alta||e.estado.value!==p.estado) v.estado=e.estado.value; if(e.soc&&(alta||e.soc.value!==(p.sociedad_nif||''))){ if(!e.soc.value) return null; v.sociedad=e.soc.value } const codigo=alta?t('codigo').toUpperCase():p.codigo; return codigo&&Object.keys(v).length?{codigo,v}:null };
  return fcVentana({titulo:alta?'Añadir un piso':'Cambiar el piso '+p.codigo,cliente:F.nombre,actual:alta?'':p.direccion+' · '+PZ_EST[p.estado],campos,valor,pista:alta?'Rellena la dirección con su código postal'+(f.por_sociedad?' y la sociedad':'')+' para ver qué cambia en cada área.':'Cambia algún dato para ver qué pasa en cada área. Para cambiar la dirección hace falta el código postal.',
    rotuloTexto:'Quién lo pide',ayudaTexto:'Correo o documento del cliente, con su fecha',minTexto:3,boton:alta?'Guardar piso':'Guardar cambio',pedir:(x,g,r,t)=>rpcW('amj_admin_piso_cambiar',{p_id:id,p_cliente:F.codigo,p_codigo:x.codigo,p_accion:alta?'alta':'cambio',p_valor:x.v,p_soporte:t,p_guardar:g,p_revision:r})}) }
const pzCiudades=(F,L)=>[...new Set(L.map(p=>p.localidad||'(sin ciudad)'))].sort((a,b)=>a.localeCompare(b)).map(c=>[c,L.filter(p=>(p.localidad||'(sin ciudad)')===c)]);
function pzSeccion(F,sueltas){ const P=F.pisos||[], act=P.filter(p=>p.estado!=='baja'), baj=P.filter(p=>p.estado==='baja'), soc=new Map(F.facturacion.sociedades.map(s=>[s.nif,s.nombre||s.nif])), out=[];
  const cab=el('section','card fcc pzc'), h=el('div','pzh'), n=el('button','go','Añadir piso'), l=el('button',null,'Listado para imprimir o PDF'), b=el('div','fcdp'); n.type=l.type='button'; n.onclick=()=>pzAbrir(F,null); l.onclick=()=>pzListado(F); b.append(l,n); h.append(el('h3',null,'Pisos · '+act.length),b); cab.append(h,el('p','fcm','Una sola lista para el Panel, la app, los informes, FINANCE y Airtable. Las órdenes no cuentan pruebas ni canceladas.')); if(!P.length) cab.append(el('p','fcn re','Todavía no tiene pisos. Añade el primero para poder crear sus órdenes.')); out.push(cab);
  const tabla=(t,L)=>{ const c=el('section','card fcc'); c.style.marginBottom='14px'; c.append(el('h3',null,t+' · '+L.length+(L.length===1?' piso':' pisos')));
    L.forEach(p=>{ const w=el('div','pz'), k=el('button','fcb','Cambiar'); k.type='button'; k.setAttribute('aria-label','Cambiar el piso '+p.codigo); k.onclick=()=>pzAbrir(F,p);
      const o=p.ordenes?p.ordenes+(p.ordenes===1?' orden':' órdenes')+' · última '+fmtD(p.ultima):'Sin órdenes';
      w.append(el('b',null,p.codigo),el('span','pzd',p.direccion),badge(PZ_EST[p.estado]+(p.baja_desde?' desde el '+fcFecha(p.baja_desde):''),{activo:'fcok',propietaria:'fcfa'}[p.estado]||'pzg'),el('span','fcn',(F.facturacion.por_sociedad&&p.sociedad_nif?(soc.get(p.sociedad_nif)||p.sociedad_nif)+' · ':'')+o),k); c.append(w) }); return c };
  pzCiudades(F,act).forEach(([c,L])=>out.push(tabla(c,L))); if(baj.length) out.push(tabla('De baja',baj));
  if(sueltas.length) out.push(card('Órdenes sin piso de la lista · '+sueltas.length,['Dirección','Ciudad','Órdenes'],sueltas.map(x=>[x.code||x.ad||'—',x.ci,x.L.length]))); return out }
/* ---------- añadir un cliente (AMJ-ARQ-004, conexión 1 paso 4) ----------
   Una pantalla. Obligatorios: nombre, código y ciudad; el resto queda como «falta» o «no aplica» y se completa después en su ficha.
   El servidor devuelve cómo queda cada área (Listo, Falta o Revisar). Solo aparece si el servidor lo admite (alta_clientes). */
function clAbrir(pre){ const id=nuevoId(), e={}, na={}; let tocado=false, mal='';
  const nota=(l,t)=>l.append(el('span','fcn',t)), pon=(c,k,t,tipo,v,u,dato)=>{ const w=el('div','clw'), l=el('label','fcdl',t), i=el('input'); i.type=tipo; if(v) i.value=v; if(u) i.placeholder=u; l.append(i); w.append(l); e[k]=i; if(dato) quita(w,k,t,dato); c.append(w); return l },
    elige=(c,k,t,ops,v,dato)=>{ const w=el('div','clw'), l=el('label','fcdl',t), s=el('select'); ops.forEach(([a,b])=>{ const o=el('option',null,b); o.value=a; s.append(o) }); s.value=v; l.append(s); w.append(l); e[k]=s; if(dato) quita(w,k,t,dato); c.append(w); return l },
    quita=(w,k,t,dato)=>{ const l=el('label','fcdk clna'), m=el('input'); m.type='checkbox'; m.setAttribute('aria-label',t+': no aplica'); l.append(m,' No aplica'); w.append(l); na[k]=[m,dato]; m.addEventListener('change',()=>{ e[k].disabled=m.checked }) }, sec=(c,t,x)=>{ const d=el('div','clh'); d.append(el('h3',null,t)); if(x) d.append(el('p','fcn',x)); c.append(d) };
  const campos=c=>{ sec(c,'Cliente','Con nombre, código y ciudad ya se puede guardar. El resto se puede completar después en su ficha.'); pon(c,'nombre','Nombre','text'); nota(pon(c,'codigo','Código','text','','Se propone solo'),'Va delante de cada orden y después no se puede cambiar'); pon(c,'ciudad','Ciudad','text'); elige(c,'kpi','Cuenta en los KPI de AMJ',[['1','Sí'],['','No']],'1');
    e.codigo.maxLength=10; e.codigo.autocapitalize='characters'; e.codigo.addEventListener('input',()=>{ tocado=!!e.codigo.value.trim() }); e.nombre.addEventListener('input',()=>{ if(tocado) return; const q=e.nombre.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().split(/[^A-Z]+/).filter(Boolean); e.codigo.value=(q.find(x=>x.length>2)||q.join('')).slice(0,10) });
    sec(c,'Contrato'); pon(c,'inicio','Empieza','date','','','contrato_inicio'); pon(c,'fin','Termina','date','','','contrato_fin'); e.fin.min=todayStr(); pon(c,'cuota','Cuota mensual (€, sin IVA)','text','','','cuota_mensual'); pon(c,'cupo','Avisos al mes','text','','','cupo_mensual');
    sec(c,'Facturación','Lo que FINANCE necesita para emitir la factura. Los materiales van a esta misma sociedad.'); pon(c,'razon_social','Razón social','text'); pon(c,'nif','NIF','text'); pon(c,'domicilio','Domicilio fiscal','text'); pon(c,'pago','Forma de pago','text','','Transferencia bancaria'); elige(c,'vence','Vence',[['1','A fin de mes'],['','Al recibirla']],'1');
    sec(c,'Servicio y tarifas'); pon(c,'llegada','Plazo de llegada (horas)','text','','','plazo_llegada_horas'); pon(c,'urgencia','Plazo de urgencia (horas)','text','','','plazo_urgencia_horas'); pon(c,'hora_inicio','Horario, desde','time','09:00'); pon(c,'hora_fin','Horario, hasta','time','18:00'); pon(c,'tarifa_bloque','Hora de bloque (€, sin IVA)','text','','','tarifa_hora_bloque'); pon(c,'tarifa_fuera','Hora fuera de horario (€, sin IVA)','text','','','tarifa_hora_fuera_horario');
    ['cuota','cupo','llegada','urgencia','tarifa_bloque','tarifa_fuera'].forEach(k=>{ e[k].inputMode='decimal' });
    sec(c,'Informes y avisos'); pon(c,'correos','Correos de los informes, separados por comas','text','','','correos_informe'); elige(c,'informes','Informe de trabajos',[['','Sin decidir'],['semanal','Cada semana'],['quincenal','Cada quincena'],['mensual','Cada mes']],'','calendario_informes'); pon(c,'camino','Correo para «técnico en camino»','email','','','aviso_camino');
    if(pre&&pre.tras){ e.nombre.value=pre.nombre||''; e.ciudad.value=/^(Madrid|Valencia|Barcelona)$/.test(pre.ciudad||'')?pre.ciudad:''; e.nombre.dispatchEvent(new Event('input')) } };
  const valor=()=>{ mal=''; const t=k=>e[k].disabled?'':e[k].value.trim(), codigo=t('codigo').toUpperCase(); if(t('nombre').length<2||!codigo||t('ciudad').length<2) return null;
    const d={nombre:t('nombre'),ciudad:t('ciudad'),en_kpi:!!e.kpi.value,hora_inicio:t('hora_inicio')||'09:00',hora_fin:t('hora_fin')||'18:00'}, no=Object.values(na).filter(([m])=>m.checked).map(([,x])=>x); if(no.length) d.no_aplica=no;
    ['inicio','fin','razon_social','nif','domicilio','pago','informes','camino'].forEach(k=>{ if(t(k)) d[k]=t(k) }); if(d.pago) d.fin_de_mes=!!e.vence.value; if(t('correos')) d.correos=t('correos').split(/[,;\s]+/).filter(Boolean);
    for(const [k,x] of [['cuota','la cuota'],['cupo','los avisos al mes'],['llegada','el plazo de llegada'],['urgencia','el plazo de urgencia'],['tarifa_bloque','la hora de bloque'],['tarifa_fuera','la hora fuera de horario']]) if(t(k)){ const n=fcNum(t(k)); if(n==null){ mal='Revisa '+x+': escribe solo el número, por ejemplo 1.000,50.'; return null } d[k]=n }
    return {codigo,d} };
  return fcVentana({titulo:'Añadir un cliente',cliente:'Clientes y contratos',actual:'',campos,valor,pista:()=>mal||'Escribe el nombre, el código y la ciudad para ver cómo queda cada área.',alVer:'Cómo queda cada área si lo guardas',noToca:'No se toca: los demás clientes, sus órdenes, facturas, informes ni pagos a técnicos.',
    rotuloTexto:'Contrato o correo que lo respalda',ayudaTexto:'Documento, con su fecha',minTexto:3,boton:'Guardar cliente',alGuardar:v=>{ if(v) pestanasClientes.elegir?.('clientes',v.codigo); if(v&&pre&&pre.tras) pre.tras(v.codigo).then(()=>{ closeDr(); if(cmMsg) alGo('comercial'); else alGo('clientes') }) },pedir:(v,g,r,t)=>rpcW('amj_admin_cliente_crear',{p_id:id,p_codigo:v.codigo,p_datos:v.d,p_soporte:t,p_guardar:g,p_revision:r})}) }
/* Listado de inmuebles: formato definitivo de Antonio (04/11/2026). Mismo logo, título, tabla y pie. */
function pzListado(F){ document.getElementById('pzl')?.remove(); const A=(F.pisos||[]).filter(p=>p.estado!=='baja'), D=el('div','pzl'), hoja=el('div','pzlh'), barra=el('div','pzlb'), im=el('button','go','Imprimir / PDF'), ce=el('button',null,'Cerrar'); D.id='pzl'; D.setAttribute('role','dialog'); D.setAttribute('aria-modal','true'); D.setAttribute('aria-label','Listado de inmuebles');
  const fin=()=>{ D.remove(); document.body.classList.remove('pzl-on') }; im.type=ce.type='button'; im.onclick=()=>window.print(); ce.onclick=fin; D.addEventListener('keydown',e=>{ if(e.key==='Escape') fin() }); barra.append(im,ce); D.append(barra,hoja);
  const notas=el('div','pzln'), cs=pzCiudades(F,A); notas.append(el('p',null,'Código AMJ: iniciales de la calle + número del portal + _ + piso y puerta. Es la referencia para crear órdenes en la app.')); if(A.some(p=>p.estado==='propietaria')) notas.append(el('p',null,'* Coordinación previa con la propietaria.')); if(A.some(p=>p.estado==='pendiente')) notas.append(el('p',null,'** Pendiente de apertura.'));
  cs.forEach(([c,L],i)=>{ const t=el('table'), th=el('thead'), tb=el('tbody'), tr=el('tr'); const logo=new Image(); logo.src=new URL((document.documentElement.dataset.amjVendor?'../':'./')+'documentos/amj-horizontal.png',location.href).href; logo.alt='A.M.J. Asset Maintenance. Just in time.';
    const cb=el('header'), tx=el('div'); tx.append(el('h1',null,'Listado de inmuebles'),el('p',null,F.nombre+' · '+c+' · '+L.length+(L.length===1?' inmueble':' inmuebles'))); cb.append(logo,tx); const s=el('section'); if(i) s.className='salto';
    ['Código','Dirección','Piso / puerta'].forEach(x=>tr.append(el('th',null,x))); th.append(tr); L.slice().sort((a,b)=>a.codigo.localeCompare(b.codigo)).forEach(p=>{ const q=pzPartes(p), r=el('tr'); r.append(el('td',null,p.codigo+(p.estado==='propietaria'?' *':p.estado==='pendiente'?' **':'')),el('td',null,q.calle),el('td',null,q.puerta||'—')); tb.append(r) });
    t.append(th,tb); s.append(cb,el('p','pzlf','Fuente: lista de pisos de AMJ a '+fcFecha(todayStr())+'.'),t,notas.cloneNode(true),el('footer',null,'ASSET MAINTENANCE JUST IN TIME')); hoja.append(s) });
  document.body.append(D); document.body.classList.add('pzl-on'); im.focus() }
function fcHistorial(F){ const c=el('section','card fcc'); c.style.marginBottom='14px'; c.append(el('h3',null,'Historial de cambios')); const H=F.historial||[]; if(!H.length) c.append(el('p','fcm','Todavía no hay cambios. Cada uno quedará aquí con su acuerdo y el botón para deshacerlo.'));
  H.forEach(x=>{ const w=el('div','fcr'), t=el('div','fch1'), n=x.dato==='piso'?'Piso '+(x.codigo||''):FC_NOM[x.dato]||x.dato; t.append(el('b',null,n+': '+(x.antes||'Sin dato')+' → '+(x.despues||'Sin dato')),el('span','fcn','Vale desde el '+fcFecha(x.vale_desde)+' · '+x.por+' · '+fmtT(x.en)+' · '+x.soporte)); w.append(t);
    if(x.deshecho_en) t.append(el('span','fcn re','Deshecho el '+fmtT(x.deshecho_en)+': '+x.deshecho_motivo)); else { const b=el('button','fcb','Deshacer'); b.type='button'; b.setAttribute('aria-label','Deshacer '+n);
      b.onclick=()=>fcVentana({titulo:'Deshacer: '+n,cliente:F.nombre,actual:x.despues,campos:()=>{},valor:()=>({}),rotuloTexto:'Motivo',ayudaTexto:'Por qué lo deshaces',minTexto:5,boton:'Deshacer cambio',pedir:(v,g,r,m)=>rpcW('amj_admin_ficha_deshacer',{p_id:x.id,p_motivo:m,p_guardar:g,p_revision:r})}); w.append(b) } c.append(w) });
  return c }


const SECS={
 comercial:['Comercial',()=>CM?cmLista():[el('div','empty','El servidor todavía no tiene los contactos.')]],
 hoy:['Hoy por zona',()=>{ const today=todayStr();
   const L=real().filter(o=>o.st!=='cancelled'&&(o.day===today||dayOf(o.ca)===today||dayOf(o.appt)===today||dayOf(o.sa)===today||dayOf(o.fa)===today||['on_way','in_progress'].includes(o.st)));
   const out=[kpis([[L.length,'órdenes de hoy'],[L.filter(o=>['on_way','in_progress'].includes(o.st)).length,'en camino o trabajando'],[L.filter(o=>o.st==='completed').length,'terminadas hoy'],[L.filter(o=>grp(o)==='new').length,'sin técnico']]),
     src('El mapa necesita las coordenadas de cada orden, que hoy el servidor no da al panel. Mientras tanto, las órdenes de hoy agrupadas por localidad.')];
   const byLoc={}; L.forEach(o=>{ const k=o.loc||'(sin localidad)'; (byLoc[k]=byLoc[k]||[]).push(o) });
   if(!L.length) out.push(card('Hoy',['Orden'],[], 'No hay órdenes para hoy.'));
   Object.keys(byLoc).sort().forEach(k=>out.push(card(k+' · '+byLoc[k].length,['Orden','Trabajo','Estado','Técnico','Cita'],
     byLoc[k].map(o=>({cells:['AMJ-'+o.ref+' · '+clName(o.cl),o.work+(o.piso?' ('+o.piso+')':''),statusBadge(o),o.tc||'Sin asignar',fmtT(o.appt)],onclick:()=>openDr(o)})))));
   return out }],
 tecnicos:['Técnicos',()=>{ const R=real(), list=(T||[]).filter(t=>!/prueba|NO ASIGNAR/i.test(t.name));
   const rows=list.map(t=>{ const mine=R.filter(o=>o.tid===t.id), done30=mine.filter(o=>o.st==='completed'&&daysAgo(o.fa)<=30);
     const mins=done30.reduce((a,o)=>a+(o.min||0),0), last=mine.filter(o=>o.fa).sort((a,b)=>new Date(b.fa)-new Date(a.fa))[0], now=mine.find(o=>o.st==='in_progress');
     const nm=el('div'); nm.append(el('div','t1',t.name),el('div','t2',t.email||'')); return [nm,...(ZN?[znSel(t)]:[]),badge(t.available?'Disponible':'No disponible',t.available?'ok':'no'),t.open_orders,now?'AMJ-'+now.ref+' · '+ago(now.sa):'—',done30.length,dur(mins||null),last?fmtD(last.fa):'—'] });
   return [kpis([[list.length,'técnicos aprobados'],[list.filter(t=>t.available).length,'disponibles ahora'],[list.reduce((a,t)=>a+Number(t.open_orders||0),0),'órdenes abiertas asignadas'],[R.filter(o=>o.st==='in_progress').length,'trabajando ahora']]),
     src('Técnicos aprobados en el servidor (sin cuentas de prueba ni de revisión de Google Play). Horas = cronómetro de la app en órdenes terminadas los últimos 30 días (sin los ajustes de horas que hace AMJ).'),
     ...(znMsg?[(()=>{ const m=el('div','repmsg',znMsg); m.setAttribute('role','status'); return m })()]:[]),
     card('Equipo',['Técnico',...(ZN?['Localidad']:[]),'Estado','Abiertas','Trabajando ahora','Terminadas 30 días','Horas 30 días','Último trabajo'],rows,T?'No hay técnicos aprobados.':'Cargando…')] }],
 pendientes:['Trabajos pendientes',()=>pdLista()],
 aprobaciones:['Presupuestos por aprobar',()=>apLista()],
 clientes:['Clientes y contratos',()=>{ const R=real().filter(o=>o.st!=='cancelled');
   const city=v=>{ v=(v||'').trim(); return v?v.toLowerCase().replace(/(^|[\s-])\S/g,m=>m.toUpperCase()):'(sin ciudad)' };
   const G={}, idx={}, grpOf=(cl,ci)=>{ const k=cl+'|'+ci; return G[k]=G[k]||{cl,ci,props:{}} };
   (CP||[]).forEach(a=>{ const code=a.client_code+'-'+a.code, ci=city(a.locality); const p={code,ad:a.address||'',ci,L:[]}; grpOf(a.client_code,ci).props[code]=p; idx[clName(a.client_code)+'|'+code.toUpperCase()]=p });
   R.forEach(o=>{ const k=(o.piso||o.ad||'(sin piso)'); const clave=clName(o.cl)+'|'+k.toUpperCase(); let p=idx[clave];
     if(!p){ const ci=city(o.loc); p={code:o.piso||'',ad:o.piso?(o.ad||''):k,ci,L:[]}; grpOf(o.cl,ci).props[k]=p; idx[clave]=p }
     p.L.push(o) });
   const grupos=Object.values(G);
   const codigos=[...new Set([...grupos.map(g=>clName(g.cl)),...(FC||[]).map(F=>F.codigo)])].sort((a,b)=>a.localeCompare(b));
   if(!codigos.length) return [el('div','empty',CP===null?'Cargando inmuebles…':'No hay clientes con inmuebles u órdenes.')];
   const nuevo=(FC||[]).some(F=>F.alta_clientes)?(()=>{ const w=el('div','fcdp clb'), b=el('button','go','Añadir cliente'); b.type='button'; b.onclick=clAbrir; w.append(b); return [w] })():[];
   return [...nuevo,...pestanasClientes.mostrar('clientes',codigos.map(codigo=>({codigo,nombre:(FC||[]).find(F=>F.codigo===codigo)?.nombre||codigo})),codigo=>{
     const seleccion=grupos.filter(g=>clName(g.cl)===codigo).sort((a,b)=>a.ci.localeCompare(b.ci));
     const pisos=seleccion.flatMap(g=>Object.values(g.props));
     const F=(FC||[]).find(x=>x.codigo===codigo);
     const out=[...(F&&FCE?[src('No se ha podido actualizar la ficha: se muestra la última lectura.')]:[]),...(F?fichaCliente(F):[src(FCE?'No se ha podido leer la ficha de contrato. Se vuelve a intentar en unos segundos.':'Este cliente aún no tiene ficha de contrato en el servidor.')]),kpis([[pzListo(F)?F.pisos.filter(p=>p.estado!=='baja').length:pisos.length,'Inmuebles'],[pisos.reduce((sum,p)=>sum+p.L.length,0),'Órdenes']]),src(RANGE)];
     if(pzListo(F)){ const en=new Set(F.pisos.map(p=>F.prefijo+'-'+p.codigo)); out.push(...pzSeccion(F,pisos.filter(p=>p.L.length&&!en.has((p.code||'').toUpperCase())))); return out }
     if(CP===null) out.push(src('Cargando el catálogo de inmuebles…'));
     seleccion.forEach(g=>{
     const P_=Object.values(g.props), conOrd=P_.filter(p=>p.L.length).length;
     const rows=P_.map(p=>{ const L=p.L, last=L.map(o=>o.fa||o.ca).sort().pop();
       return {n:L.length,c:p.code||p.ad,cells:[p.code||'—',p.ad||'—',p.ci,L.length,L.filter(o=>o.st==='completed').length,L.filter(o=>o.st!=='completed').length,L.length?dur(L.reduce((a,o)=>a+(o.min||0),0)||null):'—',L.length?fmtD(last):'—']} })
       .sort((a,b)=>b.n-a.n||a.c.localeCompare(b.c));
     out.push(card(clName(g.cl)+' · '+g.ci+' · '+P_.length+(P_.length===1?' inmueble':' inmuebles')+' · '+conOrd+' con órdenes',['Piso','Dirección','Ciudad','Órdenes','Terminadas','Abiertas','Horas','Última'],rows)) });
     return out
   })] }],
 gastos:['FINANCE · Gastos extra y pagos con factura',vistaGastos],
 recibidas:['Facturas recibidas',()=>FR?frLista():[el('div','empty','El servidor todavía no tiene el control de facturas.')]],
 correos:['Correos sin contestar',()=>CE?ceLista():[el('div','empty','El servidor todavía no vigila los correos.')]],
 banco:['Banco',()=>{if(BN&&!LOCAL){ const d=el('details'); d.id='bn-ant'; d.append(el('summary',null,'Bandeja de facturas, cierres y movimientos anteriores')); if(!ENSAYO) d.append(finBancoDirecto()); d.append(vistaSaldoBanco()); d.open=bnAnt; d.ontoggle=()=>{ bnAnt=d.open }; return [...bnLista(),...(ENSAYO?[]:[(()=>{ const z=el('div'); z.style.margin='14px 0'; z.append(controlPagos()); return z })()]),d] } const h=el('details');h.append(el('summary',null,'Consultar extracto histórico (no es el saldo actual)'),vistaSaldoBanco());return [...(!ENSAYO&&!LOCAL?[finBancoDirecto()]:[]),controlPagos(),h]}],
 ingresos:['FINANCE · por cliente',()=>{
   if(!ING) return [el('div','empty','Cargando FINANCE…')];
   repCtx(); repHilo();
   const CL=finDatos(), out=[...(!ENSAYO&&!LOCAL?[finPosicionVista(CL),finPanelCobros(),vistaSaldoSantanderActual()]:[]),finPrevision(CL)];
   if(!LOCAL)out.push(finExpedientesVista||(finExpedientesVista=finExpedienteReal(null)));
   if(window.AMJGestion?.financeSP){
     const sp=el('button','out','Spotahome · Expedientes de prueba');
     sp.onclick=()=>window.AMJGestion.financeSP();
     const sc=el('button','out','Spotahome · Seguimiento comercial');
     sc.onclick=()=>window.AMJGestion.comercialSP();out.push(sc,sp);
   }
   if(CL.length){
     const porCodigo=new Map(CL.map(c=>[c.cod,c]));
     const clientes=CL.map(c=>({codigo:c.cod,nombre:c.fi.nombre||c.cod}));
     const opciones=[...new Set([...(ING.clientes||[]),...(ING.fijos||[]).map(f=>f.cliente),...(ING.extras||[]).map(x=>x.cliente)])].sort((a,b)=>a.localeCompare(b));
     out.push(...pestanasClientes.mostrar('ingresos',clientes,codigo=>{
       const ficha=[];
       if(ingMsg){ const aviso=el('div','card',ingMsg); aviso.setAttribute('role','status'); ficha.push(aviso) }
       const formulario=ingPanel(opciones); if(formulario) ficha.push(formulario);
       ficha.push(finBloque(porCodigo.get(codigo)));
       return ficha;
     },{bloqueado:ingBusy,alCambiar:(anterior,siguiente)=>{
       if(ingForm) borradoresFin.set(anterior,ingForm); else borradoresFin.delete(anterior);
       ingForm=borradoresFin.get(siguiente)||null;
       borradoresFin.delete(siguiente);
       ingMsg=null;
     }}));
   }
   /* Control: ninguna orden con coste puede quedarse fuera de un cliente sin que se vea. */
   const conFicha=new Set(CL.map(C=>C.cod)), refCl={}; O.forEach(o=>{ refCl[Number(o.ref)]=o.test?null:clName(o.cl) });
   const fuera=(P||[]).filter(x=>x.finished_at&&!/prueba|NO ASIGNAR/i.test(x.technician||'')&&Object.values(OC_NOM).includes(refCl[Number(x.reference)])&&!conFicha.has(refCl[Number(x.reference)])&&Number(x.labor_total||0)+Number(x.materials_total||0)>0);
   if(fuera.length){ const t=el('div','card'); t.append(el('h3',null,'Órdenes fuera de contrato')); Object.values(OC_NOM).forEach(n=>{ const l=fuera.filter(x=>refCl[Number(x.reference)]===n); if(l.length) t.append(el('div',null,n+': '+l.length+(l.length===1?' orden':' órdenes')+' · '+eur(finLaborSum(l))+' de mano de obra sin IVA'+(n==='Sin cliente'?' ('+l.map(x=>'AMJ-'+x.reference).join(', ')+'). Abre cada una y elige de quién es.':''))) }); out.push(t) }
   const huerf=(P||[]).filter(x=>!Object.values(OC_NOM).includes(refCl[Number(x.reference)])&&x.finished_at&&!/prueba|NO ASIGNAR/i.test(x.technician||'')&&refCl[Number(x.reference)]&&!conFicha.has(refCl[Number(x.reference)])&&Number(x.labor_total||0)+Number(x.materials_total||0)>0);
   if(huerf.length){ const t=el('div','card'), m=el('div',null,'⚠ Hay '+huerf.length+' orden(es) con coste de técnicos de clientes sin ficha ('+[...new Set(huerf.map(x=>refCl[Number(x.reference)]))].join(', ')+'): '+eur(finLaborSum(huerf))+' de mano de obra sin IVA. Da de alta la ficha del cliente para que tenga su bloque.'); m.style.cssText='font-weight:600;color:var(--no,#b4232a)'; t.append(m); out.push(t) }
   if(!CL.length) out.push(el('div','empty','Todavía no hay ningún cliente con cuota, extras ni órdenes.'));
   return out }],
 pagos:['Pagos a técnicos',()=>{
   if(!P) return [el('div','empty','Cargando pagos…')];
   const rows=P.filter(x=>!/prueba|NO ASIGNAR/i.test(x.technician||'')).map(x=>{ const lt=x.labor_total==null?null:Number(x.labor_total), mt=x.materials_total==null?null:Number(x.materials_total);
     const lp=Number(x.labor_paid||0), mp=Number(x.materials_paid||0);
     /* El pendiente lo decide el servidor (pending_gross): es cero en las órdenes con factura externa
        y respeta las reglas de materiales del bloque 1. Solo si el servidor no lo diera se calcula aquí. */
     const pend=x.pending_gross!=null?Number(x.pending_gross):Math.max((lt||0)-lp,0)+Math.max((mt||0)-mp,0);
     return {...x, lt, mt, lp, mp, ext:x.external_invoice===true, gen:(lt||0)+(mt||0), paid:lp+mp, pend} });
   const byT={}; rows.forEach(r=>{ const k=r.technician||'(sin técnico)'; const g=byT[k]=byT[k]||{id:r.technician_id,n:0,gen:0,paid:0,pend:0,mpend:0,ext:0,last:null,vence:null}; if(CICLOS&&r.tech_left_at) g.baja=r.tech_left_at; if(CICLOS&&r.pend>0.004&&r.cycle_due&&(!g.vence||r.cycle_due<g.vence)) g.vence=r.cycle_due; g.n++; g.gen+=r.gen; g.paid+=r.paid; g.pend+=r.pend; if(r.ext) g.ext++; if(r.mt===null&&r.materials_needs_amj) g.mpend++; if(r.last_paid_at&&(!g.last||r.last_paid_at>g.last)) g.last=r.last_paid_at });
   const tot=rows.reduce((a,r)=>({gen:a.gen+r.gen,paid:a.paid+r.paid,pend:a.pend+r.pend}),{gen:0,paid:0,pend:0});
   const sel=el('select'); sel.style.cssText='border:1px solid var(--line);border-radius:9px;padding:8px 10px;font:inherit;margin-bottom:12px';
   sel.add(new Option('Todos los técnicos','')); Object.keys(byT).sort().forEach(k=>sel.add(new Option(conZ(k,byT[k].id),k))); sel.value=payT; sel.onchange=()=>{payT=sel.value;renderSec()};
   const channel=el('select');channel.setAttribute('aria-label','Canal de contratación');channel.style.cssText=sel.style.cssText;
   channel.add(new Option('Todos los canales',''));channel.add(new Option('Spotahome','SPOTAHOME'));channel.add(new Option('Otros canales','OTHER'));
   channel.value=payChannel;channel.onchange=()=>{payChannel=channel.value;renderSec()};
   const detail=rows.filter(r=>(!payT||r.technician===payT)&&(!payChannel||(r.spotahome_compensation?.origin==='SPOTAHOME'?'SPOTAHOME':'OTHER')===payChannel));
   const spRows=rows.filter(r=>r.spotahome_compensation?.origin==='SPOTAHOME');
   const avisos=[]; if(payMsg) { const a=el('div','card'); const t=el('div',null,payMsg.txt); t.style.cssText='font-weight:600'; a.append(t); avisos.push(a) }
   const formulario=payPanel(); if(formulario) avisos.push(formulario);
   if(payRep){ const rt=rows.filter(r=>r.technician===payRep);
     const volver=el('button','out','◀ Volver a pagos'); volver.style.marginLeft='0'; volver.onclick=()=>{ payRep=''; renderSec() };
     const imprimir=el('button','out','🖨 Imprimir / PDF'); imprimir.onclick=()=>window.print();
     const barra=el('div','repbar'); barra.append(volver,imprimir);
     if(!rt.length) return [barra, el('div','empty','Este técnico no tiene órdenes terminadas.')];
     return [barra, src('Informe del técnico, armado en el momento con los datos del servidor. Nada se guarda ni se duplica: cada vez que se abre, sale al día.'),
       payWrap([payInforme(payRep,rt)])] }
   const pendientesRevision=rows.filter(r=>pagoEnRevision(r)&&r.pend>0.004);
   const revCt=pendientesRevision.reduce((a,r)=>a+Math.round(100*r.pend),0);
   if(pendientesRevision.length) avisos.push(card('Revisar antes de liquidar · dentro del saldo contable',['Orden','Estimación','Motivo'],pendientesRevision.map(r=>({cells:['AMJ-'+r.reference,eur(r.pend),r.cotejo_pago?.nota||'Verificar el cruce bancario'],onclick:()=>{const o=O.find(o=>Number(o.ref)===Number(r.reference));if(o) openDr(o)}}))));
   return [kpis([[eur(tot.gen),'generado en órdenes (IVA incluido)'],[eur(tot.paid),'registrado en órdenes'],[eur(tot.pend),'pendiente contable de la app'],[eur(revCt/100),'incluido en el pendiente y en revisión']]),
     ...avisos,controlPagos(null,true),
     src('Órdenes terminadas (sin pruebas). Mano de obra = horas de la orden y tarifa asignada. Para las nuevas órdenes Spotahome, cuando existe factura se utiliza su reparto exacto de céntimos. Materiales = el importe validado del ticket, IVA incluido, sin sumar otro 21 % (regla desde el 21/11/2026; las órdenes anteriores conservan su importe). Pagos registrados = anotaciones del servidor, no prueba de ingreso o salida bancaria. En las nuevas órdenes Spotahome se indica aparte la evidencia bancaria de mano de obra. Pendiente = el que calcula el servidor: las órdenes facturadas por el técnico fuera de la app quedan a cero.'),
     card('Por técnico',['Técnico','Órdenes','Generado','Registrado','Pendiente contable'].concat(CICLOS?['Ciclo de pago vence']:[],['Factura externa','Materiales por revisar','Último pago','Informe']),
       Object.entries(byT).sort((a,b)=>b[1].pend-a[1].pend).map(([k,g])=>({cells:[g.baja?(()=>{ const d=el('span'); d.append(conZ(k,g.id)+' ',badge('Baja '+fmtD(g.baja),'no')); return d })():conZ(k,g.id),g.n,eur(g.gen),eur(g.paid),eur(g.pend)].concat(CICLOS?[g.baja?'En espera (de baja)':g.vence?(g.vence<todayStr()?badge('Vencido '+fmtD(g.vence),'no'):fmtD(g.vence)):'—']:[],[g.ext||'—',g.mpend||'—',g.last?fmtD(g.last):'—',
         (()=>{ const b=el('button',null,'Informe de trabajos'); b.style.cssText='border:1px solid var(--line);border-radius:8px;padding:6px 10px;font:inherit;font-size:12.5px;background:#fff;cursor:pointer;white-space:nowrap';
           b.onclick=ev=>{ ev.stopPropagation(); payRep=k; renderSec() }; return b })()]),onclick:()=>{payT=k;renderSec()}}))),
     card('Spotahome · costes ya incluidos en los totales generales',['Órdenes con remuneración','Mano de obra (IVA incluido)','Total pendiente de las órdenes'],[[spRows.length,eur(spRows.reduce((a,r)=>a+Number(r.lt||0),0)),eur(spRows.reduce((a,r)=>a+r.pend,0))]]),
     sel,channel,
     card('Detalle por orden'+(payT?' · '+payT:''),['Fecha','Orden','Técnico','Canal / tarifa','Horas','Mano de obra','Materiales','Total','Registrado','Estado','Evidencia bancaria','Transferencia'],
       detail.map(r=>[fmtD(r.finished_at),'AMJ-'+r.reference+(r.adjusted?' · horas ajustadas':'')+(r.ext?' · factura externa':(r.invoiced?' · facturada':'')),conZ(r.technician,r.technician_id)||'—',spPayLabel(r.spotahome_compensation),r.billable_minutes!=null?dur(r.billable_minutes):'—',r.lt===null?'Sin tarifa':eur(r.lt),
         r.mt===null?(r.materials_needs_amj?'Por revisar':'—'):eur(r.mt),eur(r.gen),eur(r.paid),
         payEstado(r),payBankLabel(r),
         (r.ext||r.pend<=0.004)?'—':(()=>{ const b=el('button',null,pagoEnRevision(r)?'Revisar':'Anotar'); b.style.cssText='border:1px solid var(--line);border-radius:8px;padding:6px 10px;font:inherit;font-size:12.5px;background:#fff;cursor:pointer';
           b.onclick=ev=>{ ev.stopPropagation(); payAbrir(r) }; return b })()]),'No hay órdenes.')] }],
 materiales:['Materiales y tickets',()=>{ const rc=((M&&M.receipts)||[]).filter(r=>!TEST.has(r.order_id)), od=((M&&M.orders)||[]).filter(x=>!TEST.has(x.id));
   return [kpis([[rc.length,'tickets por revisar'],[od.length,'órdenes con materiales pendientes de AMJ']]),
     src('Revisa los tickets y autoriza el importe de materiales en las órdenes que requieren una decisión de AMJ.'),
     ...(receiptApprovalStatus?[Object.assign(src(receiptApprovalStatus),{role:'status'})]:[]),
     ...matFalta(),
     card('Tickets por revisar',['Orden','Técnico','Proveedor','Fecha ticket','Total','Motivo','Acción'],rc.map(r=>['AMJ-'+r.reference,tcDe(r)||'—',r.vendor_name||'—',r.receipt_date?fmtD(r.receipt_date):'—',r.total!=null?Number(r.total).toFixed(2)+' €':'—',ticketMotivos(r.issues),receiptApprovalButton(r)]),'No hay tickets pendientes de revisar.'),
     card('Órdenes con materiales pendientes de AMJ',['Orden','Técnico','Terminada','Motivo','Acción'],od.map(x=>['AMJ-'+x.reference,tcDe(x)||'—',fmtD(x.finished_at),({NO_RECEIPT:'Sin ticket',NO_QUOTE:'Sin presupuesto de materiales',EXCEEDS_QUOTE:'Ticket supera lo presupuestado',RECEIPTS_PENDING:'Ticket por revisar'})[(x.materials_state||{}).reason]||(x.materials_state||{}).reason||'—',orderMaterialsAction(x)]),'No hay órdenes pendientes.'),
     card('Histórico de tickets (60 días)',['Orden','Técnico','Proveedor','Fecha ticket','Total ticket','Aceptado','Estado'],(RH||[]).map(r=>['AMJ-'+r.reference,tcDe(r)||'—',r.vendor_name||'—',r.receipt_date?fmtD(r.receipt_date):'—',r.total!=null?eur(r.total):'—',r.accepted_total!=null?eur(r.accepted_total):'—',badge(({approved:'Aprobado',validated:'Validado',rejected:'Rechazado',withdrawn:'Retirado',pending_review:'Por revisar'})[r.status]||r.status,r.status==='approved'||r.status==='validated'?'ok':(r.status==='pending_review'?'s-pending':'no'))]),RH?'No hay tickets en los últimos 60 días.':'Cargando…')] }],
 informes:['Informes',()=>{ if(!repDay) repDay=todayStr();
   const MS=repPer==='mes', QN=repPer==='qui', WK=repPer==='sem'||QN||MS, PW=MS?'mes':QN?'quincena':'semana', DELA=MS?'del mes':'de la '+PW, ADJ=MS?'mensual':QN?'quincenal':'semanal';
   const fichas=(ING?.fichas||[]).filter(f=>!repCl||f.codigo===repCodigoCli(repCl));
   const cierres=new Set(fichas.map(f=>Number(f.dia_cierre)||0)), diaCierre=fichas.length?Number(fichas[0].dia_cierre)||0:null;
   const cierreMes=(ym)=>{const ultimo=mesFin(ym);return diaCierre?ym+'-'+String(Math.min(diaCierre,+ultimo.slice(8))).padStart(2,'0'):ultimo};
   const ctl=el('div','repctl');
   const seg=el('div','seg'); [['dia','Diario'],['sem','Semanal'],['qui','Quincenal'],['mes','Final de servicio'],['tot','Total']].forEach(([k,t])=>{ const on=k!=='tot'; const b=el('button',repPer===k?'on':null,t+(on?'':' · por definir')); b.disabled=!on; b.onclick=()=>{ repPer=k; /* del 28 a fin de mes, el mensual abre el cierre que acaba de terminar (el del día 27), no el que empieza */ if(k==='mes'&&diaCierre&&+todayStr().slice(8)>diaCierre&&repDay.slice(0,7)===todayStr().slice(0,7)) repDay=todayStr().slice(0,8)+'01'; renderSec() }; seg.append(b) });
   const scl=el('select'); scl.append(new Option('Todos los clientes',''));
   const clientesFicha=(ING?.fichas||[]).map(f=>f.codigo==='HELPHOUSING'?'HELP':f.codigo);
   [...new Set([...real().map(o=>repCli(o)).filter(Boolean),...clientesFicha])].sort((x,y)=>clName(x).localeCompare(clName(y))).forEach(c=>scl.append(new Option(clName(c),c))); scl.value=repCl; scl.onchange=()=>{ repCl=scl.value; renderSec() };
   const dIn=el('input'); dIn.type='date'; dIn.value=repDay; dIn.max=todayStr(); dIn.onchange=()=>{ if(dIn.value){ repDay=dIn.value; renderSec() } };
   const addD=(d,n)=>{ const x=new Date(d+'T12:00:00'); x.setDate(x.getDate()+n); return x.toLocaleDateString('sv-SE') };
   const mv=n=>{ let v=addD(repDay,n); if(MS){const destino=mesMas(d1.slice(0,7),n<0?-1:1);v=cierreMes(destino);if(v>todayStr())v=todayStr()} if(QN){ const dd=+repDay.slice(8), a=repDay.slice(0,8); v=n<0?addD(a+(dd<=15?'01':'16'),-1):(dd<=15?a+'16':addD(a+'28',4).slice(0,8)+'01') } if(v<=todayStr()||n<0){ repDay=v>todayStr()?todayStr():v; renderSec() } };
   const st=WK?7:1, prev=el('button','out',MS?'◀ Mes anterior':QN?'◀ Quincena anterior':WK?'◀ Semana anterior':'◀ Día anterior'), next=el('button','out',MS?'Mes siguiente ▶':QN?'Quincena siguiente ▶':WK?'Semana siguiente ▶':'Día siguiente ▶'); prev.onclick=()=>mv(-st); next.onclick=()=>mv(st); prev.style.marginLeft=next.style.marginLeft='0';
   const pr=el('button','out','🖨 Imprimir / PDF'); pr.onclick=()=>window.print();
   const bVer=el('button','out'), bEnv=el('button','out'), bBack=el('button','out','◀ Volver a seleccionar'); bVer.style.marginLeft=bEnv.style.marginLeft=bBack.style.marginLeft='0';
   let selN=()=>0; const updSel=()=>{ const n=selN(); bVer.textContent='👁 Ver ('+n+')'; bEnv.textContent='✉ Enviar por email ('+n+')'; bVer.disabled=bEnv.disabled=!n };
   bVer.onclick=()=>{ if(WK||INF_SRV) repAuto='vista'; repView=true; repMsg=''; renderSec() }; bBack.onclick=()=>{ repView=false; repMsg=''; renderSec() };
   bEnv.onclick=()=>{ repMsg=''; if(!repView){ repView=true; repAuto=true; renderSec(); return } repSendOpen() };
   if(repAuto && !WK && !INF_SRV){ repAuto=false; setTimeout(repSendOpen,0) }
   const row=el('div','repbar'); if(repView) { row.append(bBack); if(WK||INF_SRV){const ver=el('button','out','Ver PDF');ver.onclick=()=>repSendOpen(true);row.append(ver)} row.append(bEnv) } else{ /* C1 (08/12/2026): informe de UNA orden = informe diario de su día con solo esa orden marcada (misma revisión del servidor) */ const oIn=el('input'); oIn.type='text'; oIn.inputMode='numeric'; oIn.placeholder='AMJ-…'; oIn.size=7; oIn.title='Número de la orden'; oIn.setAttribute('aria-label','Número de la orden'); const oB=el('button','out','📄 Informe de una orden'); oB.style.marginLeft='0'; oB.onclick=()=>repUna(Number(String(oIn.value).replace(/\D/g,''))); oIn.onkeydown=ev=>{ if(ev.key==='Enter') oB.click() }; row.append(scl,prev,dIn,next,bVer,bEnv,oIn,oB) }; ctl.append(seg,row);
   if(WK) for(const [key,titulo] of [['actividad','Actividad'],['costes','Coste']]){
     const label=el('label',null,titulo+' '),control=el('select');
     control.append(new Option('Líneas','lineas'),new Option('Columnas','columnas'));
     control.value=vistaGraficos[key];control.onchange=()=>{vistaGraficos[key]=control.value};
     label.append(control);row.append(label);
   }
   if(repMsg) ctl.append(el('div','repmsg',repMsg));
   repEns(); { const eb=repEnsBox(); if(eb) ctl.append(eb) } repPend(); if(PEND&&PEND.length){ const pb=el('div','repmsg reppend'), b=el('button','out','Ver y retomar'); b.onclick=repPendOpen; pb.append(document.createTextNode((PEND.length===1?'Hay 1 envío de informe sin confirmar. ':'Hay '+PEND.length+' envíos de informes sin confirmar. ')),b); ctl.append(pb) }
   { const lr=el('a','rpmlk','Registro de envíos'); lr.href='#'; lr.id='represg'; lr.onclick=ev=>{ ev.preventDefault(); repPendOpen() }; row.append(lr,documentosAMJ.plantilla()) }
   /* periodo */
   let d0=repDay, d1=repDay; if(WK){ const wd=(new Date(repDay+'T12:00:00').getDay()+6)%7; d0=addD(repDay,-wd); d1=addD(d0,6) }
   /* Mensual = cierre de facturación del día 27 (Antonio, 27/11/2026): del 28 del mes anterior al 27 del mes. Del 28 en adelante ya es el mes siguiente. */
   if(MS){
     if(!fichas.length || cierres.size>1) return [ctl,src(!fichas.length?'Pendiente de cargar la ficha contractual en FINANCE.':'Selecciona un cliente para consultar su periodo de cierre.')];
     let ym=repDay.slice(0,7); if(repDay>cierreMes(ym))ym=mesMas(ym,1);
     d0=addD(cierreMes(mesMas(ym,-1)),1);d1=cierreMes(ym);
   }
   if(QN){ const a=repDay.slice(0,8); if(+repDay.slice(8)<=15){ d0=a+'01'; d1=a+'15' } else { d0=a+'16'; d1=addD(addD(a+'28',4).slice(0,8)+'01',-1) } }
   const fd=(d,o)=>new Date(d+'T12:00:00').toLocaleDateString('es-ES',o);
   const per=MS?(m=>m.charAt(0).toUpperCase()+m.slice(1))(fd(d1,{month:'long',year:'numeric'}))+' · del '+fd(d0,{day:'numeric',month:'long'})+' al '+fd(d1,{day:'numeric',month:'long'}):WK?((QN?(d0.slice(8)==='01'?'1.ª':'2.ª')+' quincena · del ':'Semana del ')+fd(d0,{day:'numeric',month:'long'})+' al '+fd(d1,{day:'numeric',month:'long',year:'numeric'})):(()=>{ const f=fd(repDay,{weekday:'long',day:'numeric',month:'long',year:'numeric'}); return f.charAt(0).toUpperCase()+f.slice(1) })();
   const dcL=d1>todayStr()?todayStr():d1, LA=real().filter(o=>{ if(!repCli(o)) return false; /* orden fuera de cliente (p. ej. AMJ-423): no va en ningún informe */ if(repCl&&repCli(o)!==repCl) return false; const c=repCierreAl(o,dcL); return !!c&&repEstadoAl(o,dcL)!=='cancelada'&&dayOf(c.t)>=d0&&dayOf(c.t)<=dcL }).map(o=>{ const c=repCierreAl(o,dcL); return c.t===o.fa?o:Object.assign({},o,{fa:c.t}) }).sort((x,y)=>new Date(x.fa)-new Date(y.fa)||x.ref-y.ref);
   /* también los clientes con actividad anterior aunque no tengan cierres en el periodo: su informe (a cero) debe poder consultarse */
   const wcl=[...new Set((WK?real().filter(o=>repCli(o)&&o.st!=='cancelled'&&dayOf(o.ca)<=d1&&(!repCl||repCli(o)===repCl)):LA).map(o=>repCli(o)).concat(LA.map(o=>repCli(o)),WK?clientesFicha.filter(c=>!repCl||c===repCl):[]))].sort((x,y)=>clName(x).localeCompare(clName(y)));
   selN=()=>WK?wcl.filter(c=>repSelW.has(c)).length:LA.filter(o=>repSel.has(o.id)).length;
   if(repView&&!selN()) repView=false;
   const L=repView?LA.filter(o=>repSel.has(o.id)):LA, SEL=!repView; updSel();
   const wrap=docs=>{ const w=el('div','repdoc rfw'); docs.forEach(d=>w.append(d)); return w };
   if(WK){ repEnsure(LA.map(o=>o.id)); repCtx(); repHilo(); repPers();
     if(repView){
       const clientes=wcl.filter(c=>repSelW.has(c)), ordenes=LA.filter(o=>clientes.includes(repCli(o)));
       const contenedor=wrap(clientes.map(cl=>{
         const seleccion=ordenes.filter(o=>repCli(o)===cl), doc=el('div','rf');
         doc._rep={cl,cname:clName(cl),one:true,tipo:ADJ,per,d0,d1,dc:dcL,mat:true,
           ids:seleccion.map(o=>o.id),refs:seleccion.map(o=>o.ref)};
         return doc;
       }));
       contenedor.hidden=true;
       const listo=CTX && ordenes.every(o=>o.id in MED && o.id in MAT);
       if(repAuto && (listo || CTX===null || repMsg)){
         const ver=repAuto==='vista';repAuto=false;setTimeout(()=>repSendOpen(ver),0)
       }
       const avisoMateriales=repMatCheck(ordenes);
       return [ctl,...(avisoMateriales?[avisoMateriales]:[]),src(clientes.map(clName).join(' · ')+' · '+per+(listo?'':' · Comprobando datos del informe…')),contenedor]
     }
     const card=el('div','repdoc'); card.append(el('h3','reph3','Informe '+ADJ+' · '+per));
     const tb=el('table','reptb sel wk'), hr=el('tr'); ['','Cliente','Órdenes finalizadas','Inmuebles identificados','Materiales registrados con IVA'].forEach((h,i)=>hr.append(el('th',i?null:'ck',h))); const th=el('thead'); th.append(hr); const bd=el('tbody');
     if(!wcl.length){ const r=el('tr'), e=el('td','empty','No hay órdenes terminadas '+(MS?'este mes':'esta '+PW)+'.'); e.colSpan=5; r.append(e); bd.append(r) }
     wcl.forEach(c=>{ const G=LA.filter(o=>repCli(o)===c), r=el('tr'), k=el('td','ck'), ck=el('input'); ck.type='checkbox'; ck.checked=repSelW.has(c); ck.onchange=()=>{ ck.checked?repSelW.add(c):repSelW.delete(c); updSel() }; k.append(ck);
       r.append(k,el('td','b',clName(c)),el('td',null,String(G.length)),el('td',null,G.every(o=>CTX&&CTX[o.id])?String(repCuentaInmuebles(G)):'…'),el('td',null,repMatListo(G)&&G.every(o=>o.id in MAT)?eur2(G.reduce((a,o)=>a+repMat(o).reduce((x,m)=>x+Number(m.total||0),0),0)):'…')); bd.append(r) });
     tb.append(th,bd); card.append(tb);
     return [ctl,src('Informe '+ADJ+' completo de cada cliente, con todos los trabajos '+DELA+(MS?' y sus KPI':'')+'. Marca la casilla del cliente y pulsa «Ver» para verlo como lo recibirá, o «Enviar por email».'),card] }
   if(repView){ repEnsure(L.map(o=>o.id)); repCtx(); repHilo(); repPers(); const cs=new Set(L.map(o=>repCli(o))); const out=[ctl]; if(cs.size>1) out.push(el('div','repmsg','Has marcado órdenes de '+cs.size+' clientes distintos: para enviar, marca solo las de un cliente.')); if(INF_SRV){   /* 13/12 (beta): como en el semanal, la vista es el PDF que genera el servidor (el mismo que recibe el cliente) */
       const dr=repFmt(L,repDay,repDay,false), cont=wrap([dr]); cont.hidden=true; const R0=dr._rep||{}, listo=CTX && !R0.cargando && L.every(o=>o.id in MED && o.id in MAT);   /* espera a todo lo que carga el servidor: contexto, periodos, cupo, fotos y materiales */
       if(repAuto && (listo || CTX===null || (R0.bloqueo && !R0.cargando))){ repMsg=null; const ver=repAuto==='vista'; repAuto=false; setTimeout(()=>repSendOpen(ver),0) }
       out.push(src(listo?'Así lo verá el cliente: es el PDF que genera el servidor con las órdenes que has marcado.':'Cargando las fotos y los datos de las órdenes marcadas…'),cont); return out }
     out.push(src('Así lo verá el cliente: solo las órdenes que has marcado.'),wrap([repFmt(L,repDay,repDay,false)])); return out }
   repEnsure(L.map(o=>o.id)); if(INF_SRV) repCtx();   /* 13/12 (beta): el texto para el cliente viene del contexto del servidor */
   const doc=el('div','repdoc'); const hd=el('div','rephd'); const lg=document.querySelector('.brand img'); if(lg){ const im=el('img'); im.src=lg.src; im.alt='AMJ'; hd.append(im) }
   const tt=el('div'); tt.append(el('h2',null,(WK?'Informe semanal':'Informe diario')+(repCl?' · '+clName(repCl):'')),el('div','repsub',per+' · '+L.length+(L.length===1?' orden terminada':' órdenes terminadas')+(SEL?' · marca las que quieres ver y enviar':''))); hd.append(tt); doc.append(hd);
   const loaded=L.every(o=>o.id in MAT);
   const matTot=L.reduce((a,o)=>a+(MAT[o.id]||[]).reduce((x,m)=>x+Number(m.total||0),0),0);
   if(WK){ /* resumen */
     const vis=new Set(L.filter(o=>repInm(o)&&o.sa).map(o=>repInm(o)+'|'+dayOf(o.sa))).size;
     const box=el('div','repkp'); const k=(v,t)=>{ const d=el('div'); d.append(el('b',null,v),el('span',null,t)); box.append(d) };
     k(String(L.length),'órdenes terminadas'); k(String(vis),'visitas (piso + día)'); k(loaded?eur2(matTot):'…','materiales declarados por el técnico');

     doc.append(box); if(repCl==='HELP') doc.append(el('div','repnote',INF_SRV?'Cupo: cada orden de trabajo cuenta como 1 aviso, del 1 al último día de cada mes. Los trabajos aprobados con presupuesto no gastan aviso.':'Cupo: 1 inmueble + día de inicio = 1 aviso (mismo criterio que el control de avisos).')) }
   /* tabla de órdenes */
   doc.append(el('h3','reph3',WK?'Órdenes terminadas':'Intervenciones'));
   const tb=el('table','reptb'+(SEL?' sel':'')), thr=el('tr'); const cks=[]; if(SEL){ const h=el('th','ck'), all=el('input'); all.type='checkbox'; all.title='Marcar todas'; all.checked=L.length>0&&L.every(o=>repSel.has(o.id)); all.onchange=()=>{ L.forEach(o=>all.checked?repSel.add(o.id):repSel.delete(o.id)); cks.forEach(c=>c.checked=all.checked); updSel() }; h.append(all); thr.append(h) } (WK?['Fecha','Orden','Cliente','Código piso','Informe técnico y fotos']:['Orden','Cliente','Código piso','Informe técnico y fotos']).forEach(h=>thr.append(el('th',null,h))); const th=el('thead'); th.append(thr); tb.append(th); const bd=el('tbody');
   if(!L.length){ const tr=el('tr'), td=el('td','empty',WK?'No hay órdenes terminadas esta semana.':'No hay órdenes terminadas este día.'); td.colSpan=(WK?5:4)+(SEL?1:0); tr.append(td); bd.append(tr) }
   L.forEach(o=>{ const tr=el('tr'); const r=el('td'); const xc=CTX&&CTX[o.id], tc=INF_SRV?(xc&&xc.texto_cliente):o.report;   /* 13/12 (beta): el texto que verá el cliente */
     const tx=el('div',tc?null:'muted',tc?(tc+(INF_SRV&&xc.pendiente_cliente?'\nPendiente: '+xc.pendiente_cliente:'')):(INF_SRV?'Texto para el cliente en redacción por el servidor…':'(El técnico no escribió informe)')); tx.style.whiteSpace='pre-wrap'; r.append(tx,repPhotos(o));
     if(SEL){ const c=el('td','ck'), ck=el('input'); ck.type='checkbox'; ck.checked=repSel.has(o.id); ck.onchange=()=>{ ck.checked?repSel.add(o.id):repSel.delete(o.id); updSel() }; cks.push(ck); c.append(ck); tr.append(c) }
     if(WK) tr.append(el('td','nwr',fd(dayOf(o.fa),{day:'2-digit',month:'2-digit'})));
     tr.append(el('td','b','AMJ-'+o.ref),el('td',null,clName(repCli(o))),el('td','b',o.piso||o.ad||'—'),r); bd.append(tr) });
   tb.append(bd); doc.append(tb);
   /* materiales (semanal) */
   if(WK){ doc.append(el('h3','reph3','Materiales declarados por el técnico en la app'));
     const mt=el('table','reptb mat'), mh=el('tr'); ['Orden','Material','Cant.','Precio unid.','Base','IVA','Total'].forEach(h=>mh.append(el('th',null,h))); const mth=el('thead'); mth.append(mh); mt.append(mth); const mb=el('tbody');
     const withM=L.filter(o=>(MAT[o.id]||[]).length);
     if(!loaded){ const tr=el('tr'),td=el('td','empty','Cargando materiales…'); td.colSpan=7; tr.append(td); mb.append(tr) }
     else if(!withM.length){ const tr=el('tr'),td=el('td','empty','Esta semana no se han declarado materiales.'); td.colSpan=7; tr.append(td); mb.append(tr) }
     withM.forEach(o=>{ const M=MAT[o.id]; M.forEach((m,i)=>{ const tr=el('tr'); tr.append(el('td','b',i?'':'AMJ-'+o.ref+' · '+(o.piso||'')),el('td',null,m.description||'—'),el('td','r',String(Number(m.quantity||0))),el('td','r',eur2(m.unit_price)),el('td','r',eur2(m.subtotal)),el('td','r',eur2(m.iva)),el('td','r',eur2(m.total))); mb.append(tr) });
       const s=el('tr','sub'); const c=el('td',null,'Subtotal AMJ-'+o.ref); c.colSpan=4; s.append(c,el('td','r',eur2(M.reduce((a,m)=>a+Number(m.subtotal||0),0))),el('td','r',eur2(M.reduce((a,m)=>a+Number(m.iva||0),0))),el('td','r',eur2(M.reduce((a,m)=>a+Number(m.total||0),0)))); mb.append(s) });
     if(loaded&&withM.length){ const all=withM.flatMap(o=>MAT[o.id]); const t=el('tr','tot'); const c=el('td',null,'TOTAL MATERIALES DE LA SEMANA'); c.colSpan=4; t.append(c,el('td','r',eur2(all.reduce((a,m)=>a+Number(m.subtotal||0),0))),el('td','r',eur2(all.reduce((a,m)=>a+Number(m.iva||0),0))),el('td','r',eur2(all.reduce((a,m)=>a+Number(m.total||0),0)))); mb.append(t) }
     mt.append(mb); doc.append(mt, el('div','repnote','Materiales declarados por los técnicos.'));
     /* abiertas */
     const open=real().filter(o=>!['completed','cancelled'].includes(o.st)&&(!repCl||repCli(o)===repCl)&&dayOf(o.ca)<=d1);
     if(open.length){ doc.append(el('h3','reph3','Órdenes abiertas al cierre de la semana')); const ot=el('table','reptb'), oh=el('tr'); ['Orden','Código piso','Trabajo','Estado'].forEach(h=>oh.append(el('th',null,h))); const oth=el('thead'); oth.append(oh); ot.append(oth); const ob=el('tbody');
       open.forEach(o=>{ const tr=el('tr'); tr.append(el('td','b','AMJ-'+o.ref),el('td','b',o.piso||o.ad||'—'),el('td',null,o.work),el('td',null,(STATUS[o.st]||[o.st])[0])); ob.append(tr) }); ot.append(ob); doc.append(ot) } }
   doc.append(el('div','repft','ASSET MAINTENANCE · JUST IN TIME'));
   return [ctl,src(repView?'Así lo verá el cliente: solo las órdenes que has marcado.':'MAQUETA con datos reales (solo lectura): órdenes reales terminadas en el periodo, sin pruebas. Marca con la casilla las órdenes que quieres ver y enviar. Las fotos son las verificadas de cada orden; pulsa una para verla en grande.'),doc] }],
 kpi:['KPI',()=>{
   /* Todo en una sola página: sin pestañas ni clics para ver información relacionada. */
   const now=Date.now(), DAY=864e5;
   const inPer=s=>{ if(!s) return false; const t=new Date(s).getTime(); if(kpiDays==='custom'){ const a=kpiFrom?new Date(kpiFrom).getTime():-Infinity, b=kpiTo?new Date(kpiTo).getTime()+DAY:Infinity; return t>=a&&t<b } return kpiDays==='all'||now-t<=kpiDays*DAY };
   const R=real(), P_=R.filter(o=>inPer(o.ca)), done=P_.filter(o=>o.st==='completed'), canc=P_.filter(o=>o.st==='cancelled');
   const hrs=(a,b)=>(new Date(b)-new Date(a))/36e5, avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
   const fmtH=h=>h===null?'—':(h<24?h.toFixed(1)+' h':(h/24).toFixed(1)+' d');
   const tAt=avg(done.filter(o=>o.sa).map(o=>hrs(o.ca,o.sa))), tRes=avg(done.filter(o=>o.fa).map(o=>hrs(o.ca,o.fa)));
   const RVp=(RV||[]).filter(r=>inPer(r.created_at)), stars=avg(RVp.map(r=>Number(r.stars)));
   const open=R.filter(o=>!['completed','cancelled'].includes(o.st));
   const openDays=open.reduce((a,o)=>a+(now-new Date(o.ca))/DAY,0);
   const offHours=P_.filter(o=>{ const d=new Date(o.ca), h=Number(d.toLocaleString('en-GB',{timeZone:TZ,hour:'2-digit',hour12:false})), wd=d.toLocaleDateString('en-GB',{timeZone:TZ,weekday:'short'}); return h<8||h>=20||wd==='Sat'||wd==='Sun' });
   const sec=(t)=>{ const h=el('div',null,t); h.style.cssText='font-weight:700;font-size:13px;margin:14px 0 8px;color:var(--navy)'; return h };
   // selector de periodo
   const seg=el('div','seg'); [['all','Todo'],[30,'Últimos 30 días'],[90,'Últimos 90 días'],['custom','Personalizado']].forEach(([d,l])=>{ const b=el('button',kpiDays===d?'on':'',l); b.onclick=()=>{kpiDays=d;renderSec()}; seg.append(b) });
   if(kpiDays==='custom'){ ['kpiFrom','kpiTo'].forEach((k,i)=>{ const inp=el('input'); inp.type='date'; inp.value=(i?kpiTo:kpiFrom)||''; inp.style.cssText='border:1px solid var(--line);border-radius:9px;padding:6px 8px;font:inherit'; inp.onchange=()=>{ if(i) kpiTo=inp.value; else kpiFrom=inp.value; renderSec() }; seg.append(inp) }) }
   const out=[seg,
     sec('En el periodo'),kpis([[P_.length,'órdenes en el periodo'],[done.length+(P_.length?' ('+Math.round(100*done.length/P_.length)+' %)':''),'resueltas'],[canc.length,'canceladas'],[fmtH(tAt),'t. medio hasta empezar'],[fmtH(tRes),'t. medio hasta terminar'],[stars===null?'—':stars.toFixed(1)+' ★ ('+RVp.length+')','valoración media']]),
     sec('Ahora mismo'),kpis([[open.length,'activas'],[open.filter(o=>grp(o)==='new').length,'sin técnico'],[open.filter(o=>grp(o)==='pend').length,'esperando al técnico'],[open.filter(o=>['on_way','in_progress'].includes(o.st)).length,'en camino o trabajando'],[open.filter(o=>o.tags.some(t=>t[0]!=='test')).length,'activas con aviso'],[openDays.toFixed(1)+' d','total días sin resolver'],[open.length?(openDays/open.length).toFixed(1)+' d':'—','media días por orden abierta']]),
     sec('Seguimiento'),kpis([[offHours.length,'creadas fuera de horario (antes de 8, después de 20 o fin de semana)'],[P_.filter(o=>has(o,'piso')).length,'varias órdenes en un piso el mismo día'],[P_.filter(o=>has(o,'long')).length,'más de 4 h de trabajo'],[P_.filter(o=>has(o,'dup')).length,'duplicadas canceladas'],[done.reduce((a,o)=>a+(o.min||0),0)?dur(done.reduce((a,o)=>a+(o.min||0),0)):'—','horas de trabajo (cronómetro)']])];
   // flujo temporal
   const days={}; const add=(s,k)=>{ if(!s) return; const d=dayOf(s); if(!inPer(s)) return; (days[d]=days[d]||{c:0,a:0,r:0,x:0})[k]++ };
   R.forEach(o=>{ add(o.ca,'c'); add(o.sa,'a'); if(o.st==='completed') add(o.fa,'r'); if(o.st==='cancelled') add(o.ca,'x') });
   out.push(lineChart('Flujo temporal de órdenes',days,[['c','Creadas','#13385f'],['a','Atendidas (empezadas)','#1b8fd9'],['r','Resueltas','#16a36a'],['x','Canceladas (día de creación)','#d33']]));
   // donuts
   const cnt=(list,key)=>{ const m={}; list.forEach(o=>{ const k=key(o)||'—'; m[k]=(m[k]||0)+1 }); return Object.entries(m).sort((a,b)=>b[1]-a[1]) };
   const cap=s=>s?s.charAt(0).toUpperCase()+s.slice(1).toLowerCase():s;
   const grid=el('div'); grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:14px;margin-top:14px';
   grid.append(donut('Por estado (activas ahora)',cnt(open,o=>(STATUS[o.st]||[o.st])[0])),donut('Por cliente',cnt(P_,o=>clName(o.cl))),donut('Por ciudad',cnt(P_,o=>cap(o.loc))),donut('Por servicio',cnt(P_,o=>o.sv)));
   out.push(grid);
   // carga por técnico
   const byT={}; P_.forEach(o=>{ const k=o.tc||'Sin asignar'; const g=byT[k]=byT[k]||{a:0,r:0,x:0,m:0}; if(o.st==='completed'){g.r++; g.m+=o.min||0} else if(o.st==='cancelled') g.x++; else g.a++ });
   out.push(barChart('Carga por técnico (órdenes del periodo)',byT));
   // valoraciones
   out.push(card('Valoraciones del periodo',['Orden','Cliente','Técnico','Valoración','Fecha','Comentario'],RVp.map(r=>['AMJ-'+r.reference,r.customer||'—',tcDe(r)||'—','★'.repeat(Number(r.stars))+'☆'.repeat(5-Number(r.stars)),fmtD(r.created_at),r.comment||'—']),RV?'No hay valoraciones en el periodo.':'Cargando…'));
   out.push(src('Datos reales del servidor, sin órdenes de prueba. «Hasta empezar» = de creada a iniciada; «hasta terminar» = de creada a finalizada. Severidad, prioridad, subcategoría, reabiertas y pool no existen en AMJ y no se muestran.'));
   return out }],
 avisos:['Avisos de clientes',()=>avSeccion()],
 alertas:['Alertas',()=>alertasAcc()],
 estado:['Estado de AMJ',()=>estadoAmj()]
};
function renderSec(modo){ avCuenta();
  [['navfr',FR,'recibidas','frn',()=>frDe('rojo').length+frDe('amarillo').length],['navce',CE,'correos','cen',()=>CE.correos.length]].forEach(([i,D,v,q,f])=>{ const b=$(i); if(!b) return; const x=$('seccion-movil')?.querySelector('option[value='+v+']'); b.hidden=!D; if(x) x.hidden=x.disabled=!D; const m=D?f():0; $(q).textContent=m?String(m):'' });
  const n=alMias().length; $('alertn').textContent=n?String(n):''; { const b=$('navea'); if(b){ b.hidden=!EA; const q=$('seccion-movil')?.querySelector('option[value=estado]'); if(q) q.hidden=q.disabled=!EA } } { const m=((PD||{}).pendientes||[]).filter(x=>x.abierto).length, b=$('navpd'); if(b){ b.hidden=!PD; const q=$('seccion-movil')?.querySelector('option[value=pendientes]'); if(q) q.hidden=q.disabled=!PD; $('pdn').textContent=m?String(m):'' } { const nc=$('navcm'); if(nc){ nc.hidden=!CM; const o=$('seccion-movil')?.querySelector('option[value=comercial]'); if(o) o.hidden=o.disabled=!CM; const n3=CM?cmL().filter(cmToca).length:0; $('cmn').textContent=n3?String(n3):''; } } const z=$('navap'); if(z){ const n2=apCasos().filter(c=>/espera|pedir|extra/.test(c.grupo)).length, q2=$('seccion-movil')?.querySelector('option[value=aprobaciones]'); z.hidden=!AP; if(q2) q2.hidden=q2.disabled=!AP; $('apn').textContent=n2?String(n2):'' } }
  const isO=sec==='ordenes'; $('sec-ordenes').hidden=!isO; $('sec-other').hidden=isO;let firma=null;
  if(sec!=='ingresos') finVistaFirma=null;
  if(isO){if(modo!=='auto'){fillFilters();render()}return}
  if(modo==='auto'&&sec==='avisos'&&avVista&&AV&&$('obody').contains(avCaja)){ avVista.recarga(AV); return }   // no se repinta: se perdería lo que se está escribiendo
  if(modo==='auto'&&sec!=='ingresos'&&secFirma&&secFirma===firmaDatos()){ if(sec==='banco') refrescarBancoProgramado(); if(sec==='banco'||sec==='pagos') refrescarControl(); if(sec==='informes') repEns(); return }
  if(sec==='ingresos'){
    if(modo==='auto'&&ingForm)return;
    firma=firmaFinance();
    if(modo==='auto'&&firma===finVistaFirma){refrescarFinanceDetalles();return}
  }
  const abiertos=sec==='ingresos'?[...$('obody').querySelectorAll('details[open] > summary')].map(e=>e.textContent):[];
  const [title,fn]=SECS[sec]; $('otitle').textContent=title; const b=$('obody'), focoPestana=b.contains(document.activeElement)&&document.activeElement.getAttribute('role')==='tab';
  if(!lastOk){ b.replaceChildren(el('div','empty','Cargando datos del servidor…')); return }
  const enBusca=sec==='comercial'&&document.activeElement?.matches?.('.cmb input')?document.activeElement.selectionStart:null, nodos=fn();if(sec==='informes'&&!repView){ const L=ieLista(), q=((IE||{}).cambiadas||[]).filter(c=>!c.como).length; if(q){ const a=el('div','repmsg'); a.append((q===1?'1 orden ha cambiado':q+' órdenes han cambiado')+' después de enviar su informe. ',ieBt('Ver qué hacer',()=>document.getElementById('ie')?.scrollIntoView({behavior:'smooth'}))); nodos.splice(1,0,a) } nodos.push(...L) }if(WARN)nodos.unshift(el('div','banner',WARN));b.replaceChildren(...nodos);secFirma=firmaDatos();if(enBusca!==null){const z=b.querySelector('.cmb input');z?.focus();z?.setSelectionRange(enBusca,enBusca)}if(sec==='ingresos'){finVistaFirma=firma;refrescarFinanceDetalles()}
  if(abiertos.length)for(const e of b.querySelectorAll('details > summary'))if(abiertos.includes(e.textContent))e.parentElement.open=true;
  if(focoPestana) b.querySelector('[role="tab"][aria-selected="true"]')?.focus({preventScroll:true});
}

/* ---------- Nueva orden (MAQUETA: no escribe nada en el servidor) ---------- */
const NW={};
function nwCity(v){ v=(v||'').trim(); return v?v.toLowerCase().replace(/(^|[\s-])\S/g,m=>m.toUpperCase()):'' }
async function nwOpen(){
  const modal=$('nw'), body=$('nwbody'), foot=$('nwfoot'), notice=modal.querySelector('.mq');
  modal.hidden=false; notice.hidden=true; body.replaceChildren(); foot.replaceChildren();
  const status=el('div','sum','Cargando el acceso de coordinación…');
  body.append(status);
  const demo=el('button',null,'Ver simulación');
  demo.onclick=()=>{ notice.hidden=false; nwForm() };
  foot.append(demo);
  try{
    const destination=new URL(await rpc('amj_admin_entrada_ordenes',{}));
    if(destination.origin!=='https://airtable.com'||!/^\/app[A-Za-z0-9]{14}\/tbl[A-Za-z0-9]{14}$/.test(destination.pathname)) throw new Error('Ruta de alta inválida');
    if(!body.contains(status)) return;
    status.textContent='Selecciona el piso en Airtable, anota la incidencia y marca «Crear orden en app». La ficha mostrará el número AMJ para seguir la orden en el Panel.';
    const link=el('a','go','Registrar aviso en Airtable');
    link.href=destination.href; link.target='_blank'; link.rel='noopener noreferrer';
    foot.prepend(link);
  }catch(error){
    if(!body.contains(status)) return;
    status.textContent='No se ha podido cargar el acceso de coordinación.';
    const retry=el('button','go','Reintentar'); retry.onclick=nwOpen; foot.prepend(retry);
  }
}
function nwClose(){ $('nw').hidden=true }
function nwField(label,node,full){ const l=el('label',full?'full':null,label); l.append(node); return l }
function nwForm(){
  const b=$('nwbody'), f=$('nwfoot'); b.innerHTML=''; f.innerHTML='';
  const g=el('div','nwc'); b.append(g);
  const props=(CP||[]).map(a=>({cl:a.client_code,code:a.client_code+'-'+a.code,ad:a.address||'',ci:nwCity(a.locality)}));
  const clients=[...new Set(props.map(p=>p.cl))].sort();
  /* 1. Piso */
  g.append(el('div','nwh3','1 · Piso'));
  const sc=el('select'); sc.append(new Option('Elige cliente','')); clients.forEach(c=>sc.append(new Option(clName(c),c))); sc.append(new Option('Otro cliente / particular','OTRO'));
  const sci=el('select'); sci.append(new Option('Todas las ciudades',''));
  g.append(nwField('Cliente',sc),nwField('Ciudad',sci));
  const pi=el('input'); pi.placeholder='Escribe el código o la calle'; pi.autocomplete='off'; const pk=el('div','pk'), dl=el('div','sug'); dl.hidden=true; pk.append(pi,dl);
  const pw=nwField('Piso',pk,true); g.append(pw);
  const ad=el('input'); ad.placeholder='Dirección completa'; const adci=el('input'); adci.placeholder='Ciudad';
  const adw=nwField('Dirección (otro cliente)',ad,true), adcw=nwField('Ciudad (otro cliente)',adci); adw.hidden=adcw.hidden=true; g.append(adw,adcw);
  const info=el('div','pinfo'); info.hidden=true; g.append(info);
  const dup=el('div','warn'); g.append(dup);
  /* 2. Trabajo */
  g.append(el('div','nwh3','2 · Trabajo'));
  const sv=el('select'); sv.append(new Option('Elige servicio',''));
  [...new Set(['Fontanería','Electricidad','Pintura','Climatización','Cerrajería','Reparación general','Presupuesto trabajos especializados'].concat(real().map(o=>o.sv).filter(Boolean)))].sort((a,b)=>a.localeCompare(b)).forEach(x=>sv.append(new Option(x,x)));
  const urg=el('select'); ['Normal','Urgente'].forEach(x=>urg.append(new Option(x,x)));
  const ds=el('textarea'); ds.placeholder='Qué hay que hacer (lo verá el técnico en la app)';
  const fd=el('input'); fd.type='date'; fd.value=todayStr(); const ft=el('input'); ft.type='time';
  const cn=el('input'); cn.placeholder='Nombre (opcional)'; const ph=el('input'); ph.type='tel'; ph.placeholder='Teléfono (opcional)';
  const ac=el('input'); ac.placeholder='Llaves, portero, código… (opcional)';
  g.append(nwField('Servicio',sv),nwField('Prioridad',urg),nwField('Descripción',ds,true),nwField('Fecha preferida',fd),nwField('Hora preferida',ft),
    nwField('Persona de contacto',cn),nwField('Teléfono de contacto',ph),nwField('Acceso al piso',ac,true));
  /* Fotos */
  g.append(el('div','nwh3','Fotos'));
  NW.photos=NW.photos||[]; NW.photos=[];
  const zone=el('div','ph'); zone.tabIndex=0;
  const zt=el('div',null,'Lo más rápido: en WhatsApp (u otra app) haz clic derecho en la foto → «Copiar imagen». Después haz clic derecho dentro de este recuadro → «Pegar» (o pulsa Ctrl + V). Puedes pegar una detrás de otra, hasta 20. Desde una carpeta del ordenador también puedes arrastrarlas. En el móvil usa «Añadir fotos».');
  const fi=el('input'); fi.type='file'; fi.accept='image/*'; fi.multiple=true; fi.hidden=true;
  const pb=el('button','pb','📷 Añadir fotos'); pb.type='button'; pb.onclick=e=>{ e.preventDefault(); fi.click() };
  const pp=el('button','pb','📋 Pegar foto'); pp.type='button'; pp.style.marginLeft='8px';
  const zm=el('div','src'); zm.style.margin='8px 0 0';
  /* recuadro editable para que el clic derecho muestre «Pegar»; no deja escribir texto */
  zone.contentEditable='true'; [zt,pb,pp,zm].forEach(x=>x.contentEditable='false');
  zone.addEventListener('beforeinput',e=>e.preventDefault()); zone.addEventListener('drop',e=>e.preventDefault());
  const thumbs=el('div','thumbs'); thumbs.contentEditable='false';
  zone.append(zt,pb,pp,zm,thumbs); g.append(zone,fi);
  function addFiles(files,why){ let n=0; [...files].filter(f=>f&&/^image\//.test(f.type)).forEach(f=>{ if(NW.photos.length>=20) return; NW.photos.push({f,url:URL.createObjectURL(f)}); n++ }); drawThumbs();
    zm.textContent=n?('✔ '+(n===1?'Foto añadida':n+' fotos añadidas')+'. Llevas '+NW.photos.length+' de 20.'+(NW.photos.length<20?' Puedes pegar otra.':' Has llegado al máximo.')):(NW.photos.length>=20?'Has llegado al máximo de 20 fotos.':(why||'Lo que has pegado no es una foto. Copia la imagen (no el texto) y vuelve a pegar.')) }
  NW.addFiles=addFiles;
  function drawThumbs(){ thumbs.innerHTML=''; NW.photos.forEach((ph,i)=>{ const t=el('div','th'), im=el('img'); im.src=ph.url; const x=el('button',null,'×'); x.type='button'; x.onclick=()=>{ URL.revokeObjectURL(ph.url); NW.photos.splice(i,1); drawThumbs(); zm.textContent='Llevas '+NW.photos.length+' de 20.' }; t.append(im,x); thumbs.append(t) }) }
  fi.onchange=()=>{ addFiles(fi.files); fi.value='' };
  pp.onclick=async e=>{ e.preventDefault();
    try{ const items=await navigator.clipboard.read(), files=[];
      for(const it of items){ const tp=it.types.find(t=>/^image\//.test(t)); if(tp){ const bl=await it.getType(tp); files.push(new File([bl],'foto.'+tp.split('/')[1],{type:tp})) } }
      addFiles(files,'En el portapapeles no hay ninguna foto. En la foto: clic derecho → «Copiar imagen», y vuelve a pulsar «Pegar foto» o Ctrl + V.') }catch(err){ zm.textContent=err&&err.name==='NotAllowedError'?'Chrome no tiene permiso para leer el portapapeles. Usa Ctrl + V (funciona siempre), o pulsa el candado 🔒 junto a la dirección → «Portapapeles» → Permitir.':'No se ha podido leer el portapapeles. Usa Ctrl + V o «Añadir fotos».' } };
  NW.zone=zone;
  /* 3. Técnico */
  g.append(el('div','nwh3','3 · Técnico'));
  const ck=el('input'); ck.type='checkbox'; const ckl=el('label','chk'); ckl.append(ck,document.createTextNode(' Asignar ya a un técnico')); g.append(ckl);
  const st=el('select'); const stw=nwField('Técnico',st,true); stw.hidden=true; g.append(stw);
  const stn=el('div','src full','Mientras sea maqueta, la ciudad de cada técnico sale de las órdenes que ya ha hecho. Al conectarlo se usará la ciudad de su alta en la app.'); stn.hidden=true; g.append(stn);
  let sel=null;
  const curCity=()=>sc.value==='OTRO'?nwCity(adci.value):(sel?sel.ci:sci.value);
  function fillCities(){ const cs=[...new Set(props.filter(p=>!sc.value||p.cl===sc.value).map(p=>p.ci))].sort(); sci.innerHTML=''; sci.append(new Option('Todas las ciudades','')); cs.forEach(c=>sci.append(new Option(c,c))) }
  function fillPisos(){ dl.innerHTML=''; const q=pi.value.trim().toLowerCase();
    const L=props.filter(p=>(!sc.value||p.cl===sc.value)&&(!sci.value||p.ci===sci.value)&&(!q||sel&&pi.value===sel.code+' — '+sel.ad||(p.code+' '+p.ad).toLowerCase().includes(q)));
    if(!L.length){ dl.append(el('i',null,'Ningún piso coincide')); return }
    L.forEach(p=>{ const it=el('div'); it.append(el('b',null,(clName(p.cl))+' · '+p.code),document.createTextNode(' — '+p.ad+' '),el('i',null,'('+p.ci+')'));
      it.onmousedown=e=>{ e.preventDefault(); pi.value=p.code+' — '+p.ad; dl.hidden=true; showPiso() }; dl.append(it) }) }
  function fillTecs(){ const ci=curCity(); st.innerHTML=''; st.append(new Option('Elige técnico',''));
    const cities={}; real().forEach(o=>{ if(o.tid&&o.loc) (cities[o.tid]=cities[o.tid]||new Set()).add(nwCity(o.loc)) });
    const list=(T||[]).filter(t=>!/prueba|NO ASIGNAR|revisi/i.test(t.name||''));
    const lab=t=>t.name+' · '+(t.available?'disponible':'no disponible')+' · '+t.open_orders+' abiertas';
    const here=list.filter(t=>ci&&cities[t.id]&&cities[t.id].has(ci)), rest=list.filter(t=>!here.includes(t));
    if(here.length){ const og=el('optgroup'); og.label='Técnicos de '+ci; here.forEach(t=>og.append(new Option(lab(t),t.id))); st.append(og) }
    if(rest.length){ const og=el('optgroup'); og.label=here.length?'Otras ciudades':(ci?'Sin trabajos aún en '+ci:'Todos los técnicos'); rest.forEach(t=>og.append(new Option(lab(t),t.id))); st.append(og) } }
  function showPiso(){ const v=pi.value.split(' — ')[0].trim().toUpperCase(); sel=props.find(p=>p.code.toUpperCase()===v)||null;
    info.innerHTML=''; info.hidden=!sel; dup.textContent='';
    if(sel){ [['Cliente · código',clName(sel.cl)+' · '+sel.code,1],['Dirección',sel.ad],['Ciudad',sel.ci]].forEach(([k,v,bold])=>{ const d=el('div'); d.append(el('span',null,k),bold?el('b',null,v):document.createTextNode(v)); info.append(d) });
      const open=real().filter(o=>o.piso.toUpperCase()===sel.code.toUpperCase()&&!['completed','cancelled'].includes(o.st));
      if(open.length) dup.textContent='Atención: este piso ya tiene '+open.length+' orden(es) abierta(s): '+open.map(o=>'AMJ-'+o.ref+' ('+(STATUS[o.st]||[o.st])[0]+')').join(', ')+'. Revisa que no sea un duplicado.' }
    fillTecs(); check() }
  function check(){ const okP=sc.value==='OTRO'?(ad.value.trim()&&adci.value.trim()):!!sel; const okT=!ck.checked||!!st.value;
    go.disabled=!(okP&&sv.value&&ds.value.trim()&&okT); go.textContent=ck.checked?'Crear y asignar':'Crear sin asignar' }
  sc.onchange=()=>{ const o=sc.value==='OTRO'; adw.hidden=adcw.hidden=!o; pw.hidden=!o?false:true; sci.parentNode.hidden=o; pi.value=''; fillCities(); fillPisos(); showPiso() };
  sci.onchange=()=>{ pi.value=''; fillPisos(); showPiso() };
  pi.oninput=()=>{ dl.hidden=false; fillPisos(); showPiso() }; pi.onfocus=()=>{ fillPisos(); dl.hidden=false }; pi.onblur=()=>setTimeout(()=>{ dl.hidden=true },150); adci.oninput=()=>{ fillTecs(); check() }; ad.oninput=check;
  ck.onchange=()=>{ stw.hidden=stn.hidden=!ck.checked; fillTecs(); check() };
  [sv,ds,st].forEach(x=>{ x.oninput=check; x.onchange=check });
  const cancel=el('button',null,'Cancelar'); cancel.onclick=nwClose;
  const go=el('button','go','Crear sin asignar'); go.disabled=true;
  go.onclick=()=>{ const tec=ck.checked?(T||[]).find(t=>t.id===st.value):null;
    NW.data={cl:sc.value==='OTRO'?'Otro cliente':clName(sc.value),piso:sel?sel.code:'',ad:sel?sel.ad:ad.value.trim(),ci:sel?sel.ci:nwCity(adci.value),sv:sv.value,urg:urg.value,ds:ds.value.trim(),fd:fd.value,ft:ft.value,cn:cn.value.trim(),ph:ph.value.trim(),ac:ac.value.trim(),tec};
    nwSummary() };
  f.append(cancel,go); NW.form=g; NW.foot=[cancel,go]; fillCities(); fillPisos(); check();
}
function nwSummary(){
  const d=NW.data, b=$('nwbody'), f=$('nwfoot'); NW.form.hidden=true; NW.foot.forEach(x=>x.hidden=true);
  const g=el('div','nwc'); b.append(g); const mine=[g]; g.append(el('div','nwh3','Revisa la orden antes de enviarla'));
  const sm=el('div','sum'); const line=(k,v,strong)=>{ if(!v) return; const r=el('div'); r.append(el('b',null,k+': '),strong?el('b',null,v):document.createTextNode(v)); sm.append(r) };
  line('Cliente · piso',d.cl+(d.piso?' · '+d.piso:''),1); line('Dirección',d.ad); line('Ciudad',d.ci); line('Servicio',d.sv+(d.urg==='Urgente'?' · URGENTE':'')); line('Descripción',d.ds);
  line('Fecha y hora preferidas',(d.fd?d.fd.split('-').reverse().join('/'):'')+(d.ft?' a las '+d.ft:'')); line('Contacto',[d.cn,d.ph].filter(Boolean).join(' · ')); line('Acceso',d.ac);
  line('Técnico',d.tec?d.tec.name+' (le llegará la orden a la app)':'Sin asignar: quedará «Pendiente de asignar»'); g.append(sm);
  if(NW.photos.length){ sm.append(el('div',null,'Fotos: '+NW.photos.length)); const th=el('div','thumbs'); NW.photos.forEach(ph=>{ const t=el('div','th'), im=el('img'); im.src=ph.url; t.append(im); th.append(t) }); g.append(th) }
  const back=el('button',null,'← Corregir'); back.onclick=()=>{ mine.forEach(x=>x.remove()); NW.form.hidden=false; NW.foot.forEach(x=>x.hidden=false) };
  const go=el('button','go',d.tec?'Confirmar y enviar a '+d.tec.name.split(' ')[0]:'Confirmar y crear');
  go.onclick=()=>{ b.innerHTML=''; f.innerHTML=''; const g2=el('div','nwc'); b.append(g2);
    g2.append(el('div','sum','✔ MAQUETA: así terminaría. En la versión conectada aquí verías «AMJ-nnn creada'+(d.tec?' y enviada a '+d.tec.name:'')+'», la orden aparecería en la lista en menos de 15 segundos'+(d.tec?' y al técnico le llegaría el aviso a la app.':'.')+' Ahora no se ha enviado nada.'));
    const c=el('button','go','Cerrar'); c.onclick=nwClose; const n=el('button',null,'Otra orden'); n.onclick=nwForm; f.append(n,c) };
  mine.push(back,go); f.append(back,go);
}

/* ---------- arranque ---------- */
let ordenPedida=false;
function start(){ $('login').hidden=true; $('app').hidden=false; $('fab').hidden=false;
  const entrada=new URLSearchParams(location.search).get('seccion');
  if(['gastos','ingresos','informes','clientes','banco','pagos','alertas','avisos'].includes(entrada)) document.querySelector('.nav[data-sec="'+entrada+'"]').click();
  /* ?orden=586: el correo de la mañana abre cada orden con un toque */
  const pide=/^\d{1,9}$/.exec(new URLSearchParams(location.search).get('orden')||''); if(pide&&!ordenPedida){ ordenPedida=true; let v=0; const abre=setInterval(()=>{ const o=O.find(x=>Number(x.ref)===Number(pide[0])); if(o||++v>60||!session) clearInterval(abre); if(o) openDr(o) },500) }
  load(); clearInterval(timer); timer=setInterval(()=>{ load(); liveLabel() },POLL) }
function logout(){ secFirma='';periodoPagos='';desplegadosPago.clear();payForm=null;payMsg=null;P=null;FC=undefined;FCE=false;payT='';payRep='';finMesCotejo='';bancoIg=null;refrescarBancoProgramado=()=>{};refrescarDetalleBanco=async()=>{};finVistaFirma=null;finExpedientesVista=null;finExternasVista=null;borradoresFin.clear(); ingForm=null; ingMsg=null; finMes={}; pestanasClientes.limpiar(); banco={estado:'inicial',extracto:null,detalle:false}; gastos=nuevoEstadoGastos(); clearSession(); clearInterval(timer); O=[]; prevRev={}; lastOk=0; $('app').hidden=true; $('login').hidden=false; $('fab').hidden=true; nwClose(); repSendClose(); /* al salir se cierra la ventana del informe y se liberan sus archivos */ repSel=new Set(); repSelW=new Set(); repView=false; CTX=undefined; PERS=undefined; for(const k in CUP) delete CUP[k]; PEND=undefined; pendP=null; for(const k in MED) delete MED[k]; for(const k in VIDU){ VIDU[k].then(f=>f._u&&URL.revokeObjectURL(f._u)).catch(()=>{}); delete VIDU[k] } for(const k in DRV) delete DRV[k]; for(const k in MAT) delete MAT[k]; for(const k in THU){ try{ if(typeof THU[k]==='string'&&THU[k].startsWith('blob:')) URL.revokeObjectURL(THU[k]) }catch(e){} delete THU[k] } }
$('lf').addEventListener('submit',async e=>{ e.preventDefault(); $('lerr').textContent=''; $('lb').disabled=true;
  try{ const em=$('le').value.trim().toLowerCase(); const j=await auth('token?grant_type=password',{email:em,password:$('lp').value});
    saveSession({access_token:j.access_token,refresh_token:j.refresh_token,expires_at:Date.now()+j.expires_in*1000,email:em},$('lr').checked); $('lp').value=''; start() }
  catch(err){ $('lerr').textContent=err.status===400?'Correo o contraseña incorrectos.':'No se pudo conectar. Inténtalo de nuevo.' }
  finally{ $('lb').disabled=false } });
$('logout').onclick=$('logout2').onclick=()=>{ const s=session; logout(); cierraSesion(s) };
document.querySelectorAll('.nav[data-sec]').forEach(n=>n.onclick=()=>{ sec=n.dataset.sec; if(sec==='pagos'||sec==='materiales'||sec==='ingresos') load(); document.querySelectorAll('.nav[data-sec]').forEach(x=>x.classList.toggle('on',x===n)); renderSec() }); $('sh').onclick=closeDr;
document.addEventListener('keydown',e=>{ if(e.key==='Escape') closeDr() });
document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&session) load() });
['q','fc','ft','fs','fd','fp'].forEach(id=>$(id).addEventListener('input',()=>render()));
document.addEventListener('paste',e=>{ if($('nw').hidden||!NW.addFiles) return;
  const files=[...(e.clipboardData&&e.clipboardData.items||[])].filter(x=>x.kind==='file').map(x=>x.getAsFile()).filter(Boolean);
  const inText=e.target&&(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA');
  if(files.length){ e.preventDefault(); NW.addFiles(files) } else if(!inText){ NW.addFiles([]) } },true);
/* arrastrar y soltar fotos en cualquier parte de la ventana de nueva orden */
document.addEventListener('dragover',e=>{ if($('nw').hidden||!NW.zone) return; e.preventDefault(); if(e.dataTransfer) e.dataTransfer.dropEffect='copy'; NW.zone.classList.add('drag') },true);
document.addEventListener('dragleave',e=>{ if(NW.zone&&!e.relatedTarget) NW.zone.classList.remove('drag') },true);
document.addEventListener('drop',async e=>{ if($('nw').hidden||!NW.addFiles) return; e.preventDefault(); NW.zone.classList.remove('drag');
  const dt=e.dataTransfer; let files=[...(dt&&dt.files||[])].filter(f=>/^image\//.test(f.type));
  if(!files.length&&dt){ const urls=new Set(); (dt.getData('text/uri-list')||'').split(/\r?\n/).forEach(u=>{ if(u&&!u.startsWith('#')) urls.add(u.trim()) });
    const h=dt.getData('text/html')||''; (h.match(/<img[^>]+src="([^"]+)"/gi)||[]).forEach(m=>urls.add(m.replace(/.*src="([^"]+)".*/i,'$1').replace(/&amp;/g,'&')));
    for(const u of urls){ try{ const r=await fetch(u); const bl=await r.blob(); if(/^image\//.test(bl.type)) files.push(new File([bl],'foto.'+bl.type.split('/')[1],{type:bl.type})) }catch(err){} } }
  NW.addFiles(files,'Esa aplicación no deja arrastrar la foto al navegador (WhatsApp lo bloquea). Haz clic derecho en la foto → «Copiar imagen» y luego clic derecho en el recuadro de fotos → «Pegar».') },true);
$('fab').onclick=nwOpen; $('newo').onclick=nwOpen; $('nwx').onclick=nwClose; $('nw').onclick=e=>{ if(e.target===$('nw')) nwClose() };
/* Hasta que el entorno esté comprobado, el formulario de entrada queda bloqueado y no se lee ninguna sesión guardada. */
const bloqueaEntrada=b=>['le','lp','lb'].forEach(i=>{ const x=$(i); if(x) x.disabled=b });
if(ENSAYO||LOCAL) bloqueaEntrada(true);
entornoListo.then(()=>{
  if(ENSAYO||LOCAL){ const b=el('div','ensayo-banda'+(ENT?' ok':' alto'),ENT?'ENSAYO · AMJ-Pruebas ('+(ENT.dobles?'servicios simulados en este ordenador':REF_PRUEBAS)+')'+(ENT.fase?' · fase '+ENT.fase+(ENT.fase==='A'?': envío apagado':''):'')+' · no es producción':'PANEL DETENIDO · '+ENT_ERR); b.id='ensayo-banda'; document.body.prepend(b);
    if(ENT) bloqueaEntrada(false); else $('lerr').textContent=ENT_ERR }
  session=ENT?loadSession():null; if(session) start() });

/* Diseño por cliente y situación (27/12/2026): solo si la página ha cargado diseno/clientes.js; de momento, solo beta/. */
if(window.AMJDiseno) window.AMJDiseno({$,el,SECS,STATUS,TZ,AL_ACC,real,repCli,finPer,finMesHoy,finDatos,finPiso,dayOf,todayStr,fmtD,eur,ingR2,repCtx,repHilo,rpc,openDr,alGo,alMias,alDo,alTel,alTexto,ieNom,pestanasClientes,
 get O(){return O},get FC(){return FC},get FCE(){return FCE},get PD(){return PD},get IE(){return IE},get ING(){return ING},get VIG(){return VIG},get CTX(){return CTX},get ctxP(){return ctxP},get hiloP(){return hiloP},get lastOk(){return lastOk},get session(){return session},
 get sec(){return sec},set sec(v){sec=v},get renderSec(){return renderSec},set renderSec(f){renderSec=f}});

/* Plan Director · expediente integral y FINANCE real, solo lectura. */
function mostrarRespuestasAMJ(z,lista){
 if(!Array.isArray(lista)||!lista.length)return;
 const box=el('details','rpmh2');box.open=true;
 box.append(el('summary',null,'Respuestas de correo · '+lista.length));
 for(const m of lista){
  if(!/^[a-f0-9]{12,32}$/.test(m.gmail))continue;
  const fecha=new Date(m.fecha).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Madrid'});
  const linea=el('div',null,[m.tema,m.rol,m.de,fecha,m.vinculo==='referencia'?'Por referencia':'En respuesta al envío'].filter(Boolean).join(' · '));
  const txt=el('p',null,m.texto||'Sin texto visible. Consulta el original.');txt.style.whiteSpace='pre-wrap';txt.style.overflowWrap='anywhere';
  const enlace=el('a',null,'Ver respuesta completa en Gmail');enlace.href='https://mail.google.com/mail/u/?authuser=amjfacility%40gmail.com#all/'+m.gmail;enlace.target='_blank';enlace.rel='noopener noreferrer';
  linea.append(txt,enlace);box.append(linea);
 }
 z.append(box);
}

function finExpedienteReal(ref){
 const d=el('details','card'), title=ref?'Expediente integral · AMJ-'+ref:'Expedientes web reales · Stripe y FINANCE';
 d.append(el('summary',null,title));
 const body=el('div'),estado=el('div','src'),refresh=el('button','out','Actualizar expediente');
 refresh.type='button';body.append(estado);d.append(refresh,body);
 let cargado=false,ocupado=false,firmaDatos=null;
 const dinero=ct=>ct==null?'No verificado':eur(Number(ct)/100);
 const fecha=v=>v?new Date(v).toLocaleString('es-ES',{timeZone:'Europe/Madrid'}):'—';
 const estadoF={sin_captura:'Sin captura',movimientos_finance_verificados:'Movimientos FINANCE verificados',pendiente_vinculacion_finance:'Pendiente de vinculación'};
 const banco={abono_bancario_identificado:'Abono identificado en Santander',pendiente_abono_bancario_verificable:'Pendiente de abono verificable',remesa_manual_requiere_desglose:'Remesa manual: requiere desglose',referencia_bancaria_ambigua:'Referencia bancaria ambigua',remesa_no_pagada:'Remesa no pagada'};
 const etapas={scheduled:'Cita confirmada',awaiting_technician:'Pendiente de aceptación',on_way:'En camino',in_progress:'En ejecución',completed:'Terminada',pending_review:'Pendiente de revisión',pending_assignment:'Pendiente de asignación',coordinating:'Coordinando cita',materials_pending_approval:'Materiales pendientes de aprobación',cancelled:'Cancelada',rejected:'Rechazada'};
 const fases={orden_creada:'Orden creada',garantia_sin_orden:'Garantía sin orden',reserva_pendiente_garantia:'Reserva pendiente de garantía',espera_contratacion:'Esperando contratación',pendiente_enlace_o_revision:'Pendiente de enlace o revisión'};
 const acciones={submit:'Solicitud registrada',approve:'Aprobación',assign:'Asignación',accept:'Aceptación',depart:'En camino',start:'Inicio',finish:'Finalización',complete:'Finalización'};
 function fichaFin(f){
   const sub=el('details'),label='AMJ-'+f.referencia+' · '+(f.expediente_sp||f.canal||'Web directa')+' · '+(estadoF[f.estado_finance]||f.estado_finance)+(f.orden_prueba?' · Ensayo con dinero real':'');
   sub.append(el('summary',null,label));sub.amjRef=String(f.referencia);sub.amjFirma=JSON.stringify(f);
   sub.append(card('Situación económica',['Concepto','Importe / estado'],[
    ['Garantía inicial (no es ingreso)',dinero(f.garantia_inicial_ct)],
    ['Autorizaciones abiertas',String(f.garantias_abiertas??0)],
    ['Capturado',dinero(f.bruto_ct)],['Devuelto',dinero(f.devuelto_ct)],['Cobro neto del cliente',dinero(f.cobrado_neto_ct)],
    ['Factura definitiva',f.factura_web?(f.factura_web+' · '+(f.estado_factura_web||'')+(f.pdf_factura_web?' · PDF registrado':'')):'Pendiente / no procede todavía'],
    ['Vínculo Stripe–FINANCE',estadoF[f.estado_finance]||f.estado_finance],
    ['Comisión vinculada',dinero(f.comision_vinculada_ct)],['Neto Stripe de movimientos vinculados',dinero(f.neto_stripe_vinculado_ct)]]));
   if(f.spotahome_compensation?.origin==='SPOTAHOME')sub.append(card('Remuneración del técnico · Spotahome',['Concepto','Dato'],spCompRows(f.spotahome_compensation)));
   const ms=Array.isArray(f.movimientos)?f.movimientos:[];
   if(ms.length)sub.append(card('Movimientos de saldo Stripe vinculados por ID',['Tipo','Referencia Stripe','Fecha','Importe','Comisión','Neto','Remesa / banco'],ms.map(m=>{
       const evidencia=el('div');evidencia.append(el('div',null,m.tipo==='captura'?'Captura':'Devolución'),src(m.pi||''),src(m.cargo||''));
       const remesa=el('div');(m.remesas||[]).forEach(p=>remesa.append(el('div',null,p.payout_id+' · '+p.estado_stripe),src(banco[p.estado_banco]||p.estado_banco),p.movimiento_banco?src(p.movimiento_banco):src('')));
       if(!(m.remesas||[]).length)remesa.textContent='Sin remesa individual acreditada';
       return [evidencia,m.txn,fecha(m.fecha),dinero(m.importe_ct),dinero(m.comision_ct),dinero(m.neto_ct),remesa];
   })));
   else sub.append(src('Todavía no hay movimientos de saldo vinculables. Una autorización de tarjeta no es un cobro.'));
   (f.comprobaciones||[]).filter(c=>c.motivo).forEach(c=>sub.append(src('Control pendiente: '+c.motivo)));
   sub.append(src('Los costes Stripe no vinculados siguen en la cuenta global. Una remesa pagada no confirma por sí sola el abono bancario.'));
   if(!ref){const abrir=finExpedienteReal(Number(f.referencia));sub.append(abrir)}
   if(ref)sub.open=true;
   return sub;
 }
 async function cargar(silencioso=false){
   if(ocupado)return; ocupado=true;if(!silencioso||!cargado)refresh.disabled=true;
   if(ref||!cargado){estado.textContent='Consultando datos reales…';if(ref)body.replaceChildren(estado)}
   try{
    if(ref){
     const x=await rpc('amj_admin_expediente_integral',{p_ref:Number(ref)});
     const o=x.ordenes?.[0];
     if(!o){estado.textContent=(x.finance||[]).length?'Ensayo con dinero real: no computa como servicio ordinario.':'No hay expediente operativo real para esta referencia.';(x.finance||[]).forEach(f=>body.append(fichaFin(f)));cargado=true;return}
     estado.textContent='Consulta de servidor · '+(o.canal||'Origen pendiente')+' · revisión '+o.revision;
     body.append(card('Orden y ejecución',['Dato','Estado'],[
        ['Referencia','AMJ-'+o.referencia],['Canal',o.canal],['Cliente contractual',o.cliente_contractual||'No B2B'],
        ['Estado',etapas[o.estado_operativo]||o.estado_operativo],['Cita',fecha(o.cita_confirmada)],['Salida',fecha(o.salida_at)],['Inicio',fecha(o.llegada_at)],['Cierre',fecha(o.cierre_at)],
        ['Fotos verificadas',String(o.fotos_verificadas||0)],['Parte registrado',o.parte_registrado?'Sí':'No'],['Materiales',String(o.materiales_registrados||0)],
        ['Próxima etapa',String(o.siguiente_accion||'').replaceAll('_',' ')]]));
     // Plan Director: control de ejecución calculado por el servidor, no por confirmación verbal.
     const validacion=x.validacion_automatica;
     if(validacion&&Array.isArray(validacion.controles)){
       const nombresHito={asignacion:'Asignación acreditada',recepcion_y_aceptacion:'Recepción y aceptación',en_camino:'En camino',inicio:'Inicio',fotos_almacenadas:'Fotografías registradas y presentes',fotos_antes_despues:'Fotografías antes / después',informe:'Informe técnico',cierre:'Cierre y tiempo'};
       const nombresControl={verificado:'Verificado',no_acreditado:'No acreditado',pendiente:'Pendiente',no_ejercitado:'No ejercitado',cita_confirmada_por_via_alternativa:'Cita confirmada por vía alternativa',clasificacion_declarada_no_validacion_visual:'Clasificación declarada; sin verificación visual'};
       const datosControl=h=>[h.revision!=null?'R'+h.revision:null,h.fecha?fecha(h.fecha):null,h.verificadas!=null?h.verificadas+' de '+h.registradas+' · '+h.huellas_distintas+' huellas distintas':null,h.antes_declaradas!=null?'Antes: '+h.antes_declaradas+' / Después: '+h.despues_declaradas:null,h.palabras!=null?h.palabras+' palabras':null,h.segundos!=null?h.segundos+' segundos':null,h.nota||null].filter(Boolean).join(' · ');
       body.append(card('Validación automática · evidencia técnica',['Control','Resultado','Evidencia'],validacion.controles.map(h=>[nombresHito[h.hito]||h.hito,nombresControl[h.estado]||h.estado,datosControl(h)||'—'])));
       body.append(src(validacion.nota||'Validación calculada desde datos del servidor. No acredita por sí sola el contenido visual de las fotografías.'));
     }
     (x.solicitudes_sp||[]).forEach(s=>body.append(card('Solicitud '+s.expediente,['Hito','Fecha / estado'],[['Recepción',fecha(s.solicitud_at)],['Alta',fecha(s.registrada_at)],['Enlace',fecha(s.enlace_at)],['Contratación',fecha(s.enlace_usado_at)],['Etapa',fases[s.etapa]||s.etapa]])));
     body.append(card('Eventos de la app',['Revisión','Acción','Fecha Madrid','Actor registrado'],(x.eventos||[]).map(e=>[String(e.revision),acciones[e.accion]||e.accion,fecha(e.fecha),e.actor||'—'])));
     body.append(card('Honorarios del técnico · datos de FINANCE',['Concepto','Verificado'],[
       ['Honorarios reconocidos',o.honorarios_tecnico==null?'No acreditado':eur(Number(o.honorarios_tecnico))],
       ['Derechos registrados',String(o.derechos_tecnico??'No acreditado')],
       ['Facturas del técnico',String(o.facturas_tecnico??'No acreditado')],
       ['Facturas pagadas',String(o.facturas_tecnico_pagadas??'No acreditado')]]));
     // Mismo control en ambos Paneles. Si falla el detalle, conservar el resumen acreditado del expediente.
     const nombres={lectura_confirmada:'Lectura acreditada',entrega_servidor_correo:'Entregado al servidor (no lectura)',aceptada_proveedor_no_entrega:'Aceptado por proveedor (no entrega)',intento_o_cola_sin_aceptacion:'En cola / intento',retirada_sin_lectura_confirmada:'Retirada automática (no lectura)',marca_legado_no_acreditada:'Marca anterior no acreditada',sin_prueba_envio_externo:'Sin envío externo acreditado',sin_comunicacion_acreditada:'Sin comunicación acreditada',fallo_comunicacion:'Fallo de comunicación',enrutamiento_incoherente:'Destino incoherente'};
     const resumenComunicaciones=()=>{
       if(!Array.isArray(validacion?.comunicaciones)||!validacion.comunicaciones.length)return false;
       body.append(card('Validación integral de comunicaciones · resumen por actor',['Revisión','Acción','Actor','Estado acreditado'],validacion.comunicaciones.map(h=>['R'+h.revision,acciones[h.accion]||h.accion,h.rol,nombres[h.estado]||h.estado])));
       return true;
     };
     try{
       const c=await rpc('amj_admin_comunicaciones',{p_ref:Number(ref)});
       if(!c||!Array.isArray(c.hitos)||!Array.isArray(c.correos)||!Array.isArray(c.evidencias))throw Error('RESPUESTA_COMUNICACIONES_INCOMPLETA');
       mostrarRespuestasAMJ(body,c.respuestas);
       if(c.hitos.length)body.append(card('Control integral de comunicaciones · por actor',['Revisión','Acción','Actor','Estado acreditado'],(c.hitos||[]).map(h=>['R'+h.revision,acciones[h.accion]||h.accion,h.rol,nombres[h.estado_evidencia]||h.estado_evidencia])));
       else if(!resumenComunicaciones())body.append(src('Sin hitos de comunicación acreditados para esta orden.'));
       if((c.correos||[]).length)body.append(card('Cola de correo y proveedor',['Revisión','Destinatario / roles','Asunto','Estado','Proveedor / fecha'],c.correos.map(q=>['R'+q.revision,q.destino+' · '+(q.roles||[]).join(' / '),q.asunto,q.estado+(q.motivo?' · '+q.motivo:''),(q.proveedor_id||'Sin ID')+' · '+fecha(q.observado_at||q.aceptado_at)])));
       if((c.evidencias||[]).length){
         const ev=el('details');ev.append(el('summary',null,'Evidencias del correo · '+c.evidencias.length));
         (c.evidencias||[]).forEach(v=>{const z=el('details'); z.append(el('summary',null,'R'+v.revision+' · '+v.rol+' · '+v.fase+' · '+fecha(v.fecha)),el('div','src','Referencia proveedor: '+(v.referencia_canal||'—')+' · Observación: '+fecha(v.observada_at))); if(v.fuente?.destino)z.append(el('div','src','Destinatario: '+v.fuente.destino)); if(v.fuente?.asunto)z.append(el('div','src',v.fuente.asunto));if(v.contenido){const pre=el('pre',null,typeof v.contenido==='string'?v.contenido:JSON.stringify(v.contenido,null,2));pre.style.whiteSpace='pre-wrap';pre.style.overflowWrap='anywhere';z.append(pre)}ev.append(z)});body.append(ev);
       }
       body.append(src('Una aceptación de APNs/FCM o del proveedor de correo no equivale a entrega ni lectura. Las confirmaciones se muestran únicamente cuando existen registros verificables.'));
     }catch(err){body.append(src('Detalle de comunicaciones no disponible. El resumen del expediente no sustituye la evidencia del proveedor.'));if(!resumenComunicaciones())body.append(src('Sin comunicación acreditada en esta consulta.'));}
     (x.finance||[]).forEach(f=>body.append(fichaFin(f)));
     if(!(x.finance||[]).length)body.append(src('Sin reserva de pago web vinculada. Los cierres contractuales continúan en FINANCE por cliente.'));
    }else{
     const rows=await rpc('amj_admin_finance_expedientes',{p_ref:null});
     if(!Array.isArray(rows))throw new Error('Respuesta inválida');
     if(!d.isConnected||!session)return;
     const firma=JSON.stringify(rows), mensaje=rows.length+' expedientes con dinero real o reserva real; los ensayos con cobros reales se identifican aparte.';
     if(estado.textContent!==mensaje)estado.textContent=mensaje;
     if(firma!==firmaDatos){
       const prev=new Map([...body.children].filter(n=>n.amjRef).map(n=>[n.amjRef,n]));
       const nodos=rows.map(f=>{ const antes=prev.get(String(f.referencia)), key=JSON.stringify(f);if(antes?.amjFirma===key)return antes;const nuevo=fichaFin(f);if(antes?.open)nuevo.open=true;return nuevo });
       body.replaceChildren(estado,...(nodos.length?nodos:[src('No hay reservas reales.')]));firmaDatos=firma;
     }
    }
    cargado=true;
   }catch(e){estado.textContent='No se pudo consultar el expediente real. '+(e.message==='ACCESS_DENIED'?'Se requiere administración AMJ.':cargado&&!ref?'Se conservan los últimos datos disponibles.':'Vuelve a pulsar Actualizar.');}
   finally{ocupado=false;refresh.disabled=false;}
 }
 refresh.onclick=()=>cargar(false);d.amjActualizar=()=>{if(d.open)cargar(true)};d.addEventListener('toggle',()=>{if(d.open&&!cargado)cargar(false)});
 return d;
}
})();

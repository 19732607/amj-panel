'use strict';
// node --test solicitudes/seguimiento.test.cjs
// Simula la página completa en memoria. Nunca usa fetch de Node ni inicia conexiones.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {randomUUID, webcrypto} = require('node:crypto');

const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');
const scripts = ['solicitudes.js', 'seguimiento.js', 'recepcion.js'].map(name => [name, read(name)]);
const html = read('index.html');
const source = scripts[2][1];
// La sesión ficticia debe tener el mismo origen que valida la página.
const origin = source.match(/https:\/\/[\w.-]+\.github\.io/)[0];
const api = source.match(/https:\/\/[a-z0-9]{20}\.supabase\.co/)[0];
const claims = Buffer.from(JSON.stringify({iss:api + '/auth/v1'})).toString('base64url');
const token = 'fixture.' + claims + '.offline';
const inbox = 'amj_sp_bandeja';
const ref = 'SP-000000000000abc1', gmail = 'abc123000000000a', answer = 'abc123000000000b';
const booking = randomUUID();
const num = 90017;

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.style = {};
    this.dataset = {};
    this.textContent = this.value = this.className = '';
    this.hidden = this.disabled = false;
  }
  get isConnected() { return !!(this.root || this.parent?.isConnected); }
  get text() { return [this.textContent, ...this.children.map(x => typeof x === 'string' ? x : x.text)].join(' '); }
  get selectedOptions() { return this.children.filter(x => x.value === this.value); }
  append(...nodes) {
    for (const x of nodes) {
      if (x && typeof x !== 'string') x.parent = this;
      this.children.push(x);
    }
  }
  replaceChildren(...nodes) {
    for (const x of this.children) if (typeof x !== 'string') x.parent = null;
    this.children = [];
    this.append(...nodes);
  }
  setAttribute(name, val) { this[name] = val; }
  querySelectorAll(tag) { return this.all().filter(x => x.tag === tag); }
  all() { return [this, ...this.children.filter(x => x?.all).flatMap(x => x.all())]; }
  closest() { return null; }
  scrollIntoView() {}
  addEventListener() {}
}
class Option extends Element {
  constructor(txt, value) { super('option'); this.textContent = txt; this.value = value; }
}

function pageDOM() {
  const elements = {};
  for (const id of ['sp-recepcion','volver','aviso','estado','actualizar','anterior','siguiente','tabla','filas','vacio','nav']) {
    elements[id] = Object.assign(new Element(id), {root:true});
  }
  const host = elements['sp-recepcion'];
  host.dataset.vista = 'bandeja';
  host.hidden = true;
  const document = {
    documentElement:new Element('html'), hidden:false, addEventListener(){},
    getElementById:id => elements[id] || host.all().find(x => x.id === id),
    createElement:t => new Element(t), createDocumentFragment:() => new Element('fragment'),
    querySelector:id => elements[id]
  };
  return {elements, host, document};
}

const recuperar='Recuperar enlace de contratación';
const enlace='https://amjmaintenance.es/contratar.html#sp='+'d'.repeat(64);
async function ficha(caso='ok'){
  const {elements,host,document}=pageDOM();
  const now=Date.now(), ago=new Date(now-300000).toISOString(),later=new Date(now+7200000).toISOString();
  let valido=true;
  const storage={getItem:()=>valido?JSON.stringify({access_token:token,expires_at:now+3600000}):null};
  const calls=[],writes=[],opens=[],errors=[],timers=[];
  const ap={aceptada_en:ago,coordinada:true,correo:'entregado',estado_envio:'LISTO',estado_gmail:'SOLO_LECTURA',
    destino:'persona@example.invalid',confirmada_en:ago,confirmacion_gmail:answer,
    respuestas:[{gmail:answer,fecha:ago,de:'persona@example.invalid',tema:'Contratación',rol:'cliente',acuse:true,vinculo:'hilo',texto:'Recibido'}]};
  const a={ref,gmail,nombre:'Persona QA',entrada:true,recibido:ago,canal_origen:'spotahome',tipo_cliente:'individual',
    piloto_real:true,piloto:true,aceptacion_amj:ap,datos:{ciudad:'Madrid',cp:'28001',franja:'pendiente',fecha:later.slice(0,10)},
    direccion:'Calle de ejemplo',trabajo:'Reparación',orden:null,reserva_real:null,conciliada:false};
  if(caso==='sin acuse') ap.confirmada_en=null;
  if(caso==='caducado') a.piloto_real=false;
  if(caso==='sin entrega') ap.correo='pendiente';
  if(caso==='no coordinada') ap.coordinada=false;
  if(caso==='reserva') a.reserva_real=booking;
  if(caso==='otro canal') a.canal_origen='directo';
  if(caso==='pausa') ap.estado_envio='SIN_COMPROBAR';
  if(caso.startsWith('orden')) Object.assign(a,{reserva_real:booking,orden:num,entrada:false,estado_operativo_real:'completed',estado_reserva_real:'retenida'});
  async function fetch(url,opts){
    const op=url.split('/').pop(),data=JSON.parse(opts.body);
    if(!url.startsWith(api+'/') || opts.method!=='POST' || opts.headers.Authorization!=='Bearer '+token) errors.push(op);
    calls.push(op);
    const send=(d,ok=true)=>({ok,status:ok?200:409,json:async()=>d});
    if(op==='amj-admin-commercial-requests')return send({items:[],next_cursor:null});
    if(opts.cache!=='no-store'||opts.redirect!=='error'||opts.referrerPolicy!=='no-referrer')errors.push('cache');
    if(op===inbox)return send({prueba:true,avisos:[a]});
    if(op==='amj_sp_recuperar_enlace'){
      if(JSON.stringify(data)!==JSON.stringify({p_ref:ref,p_acuse:answer}))errors.push('args');
      if(caso==='cambio de sesión')valido=false;
      if(caso==='rechazado')return send({message:enlace},false);
      return send({ref:caso==='referencia ajena'?'SP-1111111111111111':ref,
        enlace:caso==='host falso'?enlace.replace('.es/','.es.invalid/'):caso==='sufijo'?enlace+'&next=x':enlace,
        caduca:caso==='enlace vencido'?ago:later});
    }
    if(op==='amj_admin_comunicaciones' && data.p_ref===num)return send({
      hitos:[{accion:'finish',rol:'cliente',referencia:caso==='orden ajena'?num+1:num,estado_evidencia:'sin_constancia'}],
      correos:[{tema:'Informe',roles:['cliente','spotahome'],estado:'retenido',motivo:'fases_fotograficas_no_acreditadas'}]});
    errors.push(op);throw Error();
  }
  const ctx=vm.createContext({document,addEventListener(){},location:{origin,search:'?vista=beta',hash:'#aviso-'+ref},
    URL,URLSearchParams,localStorage:storage,sessionStorage:storage,crypto:webcrypto,TextEncoder,atob,Option,Node:Element,
    fetch,AbortSignal,setInterval(){},setTimeout(fn,t){timers.push({fn,t});return timers.length;},clearTimeout(){},
    navigator:{clipboard:{writeText:async url=>writes.push(url)}},confirm:()=>false,open:(...args)=>opens.push(args)});
  ctx.window=ctx;
  for(const [filename,code] of scripts)vm.runInContext(code,ctx,{filename});
  const deadline=Date.now()+2500;
  while((host.hidden||!['success','error'].includes(elements.estado.dataset.state))&&Date.now()<deadline)await new Promise(r=>setTimeout(r,5));
  const button=label=>host.all().find(x=>x.tag==='button'&&x.textContent===label);
  assert.equal(elements.estado.dataset.state,'success',elements.estado.textContent);
  assert(host.text.includes(ref),host.text);
  assert.deepEqual(errors,[]);
  assert(!calls.includes('amj_sp_recuperar_enlace'));
  return {host,button,calls,writes,opens,errors,timers,logout(){valido=false;}};
}
test('carga de la ficha después de la autenticación y antes de la bandeja',()=>{
  assert(html.indexOf('solicitudes.js')<html.indexOf('seguimiento.js') && html.indexOf('seguimiento.js')<html.indexOf('recepcion.js'));
});
test('recuperar y copiar por separado, sin URL en DOM, navegación ni envíos',async()=>{
  const f=await ficha();
  await f.button(recuperar).onclick();
  assert.equal(f.writes.length,0);
  assert(!f.host.text.includes(enlace)&&!f.host.all().some(e=>e.href===enlace));
  assert.equal(f.button('Abrir formulario').disabled,false);
  f.button('Abrir formulario').onclick();
  await f.button('Copiar enlace').onclick();
  assert.deepEqual(f.writes,[enlace]);
  f.button('Ocultar').onclick();
  assert(!f.button('Copiar enlace') && f.button(recuperar));
  assert.deepEqual(f.opens,[]);
  assert.deepEqual(f.errors,[]);
  assert.equal(f.calls.filter(x=>x==='amj_sp_recuperar_enlace').length,1);
});
for(const caso of ['sin acuse','caducado','sin entrega','no coordinada','reserva','otro canal','orden']){
  test('sin acceso · '+caso,async()=>assert(!(await ficha(caso)).button(recuperar)));
}
for(const caso of ['referencia ajena','host falso','sufijo','enlace vencido','rechazado','cambio de sesión']){
  test('respuesta descartada · '+caso,async()=>{
    const f=await ficha(caso);await f.button(recuperar).onclick();
    assert(!f.host.text.includes(enlace)&&!f.button('Copiar enlace')&&!f.button('Abrir formulario'));
    assert.deepEqual(f.errors,[]);
  });
}
test('al perder sesión no queda acceso al enlace',async()=>{
  const f=await ficha();await f.button(recuperar).onclick();f.logout();await f.button('Copiar enlace').onclick();
  assert(!f.writes.length&&!f.button('Copiar enlace'));
});
test('pausa ante incidencia de envío y caducidad de controles',async()=>{
  const f=await ficha('pausa');await f.button(recuperar).onclick();
  assert(f.button('Abrir formulario').disabled);f.timers.find(x=>x.t===60000).fn();
  assert(!f.button('Copiar enlace'));
});
for(const caso of ['orden','orden ajena'])test('evidencia de '+caso,async()=>{
  const f=await ficha(caso);
  await f.button('Ver comunicaciones').onclick();
  assert.equal(f.host.text.includes('Retenido'),caso==='orden');
  assert.equal(f.host.text.includes('Entrega acreditada'),false);
  assert.deepEqual(f.errors,[]);
});

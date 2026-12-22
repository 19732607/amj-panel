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
const inbox = 'amj_sp_bandeja', detail = 'amj_admin_expediente_integral';
const assign = 'amj_service_admin_assign_with_class';
const ref = 'SP-000000000000abc1', gmail = 'abc123000000000a', answer = 'abc123000000000b';
const order = randomUUID(), booking = randomUUID(), tech = randomUUID();
const num = 90017, rev = 7;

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

async function scenario(name) {
  const {elements, host, document} = pageDOM();
  const now = Date.now(), ago = new Date(now - 300000).toISOString(), later = new Date(now + 7200000).toISOString();
  const storage = {getItem:() => JSON.stringify({access_token:token, expires_at:now + 3600000})};
  let consent = false, progressed = false;
  const dialogs = [], calls = [], violations = [], writes = [];
  const count = op => calls.filter(x => x === op).length;
  const hasOrder = ['old','race','closed','wrong','success','review','noack','busy','other','invalid'].includes(name);
  let state = hasOrder ? (name === 'review' ? 'pending_review' : 'pending_assignment') : null;
  const reserve = hasOrder ? 'retenida' : ({held:'retenida',started:'iniciada',attention:'atencion'})[name];
  const ap = {aceptada_en:ago,coordinada:true,correo:'entregado',estado_envio:'LISTO',destino:'persona@example.invalid'};
  if (!['waiting','noack'].includes(name)) Object.assign(ap, {
    confirmada_en:ago, confirmacion_gmail:answer,
    respuestas:[{gmail:answer,fecha:ago,de:ap.destino,tema:'Contratación',rol:'cliente',acuse:true,vinculo:'hilo',texto:'Recibido'}]
  });
  function row() {
    const aceptacion = {...ap};
    if (name === 'changed' && count(inbox) > 1) aceptacion.confirmacion_gmail = 'abc123000000000c';
    if (name === 'stopped') aceptacion.estado_envio = 'SIN_COMPROBAR';
    if (name === 'failed') aceptacion.correo = 'fallido';
    if (name === 'next' && count(inbox) > 1) progressed = true;
    return {
      ref,gmail,nombre:'Persona QA',entrada:!reserve && !progressed,recibido:ago,canal_origen:'spotahome',tipo_cliente:'individual',
      piloto_real:name !== 'expired',piloto:true,aceptacion_amj:aceptacion,expira:later,
      datos:{ciudad:'Madrid',cp:'08001',franja:'pendiente',fecha:later.slice(0,10)},
      direccion:'Calle de ejemplo',trabajo:'Reparación',orden:state || progressed ? num : null,reserva_real:reserve || progressed ? booking : null,
      estado_operativo_real:progressed ? 'pending_review' : state,estado_reserva_real:progressed ? 'retenida' : reserve,conciliada:false,cita_real:null
    };
  }
  // Lista cerrada de lecturas y una única escritura simulada. Se comprueba
  // incluso si la aplicación captura la excepción de una petición inesperada.
  async function fetch(url, opts) {
    const op = url.split('/').pop(), data = JSON.parse(opts.body);
    if (!url.startsWith(api + '/') || opts.method !== 'POST' || opts.headers.Authorization !== 'Bearer ' + token) violations.push(op);
    calls.push(op);
    const send = (d,ok=true) => ({ok,status:ok ? 200 : 409,json:async() => d});
    if (op === 'amj-admin-commercial-requests') return send({items:[],next_cursor:null});
    if (op === inbox) {
      if (data.p?.vista !== 'solicitudes') violations.push('vista');
      return send({prueba:true,avisos:[row()]});
    }
    if (op === detail) {
      if (data.p_ref !== num) violations.push('p_ref');
      const assigned = state === 'awaiting_technician';
      const changed = assigned || (name === 'race' && count(detail) > 1);
      return send({ordenes:[{
        order_id:order,referencia:num,revision:changed ? rev + 1 : rev,expediente_sp:name === 'wrong' ? 'SP-000000000000ddd3' : ref,
        modo:'live',canal:'spotahome',estado_reserva:reserve,estado_operativo:state,reserva_id:booking,
        retenida_en:ago,capture_before:name === 'closed' ? ago : later,garantias_abiertas:1,
        tecnico_id:assigned ? tech : null,cita_confirmada:null,llegada_at:null,garantia_inicial_ct:14520
      }]});
    }
    if (op === 'amj_admin_orders') {
      if (data.p_before !== num + 1 || data.p_limit !== 1 || data.p_filter !== 'todas') violations.push('lectura de orden');
      return send([{id:order,revision:rev+1,technician_id:tech,technician_name:'Técnico de prueba',reference:num}]);
    }
    if (op === 'amj_admin_technicians') return send([
      {id:tech,name:'Técnico de prueba',available:name !== 'busy',open_orders:0},
      {id:randomUUID(),name:'Ocupado',available:false,open_orders:4}
    ]);
    if (op === assign) {
      writes.push(data);
      if (!consent || dialogs.length !== 2 || count(detail) !== 2) violations.push('asignación sin consentimiento o sin releer');
      if (name === 'old') return send({message:'STALE_REVISION'},false);
      if (name === 'other') return send({message:'TECHNICIAN_UNAVAILABLE'},false);
      if (name !== 'invalid') state = 'awaiting_technician';
      return send({order:{id:name === 'invalid' ? randomUUID() : order,reference:num,technician_id:tech,status:state,revision:rev+1}});
    }
    violations.push(op);
    throw Error('Petición no prevista en la prueba');
  }
  const ctx = vm.createContext({
    document,addEventListener(){},location:{origin,search:'?vista=beta',hash:'#aviso-'+ref},
    URL,URLSearchParams,localStorage:storage,sessionStorage:storage,crypto:webcrypto,TextEncoder,atob,Option,Node:Element,
    fetch,AbortSignal,setInterval(){},confirm(s){dialogs.push(s);return consent;}
  });
  ctx.window = ctx;
  for (const [filename,code] of scripts) vm.runInContext(code,ctx,{filename});
  const deadline = Date.now() + 3000;
  while ((host.hidden || !['success','error'].includes(elements.estado.dataset.state)) && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve,5));
  }
  const button = label => host.all().find(x => x.tag === 'button' && x.textContent === label);
  const cls = key => host.all().find(x => x.className === key);
  assert.equal(elements.estado.dataset.state, 'success', elements.estado.textContent);
  assert(host.text.includes(ref),host.text);
  assert(cls('sp-next'));
  assert.equal(!!button('Asignar técnico'),hasOrder && name !== 'noack');
  assert.equal(!!button('Preparar contratación'),['prep','changed','next'].includes(name));
  if (name === 'next') {
    await button('Actualizar estado').onclick();
    assert(button('Asignar técnico'));
    assert(!button('Preparar contratación'));
    assert.equal(writes.length,0);
    assert.deepEqual(violations,[]);
    return;
  }
  if (['prep','changed'].includes(name)) {
    await button('Preparar contratación').onclick();
    assert(count(inbox) >= 2);
    if (name === 'changed') assert(!cls('sp-prepare'));
    else {
      assert.match(cls('sp-warning').text,/08001.*Madrid/);
      assert(cls('sp-prepare').all().some(x => x.href?.endsWith(answer)));
      assert(!host.all().some(x => /contratar\.html|spotahome\.html/.test(x.href || '')));
      const message = cls('sp-prepare').querySelectorAll('textarea')[0];
      const agreed = cls('sp-prepare').querySelectorAll('input')[0];
      assert.equal(message.readOnly,true);
      assert.match(message.value,/Espera nuestra confirmación/);
      agreed.checked = true;
      agreed.onchange();
      assert.match(message.value,/Ya puedes continuar/);
      assert(!message.value.includes('https:'));
      agreed.checked = false;
      agreed.onchange();
      assert.match(message.value,/Espera nuestra confirmación/);
    }
  }
  if (button('Asignar técnico')) {
    await button('Asignar técnico').onclick();
    if (['closed','wrong','busy'].includes(name)) {
      assert(!button('Confirmar asignación'));
      if (name === 'busy') assert.match(host.text,/No hay técnicos disponibles/);
      else assert.match(cls('sp-error').text,/garantía vigente|relación entre expediente/);
    } else {
      const selects = cls('sp-assign').querySelectorAll('select');
      const confirm = button('Confirmar asignación');
      assert.equal(selects.length,2);
      assert(confirm.disabled);
      assert.equal(selects[0].children.length,2); // Solo el técnico disponible y la opción vacía.
      const work = name === 'review' ? 'specialized' : 'maintenance';
      selects[0].value = tech;
      selects[0].onchange();
      assert(confirm.disabled);
      selects[1].value = work;
      selects[1].onchange();
      assert(!confirm.disabled);
      await confirm.onclick();
      assert.equal(dialogs.length,1);
      assert.match(dialogs[0],/aviso al técnico/i);
      assert.equal(writes.length,0);
      consent = true;
      await Promise.all([confirm.onclick(),confirm.onclick()]);
      assert.equal(dialogs.length,2);
      assert.equal(count(detail),2);
      if (name !== 'race') {
        assert.equal(writes.length,1);
        const d = writes[0];
        assert.match(d.p_event,/^[0-9a-f-]{36}$/);
        assert.deepEqual(d,{p_id:order,p_technician:tech,p_work_class:work,p_revision:rev,p_event:d.p_event});
      }
      if (['race','old'].includes(name)) assert.match(cls('sp-error').text,/ha cambiado/);
      else if (name === 'other') assert.match(cls('sp-error').text,/ya no está disponible/);
      else if (name === 'invalid') assert.match(cls('sp-error').text,/No se pudo confirmar/);
      else {
        assert.equal(calls.at(-1),inbox);
        assert(button('Ver orden'));
        assert(!button('Asignar técnico'));
        assert.match(host.text,/Pendiente de aceptación del técnico/);
        await button('Ver orden').onclick();
        assert.match(cls('sp-order').text,/Técnico de prueba/);
        assert.equal(writes.length,1);
      }
    }
  }
  if (!['old','success','review','other','invalid'].includes(name)) assert.equal(writes.length,0);
  assert.deepEqual(violations,[]);
}

test('Los tres scripts se cargan en orden en Solicitudes web', () => {
  const positions = scripts.map(([file]) => html.indexOf(file));
  assert(positions.every((p,i) => p >= 0 && (!i || p > positions[i-1])));
});
for (const [name, title] of Object.entries({
  prep:'El acuse permite preparar una consulta y revisar el CP sin activar la contratación',
  expired:'No se prepara la continuación de una prueba caducada',
  stopped:'Sin el canal de avisos disponible se indica la incidencia',
  failed:'No se ofrece continuar con un envío fallido',
  next:'Al aparecer la orden real, actualizar permite asignar sin crear otra orden',
  changed:'Al cambiar el acuse durante la consulta se descarta la preparación anterior',
  waiting:'Sin acuse no se puede preparar ni asignar',
  noack:'La prueba coordinada sin acuse no admite asignación ni con orden',
  held:'Una garantía sin orden no permite asignar ni duplicar la reserva',
  started:'Una contratación iniciada no permite asignar',
  attention:'Una reserva en revisión no permite asignar',
  closed:'Una garantía caducada bloquea la asignación',
  wrong:'El expediente debe corresponder a la orden',
  busy:'No se pueden elegir técnicos no disponibles',
  race:'Si la revisión cambia al releer no se escribe',
  old:'Si el servidor rechaza la revisión no se comunica éxito',
  other:'Se avisa si el técnico deja de estar disponible',
  invalid:'Una respuesta de otra orden no confirma la asignación',
  review:'Trabajo especializado con aviso, cancelación, doble clic, una asignación y consulta de la orden',
  success:'Mantenimiento con aviso, cancelación, doble clic, una asignación y consulta de la orden'
})) test(title,() => scenario(name));


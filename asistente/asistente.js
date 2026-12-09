/* Panel AMJ · Claude en el Panel (09/12/2026, Antonio: «CONSULTAS Y ACCIONES»). De momento solo en beta/.
   - Pregunta en lenguaje normal; responde la función amj-panel-claude con los datos del servidor (mismas lecturas del Panel).
   - Acciones: Claude solo PROPONE. Cada propuesta sale en una ficha y se ejecuta únicamente al pulsar «Confirmar»,
     con las mismas llamadas que «Nueva orden» y «Asignar técnico» (gestion.js), cada una con su clave de idempotencia.
   - Usa la sesión de administrador que ya tiene el Panel (solo la lee). Fuera del Panel publicado no hace nada. */
(function () {
  'use strict';
  const PROD = { url: 'https://biwjrbcfupmbpoxnrolt.supabase.co', clave: 'sb_publishable_ywkQpKdfMksufdqWkv-fyA_OtcxTXEm' };
  const OFICIAL = ['https://19732607.github.io', 'https://panel.amjmaintenance.es'].includes(location.origin)
    && document.documentElement.dataset.amjModo !== 'ensayo' && new URLSearchParams(location.search).get('entorno') !== 'ensayo';
  const CLIENTES = { HELP: 'HELPHOUSING Valencia', HELPBCN: 'HELPHOUSING Barcelona', ENSO: 'ENSO Coliving' };
  const ERRORES = {
    ACCESS_DENIED: 'Tu sesión no es de administrador o ha caducado. Recarga el Panel y vuelve a entrar.',
    AI_NOT_CONFIGURED: 'Claude no está configurado en el servidor.', AI_UNAVAILABLE: 'Claude no responde ahora mismo. Prueba en un momento.',
    SERVICE_UNAVAILABLE: 'El servidor no ha podido completar la consulta. Prueba en un momento.',
    STALE_REVISION: 'La orden ha cambiado desde la propuesta. Pide a Claude que la prepare otra vez.',
    HELP_PROPERTY_NOT_FOUND: 'Ese piso no está en el catálogo del cliente.', OUTSIDE_CONTRACT_DATES: 'La fecha está fuera de las fechas del contrato.',
    HELP_PROPERTY_PENDING_OPENING: 'Piso pendiente de apertura: confírmalo antes de crear la orden.',
    BCN_CONTRACT_NOT_IN_FORCE: 'El servicio de Barcelona debe estar vigente hoy y en la fecha pedida.',
  };
  const msg = (e) => { const t = String((e && e.message) || e || ''); const k = Object.keys(ERRORES).find((x) => t.includes(x)); return k ? ERRORES[k] : (t || 'No se ha podido completar.'); };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
  const E = (tag, attrs, ...hijos) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e[k] = v; else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v); } hijos.flat().forEach((h) => h != null && e.append(h)); return e; };
  const sesion = () => { for (const st of [localStorage, sessionStorage]) { try { const v = st.getItem('amj.panel.session'); if (v) return JSON.parse(v); } catch (_) {} } return null; };
  async function token() {
    if (!OFICIAL) throw new Error('Esta copia del Panel no está conectada a producción.');
    let s = sesion();
    for (let i = 0; i < 10 && s && s.expires_at && s.expires_at < Date.now() + 30000; i++) { await new Promise((r) => setTimeout(r, 1500)); s = sesion(); }
    if (!s || !s.access_token) throw new Error('ACCESS_DENIED');
    return s.access_token;
  }
  async function llamar(nombre, args) {
    const r = await fetch(PROD.url + '/rest/v1/rpc/' + nombre, { method: 'POST', headers: { apikey: PROD.clave, Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) });
    const t = await r.text();
    if (!r.ok) { let m = 'HTTP ' + r.status; try { const j = JSON.parse(t); m = j.message || m; } catch (_) {} if (r.status === 401 || r.status === 403) m = 'ACCESS_DENIED ' + m; throw new Error(m); }
    return t ? JSON.parse(t) : null;
  }
  async function preguntar(mensajes) {
    const r = await fetch(PROD.url + '/functions/v1/amj-panel-claude', { method: 'POST', headers: { apikey: PROD.clave, Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ mensajes }) });
    let j = {}; try { j = await r.json(); } catch (_) {}
    if (!r.ok || !j.ok) throw new Error(j.error || ('HTTP ' + r.status));
    return j;
  }

  const css = `.cl-fab{position:fixed;right:16px;bottom:16px;z-index:60;background:var(--navy,#0d2a4a);color:#fff;border:0;border-radius:24px;padding:12px 18px;font:600 15px system-ui;box-shadow:0 4px 14px rgba(0,0,0,.25);cursor:pointer}
.cl{position:fixed;inset:auto 12px 12px auto;width:min(440px,calc(100vw - 24px));height:min(640px,calc(100vh - 24px));z-index:61;background:#fff;border:1px solid var(--line,#e3e8ef);border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.25);display:flex;flex-direction:column;overflow:hidden}
.cl[hidden]{display:none}.cl-h{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;background:var(--navy,#0d2a4a);color:#fff}
.cl-h button{background:none;border:0;color:#fff;font-size:22px;cursor:pointer}.cl-m{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:var(--bg,#f4f6fa)}
.cl-b{max-width:88%;padding:9px 12px;border-radius:12px;white-space:pre-wrap;line-height:1.4;font-size:14px}.cl-u{align-self:flex-end;background:var(--navy2,#13385f);color:#fff}
.cl-a{align-self:flex-start;background:#fff;border:1px solid var(--line,#e3e8ef);color:var(--txt,#1b2533)}.cl-e{align-self:flex-start;background:#fdecec;color:#a11}
.cl-p{align-self:stretch;background:#fff;border:2px solid var(--cyan,#1bb3d9);border-radius:12px;padding:10px 12px;font-size:14px}
.cl-p b{display:block;margin-bottom:4px;color:var(--navy,#0d2a4a)}.cl-p .k{color:var(--muted,#6b7686)}.cl-p .acc{display:flex;gap:8px;margin-top:8px;align-items:center;flex-wrap:wrap}
.cl-p button{border:0;border-radius:8px;padding:8px 14px;font:600 14px system-ui;cursor:pointer}.cl-ok{background:#1a8a4a;color:#fff}.cl-no{background:var(--line,#e3e8ef);color:var(--txt,#1b2533)}
.cl-p .r{font-size:13px}.cl-p .r.okk{color:#1a8a4a}.cl-p .r.err{color:#a11}
.cl-f{display:flex;gap:8px;padding:10px;border-top:1px solid var(--line,#e3e8ef)}.cl-f textarea{flex:1;resize:none;height:44px;border:1px solid var(--line,#e3e8ef);border-radius:10px;padding:8px;font:14px system-ui}
.cl-f button{background:var(--navy,#0d2a4a);color:#fff;border:0;border-radius:10px;padding:0 16px;font:600 14px system-ui;cursor:pointer}.cl-f button:disabled{opacity:.5}
.cl-s{display:flex;gap:6px;flex-wrap:wrap}.cl-s button{background:#fff;border:1px solid var(--line,#e3e8ef);border-radius:14px;padding:5px 10px;font:13px system-ui;cursor:pointer}`;

  const historia = [];   // {role, content} solo texto: lo que se reenvía a Claude
  let caja, lista, entrada, enviar;

  function burbuja(clase, texto) { const b = E('div', { class: 'cl-b ' + clase, text: texto }); lista.append(b); lista.scrollTop = lista.scrollHeight; return b; }

  function ficha(p) {
    const evento = uuid(); const res = E('span', { class: 'r' });
    const ok = E('button', { class: 'cl-ok', text: 'Confirmar' }); const no = E('button', { class: 'cl-no', text: 'Descartar' });
    const filas = p.tipo === 'nueva_orden'
      ? [['Cliente', CLIENTES[p.cliente] || p.cliente], ['Piso', p.codigo + (p.direccion ? ' · ' + p.direccion : '')], ['Servicio', p.servicio], ['Incidencia', p.descripcion], ['Fecha y hora', p.fecha.split('-').reverse().join('/') + ' · ' + p.hora + ' (orientativa)'], p.acceso ? ['Acceso', p.acceso] : null]
      : [['Orden', 'AMJ-' + p.referencia + (p.servicio ? ' · ' + p.servicio : '')], ['Dirección', p.direccion || '—'], ['Técnico', p.tecnico], ['Clase', p.clase === 'specialized' ? 'Trabajo especializado (pide presupuesto)' : 'Mantenimiento']];
    const f = E('div', { class: 'cl-p' }, E('b', { text: p.tipo === 'nueva_orden' ? 'Nueva orden · pendiente de confirmar' : 'Asignar técnico · pendiente de confirmar' }),
      ...filas.filter(Boolean).map(([k, v]) => E('div', {}, E('span', { class: 'k', text: k + ': ' }), E('span', { text: v }))), E('div', { class: 'acc' }, ok, no, res));
    no.onclick = () => { ok.remove(); no.remove(); res.className = 'r'; res.textContent = 'Descartada. No se ha hecho nada.'; historia.push({ role: 'user', content: '(He descartado la propuesta.)' }); };
    ok.onclick = async () => {
      ok.disabled = no.disabled = true; res.className = 'r'; res.textContent = 'Ejecutando…';
      try {
        let hecho;
        if (p.tipo === 'nueva_orden') {
          const r = await llamar('amj_admin_crear_orden', { p_event: evento, p_cliente: p.cliente, p_codigo: p.codigo, p_servicio: p.servicio, p_descripcion: p.descripcion, p_fecha: p.fecha, p_hora: p.hora, p_acceso: p.acceso || '', p_prueba: false });
          hecho = 'AMJ-' + r.reference + ' creada' + (r.replayed ? ' (ya estaba creada; no se ha duplicado)' : '') + '.';
        } else {
          await llamar('amj_order_set_work_class', { p_order: p.orden_id, p_class: p.clase });
          await llamar('amj_service_admin_assign', { p_id: p.orden_id, p_revision: p.revision, p_event: evento, p_technician: p.tecnico_id });
          hecho = 'AMJ-' + p.referencia + ' asignada a ' + p.tecnico + '. Le ha llegado el aviso.';
        }
        ok.remove(); no.remove(); res.className = 'r okk'; res.textContent = '✔ ' + hecho;
        historia.push({ role: 'user', content: '(He confirmado: ' + hecho + ')' });
      } catch (e) { res.className = 'r err'; res.textContent = msg(e); ok.disabled = no.disabled = false; }
    };
    lista.append(f); lista.scrollTop = lista.scrollHeight;
  }

  async function mandar(texto) {
    texto = (texto || '').trim(); if (!texto || enviar.disabled) return;
    entrada.value = ''; burbuja('cl-u', texto); historia.push({ role: 'user', content: texto });
    enviar.disabled = true; const espera = burbuja('cl-a', 'Pensando…');
    try {
      const r = await preguntar(historia.slice(-24));
      espera.textContent = r.texto; historia.push({ role: 'assistant', content: r.texto });
      (r.propuestas || []).forEach(ficha);
    } catch (e) { espera.className = 'cl-b cl-e'; espera.textContent = msg(e); historia.pop(); }
    enviar.disabled = false; entrada.focus();
  }

  function abrir() {
    if (!caja) {
      lista = E('div', { class: 'cl-m' });
      entrada = E('textarea', { placeholder: 'Pregunta o pide algo… (Intro para enviar)', onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); mandar(entrada.value); } } });
      enviar = E('button', { text: 'Enviar', onclick: () => mandar(entrada.value) });
      const sug = E('div', { class: 'cl-s' }, ['¿Qué órdenes están sin técnico?', '¿Cuánto debo a cada técnico?', '¿Qué alertas tengo pendientes?'].map((t) => E('button', { text: t, onclick: () => mandar(t) })));
      caja = E('div', { class: 'cl', role: 'dialog', 'aria-label': 'Claude' },
        E('div', { class: 'cl-h' }, E('b', { text: '✦ Claude · Panel AMJ' }), E('button', { 'aria-label': 'Cerrar', text: '×', onclick: () => { caja.hidden = true; } })),
        lista, E('div', { class: 'cl-f' }, entrada, enviar));
      lista.append(E('div', { class: 'cl-b cl-a', text: 'Hola, Antonio. Pregúntame por órdenes, técnicos, pagos, ingresos o alertas. También puedo preparar una orden nueva o una asignación: tú la confirmas antes de que se haga nada.' }), sug);
      document.body.append(caja);
    }
    caja.hidden = false; entrada.focus();
  }

  function iniciar() { if (!OFICIAL) return; document.head.append(E('style', { text: css })); document.body.append(E('button', { class: 'cl-fab', text: '✦ Claude', onclick: abrir })); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();

/* Panel por cliente y situación (maqueta validada por Antonio el 27/12/2026, 18:36). Solo se carga en beta/.
   Solo lee: usa los datos y las ventanas que ya tiene panel.js y no llama a ninguna función que escriba.
   Para volver atrás basta con quitar de beta/index.html las dos líneas que cargan esta carpeta. */
'use strict';
(() => {
const RAIZ = new URL('.', document.currentScript.src).href;
window.AMJDiseno = K => { /* lo llama panel.js al terminar de cargarse; K.X son sus datos, siempre los actuales */
  const { $, el, SECS, STATUS, TZ, AL_ACC, real, repCli, finPer, finMesHoy, finDatos, finPiso, dayOf, todayStr, fmtD, ingR2, repCtx, repHilo, rpc, openDr, alGo, alMias, alDo, alTel, alTexto, ieNom, pestanasClientes } = K, A = $('app');
  const MARCA = { ENSO: { logo: 'enso.png', fondo: '#004b2d', ancho: 1 }, HELP: { logo: 'helphousing.png', fondo: '#da0032' }, HELPBCN: { logo: 'helphousing.png', fondo: '#da0032' } };
  const eur = v => Number(v || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' }) + ' €';
  const ORDEN = ['ENSO', 'HELP', 'HELPBCN'];
  const GRUPOS = [
    { id: 'ordenes', t: 'Todas las órdenes', s: ['ordenes', 'hoy', 'pendientes', 'aprobaciones', 'materiales'] },
    { id: 'tecnicos', t: 'Técnicos y sus pagos', s: ['tecnicos', 'pagos'] },
    { id: 'dinero', t: 'Banco y gastos', s: ['ingresos', 'banco', 'recibidas', 'gastos'] },
    { id: 'control', t: 'Avisos y control', s: ['alertas', 'correos', 'informes', 'kpi', 'clientes', 'comercial', 'estado'] }];
  let cli = null, cargas = 0; const CU = {};

  /* ---------- datos: los mismos que usan las demás pantallas ---------- */
  const fichas = () => (Array.isArray(K.FC) ? K.FC : []).slice().sort((a, b) => (ORDEN.indexOf(a.prefijo) + 99) % 99 - (ORDEN.indexOf(b.prefijo) + 99) % 99 || a.nombre.localeCompare(b.nombre));
  const ciudad = f => /barcelona/i.test(f.codigo + f.nombre) || f.prefijo === 'HELPBCN' ? 'Barcelona' : f.ciudad || f.nombre;
  const nombre = f => f.prefijo === 'ENSO' ? 'ENSO' : /^HELP/.test(f.prefijo) ? 'HELPHOUSING ' + ciudad(f) : f.nombre;
  const periodo = f => { const d = f.facturacion && f.facturacion.dia_cierre ? Number(f.facturacion.dia_cierre) : null; return finPer(d, finMesHoy(d)) };
  const deCliente = f => real().filter(o => repCli(o) === f.prefijo);
  const dm = d => d.slice(8, 10) + '/' + d.slice(5, 7);
  const hoyTxt = () => { const t = new Date().toLocaleDateString('es-ES', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }); return t[0].toUpperCase() + t.slice(1) };
  const esMaterial = i => i.clase === 'mat' || /^material/i.test((i.x && i.x.notas) || '');
  const corto = t => String(t || '').replace(/^PRE-\d{4}-\d+ · /, '').replace(/ · AMJ-\d+$/, '');
  function dinero(f) { if (!K.ING) return null; const x = finDatos().find(c => c.cod === f.codigo); return x ? x.items : [] }
  function resumen(f) {
    const O1 = deCliente(f), [d0, d1] = periodo(f), I = dinero(f), P1 = ((K.PD || {}).pendientes || []).filter(p => p.abierto && p.prefijo === f.prefijo);
    const env = ((K.IE || {}).envios || []).filter(e => e.cliente === f.codigo).sort((a, b) => String(b.enviado).localeCompare(String(a.enviado)))[0];
    return { d0, d1, marcha: O1.filter(o => !['completed', 'cancelled'].includes(o.st)), hechas: O1.filter(o => o.st === 'completed' && o.fa && dayOf(o.fa) >= d0 && dayOf(o.fa) <= d1),
      espera: P1.filter(p => p.espera), falta: P1.filter(p => !p.espera), I, cobrar: I && I.filter(i => i.fac && i.pend > 0.004), sinFac: I && I.filter(i => i.e === 'pf' && i.pend > 0.004), env };
  }
  function extra() { /* lo que panel.js solo pide en algunas secciones */
    repCtx(); repHilo(); const p = [K.ctxP, K.hiloP].filter(Boolean), hoy = todayStr();
    fichas().forEach(f => { if (!(f.servicio && f.servicio.cupo) || (CU[f.codigo] && Date.now() - CU[f.codigo].t < 60000)) return; CU[f.codigo] = { ...(CU[f.codigo] || {}), t: Date.now() };
      p.push(rpc('amj_admin_cupo', { p_cliente: f.codigo, p_fecha: hoy }).then(r => { CU[f.codigo].v = r }).catch(() => { CU[f.codigo].v = null })) });
    if (p.length) { const n = ++cargas; Promise.allSettled(p).then(() => { if (n === cargas && /^(inicio|cliente)$/.test(K.sec)) K.renderSec() }) } }
  const cupo = f => { const v = (CU[f.codigo] || {}).v, t = f.servicio && f.servicio.cupo; if (!t) return 'Sin cupo de avisos'; const n = v && v.consumidos; return n == null ? 'Cupo: ' + t + ' avisos al mes' : 'Cupo: ' + n + ' de ' + (v.cupo ?? t) + ' avisos' };

  /* ---------- piezas ---------- */
  const bot = (t, fn, c) => { const b = el('button', c || 'dcb', t); b.type = 'button'; b.onclick = fn; return b };
  const sit = (k, t, v) => { const w = el('div', 'dcs'); w.append(el('span', 'dct dct-' + k, t)); if (v != null) w.append(el('strong', null, String(v))); return w };
  const linea = (a, b, fn) => { const w = el(fn ? 'button' : 'div', 'dcl'); if (fn) { w.type = 'button'; w.onclick = fn } w.append(el('span', null, a)); if (b) w.append(el('span', 'dcn', b)); return w };
  const abre = id => () => { const o = K.O.find(x => x.id === id); if (o) openDr(o) };
  const logo = (f, c) => { const m = MARCA[f.prefijo]; if (!m) return null; const i = el('img', c); i.src = RAIZ + 'logos/' + m.logo; i.alt = nombre(f); i.style.background = m.fondo; return i };
  const irCliente = p => { cli = p; ir('cliente') };
  function ir(s) { K.sec = s; document.querySelectorAll('.nav[data-sec]').forEach(x => x.classList.remove('on')); $('seccion-movil').value = s === 'cliente' ? 'cli:' + cli : s; K.renderSec(); extra(); scrollTo(0, 0) }
  const FASE = o => (STATUS[o.st] || [o.st])[0];

  function tarjeta(f) {
    const r = resumen(f), c = el('section', 'dcc dccli'), h = el('button', 'dch'), t = el('div'), b = el('div', 'dcx'), m = MARCA[f.prefijo];
    if (MARCA[f.prefijo]) c.dataset.cli = f.prefijo; h.type = 'button'; h.setAttribute('aria-label', 'Abrir la ficha de ' + nombre(f)); h.onclick = () => irCliente(f.prefijo); if (m) h.style.background = m.fondo;
    const l = logo(f, 'dcg' + (m && m.ancho ? ' an' : '')); if (l) { l.alt = ''; h.append(l) } t.append(el('b', null, /^HELP/.test(f.prefijo) ? ciudad(f) : nombre(f)), el('span', null, cupo(f))); h.append(t);
    const bl = (k, tx, v, ...L) => { const w = el('div', 'dcf'); w.append(sit(k, tx, v), ...L); b.append(w) };
    const mas = (L, n) => L.length > n ? [linea('y ' + (L.length - n) + ' más')] : [];
    bl('marcha', 'En marcha', r.marcha.length, ...r.marcha.slice(0, 4).map(o => linea('AMJ-' + o.ref + ' · ' + finPiso(o), FASE(o), () => openDr(o))), ...mas(r.marcha, 4));
    if (r.falta.length) bl('falta', 'Por terminar', r.falta.length, ...r.falta.slice(0, 4).map(p => linea('AMJ-' + p.ref + ' · ' + (p.piso || ''), 'desde ' + fmtD(p.visita), abre(p.id))), ...mas(r.falta, 4));
    bl('espera', 'Esperando al cliente', r.espera.length, ...r.espera.slice(0, 4).map(p => linea('AMJ-' + p.ref + ' · ' + (p.piso || ''), 'desde ' + fmtD(p.espera), abre(p.id))), ...mas(r.espera, 4));
    if (r.sinFac && r.sinFac.length) bl('falta', 'Sin facturar', eur(ingR2(r.sinFac.reduce((s, i) => s + i.pend, 0))), ...r.sinFac.slice(0, 4).map(i => linea(corto(i.concepto), eur(i.pend))), ...mas(r.sinFac, 4));
    if (r.cobrar) bl('cobro', 'Por cobrar', eur(ingR2(r.cobrar.reduce((s, i) => s + i.pend, 0))), ...(r.cobrar.length ? r.cobrar.slice(0, 5).map(i => linea(i.clase === 'fijo' ? i.cuando : corto(i.concepto), eur(i.pend))) : [linea('Todo cobrado')]), ...mas(r.cobrar, 5)); else bl('cobro', 'Por cobrar', '…');
    bl('informe', 'Informes', r.env ? 'Enviado' : K.IE ? 'Ninguno enviado' : '…', ...(r.env ? [linea(ieNom(r.env), fmtD(r.env.enviado))] : []));
    bl('hecho', 'Terminadas', r.hechas.length, linea('Del ' + dm(r.d0) + ' al ' + dm(r.d1)));
    c.append(h, b); return c }

  function inicio() {
    const F = fichas(), out = [], T1 = alMias().sort((a, b) => (a.n === 'u' ? 0 : 1) - (b.n === 'u' ? 0 : 1)), w = el('section', 'dcy' + (T1.length ? '' : ' ok')), g = el('div', 'dcyg');
    w.append(el('h2', null, T1.length ? 'Te toca a ti · ' + T1.length : Array.isArray(K.VIG) ? 'No tienes nada pendiente' : 'No se han podido leer los avisos. Recarga la página.'));
    T1.slice(0, 6).forEach(x => { const f = el('div', 'dcyc'), ci = x.o && repCli(x.o); if (MARCA[ci]) f.dataset.cli = ci; const a = x.acc.find(k => !/^(llamar|whatsapp)$/.test(k) || alTel(x.o || {})); f.append(el('b', null, (x.tipo ? x.tipo + ' · ' : '') + x.titulo), el('span', null, alTexto(x))); if (a) f.append(bot(AL_ACC[a][0], () => alDo(x, a), 'dcb rojo')); g.append(f) });
    if (T1.length) w.append(g); if (T1.length > 6) w.append(bot('Ver los ' + T1.length + ' avisos', () => alGo('alertas'))); out.push(w);
    if (!F.length) { out.push(el('div', 'empty', K.FCE ? 'No se han podido leer los clientes. Recarga la página.' : 'Cargando los clientes…')); return out }
    const r = el('div', 'dcr'); F.forEach(f => r.append(tarjeta(f))); out.push(r);
    const otros = real().filter(o => !['completed', 'cancelled'].includes(o.st) && !F.some(f => f.prefijo === repCli(o)));
    if (otros.length) { const c = el('section', 'dcc'), b = el('div', 'dcx'); b.append(el('h2', null, 'Spotahome, particulares e internas'), sit('marcha', 'En marcha', otros.length), ...otros.map(o => linea('AMJ-' + o.ref + ' · ' + (o.work || ''), FASE(o), () => openDr(o)))); c.append(b); out.push(c) }
    return out }

  function ficha() {
    const f = fichas().find(x => x.prefijo === cli); if (!f) return [el('div', 'empty', 'Cargando el cliente…')];
    const r = resumen(f), m = MARCA[f.prefijo], h = el('header', 'dchg'), t = el('div'), g = el('div', 'dcr'), caja = x => { const w = el('section', 'dcc dccli'), b = el('div', 'dcx'); if (m) w.dataset.cli = f.prefijo; b.append(el('h2', null, x)); w.append(b); g.append(w); return b };
    if (m) h.style.background = m.fondo; const l = logo(f, 'dcg gr' + (m && m.ancho ? ' an' : '')); if (l) { l.alt = ''; h.append(l) } t.append(el('b', null, nombre(f)), el('span', null, cupo(f))); h.append(t);
    if (window.AMJGestion && window.AMJGestion.nuevaOrden) h.append(bot('Nueva orden', () => $('newo').click(), 'dcb claro'));
    const a = caja('Órdenes'), fila = o => linea('AMJ-' + o.ref + ' · ' + finPiso(o) + ' · ' + (o.work || ''), (o.tc || 'Sin técnico') + ' · ' + (o.fa ? fmtD(o.fa) : FASE(o)), () => openDr(o)), pend = p => linea('AMJ-' + p.ref + ' · ' + (p.piso || '') + ' · ' + p.texto, 'desde ' + fmtD(p.espera || p.visita), abre(p.id));
    a.append(sit('marcha', 'En marcha', r.marcha.length), ...r.marcha.map(fila)); if (r.falta.length) a.append(sit('falta', 'Por terminar', r.falta.length), ...r.falta.map(pend));
    a.append(sit('espera', 'Esperando al cliente', r.espera.length), ...r.espera.map(pend), sit('hecho', 'Terminadas del ' + dm(r.d0) + ' al ' + dm(r.d1), r.hechas.length), ...r.hechas.sort((x, y) => String(y.fa).localeCompare(String(x.fa))).map(fila));
    const d = caja('Dinero'), suma = L => eur(ingR2(L.reduce((s, i) => s + i.pend, 0))), it = i => linea((i.clase === 'fijo' ? i.cuando + ' · ' : '') + corto(i.concepto), eur(i.pend));
    if (!r.I) d.append(el('p', 'dcp', 'Cargando…')); else { d.append(sit('falta', 'Sin facturar', r.sinFac.length ? suma(r.sinFac) : 'Nada'), ...r.sinFac.map(it), sit('cobro', 'Por cobrar', suma(r.cobrar)), ...r.cobrar.map(i => { const w = it(i); w.firstChild.append(el('small', null, 'Factura ' + i.fac)); return w }), el('p', 'dcp', 'Importes con IVA.')) }
    d.append(bot('Abrir FINANCE', () => alGo('ingresos')));
    d.append(el('h2', null, 'Informes')); const E1 = ((K.IE || {}).envios || []).filter(e => e.cliente === f.codigo).sort((x, y) => String(y.enviado).localeCompare(String(x.enviado))); if (E1.length) E1.slice(0, 6).forEach(e => d.append(linea(ieNom(e), 'enviado el ' + fmtD(e.enviado)))); else d.append(el('p', 'dcp', 'No se ha enviado ninguno.'));
    d.append(bot('Contrato y pisos', () => { pestanasClientes.elegir?.('clientes', f.codigo); alGo('clientes') }));
    const X = r.I && r.I.filter(i => (i.clase === 'extra' || i.clase === 'ord') && !esMaterial(i)), x = caja('Trabajos extra');
    if (!X) x.append(el('p', 'dcp', 'Cargando…')); else { x.append(el('p', 'dcp', X.length + (X.length === 1 ? ' trabajo · ' : ' trabajos · ') + eur(ingR2(X.reduce((s, i) => s + i.base, 0))) + ' sin IVA. Los materiales van aparte.')); X.forEach(i => { const w = linea(corto(i.concepto), null), v = el('span', 'dcn', eur(i.base)); w.firstChild.append(el('small', null, [i.x && i.x.orden_ref ? 'AMJ-' + i.x.orden_ref : null, i.fac ? 'factura ' + i.fac : null, i.cuando].filter(Boolean).join(' · '))); v.append(el('small', i.e === 'co' ? 'vco' : i.fac ? 'vfp' : 'vpf', i.e === 'co' ? 'Cobrado' : i.fac ? 'Por cobrar' : 'Sin facturar')); w.append(v); x.append(w) }) }
    return [h, g] }

  /* ---------- el color del cliente en todas las pantallas: filas, ficha de la orden, avisos y pestañas ---------- */
  const DE = { ENSO: 'ENSO', HELPHOUSING: 'HELP', HELP: 'HELP', HELPBCN: 'HELPBCN' }, NOM = { ENSO: 'ENSO', HELP: 'HELPHOUSING Valencia', HELPBCN: 'HELPHOUSING Barcelona' };
  const pon = (n, c) => { if ((n.dataset.cli || '') === (c || '')) return; if (c) n.dataset.cli = c; else delete n.dataset.cli };
  const porRef = t => { const m = /AMJ-(\d+)/.exec(t || ''); if (!m) return null; const o = K.O.find(x => Number(x.ref) === Number(m[1])), c = o && repCli(o); return MARCA[c] ? c : null };
  function pinta() {
    document.querySelectorAll('#tb tr.r').forEach(n => { const c = porRef(n.querySelector('.ref')?.textContent), e = n.querySelector('.cl'); pon(n, c); if (c && e && e.textContent !== NOM[c]) e.textContent = NOM[c] });
    const d = $('dr'); pon(d, porRef(d.querySelector('.dh')?.textContent));
    document.querySelectorAll('#obody .pdf').forEach(n => pon(n, porRef((n.querySelector('.pdk') || n.querySelector('.pdt b'))?.textContent)));
    document.querySelectorAll('#obody table tr').forEach(n => { if (n.cells && n.cells[0]) pon(n, porRef(n.cells[0].textContent)) });
    document.querySelectorAll('.pestanas-clientes').forEach(l => { let v = null; [...l.children].forEach(b => { const c = DE[b.querySelector('.nombre-corto')?.textContent]; pon(b, c); if (b.getAttribute('aria-selected') === 'true') v = c }); const f = document.getElementById(l.firstElementChild?.getAttribute('aria-controls')); if (f) pon(f, v) }) }
  const ojo = new MutationObserver(pinta); [$('tb'), $('dr'), $('obody')].forEach(n => ojo.observe(n, { childList: true, subtree: true })); ojo.observe($('obody'), { attributes: true, attributeFilter: ['aria-selected'], subtree: true, childList: true });

  SECS.inicio = ['Inicio', inicio]; SECS.cliente = ['Ficha de cliente', ficha];

  /* ---------- menú: los botones de siempre, agrupados en pestañas ---------- */
  const lado = A.querySelector('.side'), viejo = [...lado.querySelectorAll('.nav')], barra = el('nav', 'dcpest'), menu = el('div', 'dcm');
  viejo.forEach(b => { b.classList.add('dcpb'); const t = b.firstChild; if (t && t.nodeType === 3) t.data = t.data.replace(/^[^\p{L}]+/u, '') }); const tit = document.querySelector('#sec-ordenes .title'); if (tit) tit.textContent = 'Órdenes de trabajo'; const banda = document.querySelector('.ensayo-banda'); if (banda) banda.textContent = 'Panel de pruebas · datos reales'; barra.setAttribute('aria-label', 'Pantallas de este apartado'); barra.append(...viejo); A.querySelector('.main').insertBefore(barra, A.querySelector('.main').children[2] || null);
  lado.querySelectorAll('.sec').forEach(x => x.remove()); lado.append(menu); A.classList.add('amjd'); document.body.classList.add('dcbody');
  const deGrupo = b => GRUPOS.find(g => g.s.includes(b.dataset.sec) || (b.id === 'solicitudes-web' && g.id === 'control'));
  let mf = ''; function pintaMenu() {
    const g = GRUPOS.find(x => x.s.includes(K.sec)), F = fichas(), n = alMias().length, fi = JSON.stringify([K.sec, cli, F.map(f => f.prefijo), n]);
    viejo.forEach(b => { b.classList.toggle('dcno', !g || deGrupo(b) !== g) }); barra.hidden = !g; $('sec-other').classList.toggle('dcs0', /^(inicio|cliente)$/.test(K.sec)); if (fi === mf) return; mf = fi;
    const it = (t, on, fn, im) => { const b = bot('', fn, 'dcmi' + (on ? ' on' : '')); if (im) b.append(im); b.append(el('span', null, t)); if (on) b.setAttribute('aria-current', 'page'); return b }, itc = (f, l) => { const b = it(MARCA[f.prefijo] && f.prefijo !== 'ENSO' ? ciudad(f) : nombre(f), K.sec === 'cliente' && cli === f.prefijo, () => irCliente(f.prefijo), l); if (MARCA[f.prefijo]) b.dataset.cli = f.prefijo; return b };
    const av = it('Avisos y control', g && g.id === 'control', () => alGo('alertas')); if (n) av.append(el('b', 'dcav', String(n)));
    menu.replaceChildren(it('Inicio', K.sec === 'inicio', () => ir('inicio')), el('div', 'dcmt', 'Clientes'), ...F.map(f => { const l = logo(f, 'dcmg'); if (l) l.alt = ''; return itc(f, l) }), el('div', 'dcmt', 'AMJ'), ...GRUPOS.filter(x => x.id !== 'control').map(x => it(x.t, g === x, () => alGo(x.s[0]))), av);
    const s = $('seccion-movil'); let og = s.querySelector('optgroup'); if (!og) { og = document.createElement('optgroup'); og.label = 'Inicio y clientes'; s.prepend(og) } const v = s.value; og.replaceChildren(new Option('Inicio', 'inicio'), ...F.map(f => new Option(nombre(f), 'cli:' + f.prefijo))); s.value = K.sec === 'cliente' ? 'cli:' + cli : K.sec === 'inicio' ? 'inicio' : v }
  $('seccion-movil').addEventListener('change', e => { const v = e.target.value; if (v === 'inicio') { e.stopImmediatePropagation(); ir('inicio') } else if (v.startsWith('cli:')) { e.stopImmediatePropagation(); irCliente(v.slice(4)) } }, true);
  const antes = K.renderSec; K.renderSec = function (m) { antes(m); pintaMenu(); if (K.sec === 'inicio') $('otitle').textContent = hoyTxt(); if (/^(inicio|cliente)$/.test(K.sec) && K.lastOk) extra() };
  const q = new URLSearchParams(location.search); if (!q.get('seccion')) { K.sec = 'inicio' } pintaMenu(); if (K.session) K.renderSec();
};
})();

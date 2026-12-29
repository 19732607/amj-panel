/* Panel AMJ · Gestión de órdenes con las mismas funciones que la app de gestión (06/12/2026).
   Ordenado por Antonio: «el Panel tiene que tener las mismas funciones que la app; Airtable es prescindible».
   Usa EXACTAMENTE las mismas llamadas del servidor que la app AMJ Empresas (Gestión AMJ), con la sesión de administrador:
     · Nueva orden ............ amj_admin_pisos + amj_admin_crear_orden (misma creación que las órdenes de Airtable)
     · Lista de órdenes ....... amj_admin_orders (Sin técnico / Abiertas / Todas)
     · Asignar / cambiar ...... amj_admin_technicians + amj_order_set_work_class + amj_service_admin_assign
     · Gestión AMJ ............ amj_service_admin_action (reprogramar, no realizada, cierre manual, corregir informe,
                                autorizar materiales), con los mismos estados permitidos que la app.
   Cada envío lleva su clave de idempotencia: si se corta la conexión y se repite, no se duplica nada. */
(function () {
  'use strict';
  const CLIENTES = [['HELP', 'HELPHOUSING Valencia'], ['HELPBCN', 'HELPHOUSING Barcelona'], ['ENSO', 'ENSO Coliving']];
  const SERVICIOS = ['Fontanería', 'Electricidad', 'Mantenimiento general', 'Carpintería', 'Cerrajería', 'Climatización'];
  const ESTADOS = { draft: 'Borrador', pending_review: 'Pendiente de revisar', pending_assignment: 'Sin técnico', rejected: 'Rechazada (sin técnico)',
    awaiting_technician: 'Asignada, sin aceptar', coordinating: 'Coordinando hora', scheduled: 'Aceptada', on_way: 'En camino', in_progress: 'En curso',
    materials_pending_approval: 'Materiales por aprobar', materials_approved: 'Materiales aprobados', materials_rejected: 'Materiales rechazados',
    completed: 'Finalizada', cancelled: 'Cancelada', not_completed: 'No realizada' };
  const ASIGNABLES = new Set(['pending_review', 'pending_assignment', 'awaiting_technician', 'rejected']);
  const ACCIONES = {
    reschedule: ['Reprogramar visita', 'Nueva hora orientativa. Se avisa al técnico.'],
    not_completed: ['Cerrar como no realizada', 'Cierra como «Visita realizada sin posibilidad de ejecución del trabajo» con el motivo (lo ve el cliente). Cuenta como visita.'],
    manual_close: ['Cerrar con horas manuales', 'Hora real de inicio, horas trabajadas e informe. Se paga como siempre (mínimo 1 h, fracciones de 15 min) y se avisa al cliente.'],
    edit_report: ['Corregir informe', 'Sustituye el informe de una orden finalizada. Se guarda el anterior.'],
    authorize_materials: ['Autorizar materiales', 'Importe de materiales (IVA incluido) que se reconoce al técnico en una orden finalizada.'],
  };
  const disponibles = (s) => (['awaiting_technician', 'coordinating', 'scheduled'].includes(s) ? ['reschedule', 'not_completed', 'manual_close']
    : ['on_way', 'in_progress', 'materials_pending_approval', 'materials_approved', 'materials_rejected'].includes(s) ? ['not_completed', 'manual_close']
    : s === 'completed' ? ['edit_report', 'authorize_materials'] : []);
  const ERRORES = {
    INVALID_SERVICE: 'Elige un servicio.', INCIDENT_DESCRIPTION_REQUIRED: 'Describe la incidencia (al menos 5 caracteres).',
    SCHEDULE_REQUIRED: 'Elige fecha y una hora en punto o y media.', HELP_PROPERTY_NOT_FOUND: 'Ese piso no está en el catálogo del cliente.',
    OUTSIDE_CONTRACT_DATES: 'La fecha está fuera del contrato del cliente. Míralo en su ficha, en «Clientes y contratos».',
    HELP_PROPERTY_PENDING_OPENING: 'Piso pendiente de apertura o de baja: actívalo antes en su ficha, en «Clientes y contratos».',
    PISO_DE_BAJA: 'El piso de esta orden está de baja: no se puede reasignar. Reactívalo antes en «Clientes y contratos».',
    PISO_CAMBIO_DIRECCION: 'El piso ha cambiado de dirección desde esta orden: no se puede reasignar. Crea una orden nueva.',
    BCN_CONTRACT_NOT_IN_FORCE: 'El servicio de Barcelona debe estar vigente hoy y en la fecha solicitada.',
    BCN_ASSET_BILLING_MISMATCH: 'Revisa el piso de Barcelona y su sociedad de facturación en el catálogo.',
    SOURCE_ALREADY_CREATED_WITH_DIFFERENT_DATA: 'La orden ya se creó con los datos que pusiste antes. Búscala en la lista antes de crear otra.',
    DIRECCION_DE_CLIENTE: 'Esa dirección es el código de un piso de cliente. Elige «Cliente con contrato».', DIRECCION_REQUERIDA: 'Escribe la dirección y la localidad.', CONTACTO_REQUERIDO: 'Revisa el nombre y el teléfono.',
    YA_TIENE_VISITA: 'Ese pendiente ya tiene una nueva visita. Recarga y vuelve a mirar.', YA_RESUELTO: 'Ese pendiente ya está resuelto.', VISTA_DESACTUALIZADA: 'Ha cambiado algo mientras creabas la orden. Pulsa otra vez.',
    ACCESS_DENIED: 'Tu sesión no es de administrador o ha caducado. Vuelve a entrar.', STALE_REVISION: 'La orden ha cambiado mientras la mirabas. Actualiza la lista.',
  };
  const msg = (e) => { const t = String((e && e.message) || e || ''); const k = Object.keys(ERRORES).find((x) => t.includes(x)); return k ? ERRORES[k] : (t || 'No se ha podido completar.'); };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
  const E = (tag, attrs, ...hijos) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e[k] = v; else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v); } hijos.flat().forEach((h) => h != null && e.append(h)); return e; };
  const campo = (etiqueta, nodo) => E('label', { class: 'gx-c' }, E('span', { text: etiqueta }), nodo);
  const fmt = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  /* El Panel guarda su sesión de administrador en el navegador ('amj.panel.session') y la renueva solo cada 15 s.
     Este módulo solo LEE esa sesión (nunca la renueva, para no invalidar la del Panel) y solo funciona en el Panel
     publicado contra producción: en una copia local o de ensayo no hace nada. */
  const PROD = { url: 'https://biwjrbcfupmbpoxnrolt.supabase.co', clave: 'sb_publishable_ywkQpKdfMksufdqWkv-fyA_OtcxTXEm' };
  const OFICIAL = ['https://19732607.github.io', 'https://panel.amjmaintenance.es'].includes(location.origin)
    && document.documentElement.dataset.amjModo !== 'ensayo' && new URLSearchParams(location.search).get('entorno') !== 'ensayo';
  const sesion = () => { for (const st of [localStorage, sessionStorage]) { try { const v = st.getItem('amj.panel.session'); if (v) return JSON.parse(v); } catch (_) {} } return null; };
  async function llamar(nombre, args) {
    if (!OFICIAL) throw new Error('Esta copia del Panel no está conectada a producción.');
    let s = sesion();
    for (let i = 0; i < 10 && s && s.expires_at && s.expires_at < Date.now() + 30000; i++) { await new Promise((r) => setTimeout(r, 1500)); s = sesion(); }
    if (!s || !s.access_token) throw new Error('ACCESS_DENIED');
    if (s.expires_at && s.expires_at < Date.now()) throw new Error('Tu sesión ha caducado. Recarga el Panel y vuelve a entrar.');
    const r = await fetch(PROD.url + '/rest/v1/rpc/' + nombre, { method: 'POST', headers: { apikey: PROD.clave, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) });
    const t = await r.text();
    if (!r.ok) { let m = 'HTTP ' + r.status; try { const j = JSON.parse(t); m = j.message || j.hint || m; } catch (_) {} if (r.status === 401 || r.status === 403 || /ACCESS_DENIED/.test(t)) m = 'ACCESS_DENIED ' + m; throw new Error(m); }
    return t ? JSON.parse(t) : null;
  }
  const horas = () => { const r = []; for (let h = 7; h <= 21; h++) for (const m of ['00', '30']) r.push(String(h).padStart(2, '0') + ':' + m); return r; };
  const localISO = (v) => (v ? new Date(v).toISOString() : '');

  const css = `.gx{position:fixed;inset:0;background:rgba(10,20,40,.45);z-index:60;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:24px 10px}
  .gx[hidden]{display:none}.gxb{background:#fff;border-radius:14px;max-width:760px;width:100%;box-shadow:0 10px 40px rgba(0,0,0,.25);font:14px/1.45 system-ui,sans-serif;color:#0d2140}
  .gxh{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;border-bottom:1px solid #e5eaf2}.gxh b{font-size:17px}
  .gxh button{border:0;background:none;font-size:24px;cursor:pointer;color:#56657d}.gxc{padding:14px 18px}.gx-c{display:flex;flex-direction:column;gap:4px;margin:0 0 10px}
  .gx-c span{font-weight:600;font-size:13px;color:#3b4a63}.gx input,.gx select,.gx textarea{font:inherit;padding:8px 10px;border:1px solid #c8d2e1;border-radius:8px;width:100%;box-sizing:border-box}
  .gx textarea{min-height:76px}.gx .fila{display:grid;grid-template-columns:1fr 1fr;gap:10px}.gx .ok{color:#0a7a3c;font-weight:600}.gx .err{color:#b3261e;font-weight:600}
  .gx .bt{background:#0d2140;color:#fff;border:0;border-radius:9px;padding:9px 14px;font-weight:600;cursor:pointer}.gx .bt.s{background:#e9eef6;color:#0d2140}
  .gx .bt[disabled]{opacity:.5;cursor:default}.gx .tabs{display:flex;gap:6px;margin-bottom:10px}.gx .tabs button{border:1px solid #c8d2e1;background:#fff;border-radius:20px;padding:6px 12px;cursor:pointer}
  .gx .tabs button[aria-selected=true]{background:#0d2140;color:#fff;border-color:#0d2140}.gx .ord{border:1px solid #e1e7f0;border-radius:10px;padding:10px 12px;margin-bottom:8px}
  .gx .ord .t{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}.gx .ord .acc{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.gx .nota{color:#56657d;font-size:12.5px}
  .gx .caja{background:#f5f8fc;border-radius:10px;padding:10px 12px;margin-top:8px}.gestion-btn{margin-left:8px}`;

  function modal(titulo) {
    let m = document.getElementById('gx');
    if (!m) { document.head.append(E('style', { text: css })); m = E('div', { class: 'gx', id: 'gx', hidden: true }); document.body.append(m); m.onclick = (e) => { if (e.target === m) m.hidden = true; }; }
    const cuerpo = E('div', { class: 'gxc' });
    m.replaceChildren(E('div', { class: 'gxb', role: 'dialog', 'aria-label': titulo }, E('div', { class: 'gxh' }, E('b', { text: titulo }), E('button', { 'aria-label': 'Cerrar', text: '×', onclick: () => { m.hidden = true; } })), cuerpo));
    m.hidden = false; return cuerpo;
  }

  /* Fotos: mismo circuito que la app (función amj-service-media: reserva, tamaño, huella SHA-256 y verificación).
     Las imágenes se convierten a JPEG (máx. 2000 px) en el navegador: así valen también las del iPhone (HEIC). */
  async function aJpeg(file) {
    if (/^video\//.test(file.type)) return { blob: file, type: file.type, name: file.name };
    const img = await createImageBitmap(file); const k = Math.min(1, 2000 / Math.max(img.width, img.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
    return { blob, type: 'image/jpeg', name: file.name.replace(/\.[^.]+$/, '') + '.jpg' };
  }
  async function subirFotos(orden, lista, progreso) {
    const archivos = Array.from(lista).slice(0, 20); const res = { total: archivos.length, ok: 0, errores: [] };
    for (let i = 0; i < archivos.length; i++) {
      progreso(i + 1, archivos.length);
      try {
        const f = await aJpeg(archivos[i]);
        if (!['image/jpeg', 'image/png', 'video/mp4', 'video/quicktime'].includes(f.type)) throw new Error('formato no admitido');
        const bytes = new Uint8Array(await f.blob.arrayBuffer()); if (bytes.length > 52428800) throw new Error('más de 50 MB');
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).map((b) => b.toString(16).padStart(2, '0')).join('');
        const s = sesion(); if (!s || !s.access_token) throw new Error('sin sesión');
        const q = new URLSearchParams({ order: orden, file: uuid(), name: f.name.slice(0, 200) });
        let r;
        for (let intento = 0; intento < 3; intento++) {
          r = await fetch(PROD.url + '/functions/v1/amj-service-media?' + q, { method: 'POST', body: bytes,
            headers: { apikey: PROD.clave, Authorization: 'Bearer ' + s.access_token, 'Content-Type': f.type, 'X-AMJ-Bytes': String(bytes.length), 'X-AMJ-SHA256': hash } });
          if (r.ok || r.status < 500) break;
        }
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error === 'MEDIA_READ_ONLY' ? 'el servidor aún no permite a AMJ subir fotos' : (j.error || 'HTTP ' + r.status));
        res.ok++;
      } catch (e) { res.errores.push(archivos[i].name + ': ' + (e.message || e)); }
    }
    return res;
  }

  /* 29/12/2026 (Antonio: «debe admitir pegado»): fotos y vídeos pegados en el recuadro (Ctrl+V, Cmd+V o botón derecho › Pegar), además de elegidos.
     El botón «Pegar foto» solo sale donde el navegador deja leer lo copiado; el de la app de Claude no deja.
     Se ven en miniatura y se quitan antes de crear la orden. Validado por Antonio con la AMJ-690 (29/12/2026, 20:44): beta y principal. */
  function adjuntos(entrada, vivo) {
    const lista = [], tira = E('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin:8px 0' }), aviso = E('div', { class: 'nota', role: 'status' }); let n = 0;
    const pinta = () => tira.replaceChildren(...lista.map((f) => { const quita = E('button', { type: 'button', 'aria-label': 'Quitar ' + f.name, text: '×', style: 'position:absolute;top:2px;right:2px;width:28px;height:28px;border:0;border-radius:14px;background:#0d2140;color:#fff;font-size:18px;line-height:1;cursor:pointer', onclick: () => { lista.splice(lista.indexOf(f), 1); pinta(); aviso.textContent = lista.length ? lista.length + ' de 20' : ''; } });
      let v; if (/^video\//.test(f.type)) v = E('div', { text: '▶ ' + f.name, style: 'padding:30px 6px 6px;font-size:11px;overflow:hidden;height:100%;box-sizing:border-box;background:#e9eef6' });
      else { const u = URL.createObjectURL(f); v = E('img', { alt: f.name, src: u, style: 'width:100%;height:100%;object-fit:cover', onload: () => URL.revokeObjectURL(u), onerror: () => URL.revokeObjectURL(u) }); }
      return E('div', { class: 'adj', style: 'position:relative;width:88px;height:88px;border-radius:8px;overflow:hidden;border:1px solid #c8d2e1' }, v, quita); }));
    const suma = (fs, pegado) => { const valen = fs.filter((f) => /^image\//.test(f.type) || f.type === 'video/mp4' || f.type === 'video/quicktime'), caben = valen.slice(0, 20 - lista.length);
      caben.forEach((f) => lista.push(pegado ? new File([f], 'pegada-' + (++n) + '.' + (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('quicktime', 'mov'), { type: f.type }) : f)); pinta();
      aviso.textContent = !valen.length ? 'Eso no es una foto ni un vídeo MP4 o MOV.' : caben.length < valen.length ? 'Solo caben 20. Las demás no se han añadido.' : lista.length + ' de 20'; };
    entrada.addEventListener('change', () => { if (entrada.files.length) suma(Array.from(entrada.files)); entrada.value = ''; });
    const alPegar = (e) => { if (!vivo().isConnected) { document.removeEventListener('paste', alPegar); return; } if (document.getElementById('gx').hidden) return;
      const d = e.clipboardData, enZona = zona.contains(e.target); let fs = Array.from((d && d.files) || []);
      if (!fs.length) fs = Array.from((d && d.items) || []).filter((i) => i.kind === 'file').map((i) => i.getAsFile()).filter(Boolean);
      if (!fs.length) { if (enZona) { e.preventDefault(); aviso.textContent = 'Lo copiado no trae la foto ni el vídeo. En WhatsApp, botón derecho sobre la foto › Copiar imagen. Si es un vídeo, guárdalo y elígelo.'; } return; }
      /* al copiar texto de Word o Excel llega también una imagen: en un campo de escribir manda el texto */
      if (!enZona && d.getData('text/plain') && /^(TEXTAREA|INPUT)$/.test(e.target.tagName)) return;
      e.preventDefault(); if (activo) suma(fs, true); };
    let activo = true; document.addEventListener('paste', alPegar);
    /* recuadro donde se puede pegar con el ratón: es editable solo para que el navegador ofrezca «Pegar»; no se puede escribir en él */
    const zona = E('div', { contenteditable: 'true', role: 'textbox', 'aria-label': 'Pega aquí la foto o el vídeo', class: 'pegar-zona', inputmode: 'none', spellcheck: 'false', style: 'margin:8px 0;padding:18px 12px;min-height:60px;box-sizing:border-box;border:2px dashed #7d93b5;border-radius:10px;background:#f5f8fc;text-align:center;font-weight:600;color:#0d2140;caret-color:transparent;cursor:pointer', text: 'Haz clic aquí y pega la foto o el vídeo (Ctrl+V o botón derecho › Pegar)' });
    zona.addEventListener('beforeinput', (e) => { if (e.inputType !== 'insertFromPaste') e.preventDefault(); }); zona.addEventListener('drop', (e) => e.preventDefault());
    const boton = E('button', { type: 'button', class: 'bt s', text: 'Pegar foto', hidden: true, onclick: async () => {
      try { const fs = []; for (const it of await navigator.clipboard.read()) { const t = it.types.find((x) => /^image\//.test(x)); if (t) fs.push(await it.getType(t)); }
        if (fs.length) suma(fs, true); else aviso.textContent = 'No hay ninguna foto copiada.'; } catch (_) { boton.hidden = true; zona.focus(); aviso.textContent = 'Aquí el botón no está permitido. Pega en el recuadro con Ctrl+V o con el botón derecho.'; } } });
    /* si el navegador lo tiene prohibido, el botón no llega a salir */
    if (navigator.clipboard && navigator.clipboard.read) Promise.resolve().then(() => navigator.permissions.query({ name: 'clipboard-read' })).then((x) => { boton.hidden = x.state === 'denied'; }, () => { boton.hidden = false; });
    const caja = E('div', { style: 'margin-bottom:10px' }, zona, boton, aviso, tira);
    return { lista, caja, cierra: () => { activo = false; caja.remove(); } };
  }

  /* ---------- Nueva orden (real) ---------- */
  function nuevaOrden() {
    try { document.getElementById('nw').hidden = true; } catch (_) {}
    const c = modal('Nueva orden');
    const evento = uuid();
    const cli = E('select', {}, CLIENTES.map(([v, t]) => E('option', { value: v, text: t })));
    /* Los clientes añadidos en «Clientes y contratos» se suman solos; si la lectura falla, quedan los de siempre. */
    llamar('amj_admin_ficha_clientes', {}).then((l) => (l || []).filter((x) => x.prefijo && !CLIENTES.some(([v]) => v === x.prefijo)).forEach((x) => cli.append(E('option', { value: x.prefijo, text: x.nombre })))).catch(() => {});
    /* AMJ-ARQ-005: para quién es la orden. La elección aparece cuando el servidor ya la admite; si no, todo sigue como antes. */
    const para = E('select', {}, [['contrato', 'Cliente con contrato'], ['particular', 'Particular'], ['interna', 'Interna de AMJ']].map(([v, t]) => E('option', { value: v, text: t })));
    const T = (m, ph) => E('input', { maxlength: m, placeholder: ph || '' }), nombre = T(120), telefono = T(20), calle = T(300, 'Calle, número y puerta'), localidad = T(160); telefono.type = 'tel';
    const piso = E('select', {}, E('option', { value: '', text: 'Cargando pisos…' }));
    const serv = E('select', {}, E('option', { value: '', text: 'Elige servicio' }), SERVICIOS.map((s) => E('option', { value: s, text: s })));
    const desc = E('textarea', { placeholder: 'Qué pasa, dónde y cualquier detalle útil para el técnico' });
    const manana = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const fecha = E('input', { type: 'date', value: manana, min: new Date().toISOString().slice(0, 10) });
    const hora = E('select', {}, horas().map((h) => E('option', { value: h, text: h, selected: h === '10:00' })));
    const acceso = E('input', { placeholder: 'Llaves, portero, teléfono del inquilino… (opcional)' });
    const prueba = E('input', { type: 'checkbox' });
    const fotos = E('input', { type: 'file', accept: 'image/*,video/mp4,video/quicktime', multiple: true });
    const estado = E('div', { class: 'nota' });
    const crear = E('button', { class: 'bt', text: 'Crear orden' });
    const adj = adjuntos(fotos, () => crear);
    async function cargarPisos() {
      piso.replaceChildren(E('option', { value: '', text: 'Cargando pisos…' })); piso.disabled = true;
      try {
        const l = await llamar('amj_admin_pisos', { p_cliente: cli.value });
        piso.replaceChildren(E('option', { value: '', text: l.length ? 'Elige el piso (' + l.length + ')' : 'Este cliente no tiene pisos en el catálogo' }),
          ...l.map((p) => E('option', { value: p.codigo, text: p.codigo + ' · ' + (p.direccion || '') + (p.localidad ? ' · ' + p.localidad : '') + (p.estado && !/^(ok|activo|operativo)$/i.test(p.estado) ? ' · ' + p.estado : '') })));
      } catch (e) { piso.replaceChildren(E('option', { value: '', text: 'No se pudieron cargar: ' + msg(e) })); }
      piso.disabled = false;
    }
    /* AMJ-ARQ-009: si el piso tiene algo pendiente, se avisa antes de crear la orden y se puede añadir a esta visita. */
    let pend = [], suma = []; const avisoPend = E('div', { class: 'caja', style: 'display:none', role: 'status' });
    llamar('amj_admin_pendientes', {}).then((j) => { pend = ((j && j.pendientes) || []).filter((x) => x.abierto && !x.sigue && x.candidatas); verPend(); }).catch(() => {});
    function verPend() {
      suma = []; const l = para.value === 'contrato' && piso.value ? pend.filter((x) => x.prefijo === cli.value && x.piso === piso.value) : [];
      avisoPend.style.display = l.length ? '' : 'none'; if (!l.length) return;
      avisoPend.replaceChildren(E('b', { text: 'Este piso tiene algo pendiente' }), ...l.map((x) => {
        const fila = E('label', { style: 'display:flex;gap:8px;align-items:flex-start;margin-top:8px' });
        if (x.aprobada) { fila.append(E('span', { text: 'AMJ-' + x.ref + ': ' + x.texto + ' Tiene presupuesto aprobado: va en su propia orden, desde «Pendientes».' })); return fila; }
        const m = E('input', { type: 'checkbox', style: 'width:20px;height:20px;flex:0 0 auto;margin:0' }); m.onchange = () => { suma = m.checked ? [...suma, x] : suma.filter((y) => y !== x); };
        fila.append(m, E('span', { text: 'Añadir a esta visita: ' + x.texto + ' (AMJ-' + x.ref + ')' })); return fila; }),
        E('div', { class: 'nota', text: 'Si no lo marcas, sigue pendiente. Si lo marcas, el técnico lo lee en la orden y al terminar confirmas si se hizo.' }));
    }
    piso.addEventListener('change', verPend); para.addEventListener('change', verPend);
    async function crearConPendiente() {
      const d = { p_event: evento, p_origenes: suma.map((x) => x.id), p_tipo: 'anadido', p_servicio: serv.value, p_descripcion: desc.value.trim() + suma.map((x) => '\nAdemás, pendiente de una visita anterior: ' + x.texto).join(''), p_fecha: fecha.value, p_hora: hora.value, p_acceso: acceso.value.trim() };
      const v = await llamar('amj_admin_continuacion_crear', { ...d, p_guardar: false, p_revision: null }); return llamar('amj_admin_continuacion_crear', { ...d, p_guardar: true, p_revision: v.revision });
    }
    cli.onchange = () => { cargarPisos(); verPend(); }; cargarPisos();
    crear.onclick = async () => {
      estado.className = 'nota'; const libre = para.value !== 'contrato'; const falta = suma.length && prueba.checked ? 'Una orden de prueba no puede llevar un pendiente real.' : !libre && !piso.value ? 'Elige el piso.' : para.value === 'particular' && (nombre.value.trim().length < 2 || telefono.value.replace(/\D/g, '').length < 9) ? 'Escribe el nombre y el teléfono de la persona.' : libre && (calle.value.trim().length < 8 || localidad.value.trim().length < 2) ? 'Escribe la dirección y la localidad.' : !serv.value ? 'Elige el servicio.' : desc.value.trim().length < 5 ? 'Describe la incidencia (al menos 5 caracteres).' : !fecha.value ? 'Elige la fecha.' : '';
      if (falta) { estado.className = 'err'; estado.textContent = falta; return; }
      crear.disabled = true; estado.textContent = 'Creando la orden…';
      try {
        const r = libre ? await llamar('amj_admin_crear_orden_libre', { p_event: evento, p_clase: para.value, p_servicio: serv.value, p_descripcion: desc.value.trim(), p_fecha: fecha.value, p_hora: hora.value, p_direccion: calle.value.trim(), p_localidad: localidad.value.trim(),
          p_nombre: nombre.value.trim(), p_telefono: telefono.value.trim(), p_acceso: acceso.value.trim(), p_prueba: prueba.checked }) : suma.length ? await crearConPendiente() : await llamar('amj_admin_crear_orden', { p_event: evento, p_cliente: cli.value, p_codigo: piso.value, p_servicio: serv.value, p_descripcion: desc.value.trim(),
          p_fecha: fecha.value, p_hora: hora.value, p_acceso: acceso.value.trim(), p_prueba: prueba.checked });
        let textoFotos = '';
        const archivos = adj.lista.slice(); fotos.disabled = true; adj.cierra();
        if (archivos.length) { estado.textContent = 'Orden AMJ-' + r.reference + ' creada. Subiendo fotos…'; const sub = await subirFotos(r.id, archivos, (i, n) => { estado.textContent = 'Orden AMJ-' + r.reference + ' creada. Subiendo foto ' + i + ' de ' + n + '…'; });
          textoFotos = ' Fotos: ' + sub.ok + ' de ' + sub.total + ' subidas' + (sub.errores.length ? ' (no se pudo: ' + sub.errores.join('; ') + ')' : '') + '.'; }
        estado.className = 'ok'; estado.textContent = '✔ AMJ-' + r.reference + ' creada' + (r.replayed ? ' (ya estaba creada; no se ha duplicado)' : '') + '. Estado: ' + (ESTADOS[r.status] || r.status) + '.' + textoFotos;
        crear.replaceWith(E('div', { class: 'acc', style: 'display:flex;gap:8px;flex-wrap:wrap' },
          E('button', { class: 'bt', text: 'Asignar técnico ahora', onclick: () => asignar({ id: r.id, reference: r.reference, status: r.status }, () => gestionar('sin_tecnico')) }),
          E('button', { class: 'bt s', text: 'Otra orden', onclick: nuevaOrden }),
          E('button', { class: 'bt s', text: 'Ver órdenes sin técnico', onclick: () => gestionar('sin_tecnico') })));
        /* el Panel refresca la lista solo cada 15 s */
      } catch (e) { estado.className = 'err'; estado.textContent = msg(e); crear.disabled = false; }
    };
    const cPara = campo('Para quién es', para), deContrato = [campo('Cliente', cli), campo('Piso o lugar', piso), avisoPend], persona = E('div', { class: 'fila' }, campo('Nombre', nombre), campo('Teléfono', telefono)), sitio = E('div', { class: 'fila' }, campo('Dirección', calle), campo('Localidad', localidad)), nPara = E('div', { class: 'nota', style: 'margin-bottom:10px' });
    const elegido = () => { const v = para.value; deContrato.forEach((x) => { if (x !== avisoPend) x.style.display = v === 'contrato' ? '' : 'none'; }); verPend(); persona.style.display = v === 'particular' ? '' : 'none'; sitio.style.display = v === 'contrato' ? 'none' : '';
      nPara.textContent = v === 'contrato' ? 'Cuenta en su cupo y sale en su informe.' : v === 'particular' ? 'No gasta cupo de ningún cliente. En FINANCE sale en «Particulares».' : 'No gasta cupo ni sale en ningún informe. El técnico cobra como siempre.'; };
    para.onchange = elegido; elegido(); cPara.style.display = nPara.style.display = 'none'; llamar('amj_admin_ordenes_cliente', {}).then(() => { cPara.style.display = nPara.style.display = ''; }).catch(() => {});
    c.append(cPara, nPara, ...deContrato, persona, sitio, campo('Servicio', serv), campo('Incidencia', desc),
      E('div', { class: 'fila' }, campo('Fecha solicitada', fecha), campo('Hora', hora)), campo('Instrucciones de acceso', acceso),
      campo('Fotos y vídeos (opcional, hasta 20; los verá el técnico)', fotos), adj.caja,
      E('label', { class: 'gx-c', style: 'flex-direction:row;align-items:center;gap:8px' }, prueba, E('span', { text: 'Orden de PRUEBA (el técnico verá «NO DESPLAZARSE»)' })),
      E('div', { class: 'nota', text: 'La orden entra en el mismo circuito que las de la app: sale en el Panel y en la app al momento. Después asignas el técnico aquí mismo.' }),
      E('div', { style: 'display:flex;gap:10px;align-items:center;margin-top:10px' }, crear, estado));
  }

  /* ---------- Gestión de órdenes ---------- */
  const eurosSP = n => Number.isInteger(n) ? (n/100).toLocaleString('es-ES',{style:'currency',currency:'EUR'}) : 'Pendiente';
  async function comercialSP(){
    const c=modal('FINANCE · Spotahome · Seguimiento comercial');
    try{
      c.append(E('p',{text:'Consultando reservas, órdenes e ingresos…'}));
      const rows=await llamar('amj_admin_sp_comercial',{});
      c.replaceChildren(E('p',{text:'Lectura de expedientes reales. El pagador es el propietario verificado. Las garantías no se contabilizan como cobros.'}));
      if(!rows.length)c.append(E('p',{class:'nota',text:'Sin reservas comerciales de Spotahome. El piloto utiliza Stripe TEST.'}));
      for(const r of rows){
        const b=E('section',{class:'ord',style:'display:block;overflow-wrap:anywhere'});c.append(b);
        const line=(k,v)=>b.append(E('div',{},E('strong',{text:k+' · '}),String(v)));
        line(r.referencia?'AMJ-'+r.referencia:'Sin orden vinculada',r.solicitud||r.reserva);
        line('Titular e inmueble',[...new Set([r.titular,r.inmueble,r.cliente].filter(Boolean))].join(' · '));
        line('Tipo de cliente',r.tipo_cliente==='individual'?'Particular':r.tipo_cliente||'Por confirmar');
        line('Canal de origen','Spotahome');
        line('Estado',r.orden||r.estado);
        if(!r.validado)line('Revisión necesaria','Verificar pagador, inmueble y orden antes de facturar.');
        line('Garantía activa',eurosSP(r.garantia));line('Capturado menos devoluciones',eurosSP(r.capturado));
        if(r.factura_web)line('Factura web existente',r.factura_web+' · comprobar antes de emitir');
        for(const q of r.presupuestos)line(q.numero,q.estado+' · Gmail '+(q.gmail||'sin registro'));
        if(!r.presupuestos.length)line('Presupuesto','Sin vincular');
        for(const i of r.ingresos){
          line(i.factura||'Sin número de factura',eurosSP(i.total)+' · cobrado en FINANCE '+eurosSP(i.cobrado)+' · saldo '+eurosSP(i.total-i.cobrado));
        }
        if(!r.ingresos.length)line('Ingreso','Sin vincular');
        const registrado=r.ingresos.reduce((sum,i)=>sum+i.cobrado,0);
        if(registrado!==r.capturado)line('Pendiente de conciliación','Diferencia entre Stripe y FINANCE de '+eurosSP(r.capturado-registrado));
        line('Liquidaciones a técnicos',eurosSP(r.pagos_tecnicos));
        line('Materiales reconocidos',eurosSP(r.materiales));
      }
    }catch(e){c.replaceChildren(E('p',{class:'err',text:msg(e)}))}
  }
  async function financeSP(id, datos) {
    const c=modal('FINANCE · Spotahome · Pruebas');
    c.append(E('div',{class:'nota',text:'Consultando el expediente…'}));
    try {
      const rows=await llamar('amj_admin_finance_sp',{p:datos||{}});
      c.replaceChildren(E('p',{text:'Piloto sin validez fiscal. Las operaciones de prueba quedan fuera de ingresos, banco, pagos y envíos.'}));
      if(!id){
        const piloto=E('section',{class:'ord',style:'display:block;overflow-wrap:anywhere'});
        c.append(piloto);
        try{
          const visitas=await llamar('amj_sp_finance_piloto',{});
          const euros=n=>(n/100).toLocaleString('es-ES',{style:'currency',currency:'EUR'});
          if(!visitas.length)piloto.remove();
          for(const v of visitas){
            const cierre=v.estado==='terminada' && Number.isInteger(v.total_ct) && Number.isInteger(v.base_ct);
            const texto=cierre?'Duración simulada de '+v.minutos_simulados+' min · Base '+euros(v.base_ct)+' · IVA '+euros(v.total_ct-v.base_ct)+' · Total de prueba '+euros(v.total_ct):
              v.estado==='cancelada'?'Prueba cancelada sin liquidación.':
              v.estado==='terminada'?'Revisar tarifa antes de calcular el importe.':'Pendiente de cierre desde la app del técnico.';
            if(v.titular)piloto.append(E('strong',{text:v.titular+(v.tipo_cliente==='individual'?' · Particular':'')}),E('p',{text:'Canal de origen · Spotahome'}));
            piloto.append(E('strong',{text:v.ref+' · Prueba '+(v.conciliada?'conciliada':v.estado)}),
              E('p',{text:v.tecnico+' · '+v.fecha+' · '+(v.franja==='am'?'08:00–13:00':'14:00–18:00')}),
              E('p',{text:v.capturado_test_ct!=null?'Garantía de prueba liquidada.':v.autorizada_test?'Stripe TEST · '+(Date.parse(v.caduca_test)>Date.now()?'Garantía autorizada':'Garantía caducada')+' · '+euros(v.garantia_referencia_ct)+' · Vencimiento '+new Date(v.caduca_test).toLocaleString('es-ES',{timeZone:'Europe/Madrid'}):'Sin garantía de prueba registrada.'}),
              E('p',{text:texto}),cierre&&v.proforma?E('strong',{text:'Proforma interna '+v.proforma}):null,
              E('div',{class:'nota',text:v.stripe_estado_test==='conciliada'?'Stripe TEST conciliado · Captura '+euros(v.capturado_test_ct)+' · Comisión '+euros(v.comision_test_ct)+' · Neto '+euros(v.neto_test_ct):v.stripe_estado_test==='revisar'?'Revisar el cierre de Stripe TEST.':v.stripe_estado_test==='succeeded'?'Captura TEST realizada. Pendiente de conciliación.':cierre?'Pendiente de verificar el cierre en Stripe TEST.':'Sin captura de prueba.'}),
              E('div',{class:'nota',text:'Sin cobro real ni factura fiscal. No contabilizado.'}));
          }
        }catch{piloto.append(E('p',{class:'err',text:'No se pudo verificar el piloto de la app.'}))}
        if(piloto.isConnected)piloto.append(E('button',{class:'bt s',text:'Actualizar piloto',onclick:()=>financeSP()}));
      }
      if(!rows.length) c.append('Sin órdenes con garantía TEST.');
      for(const r of rows.filter(x=>!id||x.orden===id)){
        const box=E('section',{class:'ord',style:'display:block;overflow-wrap:anywhere'});
        c.append(box);
        const line=(k,v)=>box.append(E('div',{style:'margin:6px 0'},E('strong',{text:k+' · '}),String(v)));
        const button=(t,fn)=>E('button',{class:'bt',text:t,onclick:fn});
        const stages=['Garantía registrada','Presupuesto de prueba','Aceptación registrada en pruebas','Ejecución simulada','Proforma pendiente de cobro','Conciliado en Stripe TEST'];
        box.append(E('div',{class:'t'},E('b',{text:'AMJ-'+r.ref}),E('span',{text:stages[r.fase]})));
        line('Solicitud',r.solicitud+' · '+r.fecha);
        line('Propietario de prueba',r.detalle.nombre+' · '+r.detalle.direccion);
        line('Trabajo',r.detalle.trabajo);
        line('Condiciones revisadas',fmt(r.revision));
        line('Garantía inicial',eurosSP(r.garantia)+(r.estado==='autorizado'?' · autorizada hasta '+fmt(r.vence):r.estado==='capturado'?' · liquidada en pruebas':' · '+r.estado));
        const details=E('details',{},E('summary',{text:'Reserva e historial'}),E('p',{text:r.reserva}));
        for(const h of r.historial||[])details.append(E('div',{text:fmt(h.fecha)+' · '+h.accion.replaceAll('_',' ')}));
        box.append(details);
        if(!r.coherente||r.devuelto){line('Revisión necesaria','Comprueba la vinculación o la devolución antes de continuar.');continue}
        if(!id){box.append(button('Abrir expediente AMJ-'+r.ref,()=>financeSP(r.orden)));continue}
        if(r.fase){
          line(r.fase>=4?'Proforma sin validez fiscal':'Presupuesto',r.doc.numero+' · '+r.minutos+' min · sin materiales');
          line('Base',eurosSP(r.base)+' + '+eurosSP(r.total-r.base)+' de IVA (21 %)');
          line('Total',eurosSP(r.total));
          line('Coste técnico supuesto',eurosSP(r.coste));
          line('Margen antes de comisión',eurosSP(r.base-r.coste));
        }
        if(r.fase===5){
          line('Cobro TEST',eurosSP(r.total)+' · '+r.cargo);
          line('Comisión Stripe TEST',eurosSP(r.comision));
          line('Neto Stripe TEST',eurosSP(r.neto)+' · '+r.movimiento);
          line('Margen simulado sin IVA',eurosSP(r.margen));
          line('Saldo de la proforma',eurosSP(0));
        }else if(r.fase===1||(!r.fase&&Date.parse(r.expira)<=Date.now())){
          line('Aceptación web',Date.parse(r.expira)<=Date.now()?'Enlace caducado. Requiere revisión.':'Pendiente en el enlace personal hasta '+fmt(r.expira)+'. Actualiza tras la aceptación.');
        }else{
          const args={orden:id,total:r.total,accion:['presupuesto',null,'ejecucion_simulada','proforma'][r.fase]};
          const min=E('input',{type:'number',min:1,max:120,step:1,required:true});
          const cost=E('input',{type:'number',min:0,max:9999.99,step:0.01,required:true});
          if(!r.fase)box.append(campo('Minutos previstos de reparación (1–120)',min),campo('Coste técnico supuesto en euros, sin IVA',cost));
          const error=E('p',{role:'alert',style:'color:#922'});
          const next=button(['Preparar presupuesto TEST','','Simular ejecución sin desplazamiento','Generar proforma TEST','Capturar y conciliar '+eurosSP(r.total)+' en Stripe TEST'][r.fase],async()=>{
            next.disabled=true;
            try{
              if(!r.fase){
                if(!min.reportValidity()||!cost.reportValidity())return;
                args.minutos=min.valueAsNumber;args.coste=Math.round(cost.valueAsNumber*100);
              }
              if(r.fase===4){
                const s=sesion();
                if(!s?.access_token)throw Error('Sesión caducada');
                const res=await fetch(PROD.url+'/functions/v1/amj-sp-finance-test',{method:'POST',headers:{apikey:PROD.clave,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({orden:id,total:r.total}),redirect:'error'});
                const out=await res.json();
                if(!res.ok||out.ok!==true)throw Error('Cierre pendiente de verificar · '+(out.error||res.status)+'. Actualiza y reintenta con la misma orden.');
                await financeSP(id);
              }else await financeSP(id,args);
            }catch(e){error.textContent=msg(e)}finally{next.disabled=false}
          });
          box.append(next,error);
        }
        box.append(E('button',{class:'bt s',text:'Actualizar expediente',onclick:()=>financeSP(id)}));
      }
      if(id)c.append(E('button',{class:'bt s',text:'Todos los expedientes Spotahome',onclick:()=>financeSP()}));
    } catch(e){c.replaceChildren(E('div',{class:'err',text:msg(e)}),E('button',{class:'bt s',text:'Volver a consultar',onclick:()=>financeSP(id)}))}
  }
  const pilotoSP=o=>/\[PRUEBA SPOTAHOME /i.test(o.description||'');
  async function gestionar(filtro = 'sin_tecnico') {
    const c = modal('Gestión de órdenes');
    const tabs = E('div', { class: 'tabs', role: 'tablist' }, [['sin_tecnico', 'Sin técnico'], ['abiertas', 'Abiertas'], ['todas', 'Todas']].map(([v, t]) =>
      E('button', { role: 'tab', 'aria-selected': String(v === filtro), text: t, onclick: () => gestionar(v) })));
    const lista = E('div', {}, E('div', { class: 'nota', text: 'Cargando órdenes…' }));
    c.append(E('div', { style: 'display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap' }, tabs, E('button', { class: 'bt', text: '+ Nueva orden', onclick: nuevaOrden })), lista);
    try {
      const todas=await llamar('amj_admin_orders',{p_filter:filtro,p_limit:100});
      const filas=todas.filter(o=>filtro==='todas'||!pilotoSP(o));
      if (!filas.length) { lista.replaceChildren(E('div', { class: 'nota', text: 'No hay órdenes en esta vista.' })); return; }
      lista.replaceChildren(...filas.map((o) => {
        const acc = E('div', { class: 'acc' });
        if(pilotoSP(o))return E('div',{class:'ord'},E('b',{text:'AMJ-'+o.reference+' · Spotahome TEST · Asignación bloqueada'}),E('button',{class:'bt s',text:'Ver en FINANCE',onclick:()=>financeSP(o.id)}));
        if (ASIGNABLES.has(o.status)) acc.append(E('button', { class: 'bt', text: o.technician_id && o.status !== 'rejected' ? 'Cambiar técnico' : 'Asignar técnico', onclick: () => asignar(o, () => gestionar(filtro)) }));
        disponibles(o.status).forEach((a) => acc.append(E('button', { class: 'bt s', text: ACCIONES[a][0], onclick: () => accion(o, a, () => gestionar(filtro)) })));
        if (gestionable(o)) acc.append(E('button', { class: 'bt s', text: 'Añadir fotos', onclick: () => fotosOrden(o, () => gestionar(filtro)) }), E('button', { class: 'bt s', text: 'Cancelar orden', onclick: () => cancelar(o, () => gestionar(filtro)) }));
        return E('div', { class: 'ord' },
          E('div', { class: 't' }, E('b', { text: 'AMJ-' + o.reference + ' · ' + (o.service || '') }), E('span', { text: ESTADOS[o.status] || o.status })),
          E('div', { class: 'nota', text: [o.address, o.locality, o.confirmed_time ? 'hora ' + fmt(o.confirmed_time) : (o.preferred_date ? 'pedida ' + o.preferred_date + ' ' + (o.preferred_time || '') : ''),
            o.technician_name ? 'técnico: ' + o.technician_name : 'sin técnico', o.customer_name].filter(Boolean).join(' · ') }), acc);
      }));
    } catch (e) { lista.replaceChildren(E('div', { class: 'err', text: msg(e) })); }
  }

  async function asignar(o, volver) {
    if(pilotoSP(o))return financeSP(o.id);
    const c = modal('Asignar técnico · AMJ-' + o.reference);
    const sel = E('select', {}, E('option', { value: '', text: 'Cargando técnicos…' }));
    const clase = E('select', {}, E('option', { value: 'maintenance', text: 'Mantenimiento' }), E('option', { value: 'specialized', text: 'Trabajo especializado (pide presupuesto)' }));
    const estado = E('div', { class: 'nota' }); const ok = E('button', { class: 'bt', text: 'Asignar', disabled: true }); const evento = uuid();
    c.append(campo('Técnico', sel), campo('Clase de trabajo', clase), E('div', { class: 'nota', text: 'Al asignar, al técnico le llega el aviso en la app. La clase se guarda antes, como en la app.' }),
      E('div', { style: 'display:flex;gap:10px;align-items:center;margin-top:10px' }, ok, E('button', { class: 'bt s', text: 'Volver', onclick: volver }), estado));
    try {
      const [ts, actual] = await Promise.all([llamar('amj_admin_technicians', {}), o.revision == null ? llamar('amj_admin_orders', { p_filter: 'todas', p_limit: 50 }).then((l) => l.find((x) => x.id === o.id)) : Promise.resolve(o)]);
      if (!actual) throw new Error('No encuentro la orden en la lista. Actualiza y vuelve a intentarlo.');
      o = actual;
      /* AMJ-ARQ-017: primero los técnicos de la ciudad del piso. Si el servidor aún no da localidades, la lista de siempre. */
      const zonas = ts.some((t) => 'zona' in t) ? await llamar('amj_admin_tecnico_zona', {}).then((r) => r.zonas || [], () => []) : [];
      const loc = (o.locality || '').toLowerCase(), dir = (o.address || '').toLowerCase().trim();
      const zona = zonas.find((z) => loc.includes(z.nombre.toLowerCase())) || (loc ? null : zonas.find((z) => dir.endsWith(z.nombre.toLowerCase())));
      const op = (t) => E('option', { value: t.id, text: t.name + (t.available ? ' · disponible' : ' · no disponible') + ' · ' + t.open_orders + ' abiertas' });
      const orden = ts.slice().sort((a, b) => (b.available - a.available) || a.name.localeCompare(b.name, 'es')), aqui = zona ? orden.filter((t) => t.zona === zona.codigo) : [];
      sel.replaceChildren(E('option', { value: '', text: 'Elige técnico (' + ts.length + ')' }), ...(aqui.length ? [E('optgroup', { label: 'De ' + zona.nombre }, ...aqui.map(op)), E('optgroup', { label: 'Los demás' }, ...orden.filter((t) => !aqui.includes(t)).map(op))] : orden.map(op)));
      ok.disabled = false;
    } catch (e) { estado.className = 'err'; estado.textContent = msg(e); }
    ok.onclick = async () => {
      if (!sel.value) { estado.className = 'err'; estado.textContent = 'Elige el técnico.'; return; }
      ok.disabled = true; estado.className = 'nota'; estado.textContent = 'Asignando…';
      try {
        await llamar('amj_order_set_work_class', { p_order: o.id, p_class: clase.value });
        await llamar('amj_service_admin_assign', { p_id: o.id, p_revision: o.revision, p_event: evento, p_technician: sel.value });
        estado.className = 'ok'; estado.textContent = '✔ Asignada a ' + sel.options[sel.selectedIndex].text.split(' · ')[0] + '. Le ha llegado el aviso.';
        /* el Panel refresca la lista solo cada 15 s */
        ok.replaceWith(E('button', { class: 'bt', text: 'Volver a la lista', onclick: volver }));
      } catch (e) { estado.className = 'err'; estado.textContent = msg(e); ok.disabled = false; }
    };
  }

  function accion(o, a, volver) {
    const [titulo, ayuda] = ACCIONES[a]; const c = modal(titulo + ' · AMJ-' + o.reference); const evento = uuid();
    const ahora = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
    const cuando = E('input', { type: 'datetime-local', value: new Date(ahora.getTime() + (a === 'reschedule' ? 3600000 : -3600000)).toISOString().slice(0, 16) });
    const texto = E('textarea', {}); if (a === 'edit_report') texto.value = o.report || '';
    const horasT = E('input', { type: 'number', min: '0.25', step: '0.25', value: '1' }); const pagar = E('input', { type: 'checkbox', checked: true });
    const importe = E('input', { inputmode: 'decimal', placeholder: '0,00' }); const estado = E('div', { class: 'nota' }); const ok = E('button', { class: 'bt', text: 'Aplicar' });
    c.append(E('div', { class: 'caja nota', text: ayuda }));
    if (a === 'reschedule') c.append(campo('Nueva hora', cuando));
    if (a === 'not_completed') c.append(campo('Hora de la visita', cuando), campo('Motivo (lo ve el cliente)', texto), E('label', { class: 'gx-c', style: 'flex-direction:row;align-items:center;gap:8px' }, pagar, E('span', { text: 'Pagar la hora mínima al técnico' })));
    if (a === 'manual_close') c.append(E('div', { class: 'fila' }, campo('Hora real de inicio', cuando), campo('Horas trabajadas', horasT)), campo('Informe', texto));
    if (a === 'edit_report') c.append(campo('Informe', texto));
    if (a === 'authorize_materials') c.append(campo('Importe de materiales con IVA (€)', importe), campo('Nota', texto));
    c.append(E('div', { style: 'display:flex;gap:10px;align-items:center;margin-top:10px' }, ok, E('button', { class: 'bt s', text: 'Volver', onclick: volver }), estado));
    ok.onclick = async () => {
      const t = texto.value.trim(); const fecha = cuando.value ? new Date(cuando.value) : null; let input; let falta = '';
      if (a === 'reschedule') { falta = !fecha || fecha < new Date(Date.now() + 300000) ? 'La nueva hora debe ser futura.' : ''; input = { time: localISO(cuando.value) }; }
      if (a === 'not_completed') { falta = t.length < 3 ? 'Escribe el motivo.' : ''; input = { reason: t, pay: pagar.checked, time: localISO(cuando.value) }; }
      if (a === 'manual_close') { const h = Number(horasT.value); falta = !(h > 0) ? 'Escribe las horas.' : (fecha && fecha.getTime() + h * 3600000 > Date.now()) ? 'La hora de inicio más las horas termina en el futuro.' : t.length < 5 ? 'Escribe el informe.' : ''; input = { start: localISO(cuando.value), hours: h, report: t }; }
      if (a === 'edit_report') { falta = t.length < 5 ? 'Escribe el informe.' : ''; input = { report: t }; }
      if (a === 'authorize_materials') { const v = Number(String(importe.value).replace(',', '.')); falta = !(v >= 0) || importe.value === '' ? 'Escribe un importe válido.' : t.length < 3 ? 'Escribe una nota.' : ''; input = { amount: v, note: t }; }
      if (falta) { estado.className = 'err'; estado.textContent = falta; return; }
      ok.disabled = true; estado.className = 'nota'; estado.textContent = 'Aplicando…';
      try {
        await llamar('amj_service_admin_action', { p_id: o.id, p_event: evento, p_action: a, p_input: input });
        estado.className = 'ok'; estado.textContent = '✔ Aplicada: ' + titulo + '.';
        /* el Panel refresca la lista solo cada 15 s */
        ok.replaceWith(E('button', { class: 'bt', text: 'Volver a la lista', onclick: volver }));
      } catch (e) { estado.className = 'err'; estado.textContent = msg(e); ok.disabled = false; }
    };
  }

  /* ---------- Cancelar una orden y añadirle fotos (29/12/2026, OK de Antonio a las 20:52; de momento solo en beta/) ----------
     Cancelar usa la misma acción que la app (amj_service_action · cancel, con motivo). Añadir fotos usa la misma subida que «Nueva orden».
     Solo órdenes de la cuenta de AMJ: en las de la web, cancelar puede cobrarle al cliente la tarjeta retenida, y una foto de AMJ saldría como del técnico. */
  const BETA = /\/beta\//.test(location.pathname);
  const deAMJ = (o) => o.customer_kind === 'company' && /^AMJ MAINTENANCE$/i.test((o.customer_name || '').trim());
  const viva = (o) => !['draft', 'completed', 'cancelled'].includes(o.status);
  const empezada = (o) => !!o.started_at || ['in_progress', 'materials_pending_approval', 'materials_approved', 'materials_rejected'].includes(o.status);
  const gestionable = (o) => BETA && !pilotoSP(o) && deAMJ(o) && viva(o);
  /* la orden tal como está ahora en el servidor: el estado y la revisión pueden haber cambiado desde que se abrió la lista */
  const actual = async (o) => { const l = await llamar('amj_admin_orders', { p_filter: 'todas', p_limit: 1, p_before: Number(o.reference) + 1 }); const x = l.find((z) => z.id === o.id); if (!x) throw new Error('No encuentro la orden. Recarga el Panel.'); return x; };
  const pie = (...n) => E('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:10px' }, ...n);

  async function cancelar(o, volver) {
    const c = modal('Cancelar orden · AMJ-' + o.reference), evento = uuid(), estado = E('div', { class: 'nota', role: 'status', text: 'Comprobando la orden…' }); c.append(estado);
    let x; try { x = await actual(o); } catch (e) { estado.className = 'err'; estado.textContent = msg(e); c.append(pie(E('button', { class: 'bt s', text: 'Volver', onclick: volver }))); return; }
    if (!gestionable(x)) { estado.className = 'err'; estado.textContent = !viva(x) ? 'Esta orden está ' + (ESTADOS[x.status] || x.status).toLowerCase() + ': ya no se puede cancelar.' : 'Es una orden de la web: cancelarla puede cobrarle al cliente. Hazlo desde la app de AMJ Empresas.'; c.append(pie(E('button', { class: 'bt s', text: 'Volver', onclick: volver }))); return; }
    const tec = (x.technician_name || '').split(' ')[0], motivo = E('textarea', { maxlength: 500, placeholder: 'Por ejemplo: el cliente ya no lo necesita' });
    const ok = E('button', { class: 'bt', text: 'Cancelar la orden' }), no = E('button', { class: 'bt s', text: 'Volver', onclick: volver }); let seguro = false;
    estado.textContent = '';
    c.prepend(E('div', { class: 'nota', text: [ESTADOS[x.status] || x.status, x.description, x.address].filter(Boolean).join(' · ') }),
      E('div', { class: 'caja' }, E('b', { text: 'Qué pasa si la cancelas' }), E('ul', { style: 'margin:6px 0 0;padding-left:18px' },
        E('li', { text: tec ? 'A ' + tec + ' le llega el aviso de que está cancelada.' : 'No tiene técnico: no se avisa a nadie.' }), E('li', { text: 'No gasta cupo del cliente ni genera pago al técnico.' }), E('li', { text: 'No se puede recuperar: habría que crear otra.' }))),
      empezada(x) ? E('div', { class: 'caja err', text: (tec || 'El técnico') + ' ya ha empezado. Si la cancelas, no cobra ese tiempo. Si estuvo allí, usa «Cerrar como no realizada» o «Cerrar con horas manuales».' }) : '', campo('Motivo', motivo));
    motivo.oninput = () => { if (seguro) { seguro = false; ok.textContent = 'Cancelar la orden'; estado.textContent = ''; } };
    c.append(pie(ok, no));
    ok.onclick = async () => {
      const t = motivo.value.trim(); if (t.length < 3) { estado.className = 'err'; estado.textContent = 'Escribe el motivo.'; return; }
      if (!seguro) { seguro = true; ok.textContent = 'Sí, cancelar AMJ-' + x.reference; estado.className = 'nota'; estado.textContent = 'No se puede deshacer. Pulsa otra vez para confirmar.'; return; }
      ok.disabled = motivo.disabled = true; estado.className = 'nota'; estado.textContent = 'Cancelando…';
      try { await llamar('amj_service_action', { p_id: x.id, p_revision: x.revision, p_event: evento, p_action: 'cancel', p_input: { reason: t } });
        estado.className = 'ok'; estado.textContent = '✔ AMJ-' + x.reference + ' cancelada.'; no.remove(); ok.replaceWith(E('button', { class: 'bt', text: 'Cerrar', onclick: volver }));
      } catch (e) { estado.className = 'err'; estado.textContent = /STALE_REVISION/.test(e.message) ? 'La orden ha cambiado mientras tanto. Vuelve y ábrela otra vez.' : msg(e); ok.disabled = motivo.disabled = false; seguro = false; ok.textContent = 'Cancelar la orden'; }
    };
  }

  async function fotosOrden(o, volver) {
    const c = modal('Añadir fotos o vídeos · AMJ-' + o.reference), estado = E('div', { class: 'nota', role: 'status', text: 'Comprobando la orden…' }); c.append(estado);
    const atras = E('button', { class: 'bt s', text: 'Volver', onclick: volver });
    let x; try { x = await actual(o); } catch (e) { estado.className = 'err'; estado.textContent = msg(e); c.append(pie(atras)); return; }
    if (!gestionable(x)) { estado.className = 'err'; estado.textContent = !viva(x) ? 'Esta orden está ' + (ESTADOS[x.status] || x.status).toLowerCase() + ': ya no admite fotos.' : 'Es una orden de la web: las fotos las suben el cliente y el técnico.'; c.append(pie(atras)); return; }
    const fotos = E('input', { type: 'file', accept: 'image/*,video/mp4,video/quicktime', multiple: true }), ok = E('button', { class: 'bt', text: 'Subir' }), adj = adjuntos(fotos, () => ok);
    estado.textContent = '';
    c.prepend(E('div', { class: 'nota', text: [ESTADOS[x.status] || x.status, x.description, x.address].filter(Boolean).join(' · ') }), campo('Fotos y vídeos', fotos), adj.caja,
      E('div', { class: 'nota', text: 'Le salen al técnico en la orden como enviadas por el cliente. No le llega aviso: si ya va de camino, díselo. Las fotos entran en el informe al cliente.' }));
    c.append(pie(ok, atras));
    ok.onclick = async () => {
      const l = adj.lista.slice(); if (!l.length) { estado.className = 'err'; estado.textContent = 'Pega o elige al menos una foto.'; return; }
      ok.disabled = fotos.disabled = true; estado.className = 'nota'; const s = await subirFotos(x.id, l, (i, n) => { estado.textContent = 'Subiendo ' + i + ' de ' + n + '…'; });
      adj.cierra(); estado.className = s.errores.length ? 'err' : 'ok'; estado.textContent = (s.errores.length ? '' : '✔ ') + s.ok + ' de ' + s.total + ' subidas a AMJ-' + x.reference + '.' + (s.errores.length ? ' No se pudo: ' + s.errores.join('; ').replace(/MEDIA_LIMIT/g, 'la orden ya tiene 20 archivos') : '');
      atras.remove(); ok.replaceWith(E('button', { class: 'bt', text: 'Cerrar', onclick: volver }));
    };
  }

  /* ---------- Conexión con el Panel ---------- */
  function conectar() {
    const nuevo0 = document.getElementById('newo');
    // Espera a que el Panel haya montado sus botones (los enlaza al cargar) y entonces los dirige aquí.
    if (!OFICIAL || !nuevo0 || typeof nuevo0.onclick !== 'function') return false;
    for (const id of ['newo', 'fab']) { const b = document.getElementById(id); if (b) b.onclick = nuevaOrden; }
    const nuevo = document.getElementById('newo');
    if (nuevo && !document.getElementById('gestion-btn')) {
      const g = E('button', { class: (nuevo.className || '') + ' gestion-btn', id: 'gestion-btn', text: 'Gestionar órdenes', onclick: () => gestionar('sin_tecnico') });
      nuevo.after(g);
    }
    window.AMJGestion = { comercialSP, financeSP, nuevaOrden, gestionar, asignar, accion, ...(BETA ? { cancelar, fotosOrden } : {}) };
    return true;
  }
  if (!conectar()) { const t = setInterval(() => { if (conectar()) clearInterval(t); }, 300); setTimeout(() => clearInterval(t), 60000); }
})();

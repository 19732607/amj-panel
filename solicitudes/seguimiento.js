// La reserva y la orden las genera el proceso web tras la garantía de Stripe.
// Esta ficha no recibe enlaces privados, no crea reservas y no envía correo.
(() => {
  'use strict';
  const correo = /^[a-f0-9]{12,32}$/;
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const sinTecnico = ['pending_review', 'pending_assignment', 'rejected'];
  const fase = {
    pending_review:'Pendiente de revisión', pending_assignment:'Sin técnico', rejected:'Rechazada por el técnico',
    awaiting_technician:'Pendiente de aceptación del técnico', coordinating:'Coordinando la cita',
    scheduled:'Cita confirmada', on_way:'En camino', in_progress:'En ejecución',
    materials_pending_approval:'Materiales pendientes de aprobación', materials_approved:'Materiales aprobados',
    materials_rejected:'Materiales rechazados', completed:'Finalizada', cancelled:'Cancelada', not_completed:'No realizada'
  };
  const errores = {
    ACCESS_DENIED:'Renueva la sesión de administración del panel.',
    TECHNICIAN_UNAVAILABLE:'El técnico ya no está disponible. Vuelve a consultar la lista.',
    TECHNICIAN_DECLINED_ORDER:'Este técnico ya rechazó la orden. Elige otro.',
    TECHNICIAN_NOT_ELIGIBLE:'Este técnico ya no está habilitado. Vuelve a consultar la lista.',
    STALE_REVISION:'La orden ha cambiado. Revisa su estado actualizado antes de continuar.',
    INVALID_TRANSITION:'El estado actual de la orden no permite asignar un técnico.',
    GARANTIA:'No se acredita una garantía vigente para esta orden. Revisa la reserva en FINANCE.',
    VINCULO:'No se pudo verificar la relación entre expediente, reserva y orden. Asignación bloqueada.'
  };
  function paso(a) {
    const ap = a.aceptacion_amj;
    if (a.reserva_real) {
      if (a.orden) {
        const n = Number(a.orden);
        if (!Number.isSafeInteger(n) || n < 1 || !uuid.test(a.reserva_real)) return null;
        const posible = sinTecnico.includes(a.estado_operativo_real) && a.estado_reserva_real === 'retenida' &&
          !a.cita_real && (!ap?.coordinada || !!ap.confirmada_en);
        return {
          titulo:'Orden AMJ-' + n, mensaje:fase[a.estado_operativo_real] || 'Consultar estado de la orden',
          accion:posible ? 'Asignar técnico' : 'Ver orden', tipo:posible ? 'asignar' : 'orden'
        };
      }
      const estado = a.estado_reserva_real;
      if (estado === 'retenida') return {titulo:'Garantía retenida',mensaje:'Esperando la orden automática. Si no aparece al actualizar, revisa la incidencia de la reserva. No la dupliques.'};
      if (estado === 'iniciada') return {titulo:'Contratación iniciada',mensaje:'Falta la confirmación de la garantía. Stripe la comunicará al servidor para crear la orden.'};
      if (estado === 'atencion') return {titulo:'Reserva en revisión',mensaje:'Comprueba la fecha y la cuenta del titular antes de continuar. No repitas la contratación.'};
      if (['expirada','cancelada'].includes(estado)) return {titulo:estado === 'expirada' ? 'Reserva caducada' : 'Reserva cancelada',mensaje:'Sin orden activa.'};
      return {titulo:'Revisar reserva',mensaje:'Aún no consta una orden vinculada.'};
    }
    if (!a.entrada || a.orden || !ap?.aceptada_en || !correo.test(a.gmail) || a.conciliada || a.asignacion) return null;
    if (a.piloto || ap.coordinada) {
      if (!ap.confirmada_en || !correo.test(ap.confirmacion_gmail))
        return {titulo:'Esperando el acuse del titular',mensaje:'La entrega del mensaje por sí sola no permite avanzar.'};
      if (!a.piloto || !ap.coordinada || a.piloto_real !== true)
        return {titulo:'Prueba en pausa',mensaje:'No hay una autorización vigente para esta prueba coordinada.'};
      if (ap.correo !== 'entregado' || ap.estado_envio !== 'LISTO')
        return {titulo:'Revisar comunicaciones',mensaje:'Comprueba la entrega del correo y la disponibilidad de los avisos antes de continuar.'};
      return {titulo:'Siguiente paso · Contratación',mensaje:'El titular confirma los datos y acepta las condiciones. Cuando Stripe confirme la garantía, AMJ creará la orden automáticamente y podrás asignar un técnico.',accion:'Preparar contratación',tipo:'preparar'};
    }
    return ['fallido','retenido','cancelado'].includes(ap.correo)
      ? {titulo:'Revisar envío',mensaje:'No se ha podido entregar el correo de contratación.'}
      : {titulo:'Pendiente del titular',mensaje:'El titular completa la contratación en su enlace. Al confirmarse la garantía se crea la orden y podrás asignar técnico.'};
  }

  function verificarOrden(a, x) {
    const o = x?.ordenes?.length === 1 && x.ordenes[0];
    if (!o || !uuid.test(o.order_id) || o.referencia !== Number(a.orden) || o.modo !== 'live'
      || o.canal !== 'spotahome' || o.expediente_sp !== a.ref || o.reserva_id !== a.reserva_real
      || o.excluido_informes === true || !Number.isSafeInteger(o.revision)) throw Error('VINCULO');
    return o;
  }
  function asignable(o) {
    if (!sinTecnico.includes(o.estado_operativo) || o.cita_confirmada || o.llegada_at || o.cierre_at ||
        (o.tecnico_id && o.estado_operativo !== 'rejected')) throw Error('INVALID_TRANSITION');
    if (o.estado_reserva !== 'retenida' || !(Date.parse(o.retenida_en) <= Date.now()) ||
        !(Number(o.garantias_abiertas) > 0) || !(Date.parse(o.capture_before) > Date.now())) throw Error('GARANTIA');
  }

  window.amjPasoSpotahome = function(a, article, {make,link,date,token,consulta,refresh}) {
    const actual = paso(a);
    if (!actual) return;
    const box = make('section', null, 'sp-next'), actions = make('div',null,'sp-actions');
    const body = make('div'), aviso = make('div',null,'sp-detail');
    aviso.setAttribute('role','status');
    box.append(make('strong',actual.titulo),make('div',actual.mensaje),actions,body,aviso);
    article.append(box);
    function boton(texto, tarea, primario=false) {
      const b = make('button',texto,primario ? 'sp-primary' : '');
      b.type = 'button';
      b.onclick = async () => {
        if (b.disabled) return;
        b.disabled = true;
        try { await tarea(); }
        finally { b.disabled = false; }
      };
      return b;
    }
    function vigente(auth) {
      if (!auth || auth !== token() || !box.isConnected) throw Error('ACCESS_DENIED');
    }
    function mostrarError(e, escritura=false) {
      aviso.className = 'sp-error';
      aviso.textContent = errores[e.message] || (escritura
        ? 'No se pudo confirmar la asignación. Actualiza el estado antes de volver a intentarlo.'
        : 'No se pudo consultar el expediente. Actualiza el estado para reintentarlo.');
    }
    function estado(txt) { aviso.className = 'sp-detail'; aviso.textContent = txt; }
    async function actualizar() {
      estado('Consultando el expediente…');
      const rows = await refresh();
      if (!box.isConnected) {
        const destino = document.getElementById(article.id);
        if (destino) {
          const d = destino.closest('details');
          if (d) d.open = true;
          destino.scrollIntoView({block:'nearest'});
        }
        return;
      }
      estado(rows ? 'Comprobado ahora. Sin cambios en la solicitud.' : 'No se pudo comprobar el estado. Actualiza de nuevo.');
    }
    async function abrir() {
      body.replaceChildren();
      estado('Verificando los datos de la ficha…');
      const auth = token();
      try {
        vigente(auth);
        if (actual.tipo === 'preparar') {
          const datos = await consulta('amj_sp_bandeja',{p:{vista:'solicitudes'}},auth);
          vigente(auth);
          const filas = datos.avisos?.filter(x=>x.ref === a.ref && x.gmail === a.gmail);
          const fila = filas?.length === 1 && filas[0];
          if (!fila || paso(fila)?.tipo !== 'preparar' || fila.aceptacion_amj.confirmacion_gmail !== a.aceptacion_amj.confirmacion_gmail) {
            await actualizar();
            return;
          }
          preparar(fila);
        } else {
          const o = await leerOrden(auth);
          vigente(auth);
          if (actual.tipo === 'asignar') await asignar(o,auth);
          else await detalle(o,auth);
        }
        estado('');
      } catch (e) { mostrarError(e); }
    }
    if (actual.accion) actions.append(boton(actual.accion,abrir,true));
    actions.append(boton('Actualizar estado',actualizar));

    function preparar(fila) {
      const p = make('div',null,'sp-prepare'), datos = fila.datos || {};
      const prefijo = {Madrid:'28',Barcelona:'08',Valencia:'46'}[datos.ciudad];
      const revisar = prefijo && (!/^\d{5}$/.test(datos.cp) || !String(datos.cp).startsWith(prefijo));
      const fecha = /^\d{4}-\d{2}-\d{2}$/.test(datos.fecha) ? datos.fecha.split('-').reverse().join('/') : 'por acordar';
      const franja = {am:'08:00–13:00',pm:'14:00–18:00'}[datos.franja] || 'por acordar';
      p.append(make('strong','Coordinar la prueba con el titular'),
        make('div','Fecha solicitada · '+fecha+' · Franja '+franja));
      if (revisar) p.append(make('div','Revisa el código postal '+(datos.cp || 'pendiente')+' para '+datos.ciudad+' antes de contratar.','sp-warning'));
      p.append(make('p','El titular conserva su enlace privado en el correo inicial. Puedes preparar una consulta o, si ya está todo acordado, las instrucciones para continuar.'));
      const datosListos = make('input'), acuerdo = make('label',null,'sp-agreement');
      datosListos.type = 'checkbox';
      acuerdo.append(datosListos,make('span','Ya hemos acordado la dirección, el código postal, la fecha, la franja y quién aportará la garantía de 145,20 €.'));
      const mensaje = make('textarea');
      mensaje.readOnly = true;
      mensaje.rows = 4;
      mensaje.setAttribute('aria-label','Propuesta de respuesta al titular');
      const consultaDatos = 'Hola, gracias por confirmar la recepción del correo de '+fila.ref+'. Antes de continuar, ¿podemos confirmar la dirección completa con su código postal, la fecha, la franja de visita y quién aportará la garantía de 145,20 €? Espera nuestra confirmación antes de usar el enlace. Por favor, no envíes datos de tarjeta por correo.';
      const continuar = 'Hola, gracias por confirmar los datos de '+fila.ref+'. Ya puedes continuar con el enlace del correo inicial de AMJ. Revisa los datos de la visita y las condiciones antes de aceptar. La garantía temporal de 145,20 € se autoriza en la web. Por favor, no envíes datos de tarjeta por correo. Te confirmaremos la cita por separado.';
      mensaje.value = consultaDatos;
      const ops = make('div',null,'sp-actions');
      const copiar = boton('Copiar consulta',async()=>{
        try { await navigator.clipboard.writeText(mensaje.value); estado('Texto copiado. No se ha enviado ningún mensaje.'); }
        catch { mensaje.select(); estado('Copia el texto seleccionado.'); }
      });
      datosListos.onchange = () => {
        mensaje.value = datosListos.checked ? continuar : consultaDatos;
        copiar.textContent = datosListos.checked ? 'Copiar instrucciones' : 'Copiar consulta';
        estado('');
      };
      ops.append(copiar,link('Abrir el hilo en Gmail','https://mail.google.com/mail/u/?authuser=amjfacility%40gmail.com#all/'+fila.aceptacion_amj.confirmacion_gmail,true));
      p.append(acuerdo,mensaje,ops,make('div','Vista previa local. Para enviar el texto, responde en el hilo de Gmail.','sp-detail'));
      body.replaceChildren(p);
    }
    async function leerOrden(auth) {
      const x = await consulta('amj_admin_expediente_integral',{p_ref:Number(a.orden)},auth);
      return verificarOrden(a,x);
    }
    async function detalle(o,auth) {
      const p = make('div',null,'sp-order');
      p.append(make('strong','AMJ-'+o.referencia+' · '+(fase[o.estado_operativo] || 'Revisar estado')));
      if (o.tecnico_id) {
        const rows = await consulta('amj_admin_orders',{p_filter:'todas',p_before:o.referencia+1,p_limit:1},auth);
        vigente(auth);
        const orden = rows?.[0];
        if (orden?.id !== o.order_id || orden.revision !== o.revision || orden.technician_id !== o.tecnico_id)
          throw Error('STALE_REVISION');
        p.append(make('div','Técnico · '+(orden.technician_name || 'Nombre pendiente')));
      }
      for (const [titulo,fecha] of [['Cita',o.cita_confirmada],['En camino',o.salida_at],['Llegada',o.llegada_at],['Cierre',o.cierre_at]]) {
        if (fecha) p.append(make('div',titulo+' · '+date(fecha)));
      }
      p.append(make('div','Fotos verificadas · '+(o.fotos_verificadas ?? '—')+' · Parte '+(o.parte_registrado?'registrado':'pendiente')));
      if (o.factura_web) p.append(make('div','Factura · '+o.factura_web));
      body.replaceChildren(p);
    }
    async function asignar(o,auth) {
      asignable(o);
      const lista = await consulta('amj_admin_technicians',{},auth);
      vigente(auth);
      const disponibles = lista.filter(t=>t.available === true && uuid.test(t.id) && t.id !== o.tecnico_id)
        .sort((a,b)=>a.open_orders-b.open_orders || a.name.localeCompare(b.name,'es'));
      if (!disponibles.length) {
        body.replaceChildren(make('p','No hay técnicos disponibles. Vuelve a consultar la lista más tarde.'));
        return;
      }
      const panel = make('div',null,'sp-assign'), campos = make('div',null,'sp-controls');
      function campo(nombre,opciones) {
        const label = make('label',nombre), sel = make('select');
        sel.append(new Option('Selecciona…',''));
        for (const [v,t] of opciones) sel.append(new Option(t,v));
        label.append(sel); campos.append(label);
        return sel;
      }
      const tecnico = campo('Técnico disponible',disponibles.map(t=>[t.id,t.name+' · '+t.open_orders+' abiertas']));
      const clase = campo('Tipo de trabajo',[['maintenance','Mantenimiento'],['specialized','Especializado con presupuesto']]);
      const enviar = make('button','Confirmar asignación','sp-primary');
      enviar.type = 'button'; enviar.disabled = true;
      const validar = () => { enviar.disabled = !tecnico.value || !clase.value; };
      tecnico.onchange = clase.onchange = validar;
      const avisoTecnico = 'Al asignar, AMJ enviará un aviso al técnico en la app.';
      panel.append(make('strong','Asignar AMJ-'+o.referencia),campos,make('p',avisoTecnico),enviar);
      body.replaceChildren(panel);
      enviar.onclick = async() => {
        if (enviar.disabled) return;
        const t = disponibles.find(x=>x.id === tecnico.value);
        if (!t || !['maintenance','specialized'].includes(clase.value)) return;
        if (!confirm('¿Asignar AMJ-'+o.referencia+' a '+t.name+'?\n'+clase.selectedOptions[0].text+'\n'+avisoTecnico)) return;
        enviar.disabled = clase.disabled = tecnico.disabled = true;
        for (const b of actions.querySelectorAll('button')) b.disabled = true;
        estado('Verificando la orden y la garantía…');
        let escritura = false;
        try {
          vigente(auth);
          const session = panelSession();
          if (!session || session.token !== auth || !await validPanelOrigin(session.origin)) throw Error('ACCESS_DENIED');
          const nueva = await leerOrden(auth);
          vigente(auth);
          if (!panel.isConnected || nueva.order_id !== o.order_id || nueva.revision !== o.revision ||
              nueva.estado_operativo !== o.estado_operativo) throw Error('STALE_REVISION');
          asignable(nueva);
          const args = {p_id:o.order_id,p_revision:o.revision,p_event:crypto.randomUUID(),p_technician:t.id,p_work_class:clase.value};
          estado('Asignando al técnico…');
          escritura = true;
          const r = await consulta('amj_service_admin_assign_with_class',args,auth);
          const result = r?.order;
          if (result?.id !== o.order_id || result.reference !== o.referencia || result.technician_id !== t.id ||
              result.status !== 'awaiting_technician' || !(result.revision > o.revision)) throw Error('ASIGNACION_NO_CONFIRMADA');
          body.replaceChildren();
          estado('Asignación registrada. Pendiente de aceptación por '+t.name+'.');
          await refresh();
        } catch(e) {
          body.replaceChildren();
          mostrarError(e,escritura);
        } finally {
          for (const b of actions.querySelectorAll('button')) b.disabled = false;
        }
      };
    }
  };
})();

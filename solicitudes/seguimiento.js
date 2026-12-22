// Controles de lectura para el expediente. El enlace original solo vive en memoria.
(() => {
  'use strict';
  const id = /^[0-9a-f]{12,32}$/;
  const contratacion = /^https:\/\/amjmaintenance\.es\/contratar\.html#sp=[0-9a-f]{64}$/;
  const estados = {
    entregado:'Entrega acreditada', enviado:'Enviado al proveedor', aceptado:'Aceptado por el proveedor',
    pendiente:'Pendiente', retenido:'Retenido', fallido:'Fallo de envío', cancelado:'Cancelado',
    reintento:'Reintento pendiente', enviando:'En proceso'
  };
  const fases = {accept:'Aceptación',schedule:'Cita',on_way:'En camino',start:'Inicio',finish:'Finalización',
    assign:'Asignación',cancel:'Cancelación',arrive:'Llegada',reject:'Rechazo',materials:'Materiales'};
  const legible = (s, opciones) => opciones[s] || String(s || 'Sin estado').replaceAll('_',' ');
  let retirar = () => {};
  window.addEventListener('pagehide', () => retirar());
  document.addEventListener('visibilitychange', () => { if(document.hidden) retirar(); });
  window.amjPasoSpotahome = (a,c,{make,date,token,consulta}) => {
    const ap = a.aceptacion_amj;
    const caja = make('section',null,'sp-next');
    const acciones = make('div',null,'sp-actions'), info = make('div',null,'sp-detail');
    info.setAttribute('role','status');
    function boton(texto,primario=false) {
      const b = make('button',texto,primario?'sp-primary':'');
      b.type='button';
      return b;
    }
    function vigente(auth) {
      return !!auth && !document.hidden && caja.isConnected && token()===auth && panelSession()?.token===auth;
    }
    async function leer(nombre,args,auth) {
      const s=panelSession();
      if(!vigente(auth) || !await validPanelOrigin(s.origin) || !vigente(auth)) throw Error();
      const data=await consulta(nombre,args,auth);
      if(!vigente(auth)) throw Error();
      return data;
    }
    if (a.reserva_real && a.orden) {
      const n = Number(a.orden);
      if (!Number.isSafeInteger(n) || n<1) return;
      const ver=boton('Ver comunicaciones'), detalle=make('div');
      caja.append(make('strong','Comunicaciones · AMJ-'+n), ver, info, detalle);
      if (!['completed','cancelled','not_completed'].includes(a.estado_operativo_real))
        caja.append(make('p','Para el informe, el técnico debe identificar dos fotos distintas, una de antes y otra de después. Máximo total de imágenes de 30 MB.'));
      ver.onclick=async()=>{
        if(ver.disabled) return;
        ver.disabled=true;
        detalle.replaceChildren();
        info.textContent='Consultando los registros de esta orden…';
        try {
          const d=await leer('amj_admin_comunicaciones',{p_ref:n},token());
          if (!Array.isArray(d.hitos) || !Array.isArray(d.correos) || d.hitos.some(h => Number(h.referencia)!==n)) throw Error();
          const lista=make('ul');
          for (const h of d.hitos) {
            lista.append(make('li',[legible(h.accion,fases),h.rol,legible(h.estado_evidencia,{})].filter(Boolean).join(' · ')));
          }
          if(d.hitos.length) detalle.append(make('strong','Avisos por etapa'),lista);
          const mensajes=make('ul');
          for(const m of d.correos) {
            const roles=Array.isArray(m.roles)?m.roles.join(' y '):m.roles;
            mensajes.append(make('li',[m.tema || legible(m.accion,fases),roles,legible(m.estado,estados),
              m.motivo?legible(m.motivo,{}):'',m.intentos?'Intentos '+m.intentos:''].filter(Boolean).join(' · ')));
          }
          if(d.correos.length) detalle.append(make('strong','Correos'),mensajes);
          info.textContent=d.correos.length?'La entrega del correo y la respuesta del destinatario se registran por separado.':'Sin correos de esta orden en el registro de envíos.';
          ver.textContent='Actualizar comunicaciones';
        } catch { info.textContent='No se han podido comprobar las comunicaciones de la orden.'; }
        finally { ver.disabled=false; }
      };
      c.append(caja);
      return;
    }
    if (!a.entrada || a.orden || a.reserva_real || a.asignacion || a.conciliada || !a.piloto ||
        a.tipo_cliente!=='individual' || !id.test(a.gmail) || !ap?.coordinada || !ap.aceptada_en) return;
    if(!ap.confirmada_en || !id.test(ap.confirmacion_gmail)) return;
    caja.append(make('strong','Contratación · Pendiente de validación'));
    c.append(caja);
    if(a.piloto_real!==true || ap.correo!=='entregado'){
      caja.append(make('p','Sin acceso al enlace. Comprueba la vigencia del piloto y la entrega del correo original.','sp-warning'));
      return;
    }
    caja.append(make('p','Recupera el enlace original sin reenviar el correo. Antes de continuar, valida dirección, código postal, horario y pagador. La orden se crea al confirmar la garantía. Después se podrá asignar técnico.'));
    const listo=ap.estado_envio==='LISTO' && ['LISTO','SOLO_LECTURA'].includes(ap.estado_gmail);
    if(!listo) caja.append(make('p','Revisa el estado del envío y de Gmail antes de continuar. El formulario queda en pausa.','sp-warning'));
    const recuperar=boton('Recuperar enlace de contratación',true);
    acciones.append(recuperar);
    caja.append(acciones,info);
    recuperar.onclick=async()=>{
      if (recuperar.disabled) return;
      retirar();
      const auth=token();
      recuperar.disabled=true;
      info.textContent='Comprobando el enlace original…';
      try {
        const d=await leer('amj_sp_recuperar_enlace',{p_ref:a.ref,p_acuse:ap.confirmacion_gmail},auth);
        const vence=Date.parse(d.caduca);
        if(d.ref!==a.ref || typeof d.enlace!=='string' || !contratacion.test(d.enlace) || !(vence>Date.now())) throw Error();
        retirar();
        const copiar=boton('Copiar enlace',true), abrir=boton('Abrir formulario'), ocultar=boton('Ocultar');
        let url=d.enlace;
        d.enlace=null;
        const limite=Math.min(vence,Date.now()+60000);
        const aviso='Enlace original vigente hasta el '+date(vence)+' (Madrid). Los controles se ocultan al cabo de un minuto.';
        info.textContent=aviso;
        abrir.disabled=!listo;
        acciones.replaceChildren(copiar,abrir,ocultar);
        function cerrar(){
          clearTimeout(reloj);
          url=null;
          acciones.replaceChildren(recuperar);
          info.textContent='';
          if(retirar===cerrar) retirar=()=>{};
        }
        const reloj=setTimeout(cerrar,limite-Date.now());
        retirar=cerrar;
        ocultar.onclick=cerrar;
        function valido(){
          if(url && vigente(auth) && Date.now()<limite) return true;
          if(url) cerrar();
          return false;
        }
        copiar.onclick=async()=>{
          if(!valido()) return;
          try {
            await navigator.clipboard.writeText(url);
            if(valido()) info.textContent='Copiado al portapapeles. Es privado. '+aviso;
          } catch { if(valido()) info.textContent='El navegador ha bloqueado el portapapeles. Revisa los permisos de copia.'; }
        };
        abrir.onclick=()=>{
          if(!listo || !valido() || !confirm('¿Has validado los datos y el pagador de este expediente? Se abrirá el formulario real de contratación.') || !valido()) return;
          window.open(url,'_blank','noopener,noreferrer');
          cerrar();
        };
      } catch {
        info.textContent='Enlace no disponible. Actualiza la ficha y comprueba la sesión del administrador que aceptó la solicitud, el acuse y la vigencia del enlace.';
      } finally { recuperar.disabled=false; }
    };
  };
})();

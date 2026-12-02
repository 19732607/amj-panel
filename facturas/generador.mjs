const euros = n => new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'}).format(n);
const fecha = d => String(d||'').split('-').reverse().join('/');
const mensajes = {
  ANTES_DE_EMISION:'Todavía no ha llegado la fecha de emisión del contrato.',
  EMISION_SIF_PENDIENTE:'La emisión fiscal de 2027 está pendiente de activación en Finance.',
  REGIMEN_PENDIENTE:'La emisión definitiva está pendiente de confirmar el régimen de facturación de AMJ.',
  FALTA_PAGADOR:'Asigna la sociedad pagadora en la orden o selecciona la sociedad contratante del extra.',
  FALTA_PRORRATEO:'Este periodo es parcial. Registra el importe en «Importe de un mes» y vuelve a abrir la factura.',
  FICHA_FISCAL_INCOMPLETA:'Completa el nombre, NIF y domicilio fiscal del destinatario en su ficha.',
  FALTA_EMISOR:'Falta configurar la ficha fiscal de AMJ.', FALTA_CONDICION_PAGO:'Falta la condición de pago del cliente.',
  VISTA_DESACTUALIZADA:'Los datos han cambiado. Vuelve a cargar la vista previa antes de emitir.',
  CONCEPTO_NO_DISPONIBLE:'El concepto ya está facturado o no tiene un importe pendiente en este periodo.',
  FUERA_DE_CONTRATO:'Ese periodo está fuera del contrato.', ACCESS_DENIED:'Solo administración puede generar facturas.'
};
function nodo(tag,txt){const n=document.createElement(tag); if(txt!==undefined)n.textContent=txt;return n;}
function boton(t,fn,primario=false){const b=nodo('button',t);b.type='button';b.onclick=fn;if(primario)b.className='af-primary';return b;}
function opcion(value,label){const n=nodo('option',label);n.value=value;return n;}
export function conceptos(items,fi){
  const lista=[],pendientes=items.filter(i=>!i.fac && Number(i.base)>0);
  const cuota=pendientes.filter(i=>i.clase==='fijo');
  const matNif=i=>i.ref.split(':')[3]||'-';
  const conjunta=cuota.length && fi.materiales_por_sociedad && pendientes.find(i=>i.clase==='mat'&&!i.faltaPagador&&matNif(i)===fi.nif);
  if(cuota.length)lista.push({key:conjunta?'cuota_materiales':'cuota',label:(conjunta?'Cuota y materiales':'Cuota')+' · '+cuota.map(i=>i.concepto).join(' + '),base:cuota.reduce((s,i)=>s+i.base,0)+(conjunta?conjunta.base:0)});
  for(const i of pendientes){
    if(i.clase==='fijo'||i===conjunta)continue;
    const key=i.clase==='mat'?'materiales:'+matNif(i):i.clase==='ord'?i.ref:'extra:'+i.ref;
    lista.push({key,label:i.concepto,base:i.base,pendiente:i.faltaPagador,eligeSociedad:i.clase==='extra'&&fi.materiales_por_sociedad&&!i.x?.orden_ref&&!i.x?.pagador_nif&&!String(i.x?.notas||'').startsWith('materiales:')});
  }
  return lista;
}
export async function abrir({codigo,mes,items,fi,rpc,pdf,actualizar}){
  if(document.querySelector('dialog.af-factura'))return;
  if(!document.getElementById('af-css')){const css=nodo('link');css.id='af-css';css.rel='stylesheet';css.href=new URL('./generador.css',import.meta.url);document.head.append(css);}
  const dialog=nodo('dialog');dialog.className='af-factura';dialog.setAttribute('aria-labelledby','af-title');
  const title=nodo('h2','Crear factura');title.id='af-title';
  const close=boton('Cerrar',()=>dialog.close());
  const head=nodo('header');head.append(title,close);
  const subt=nodo('p',(fi.nombre||codigo)+' · '+mes.slice(5)+'/'+mes.slice(0,4));subt.className='af-sub';
  const area=nodo('div'),estado=nodo('p'),archivo=nodo('section');
  estado.setAttribute('role','status');estado.className='af-status';
  dialog.append(head,subt,area,estado,archivo);document.body.append(dialog);dialog.showModal();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  let busy=false,version=0,archivos=[],pagadores=[];
  const setBusy=b=>{busy=b;close.disabled=b;dialog.querySelectorAll('button,select').forEach(n=>{if(n!==close)n.disabled=b||n.dataset.disabled==='true';});};
  dialog.oncancel=e=>{if(busy)e.preventDefault();};
  function error(e){estado.textContent=mensajes[e.message]||'Finance no pudo completar la operación. '+(String(e.message).startsWith('HTTP ')?e.message:'Vuelve a intentarlo.');}
  const a={p_cliente:codigo,p_mes:mes+'-01'};
  async function descargar(d){
    if(busy)return;
    setBusy(true);estado.textContent='Preparando el PDF…';
    try{const blob=await pdf({cliente:codigo,mes:a.p_mes,fuente:d.fuente,id:d.id,revision:d.revision});const url=URL.createObjectURL(blob);
      const link=nodo('a');link.download=(d.numero?'Factura-'+d.numero.replaceAll('/','-'):'Borrador-'+codigo+'-'+mes)+'.pdf';link.href=url;dialog.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);estado.textContent='PDF preparado.';
    }catch(e){error(e);}finally{setBusy(false);}
  }
  function mostrarArchivo(){
    archivo.replaceChildren();if(!archivos.length)return;
    archivo.append(nodo('h3','Facturas emitidas en este periodo'));
    for(const d of archivos){const row=nodo('div');row.className='af-archivo';
      row.append(nodo('span',d.numero+' · '+d.destinatario.nombre+' · '+euros(d.total)),boton('Descargar PDF',()=>descargar(d)));archivo.append(row);}
  }
  function datos(d,target){
    target.replaceChildren();
    target.append(nodo('h3',d.numero?'Factura '+d.numero:'Vista previa'),nodo('p',d.destinatario.nombre+' · '+d.destinatario.nif),nodo('p',d.destinatario.domicilio));
    const t=nodo('table'),h=nodo('tr'),thead=nodo('thead'),body=nodo('tbody');
    for(const txt of ['Concepto','Base','IVA','Total'])h.append(nodo('th',txt));thead.append(h);t.append(thead,body);
    for(const l of d.lineas){const r=nodo('tr');for(const txt of [l.concepto+(l.orden?' · AMJ-'+l.orden:''),euros(l.base),euros(l.iva)+' ('+l.tipo+' %)',euros(Number(l.base)+Number(l.iva))])r.append(nodo('td',txt));body.append(r);}
    const tableBox=nodo('div');tableBox.className='af-tabla';tableBox.append(t);
    target.append(tableBox,nodo('strong','Total con IVA · '+euros(d.total)),nodo('p',d.pago+' · Vencimiento '+fecha(d.vencimiento)));
    const acciones=nodo('div');acciones.className='af-bar';target.append(acciones);
    acciones.append(boton(d.numero?'Descargar factura':'Descargar borrador',()=>descargar(d)));
    if(d.numero)return;
    if(d.hoy<d.disponible_desde){target.append(nodo('p','Fecha contractual de emisión: '+fecha(d.disponible_desde)+'.'+(d.requiere_sif?' '+mensajes.EMISION_SIF_PENDIENTE:'')));return;}
    if(d.requiere_sif){target.append(nodo('p',mensajes.EMISION_SIF_PENDIENTE));return;}
    if(!d.regimen_confirmado){target.append(nodo('p',mensajes.REGIMEN_PENDIENTE));return;}
    const emitir=boton('Emitir factura',async()=>{
      if(busy)return;setBusy(true);estado.textContent='Registrando la factura…';
      try{
        const emitida=await rpc('amj_finance_factura',{...a,p_fuente:d.fuente,p_emitir:true,p_revision:d.revision});
        archivos=[emitida,...archivos.filter(v=>v.id!==emitida.id)];mostrarArchivo();area.replaceChildren();datos(emitida,area);
        estado.textContent='Factura '+emitida.numero+' registrada en Finance.';
        try{await actualizar();}catch{estado.textContent+=' Actualiza la pestaña para ver el movimiento.';}
      }catch(e){error(e);}finally{setBusy(false);}
    },true);acciones.append(emitir);
  }
  function formulario(){
    area.replaceChildren();const lista=conceptos(items,{...fi,nif:pagadores.find(p=>p.cuota)?.nif}).filter(i=>!archivos.some(d=>d.fuente.split('@')[0]===i.key));
    if(!lista.length){area.append(nodo('p','No hay conceptos pendientes de facturar en este periodo.'));return;}
    const selector=nodo('select'),soc=nodo('select'),lab=nodo('label','Concepto que se va a facturar'),labSoc=nodo('label','Sociedad que contrató el extra');
    for(const i of lista)selector.append(opcion(i.key,i.label+' · '+euros(i.base)+(i.pendiente?' · falta sociedad':'')));
    soc.append(opcion('','Selecciona la sociedad'));for(const p of pagadores)soc.append(opcion(p.nif,p.nombre+' · '+p.nif));
    lab.append(selector);labSoc.append(soc);
    const detalle=nodo('section');
    const vista=boton('Ver borrador',async()=>{
      if(busy)return;const i=lista[selector.selectedIndex], key=i.key+(i.eligeSociedad?'@'+soc.value:'');
      const seq=++version;setBusy(true);estado.textContent='Cargando los datos fiscales…';
      try{const d=await rpc('amj_finance_factura',{...a,p_fuente:key,p_emitir:false});if(seq===version){datos(d,detalle);estado.textContent='';}}
      catch(e){detalle.replaceChildren();error(e);}finally{setBusy(false);}
    },true);
    function cambio(){version++;detalle.replaceChildren();estado.textContent='';const i=lista[selector.selectedIndex];labSoc.hidden=!i.eligeSociedad;
      vista.disabled=Boolean(i.pendiente||(i.eligeSociedad&&!soc.value));vista.dataset.disabled=String(vista.disabled);if(i.pendiente)estado.textContent=mensajes.FALTA_PAGADOR;}
    selector.onchange=cambio;soc.onchange=cambio;area.append(lab,labSoc,vista,detalle);cambio();
  }
  async function cargar(){
    setBusy(true);estado.textContent='Consultando Finance…';
    try{[archivos,pagadores]=await Promise.all([rpc('amj_finance_documentos',a),fi.materiales_por_sociedad?rpc('amj_finance_pagadores',{p_cliente:codigo}):[]]);estado.textContent='';formulario();mostrarArchivo();}
    catch(e){error(e);area.replaceChildren(boton('Volver a cargar',cargar));}finally{setBusy(false);}
  }
  await cargar();
}

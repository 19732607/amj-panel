import {cargoContractual} from './cargo.mjs';
const euros = n => new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'}).format(n);
const fecha = d => String(d||'').split('-').reverse().join('/');
const mensajes = {
  CARGO_INGRESO:'Comprueba que el importe, la fecha y el IVA del ingreso elegido coinciden con el cargo y que sigue sin facturar.',
  CARGO_DATOS:'Comprueba la fecha, la vigencia del contrato, los importes y la referencia de autorización.',
  CARGO_ORDEN:'Comprueba que la orden corresponde al cliente, está finalizada y tiene registrada esa modalidad de actuación.',
  CARGO_MINUTOS:'Los minutos deben constar en el parte. En un exceso, indica solo los minutos adicionales autorizados.',
  CARGO_BLOQUE:'Selecciona el bloque de ese mes al que corresponde el exceso.',
  CUPO_VIGENTE:'El cupo disponible de este cliente todavía no está agotado.',
  CARGO_DUPLICADO:'Este cargo ya está registrado en Ingresos.',
  CARGO_MODIFICADO:'El ingreso se ha modificado desde el cálculo contractual. Revisa su importe y su orden.',
  MATERIAL_JUSTIFICANTE:'Valida el justificante de compra con fecha y base antes de facturar esos materiales.',
  MATERIAL_AUTORIZACION:'Las compras de ambas sociedades han superado el límite mensual. Revisa en la orden la autorización escrita previa.',
  EXTRA_SIN_TRAZABILIDAD:'Vincula el extra a su orden en Ingresos. Si es un bloque, utiliza «Registrar cargo contractual» con la sociedad y su autorización.',
  ANTES_DE_EMISION:'Todavía no ha llegado la fecha de emisión del contrato.',
  EMISION_SIF_PENDIENTE:'La emisión fiscal de 2027 está pendiente de activación en Finance.',
  REGIMEN_PENDIENTE:'La emisión definitiva está pendiente de confirmar el régimen de facturación de AMJ.',
  FALTA_APROBACION:'Falta anotar que el cliente aprobó este extra, o el importe no coincide con lo aprobado. Anótalo en «Presupuestos por aprobar» y vuelve aquí.',
  FALTA_HACERLO:'El cliente lo aprobó, pero el trabajo no consta como hecho. Si está hecho, márcalo en «Trabajos pendientes»; si no se va a hacer, anula el extra.',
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
    lista.push({key,label:i.concepto,base:i.base,pendiente:i.faltaPagador,sinOrigen:i.clase==='extra'&&fi.materiales_por_sociedad&&!i.x?.orden_ref&&!i.x?.pagador_nif&&!String(i.x?.notas||'').startsWith('materiales:')});
  }
  return lista;
}
export async function abrir({codigo,mes,items,fi,rpc,pdf,actualizar}){
  if(document.querySelector('dialog.af-factura'))return;
  if(!document.getElementById('af-css')){const css=nodo('link');css.id='af-css';css.rel='stylesheet';css.href=new URL('./generador.css?v=modelo61-1',import.meta.url);document.head.append(css);}
  const dialog=nodo('dialog');dialog.className='af-factura';dialog.setAttribute('aria-labelledby','af-title');
  const title=nodo('h2','Crear factura');title.id='af-title';
  const close=boton('Cerrar',()=>dialog.close());
  const head=nodo('header');head.append(title,close);
  const subt=nodo('p',(fi.nombre||codigo)+' · '+mes.slice(5)+'/'+mes.slice(0,4));subt.className='af-sub';
  const area=nodo('div'),estado=nodo('p'),archivo=nodo('section');
  estado.setAttribute('role','status');estado.className='af-status';
  const cargos=nodo('section');dialog.append(head,subt,area,estado,cargos,archivo);document.body.append(dialog);dialog.showModal();
  let pdfURL='',pdfActual=null,contrato={};
  function liberarPDF(){if(pdfURL)URL.revokeObjectURL(pdfURL);pdfURL='';pdfActual=null;}
  dialog.addEventListener('close',()=>{liberarPDF();dialog.remove();},{once:true});
  let busy=false,version=0,archivos=[],pagadores=[];
  const setBusy=b=>{busy=b;close.disabled=b;dialog.querySelectorAll('button,select').forEach(n=>{if(n!==close)n.disabled=b||n.dataset.disabled==='true';});};
  dialog.oncancel=e=>{if(busy)e.preventDefault();};
  function explicar(e){return mensajes[e.message]||'Finance no pudo completar la operación. '+(String(e.message).startsWith('HTTP ')?e.message:'Vuelve a intentarlo.');}
  function error(e){estado.textContent=explicar(e);}
  const a={p_cliente:codigo,p_mes:mes+'-01'};
  async function descargar(d){
    if(busy)return;
    setBusy(true);estado.textContent='Preparando el PDF…';
    try{const cache=pdfActual?.clave===(d.id||d.revision)?pdfActual.promesa:null;const blob=await (cache||pedirPDF(d));const url=URL.createObjectURL(blob);
      const link=nodo('a');link.download=(d.numero?'Factura-'+d.numero.replaceAll('/','-'):'Borrador-'+codigo+'-'+mes)+'.pdf';link.href=url;dialog.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);estado.textContent='PDF preparado.';
    }catch(e){error(e);}finally{setBusy(false);}
  }
  const pedirPDF=d=>pdf({cliente:codigo,mes:a.p_mes,fuente:d.fuente,id:d.id,revision:d.revision});
  function vistaDocumento(d,target){
    liberarPDF();const zona=nodo('div');target.append(zona);zona.className='af-documento';
    const carga={clave:d.id||d.revision,promesa:pedirPDF(d)};pdfActual=carga;
    zona.append(nodo('p','Preparando la vista previa del PDF…'));
    carga.promesa.then(blob=>{
      if(pdfActual!==carga||!zona.isConnected)return;
      pdfURL=URL.createObjectURL(blob);const enlace=nodo('a','Abrir PDF en otra pestaña');enlace.href=pdfURL;enlace.target='_blank';enlace.rel='noopener';
      const visor=nodo('iframe');visor.title=d.numero?'Factura '+d.numero:'Vista previa del PDF de AMJ';visor.src=pdfURL+'#zoom=page-width';zona.replaceChildren(enlace,visor);
    }).catch(e=>{if(pdfActual===carga){pdfActual=null;zona.replaceChildren(nodo('p','No se ha podido cargar el PDF. '+explicar(e)));}});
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
    const lectura=nodo('details');lectura.append(nodo('summary','Desglose en texto'),tableBox);target.append(lectura,nodo('strong','Total con IVA · '+euros(d.total)),nodo('p',d.pago+' · Vencimiento '+fecha(d.vencimiento)));
    const acciones=nodo('div');acciones.className='af-bar';target.append(acciones);
    acciones.append(boton(d.numero?'Descargar factura':'Descargar borrador',()=>descargar(d)));
    vistaDocumento(d,target);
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
    const selector=nodo('select'),lab=nodo('label','Concepto que se va a facturar');
    for(const i of lista)selector.append(opcion(i.key,i.label+' · '+euros(i.base)+(i.pendiente?' · falta sociedad':'')));
    lab.append(selector);
    const detalle=nodo('section');
    const vista=boton('Ver borrador',async()=>{
      if(busy)return;const i=lista[selector.selectedIndex], key=i.key;
      const seq=++version;setBusy(true);estado.textContent='Cargando los datos fiscales…';
      try{const d=await rpc('amj_finance_factura',{...a,p_fuente:key,p_emitir:false});if(seq===version){datos(d,detalle);estado.textContent='';}}
      catch(e){detalle.replaceChildren();error(e);}finally{setBusy(false);}
    },true);
    function cambio(){version++;liberarPDF();detalle.replaceChildren();estado.textContent='';const i=lista[selector.selectedIndex];
      vista.disabled=Boolean(i.pendiente||i.sinOrigen);vista.dataset.disabled=String(vista.disabled);if(i.pendiente)estado.textContent=mensajes.FALTA_PAGADOR;if(i.sinOrigen)estado.textContent=mensajes.EXTRA_SIN_TRAZABILIDAD;}
    selector.onchange=cambio;area.append(lab,vista,detalle);cambio();
  }
  async function cargar(){
    setBusy(true);estado.textContent='Consultando Finance…';
    try{[archivos,pagadores,contrato]=await Promise.all([rpc('amj_finance_documentos',a),fi.materiales_por_sociedad?rpc('amj_finance_pagadores',{p_cliente:codigo}):[],fi.materiales_por_sociedad?rpc('amj_finance_contrato',a):{}]);
      estado.textContent='';formulario();mostrarArchivo();cargos.replaceChildren();
      if(contrato.tarifas)cargos.append(cargoContractual({mes,contrato,pagadores,ingresos:items.filter(i=>i.clase==='extra'&&!i.fac&&!i.x?.pagador_nif&&!i.x?.orden_ref&&!String(i.x?.notas||'').startsWith('materiales:')),rpc,cliente:codigo,ocupado:setBusy,error:explicar,
        guardado:async c=>{items=[...items.filter(i=>i.ref!==c.id),{clase:'extra',ref:c.id,concepto:c.concepto,base:Number(c.base),x:{pagador_nif:c.nif}}];
          await actualizar();await cargar();estado.textContent='Cargo registrado en Ingresos. Ya puedes revisar su borrador.';}
      }));}
    catch(e){error(e);area.replaceChildren(boton('Volver a cargar',cargar));}finally{setBusy(false);}
  }
  await cargar();
}

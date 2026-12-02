const moneda=n=>new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'}).format(n);
function elem(tag,text){const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;}
function opt(k,s){const o=elem('option',s);o.value=k;return o;}
function campo(txt,el){const l=elem('label',txt);l.append(el);return l;}
export function cargoContractual({mes,contrato,pagadores,ingresos,rpc,cliente,guardado,error,ocupado}){
  const box=elem('details');box.className='af-cargo';box.append(elem('summary','Registrar cargo contractual'));
  const r=contrato.tarifas,form=elem('form'),tipo=elem('select'),orden=elem('select'),pagador=elem('select'),min=elem('input'),fecha=elem('input'),soporte=elem('input'),bloque=elem('select');
  const hoy=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(new Date());
  min.type='number';min.min=0;min.step=1;fecha.type='date';fecha.min=mes+'-01';fecha.max=hoy;fecha.value=hoy.startsWith(mes)?hoy:mes+'-01';soporte.maxLength=160;
  for(const [k,s] of [['','Selecciona el servicio'],['urgencia','Asistencia urgente'],['fuera','Nueva visita no urgente fuera de horario'],['llaves','Extravío de llaves de noche o en fin de semana'],['bloque','Bloque de ampliación autorizado'],['exceso','Exceso de horas de un bloque']])tipo.append(opt(k,s));
  pagador.append(opt('','Selecciona la sociedad contratante'));for(const p of pagadores)pagador.append(opt(p.nif,p.nombre));
  bloque.append(opt('','Selecciona el bloque autorizado'));for(const b of contrato.bloques)bloque.append(opt(b.id,b.ref));
  const lOrd=campo('Orden finalizada',orden),lNif=campo('Sociedad que autorizó el bloque',pagador),lMin=campo('Minutos efectivos imputables según el parte',min),lFecha=campo('Fecha de autorización',fecha),lBloque=campo('Bloque cuyas horas incluidas se agotaron',bloque);
  const ayuda=elem('p'),resultado=elem('p'),calcular=elem('button','Calcular cargo'),guardar=elem('button','Registrar en Ingresos');
  calcular.type='submit';guardar.type='button';guardar.hidden=true;
  const reglas={
    bloque:moneda(r.bloque)+' por '+r.avisos_bloque+' avisos y '+r.horas_bloque+' horas. Requiere cupo agotado y aprobación escrita.',
    exceso:moneda(r.hora_exceso)+'/h por los minutos autorizados que exceden el bloque.',
    urgencia:moneda(r.salida)+' de salida más '+moneda(r.hora_urgente)+'/h de intervención.',
    fuera:moneda(r.hora_fuera)+'/h, mínimo una hora. Después se cobra por cuartos de hora iniciados. Requiere petición expresa.',
    llaves:moneda(r.llaves)+' por apertura y entrega. La copia se repercute una sola vez por su coste justificado en materiales.'
  };
  const anterior=elem('select');anterior.append(opt('','Registrar un ingreso nuevo'));for(const x of ingresos)anterior.append(opt(x.ref,x.concepto+' · '+moneda(x.base)));
  if(ingresos.length)form.append(campo('Ingreso de Finance',anterior));
  form.append(campo('Tipo de servicio',tipo),ayuda,lOrd,lNif,lFecha,lBloque,lMin,campo('Referencia del aviso o aprobación escrita',soporte),calcular,resultado,guardar);box.append(form);
  let visto,datos,id=crypto.randomUUID(),enCurso=false;
  function caducar(){visto=null;guardar.hidden=true;resultado.textContent='';}
  function cambiar(){
    caducar();const t=tipo.value,esBloque=t==='bloque',conMin=['urgencia','fuera','exceso'].includes(t);
    ayuda.textContent=reglas[t]||'';lOrd.hidden=!t||esBloque;lNif.hidden=lFecha.hidden=!esBloque;lMin.hidden=!conMin;lBloque.hidden=t!=='exceso';
    orden.replaceChildren(opt('','Selecciona la orden'));
    for(const o of contrato.ordenes){
      if(t==='urgencia'&&!o.urgente||t==='fuera'&&(!o.fuera||o.urgente)||t==='llaves'&&!(o.fuera||[0,6].includes(new Date(o.dia+'T12:00Z').getUTCDay())))continue;
      orden.append(opt(o.ref,'AMJ-'+o.ref+' · '+o.piso+' · '+o.dia));
    }
    min.value='';calcular.hidden=!t;
  }
  tipo.onchange=cambiar;orden.onchange=()=>{caducar();const o=contrato.ordenes.find(q=>String(q.ref)===orden.value);min.max=o?.minutos??'';min.value=tipo.value==='exceso'?'':o?.minutos??'';};
  form.addEventListener('input',caducar);
  async function enviar(confirmar){
    if(enCurso)return;
    const d=confirmar?datos:{id:anterior.value||id,reutilizar:Boolean(anterior.value),tipo:tipo.value,orden:orden.value||null,nif:pagador.value||null,fecha:fecha.value,soporte:soporte.value.trim(),minutos:min.value===''?null:Number(min.value),bloque:tipo.value==='exceso'?bloque.value:null};
    if(!d.tipo||d.soporte.length<3||d.tipo==='bloque'&&(!d.nif||!d.fecha)||d.tipo!=='bloque'&&!d.orden){resultado.textContent='Completa el servicio, su origen y la referencia que lo justifica.';return;}
    enCurso=true;ocupado(true);const controles=[...form.querySelectorAll('input,select,button')];controles.forEach(n=>n.disabled=true);
    try{
      const res=await rpc('amj_finance_cargo_contrato',{p_cliente:cliente,p_mes:mes+'-01',p_datos:d,p_guardar:confirmar,p_revision:confirmar?visto.revision:null});
      if(confirmar){const base={...visto,...res,id:d.id};await guardado(base);return;}
      datos=d;visto=res;const sociedad=pagadores.find(p=>p.nif===res.nif);resultado.textContent=res.concepto+' · '+(sociedad?.nombre||res.nif)+' · '+moneda(res.base)+' antes de IVA.';guardar.hidden=false;
    }catch(e){resultado.textContent=error(e);}
    finally{enCurso=false;controles.forEach(n=>n.disabled=false);ocupado(false);}
  }
  form.onsubmit=e=>{e.preventDefault();enviar(false);};guardar.onclick=()=>enviar(true);cambiar();return box;
}

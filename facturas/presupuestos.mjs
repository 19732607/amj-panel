export const temas={
 muebles:['Montaje de muebles',/\b(mobiliario|muebles?|camas?|cajoneras?|amuebl)/],
 termo:['Termos eléctricos',/\b(termos?|acumulador de agua|calentador de agua)\b/],
 clima:['Climatización',/\b(climatiz|aire acondicionado|aeroterm|split|condensados|calefaccion)/],
 fontaneria:['Fontanería',/\b(fontaner|tuberia|grifo|griferia|sanitari|fuga de agua|ducha|lavabo|inodoro|cisterna|banera|desatas|desague)/],
 electricidad:['Electricidad',/\b(electric|iluminacion|luminaria|lampara|enchufe|interruptor|cableado|cuadro de luces)/],
 pintura:['Pintura',/\b(pintura|pintar|pintado|repint|pintor|alisado)/],
 cerrajeria:['Cerrajería',/\b(cerrajer|cerradura|bombin|cerrojo|apertura de puerta|llavin)/],
 carpinteria:['Carpintería',/\b(carpinter|puerta|tarima|persiana|ventana|armario|ebanist)/],
 obra:['Albañilería y reformas',/\b(albanil|reforma|alicat|solado|azulejo|tabique|pladur|enlucido)/],
 limpieza:['Limpieza',/\b(limpiez|limpiar|desinfeccion|higieniz)/],
 integral:['Mantenimiento integral',/\b(mantenimiento (integral|preventivo|general)|gestion integral)/],
 varias:['Reparaciones varias',/\b(reparaciones varias|multiservicio|varios oficios)/]
};
export function detectar(titulo,partidas=[],resultado=''){
 for(const texto of [titulo,partidas.join(' '),resultado]){
 const s=String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 let hits=Object.keys(temas).filter(k=>temas[k][1].test(s));
 if(hits.includes('integral'))return 'integral';
 if(hits.includes('termo'))hits=hits.filter(k=>k!=='electricidad');
 if(hits.includes('cerrajeria'))hits=hits.filter(k=>k!=='carpinteria');
 if(hits.length)return hits.length===1?hits[0]:'varias';
 }
 return 'varias'
}
const node=(tag,text,cls)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;if(cls)a.className=cls;return a};
const money=v=>Number(v).toLocaleString('es-ES',{style:'currency',currency:'EUR'}),date=d=>d?.split('-').reverse().join('/');
const css=`
#amj-pre{width:min(980px,95vw);max-height:92dvh;border:0;border-radius:16px;padding:0;color:#102e4b;background:#f4f7fb;font:14px system-ui}
#amj-pre::backdrop{background:#071d37aa}
#amj-pre *{box-sizing:border-box}
#amj-pre header{position:sticky;top:0;background:#0a2342;color:white;padding:16px 21px;z-index:2;display:flex;align-items:center;justify-content:space-between}
#amj-pre header strong{font-size:18px}
#amj-pre section{padding:18px}
#amj-pre article{background:white;border:1px solid #d6e2ed;border-radius:12px;padding:16px;margin:12px 0}
#amj-pre h3{margin:0 0 12px;color:#0b3458;font-size:16px}
#amj-pre p{line-height:1.55;margin:6px 0 12px}
#amj-pre button,#amj-pre a{font:600 13px system-ui;cursor:pointer;background:white;color:#0c527e;border:1px solid #b6ccde;padding:9px 13px;border-radius:8px;display:inline-block;margin:3px;text-decoration:none}
#amj-pre button.primary{background:#075581;color:#fff;border-color:#075581}
#amj-pre button:disabled{opacity:.5}
#amj-pre .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(224px,100%),1fr));gap:12px}
#amj-pre label{display:block;font-size:12px;font-weight:600;min-width:0;margin:5px 0;color:#415c70}
#amj-pre input,#amj-pre textarea,#amj-pre select{display:block;padding:9px;width:100%;margin-top:5px;border:1px solid #c5d5e0;border-radius:7px;background:#fff;color:#132f48;font:14px system-ui}
#amj-pre textarea{resize:vertical;min-height:75px}
#amj-pre .nums{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px;align-items:center}
#amj-pre .sumq{padding:15px;background:#e1f4f8;border-radius:8px;line-height:1.8}
#amj-pre .warn{position:sticky;top:70px;z-index:1;background:#fff1d2;color:#733900;padding:12px}
#amj-pre .warn:empty{display:none}
#amj-pre iframe{width:100%;height:65vh;border:0;margin-top:12px}
`;
export async function abrir({codigo,api,pdf,actualizar,nueva}){
 if(document.getElementById('amj-pre'))return;
 const dlg=node('dialog'),style=node('style',css),head=node('header'),status=node('div','','warn'),main=node('section'),preview=node('section');
 dlg.id='amj-pre';dlg.setAttribute('aria-label','Presupuestos comerciales');status.setAttribute('role','status');
 let data,url,busy=false,dirty=false;
 function clear(){if(url)URL.revokeObjectURL(url);url=null;preview.replaceChildren();preview.hidden=true}
 function close(){if(!dirty||confirm('¿Cerrar sin guardar los cambios?'))dlg.close()}
 dlg.oncancel=e=>{e.preventDefault();close()};dlg.onclose=()=>{clear();dlg.remove()};
 function button(t,fn,primary=false){const b=node('button',t,primary?'primary':'');b.type='button';b.onclick=async()=>{if(busy)return;busy=true;b.disabled=true;status.textContent='';try{await fn()}catch(err){
 const map={EMAIL:'Indica un correo válido antes de aprobar el PDF.',CITA:'Indica fecha y hora futuras, en punto o a y media.',ACTIVO:'Selecciona el inmueble registrado del mismo pagador y conserva su dirección. También puedes vincular una orden existente.',OUTSIDE_CONTRACT_DATES:'La cita queda fuera del contrato. Revisa las fechas.',YA_REGISTRADO:'La orden ya tiene un ingreso o presupuesto aceptado. Revisa su expediente.',SOCIEDAD:'Revisa la sociedad pagadora y el NIF de la orden.',FINALIZAR_ORDEN:'Primero debe finalizar la orden.',ORDEN:'Comprueba el cliente y si la orden ya tiene un ingreso.',ACTUALIZA:'Se ha modificado la ficha. Actualiza la lista.',CADUCADO:'La oferta ha vencido. Prepara una nueva versión.',EVIDENCIA:'Añade la referencia de la comunicación.',VALIDEZ:'Comprueba la fecha de validez.',PARTIDAS:'Revisa las cantidades y precios de las partidas.',TOTAL:'El presupuesto debe tener un importe positivo.'};
 status.textContent=map[err.message]||'No se pudo completar la operación. Revisa la ficha, los importes y el estado de la orden.'}finally{busy=false;b.disabled=false}};return b}
 head.append(node('strong','Presupuestos · '+codigo),button('Cerrar',close));dlg.append(style,head,status,main,preview);document.body.append(dlg);dlg.showModal();clear();
 const key=q=>({id:q.id,revision:q.revision});
 const row=(parent,cls='grid')=>{let r=node('div',null,cls);parent.append(r);return r};
 function field(parent,label,value='',type='text',max=200){const l=node('label',label),x=node(['select','textarea'].includes(type)?type:'input');if(x.tagName==='INPUT')x.type=type;if(type!=='select')x.maxLength=max;x.value=value??'';l.append(x);parent.append(l);return x}
 const opt=(s,val,txt)=>s.append(new Option(txt,val));
 function orders(parent,ref){let o=field(parent,'Orden de trabajo','','select');opt(o,'','Sin orden vinculada');for(const v of data.ordenes)opt(o,v.ref,'AMJ-'+v.ref+' · '+(v.piso||v.direccion||v.estado));o.value=ref||'';return o}
 async function view(a,d,q={}){
 clear();const blob=await pdf(a,d);if(!dlg.open)return;
 url=URL.createObjectURL(blob);const link=node('a','Descargar PDF'),open=node('a','Abrir PDF');link.href=open.href=url;link.download='AMJ-'+(q.numero||'Borrador')+'.pdf';open.target='_blank';open.rel='noopener';preview.hidden=false;preview.append(link,open);
 const comercial=q.estado==='preparado'&&q.hasta>=data.hoy;
 if(comercial||a==='vista'){
 const to=comercial?q.interno.email:'amjfacility@gmail.com';
 preview.append(button(comercial?'Solicitar borrador en Gmail':'Probar Gmail · solo AMJ',async()=>{
 if(!to)throw Error('EMAIL');
 if(!confirm('¿Preparar un borrador para '+to+' con este PDF? No se enviará.'))return;
 const bytes=new Uint8Array(await blob.arrayBuffer());let s='';
 for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
 const result=await api(comercial?'gmail':'gmail_prueba',{...(comercial?key(q):{}),pdf:btoa(s)});
 status.textContent='Solicitud '+result.referencia+' · revisa el estado al actualizar la lista. No se ha enviado el correo.';
 }),node('p',comercial?'Gmail · '+(to||'Falta el correo del contacto')+' · Revisa el borrador antes del envío.':'Una prueba interna por día, sin guardar presupuesto ni consumir numeración.'));
 }
 const frame=node('iframe');frame.title='Propuesta comercial';frame.src=url;preview.append(frame);preview.scrollIntoView({block:'start'})
 }
 async function list(){
 data=await api('listar',{});dirty=false;clear();main.replaceChildren();dlg.scrollTop=0;
 main.append(button('Nuevo presupuesto',()=>editor(),true),button('Actualizar lista',list));
 if(data.control){const link=node('a','Control Gmail de hoy · '+data.control);link.href='https://mail.google.com/mail/u/?authuser=amjfacility%40gmail.com#search/CONTROL-AMJ-'+data.hoy;link.target='_blank';link.rel='noopener noreferrer';main.append(link)}
 if(!data.lista.length)main.append(node('p','Todavía no hay presupuestos para este cliente. Puedes previsualizar el PDF antes de guardar.'));
 for(const q of data.lista){
 const card=node('article'),expired=q.hasta<data.hoy&&['preparado','enviado'].includes(q.estado);
 card.append(node('h3',q.numero+' · '+q.titulo),node('p',q.inmueble+' · '+q.nombre+' · '+money(q.total)+' con IVA'),node('p',(q.factura?'Factura '+q.factura:expired?'Vencido':q.estado==='convertido'?'Pendiente de facturación':q.estado.toUpperCase())+' · Válido hasta '+date(q.hasta)+(q.orden?' · AMJ-'+q.orden:'')));
 if(q.gmail){const mail=node('a',q.gmail?'Gmail · '+q.gmail.estado:'Borradores AMJ');mail.target='_blank';mail.rel='noopener noreferrer';mail.href='https://mail.google.com/mail/u/?authuser=amjfacility%40gmail.com#search/'+encodeURIComponent(q.numero);card.append(mail)}
 if(temas[q.ilustracion])card.append(node('p','Ilustración · '+temas[q.ilustracion][0]));
 card.append(button('Ver PDF',()=>view('pdf',key(q),q)),button('Duplicar como borrador',()=>editor({...q,orden:null,id:null,revision:null,hasta:null,numero:null})));
 const change=async(a,x={})=>{await api(a,{...key(q),...x});await list();if(a==='aceptado'){await actualizar();status.textContent='Aceptación registrada · AMJ-'+data.lista.find(v=>v.id===q.id)?.orden}if(a==='convertir'){await actualizar();status.textContent='Ingreso preparado. Usa Crear factura en el periodo de finalización. No se ha emitido ninguna factura.'}};
 if(q.estado==='borrador')card.append(button('Editar',()=>editor(q)),button('Aprobar PDF',()=>{if(confirm('¿Cerrar la edición y preparar el PDF para el cliente? No se enviará todavía.'))return change('preparado')},true));
 if(q.estado==='preparado'||q.estado==='enviado'){
 const ev=field(card,q.estado==='preparado'?'Referencia del correo enviado':'Respuesta del cliente · fecha y referencia','','text',300);
 if(q.estado==='preparado')card.append(button('Registrar envío',()=>change('enviado',{evidencia:ev.value})));
 else {
 const box=node('article');card.append(box);
 let values=()=>({}),info=()=> 'Vincular la orden AMJ-'+q.orden;
 if(!q.orden){
 const old=orders(box);old.options[0].text='Crear automáticamente al aceptar';
 const entry=node('div');box.append(entry);old.onchange=()=>entry.hidden=!!old.value;
 const asset=data.pisos.find(p=>p.codigo===q.interno.activo);
 entry.append(node('p',asset?'Nueva orden · '+asset.codigo+' · '+asset.direccion:'Sin inmueble registrado. Vincula una orden existente o duplica la propuesta y selecciona el inmueble.'));
 const service=field(entry,'Especialidad técnica','','select');
 for(const name of ['Mantenimiento general','Fontanería','Electricidad','Carpintería','Cerrajería','Climatización'])opt(service,name,name);
 const grupo=row(entry),fecha=field(grupo,'Fecha acordada','','date'),hora=field(grupo,'Hora peninsular','','time'),acceso=field(entry,'Acceso e indicaciones para el técnico','','textarea',500);
 fecha.min=data.hoy;hora.step='1800';
 info=()=>old.value?'Vincular AMJ-'+old.value:'Crear la orden para '+asset?.codigo+' · '+service.value+' · '+fecha.value+' '+hora.value;
 values=()=>{if(old.value)return {orden:old.value};
 if(!asset)throw Error('ACTIVO');if(!fecha.value||!hora.value||!hora.checkValidity())throw Error('CITA');
 return {fecha:fecha.value,hora:hora.value,servicio:service.value,acceso:acceso.value}}
 }
 box.append(button('Registrar aceptación',()=>{if(ev.value.trim().length<3)throw Error('EVIDENCIA');const v=values();if(confirm('¿Registrar la aceptación de '+q.numero+'? '+info()))return change('aceptado',{...v,evidencia:ev.value})},true),
 button('Marcar rechazado',()=>{if(confirm('¿Registrar el rechazo?'))return change('rechazado',{evidencia:ev.value})}))
 }
 }
 if(q.estado==='aceptado'){
 if(!q.orden){const o=orders(card);card.append(button('Vincular orden',()=>{if(o.value&&confirm('¿Vincular a AMJ-'+o.value+'?'))return change('vincular',{orden:o.value})}),button('Abrir alta de orden',()=>{dlg.close();nueva()}))}
 else card.append(button('Pasar a facturación',()=>{if(confirm('¿Registrar '+money(q.base)+' más IVA para AMJ-'+q.orden+' sin emitir aún la factura?'))return change('convertir')},true))
 }
 const history=node('details');history.append(node('summary','Historial y margen interno'));history.append(node('p',q.interno.margen==null?'Costes incompletos':'Coste '+money(q.interno.coste)+' · Margen '+money(q.interno.margen)));for(const e of q.historial)history.append(node('p',new Date(e.fecha).toLocaleString('es-ES')+' · '+e.accion+' '+e.evidencia));card.append(history);main.append(card)
 }
 }
 function editor(q={}){
 main.replaceChildren();clear();dlg.scrollTop=0;const form=node('form'),fields={},lines=[];form.onsubmit=e=>e.preventDefault();main.append(form);
 const block=t=>{let a=node('article');a.append(node('h3',t));form.append(a);return a};
 const dataBox=block(q.numero||'Nueva propuesta · '+data.cliente),r=row(dataBox),soc=field(r,'Sociedad pagadora','','select');
 opt(soc,data.nif,data.cliente+' · '+data.nif);for(const s of data.sociedades)if(s.nif!==data.nif)opt(soc,s.nif,s.nombre+' · '+s.nif);soc.value=q.nif||data.nif;
 const o=orders(r,q.orden),email=field(r,'Correo del contacto (opcional)',q.interno?.email,'email'),pis=field(dataBox,'Buscar inmueble del cliente','','select');opt(pis,'','Dirección manual o de la orden');for(const x of data.pisos)opt(pis,x.codigo,x.codigo+' · '+x.direccion);pis.value=q.interno?.activo||'';
 const add=(parent,k,label,n,type='text',v='')=>{const f=field(parent,label,q[k]||v,type,n);f.required=true;fields[k]=f;return f};
 add(dataBox,'inmueble','Inmueble y ciudad',95);add(dataBox,'titulo','Título del trabajo',70);
 const art=field(dataBox,'Ilustración del presupuesto','','select'),label=node('p');
 opt(art,'','Automática');for(const [id,[nombre]] of Object.entries(temas))opt(art,id,nombre);
 art.value=q.manual?q.ilustracion:'';
 dataBox.append(label);
 function tema(){return art.value||detectar(fields.titulo.value,lines.map(x=>x.nombre.value+' '+x.detalle.value),fields.resultado.value)}
 add(dataBox,'resultado','¿Qué quedará resuelto para el cliente?',380,'textarea');
 const dates=row(dataBox);add(dates,'plazo','Plazo previsto',36);add(dates,'hasta','Validez de la propuesta',12,'date',new Date(Date.parse(data.hoy)+15*86400000).toISOString().slice(0,10));
 function place(x){if(x){fields.inmueble.value=(x.direccion||x.piso||x.codigo||'').slice(0,95);if(x.nif)soc.value=x.nif}}
 o.onchange=()=>{pis.value='';place(data.ordenes.find(x=>String(x.ref)===o.value))};pis.onchange=()=>{o.value='';place(data.pisos.find(x=>x.codigo===pis.value))};
 const a=block('Partidas · precios sin IVA'),cont=node('div'),sum=node('div','','sumq');a.append(cont);
 function calc(){label.textContent="Ilustración en el PDF · "+temas[tema()][0];let b=0,c=0;for(const x of lines){b+=Math.round(x.cantidad.value*x.precio.value*100);c+=Math.round(x.cantidad.value*x.coste.value*100)}
 sum.textContent='Base '+money(b/100)+' · IVA 21 % '+money(Math.round(b*.21)/100)+' · Total '+money((b+Math.round(b*.21))/100)+' | Solo AMJ · '+(lines.some(x=>x.coste.value==='')?'Faltan costes':('Coste '+money(c/100)+' · Margen '+money((b-c)/100)+(b?' ('+((b-c)*100/b).toFixed(1)+' %)':'')))}
 function part(v={},i){if(lines.length>=40)return;
 const box=node('article'),x={};lines.push(x);cont.append(box);
 x.nombre=field(box,'Partida',v.nombre,'text',85);x.nombre.required=true;x.detalle=field(box,'Alcance y entregables',v.detalle,'textarea',350);const grid=row(box,'nums');
 for(const [k,l,val] of [['cantidad','Cantidad',v.cantidad??1],['precio','Precio unitario',v.precio],['coste','Coste unitario interno',q.interno?.costes?.[i]]]){const f=field(grid,l,val,'number');f.min=k==='cantidad'?'0.01':'0';f.step='.01';f.required=k!=='coste';x[k]=f}
 grid.append(button('Quitar',()=>{if(lines.length>1){lines.splice(lines.indexOf(x),1);box.remove();dirty=true;clear();calc()}}));calc()
 }
 (q.lineas||[{}]).forEach(part);for(const tipo of ['Mano de obra','Materiales','Desplazamiento','Extra'])a.append(button('+ '+tipo,()=>{part({nombre:tipo});dirty=true;clear()}));a.append(sum);
 const terms=block('Condiciones comerciales');add(terms,'condiciones','Qué incluye, exclusiones y requisitos de acceso',390,'textarea');add(terms,'pago','Forma de pago',120);
 form.oninput=()=>{dirty=true;clear();calc()};
 function send(pre){if(!form.reportValidity())return;
 const payload={...key(q),ilustracion:tema(),manual:!!art.value,...Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f.value.trim()])),activo:pis.value,nif:soc.value,email:email.value,orden:o.value,lineas:lines.map(x=>({nombre:x.nombre.value.trim(),detalle:x.detalle.value.trim(),cantidad:+x.cantidad.value,precio:+x.precio.value,coste:x.coste.value===''?null:+x.coste.value}))};
 if(pre==='comprobar')return api('comprobar',payload).then(v=>{status.textContent='Inmueble verificado · '+v.cliente+' · '+v.codigo+' · '+v.pagador+' · '+money(v.total)+'. Falta la cita al aceptar. Sin alta ni envío.'});
 if(pre)return view('vista',payload);return api('guardar',payload).then(list)}
 form.append(button('Comprobar inmueble para el alta',()=>send('comprobar')),button('Vista previa PDF',()=>send(true)),button('Guardar borrador',()=>send(false),true),button('Volver',()=>{if(!dirty||confirm('¿Volver sin guardar?'))return list()}))
 }
 try{await list()}catch{status.textContent='No se pudo consultar la lista de presupuestos.'}
}

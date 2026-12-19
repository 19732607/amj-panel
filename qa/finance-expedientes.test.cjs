const fs=require('fs'),vm=require('vm'),assert=require('assert');
class E {constructor(tag,s=''){this.tag=tag;this.textContent=s;this.children=[];this.handlers={};this.style={};this.isConnected=true} append(...c){this.children.push(...c)} replaceChildren(...c){this.children=c} addEventListener(k,v){this.handlers[k]=v} setAttribute(k,v){this[k]=v} }
const el=(tag,c,t)=>new E(tag,t||''), src=t=>el('div',null,t), eur=n=>Number(n).toFixed(2)+' €';
const card=(title,head,rows)=>{const a=el('div',null,title);rows.forEach(row=>row.forEach(v=>a.append(v instanceof E?v:el('span',null,String(v??'')))));return a};
const flatten=n=>[n.textContent,...n.children.flatMap(x=>x instanceof E?flatten(x):[String(x)])].join(' ');
const o={referencia:628,canal:'spotahome',revision:5,estado_operativo:'scheduled',fotos_verificadas:0,materiales_registrados:0,honorarios_tecnico:25,derechos_tecnico:1,facturas_tecnico:1,facturas_tecnico_pagadas:0};
const f={referencia:628,canal:'spotahome',expediente_sp:'SP-QA',garantia_inicial_ct:14520,garantias_abiertas:1,bruto_ct:0,devuelto_ct:0,cobrado_neto_ct:0,estado_finance:'sin_captura',movimientos:[]};
// Datos sintéticos de QA, no se consulta ni modifica producción.
const validacion={controles:[{hito:'informe',estado:'verificado',revision:5}],comunicaciones:[
 {revision:5,accion:'accept',rol:'cliente',estado:'sin_prueba_envio_externo'}
]};
const comunicaciones={hitos:[
 {revision:5,accion:'accept',rol:'cliente',estado_evidencia:'entrega_servidor_correo'},
 {revision:5,accion:'accept',rol:'spotahome',estado_evidencia:'sin_prueba_envio_externo'},
 {revision:5,accion:'accept',rol:'tecnico',estado_evidencia:'lectura_confirmada'},
 {revision:5,accion:'accept',rol:'amj',estado_evidencia:'aceptada_proveedor_no_entrega'}
],correos:[{revision:5,destino:'qa@example.invalid',roles:['cliente'],asunto:'Aviso QA',estado:'entregado',proveedor_id:'QA-ID'}],
 evidencias:[{revision:5,rol:'cliente',fase:'entrega',referencia_canal:'QA-ID',contenido:'Contenido QA verificable'}]};
let calls=[],modo='normal';
const ctx={el,src,eur,card,session:{qa:true},rpc:async (name,p)=>{
 calls.push([name,p]);
 if(name==='amj_admin_expediente_integral')return {ordenes:[o],solicitudes_sp:[],eventos:[{revision:5,accion:'accept',actor:'tecnico-qa'}],finance:[f],validacion_automatica:validacion};
 if(name==='amj_admin_comunicaciones'){
   if(modo==='fallo')throw Error('QA sin conexión');
   if(modo==='incompleto')return {};
   if(modo==='vacio')return {hitos:[],correos:[],evidencias:[]};
   return comunicaciones;
 }
 if(name==='amj_admin_finance_expedientes')return [f];
 throw Error('RPC inesperada: '+name);
}};
vm.createContext(ctx);
const panel=fs.readFileSync(__dirname+'/../panel.js','utf8');
assert.strictEqual(panel,fs.readFileSync(__dirname+'/../beta/panel.js','utf8'),'Las dos versiones deben mantener un solo código funcional');
const inicio=panel.indexOf('/* Plan Director · expediente integral y FINANCE real, solo lectura. */');
assert(inicio>=0);const fin=panel.lastIndexOf('})();');assert(fin>inicio,'El componente debe estar dentro del cierre del panel');
vm.runInContext(panel.slice(inicio,fin),ctx);
(async()=>{
 let d=ctx.finExpedienteReal(628);await d.children[1].onclick();let s=flatten(d);
 for(const esperado of ['145.20 €','Sin captura','tecnico-qa','no es ingreso','25.00 €','Honorarios del técnico','Informe técnico','Control integral de comunicaciones','cliente','spotahome','tecnico','amj','Entregado al servidor (no lectura)','Sin envío externo acreditado','Lectura acreditada','Aceptado por proveedor (no entrega)','Cola de correo y proveedor','QA-ID','Contenido QA verificable'])assert(s.includes(esperado),'Falta '+esperado);
 assert.strictEqual(calls.length,2);
 assert.strictEqual(calls[0][0],'amj_admin_expediente_integral');assert.strictEqual(calls[0][1].p_ref,628);
 assert.strictEqual(calls[1][0],'amj_admin_comunicaciones');assert.strictEqual(calls[1][1].p_ref,628);
 assert(!s.includes('resumen por actor'),'No mostrar dos controles distintos cuando hay detalle acreditado');
 for(const m of ['fallo','incompleto','vacio']){
   modo=m;calls=[];d=ctx.finExpedienteReal(628);await d.children[1].onclick();s=flatten(d);
   assert(s.includes('Validación integral de comunicaciones · resumen por actor'),'Debe conservar el resumen cuando falla o no hay detalle ('+m+')');
   assert(s.includes('Sin envío externo acreditado'));assert(s.includes('Sin captura'));
   assert(!s.includes('Lectura acreditada'),'No inventar lectura del detalle inaccesible');
   if(m!=='vacio')assert(s.includes('Detalle de comunicaciones no disponible'));
 }
 calls=[];modo='normal';d=ctx.finExpedienteReal(null);await d.children[1].onclick();s=flatten(d);
 assert(s.includes('AMJ-628'));assert.strictEqual(calls.length,1);assert.strictEqual(calls[0][0],'amj_admin_finance_expedientes');assert.strictEqual(calls[0][1].p_ref,null);
 // Los anticipos tienen su propio total; no cuentan como una segunda factura.
 const inicioAnt=panel.indexOf('function vistaAnticiposPagados(datos,idsFacturas){'),finAnt=panel.indexOf('function vistaPagosConFactura(datos){',inicioAnt);
 assert(inicioAnt>=0&&finAnt>inicioAnt);
 const ctxAnt={el,src,eur,card:(...args)=>{const a=card(...args);a.classList={add(){}};return a},kpis:rows=>card('KPI',[],rows),ingMini:(label,fn)=>el('button',null,label),finDocDescargar:async()=>{},centimosBanco:n=>Math.round(Number(n)*100),fechaTxt:f=>f,gastos:{mes:'2026-12'}};
 vm.createContext(ctxAnt);vm.runInContext(panel.slice(inicioAnt,finAnt),ctxAnt);
 const ant={id:'rec-qa',fecha:'2026-12-16',proveedor:'Proveedor QA',recibo:'REC-QA',factura_id:'fact-qa',factura_relacionada:'FACT-QA',importe:217.80,vigente:true,cierre_verificado:false,nota:'Mismo trabajo'};
 const datosAnt={inicio_contable:'2026-11-10',anticipos_pagados:[ant],importe_anticipos_pagados:217.80};
 let salida=ctxAnt.vistaAnticiposPagados(datosAnt,new Set(['fact-qa'])).map(flatten).join(' ');
 assert(salida.includes('217.80 €')&&salida.includes('FACT-QA')&&salida.includes('no computa como segunda factura'));
 assert(ctxAnt.vistaAnticiposPagados(datosAnt,new Set(['rec-qa'])).map(flatten).join(' ').includes('incoherente'),'No reutilizar el identificador de una factura');
 assert(ctxAnt.vistaAnticiposPagados({...datosAnt,importe_anticipos_pagados:300},new Set()).map(flatten).join(' ').includes('incoherente'),'No aceptar un total distinto al de los recibos');
 // Validación de saldo parcial, sin confundir el importe restante con el total original.
 const inicioSaldo=panel.indexOf('function finDocSaldo(d){'), finSaldo=panel.indexOf('function finBandeja(panel){',inicioSaldo);
 vm.runInContext(panel.slice(inicioSaldo,finSaldo),ctxAnt);
 const parcial={anticipo_descontado_ct:30000,total_original_ct:54329,pagado_ct:30000,saldo_pendiente_ct:24329};
 assert(ctxAnt.finDocSaldo(parcial).includes('Pendiente 243.29 €'));
 assert(ctxAnt.finDocSaldo({...parcial,pagado_ct:54329,saldo_pendiente_ct:0}).includes('Pendiente 0.00 €'));
 assert(ctxAnt.finDocSaldo({...parcial,saldo_pendiente_ct:0}).includes('Revisar saldo'));
 assert(!ctxAnt.finDocListo({...parcial,disponible:true,moneda:'EUR',pagos:[{ct:54329}]}),'Una factura con anticipo exige el circuito parcial');
 const financiada={pago_fraccionado:true,anticipo_descontado_ct:0,total_original_ct:100000,pagado_ct:30000,saldo_pendiente_ct:70000,modo:'mixto',moneda:'EUR',disponible:true,pagos:[{ct:10000,origen:'historico'},{ct:20000,origen:'live'}]};
 assert(ctxAnt.finDocSaldo(financiada).includes('Pendiente 700.00 €'),'Una factura financiada tiene saldo aunque no indique anticipo descontado');
 assert(!ctxAnt.finDocListo({...financiada,pagos:[{ct:100000}]}),'El fraccionamiento no debe entrar en el circuito de confirmación única');
 assert(ctxAnt.finDocSaldo({...financiada,pagado_ct:100000,saldo_pendiente_ct:0}).includes('Pendiente 0.00 €'));
 assert(ctxAnt.finDocSaldo({...financiada,pagado_ct:101000,saldo_pendiente_ct:-1000}).includes('Revisar saldo'));

 const iniPagos=panel.indexOf('function vistaPagosConFactura(datos){'),finPagos=panel.indexOf('function vistaGastos(){',iniPagos);
 vm.runInContext(panel.slice(iniPagos,finPagos),ctxAnt);
 const pago={id:'fac-parcial:mov-1',proveedor:'Proveedor QA',factura:'QA-306',fecha_operacion:'2026-12-16',importe:300,importe_bancario:300,comision_extra:0,documental_id:'fac-parcial',factura_total_ct:54329,pagado_ct:30000,saldo_pendiente_ct:24329,motivo:'Pago parcial conciliado'};
 const parcialVista={inicio_contable:'2026-11-10',pagos_con_factura:[pago],importe_con_factura:300,anticipos_pagados:[],importe_anticipos_pagados:0};
 let resultado=ctxAnt.vistaPagosConFactura(parcialVista).map(flatten).join(' ');
 assert(resultado.includes('300.00 €')&&resultado.includes('Pendiente 243.29 €')&&resultado.includes('543.29 €'));
 assert(ctxAnt.vistaPagosConFactura({...parcialVista,pagos_con_factura:[pago,pago],importe_con_factura:600}).map(flatten).join(' ').includes('diferencia'));
 const segundo={...pago,id:'fac-parcial:mov-2',importe:243.29,importe_bancario:243.29,pagado_ct:54329,saldo_pendiente_ct:0};
 resultado=ctxAnt.vistaPagosConFactura({...parcialVista,pagos_con_factura:[{...pago,pagado_ct:54329,saldo_pendiente_ct:0},segundo],importe_con_factura:543.29}).map(flatten).join(' ');
 assert(resultado.includes('Pendiente 0.00 €')&&!resultado.includes('diferencia'));
 console.log('OK: ficha, garantía, actor, honorarios, comunicaciones, FINANCE, anticipos independientes y pagos parciales');
})().catch(e=>{console.error(e);process.exit(1)});

import {readFileSync} from 'node:fs';
async function probar(fuente,datos){
 const inicio=fuente.indexOf('function contrastePago(');
 const fin=fuente.indexOf('// Fin del control de pagos',inicio);
 if(inicio<0||fin<=inicio) throw Error('Control de pagos ausente');
 const ordenes=datos.facturas.flatMap(f=>f.ordenes);
 let abierta=null;
 function el(tag,cls,text){return {tag,textContent:text,children:[],append(...items){this.children.push(...items)}}}
 const api=new Function('el','session','rpc','O','eur','openDr',fuente.slice(inicio,fin)+';return {controlPagos,contrastePago}')(el,{},async nombre=>{
   if(nombre!=='amj_admin_control_pagos_tecnicos') throw Error(nombre);
   return datos;
 },ordenes,String,o=>{abierta=o});
 let n=0;
 function comprobar(ok){if(!ok) throw Error('Fallo '+(n+1)); n++}
 const render=async o=>{const c=api.controlPagos(o);await Promise.resolve();return c.children[2].children};
 const panel=await render();
 comprobar(panel.length===datos.facturas.length);
 for(const [i,f] of datos.facturas.entries()){
   const texto=panel[i].children[0].textContent;
   comprobar(texto.includes(f.numero));
   comprobar(texto.includes(f.cubierto?'Cargo vinculado':'Pendiente de extracto'));
   comprobar(texto.includes('fuera del informe')===f.ordenes.some(o=>o.fuera));
   comprobar(!texto.includes('marcada como prueba'));
   for(const b of panel[i].children.slice(2)){
     b.onclick();
     comprobar(b.textContent.startsWith('AMJ-'+abierta.ref));
     const detalle=await render(abierta);
     comprobar(detalle.some(d=>d.children[0].textContent.includes(f.numero)));
   }
 }
 const s=datos.cargos[0],f=datos.facturas.find(i=>i.numero===s.numero);
 const estado=cargos=>api.contrastePago(f,{...datos,cargos});
 comprobar(estado(null).includes('no disponible'));
 comprobar(estado([]).includes('Sin cargo'));
 comprobar(estado([s,s]).includes('ambigua'));
 comprobar(estado([{...s,importe:s.importe+1}]).includes('Revisar'));
 comprobar(estado([{...s,extra:1}]).includes('Revisar'));
 comprobar(estado([{...s,dia:'2001-01-01'}]).includes('Revisar'));
 comprobar(api.contrastePago({...f,ordenes:[{ref:1,prueba:true}]},datos).includes('marcada como prueba'));
 return n;
}
const factura=(n,cubierto,fuera)=>({numero:'TEST-'+n,cuadra:true,total:123,dia:'2026-01-02',cubierto,ordenes:[{id:String(n),ref:n,fuera}]});
const datos={facturas:[factura(1,false,false),factura(2,true,true)],cargos:[{numero:'TEST-2',dia:'2026-01-05',importe:123,extra:0}]};
for(const ruta of ['panel.js','beta/panel.js']){
 const fuente=readFileSync(new URL('../'+ruta,import.meta.url),'utf8');
 new Function(fuente);
 console.log(ruta,await probar(fuente,datos));
}

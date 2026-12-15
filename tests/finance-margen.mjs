import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
for(const path of ['panel.js','beta/panel.js']){
 const s=readFileSync(new URL('../'+path,import.meta.url),'utf8');
 new Function(s);
 const control=new Function(s.slice(s.indexOf('function finCobertura('),s.indexOf('function finDesglose('))+';return finCobertura')();
 const x={reference:1,labor_total:12.10,materials_total:0};
 const o=[{ref:1}];
 assert.equal(control([x],o,[]).incompleto,false);
 for(const pagos of [[],[x,x],[{...x,materials_total:null}],[{...x,labor_total:null}],[{...x,materials_needs_amj:true}],[{...x,external_invoice:true}]]){
   assert.equal(control(pagos,o,[]).incompleto,true);
 }
 const c=control([x],o,[{clase:'fijo'},{clase:'mat'},{clase:'extra',x:{}},{clase:'extra',x:{orden_ref:1}}]);
 assert.equal(c.sinEnlace.length,1);
 assert.equal(c.filas[0].ingresos.length,1);
}

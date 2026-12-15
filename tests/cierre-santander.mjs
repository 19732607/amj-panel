import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const panel=readFileSync(new URL('../panel.js',import.meta.url),'utf8');
const evaluar=new Function(panel.slice(panel.indexOf('function resumenCierre('),panel.indexOf('function vistaCierresBanco('))+';return resumenCierre')();
const c={filas:[{ct:-30},{ct:10,doc:'test'}],apertura:100,abonos:10,cargos:30,cierre:80,numero:2};
assert.deepEqual(evaluar(c),{ok:true,diferencia:0,pendientes:1});
for(const cambio of [{numero:3},{cierre:81},{cargos:31},{abonos:9}])assert.equal(evaluar({...c,...cambio}).ok,false);

import assert from 'node:assert/strict';
import {temas,detectar} from './presupuestos.mjs';
assert.equal(Object.keys(temas).length,12);
for(const [id,[nombre]] of Object.entries(temas))assert.equal(detectar(nombre),id);
assert.equal(detectar('Montaje de termo eléctrico'), 'termo');
assert.equal(detectar('Montaje de mobiliario',['Iluminación']), 'muebles');
assert.equal(detectar('Intervención',['Reparar grifo','Pintura']), 'varias');
assert.equal(detectar('Revisión',[],'Reparación de persiana'),'carpinteria');
assert.equal(detectar('Cambio de cerradura de puerta'),'cerrajeria');

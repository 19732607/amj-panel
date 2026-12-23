/* Regression offline: no network or email is used. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(process.argv[2]||path.join(__dirname,'../panel.js'),'utf8');
const inicio=src.indexOf('function repEstadoEnvio(j){'),fin=src.indexOf('\nfunction repModel(',inicio);
assert.ok(inicio>=0&&fin>inicio);
const block=src.slice(inicio,fin);
const f=new Function(block+'; return repEstadoEnvio;')();
const valid={ok:true,envio_real:true,solo_ficticios:false};
const cases=[
  [valid,true,'resend'],
  [{...valid,gmail:{diagnostico:'LISTO'}},true,'gmail'],
  [{...valid,gmail:{diagnostico:'PERMISO_ENVIO_PENDIENTE'}},false,''],
  [{...valid,gmail:null},false,''],
  [{...valid,gmail:{}},false,''],
  [{...valid,envio_real:false},false,''],
  [{...valid,solo_ficticios:true},false,''],
  [{...valid,ok:false},false,''],
  [{...valid,solo_ficticios:undefined},false,''],
  [{...valid,envio_real:'true'},false,''],
  [null,false,'']
];
for(const [state,ok,provider] of cases){const r=f(state);assert.equal(r.ok,ok);assert.equal(r.proveedor,provider)}
const start=src.indexOf('const compruebaApagado=async()=>{'),end=src.indexOf('\n    compruebaApagado();',start);
assert.ok(start>0&&end>start);
const gateCode=src.slice(start,end);
function make({state,ensayo=false,fase='A',preview=false,busy=false,previous='',body='Texto',throws=false}){
  let reads=0;
  const gate={ok:false,proveedor:previous},bs={disabled:false,dataset:{ok:'1'}},bv={disabled:busy},gl={className:'',textContent:'',classList:{add(){}}},tx={value:body};
  const go=new Function('conPuerta','previsualizar','gate','bs','bv','gl','tx','textoBase','firmaResend','ENT','repCall','repEstadoEnvio',gateCode+';return compruebaApagado;')(ensayo,preview,gate,bs,bv,gl,tx,'Texto','\nFirma AMJ',{fase},async request=>{assert.deepEqual(request,{accion:'estado'});reads++;if(throws)throw Error('offline');return state},f);
  return {go,gate,bs,bv,gl,tx,get reads(){return reads}};
}
(async()=>{
  let t=make({state:valid});assert.equal(await t.go(),true);assert.equal(t.bs.disabled,false);assert.equal(t.tx.value,'Texto\nFirma AMJ');assert.equal(t.reads,1);
  t=make({state:{...valid,gmail:{diagnostico:'PERMISO_ENVIO_PENDIENTE'}}});assert.equal(await t.go(),false);assert.equal(t.bs.disabled,true);
  t=make({state:{...valid,gmail:{diagnostico:'LISTO'}}});assert.equal(await t.go(),true);assert.equal(t.tx.value,'Texto');
  t=make({state:valid,body:'Mi texto'});assert.equal(await t.go(),true);assert.equal(t.tx.value,'Mi texto');
  t=make({state:valid,previous:'gmail'});assert.equal(await t.go(),false);assert.equal(t.bs.dataset.ok,'');assert.equal(t.bs.disabled,true);
  t=make({state:valid,busy:true});assert.equal(await t.go(),true);assert.equal(t.bs.disabled,true);
  t=make({state:valid,throws:true});assert.equal(await t.go(),false);assert.equal(t.bs.disabled,true);
  t=make({state:valid,preview:true});assert.equal(await t.go(),true);assert.equal(t.reads,0);
  t=make({state:{...valid,envio_real:false,solo_ficticios:true},ensayo:true});assert.equal(await t.go(),true);assert.equal(t.bs.disabled,false);
  t=make({state:valid,ensayo:true});assert.equal(await t.go(),false);assert.equal(t.bs.disabled,true);
  t=make({state:{...valid,solo_ficticios:true},ensayo:true,fase:'B'});assert.equal(await t.go(),true);
  t=make({state:valid,ensayo:true,fase:'B'});assert.equal(await t.go(),false);
  console.log('23 / 23 escenarios de puerta de informe y entorno de prueba correctos; cero solicitudes de red.');
})().catch(e=>{console.error(e);process.exitCode=1});

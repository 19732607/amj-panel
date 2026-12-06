// Tests of actual material control code in both panel variants, with simulated DOM and server.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const paths=['panel.js','beta/panel.js'];
const source=p=>{const s=fs.readFileSync(p,'utf8');return s.slice(s.indexOf('/* AMJ-MATERIALES-ACCIONES:'),s.indexOf('/* FIN AMJ-MATERIALES-ACCIONES */'))};
const tick=async()=>{for(let i=0;i<12;i++)await new Promise(r=>setImmediate(r))};
class E{
 constructor(tag,cls,txt){this.tagName=tag;this.textContent=txt||'';this.children=[];this.style={};this.isConnected=true;this.value='';this.disabled=false}
 append(...c){this.children.push(...c)}setAttribute(){}addEventListener(){}showModal(){}remove(){this.isConnected=false}async decode(){}
 querySelectorAll(tag){return this.children.flatMap(x=>[...(x.tagName===tag?[x]:[]),...(x.querySelectorAll?.(tag)||[])])}
}
function fixture(p,{duplicate=false,photo=true,rejectWrite=false,stale=false}={}){
 const row={id:'a',order_id:'o1',reference:100,technician:'Prueba',status:'pending_review',total:4,base:3.31,vat:.69,document_number:'F1',vendor_name:'Proveedor',vendor_tax_id:'X',created_at:new Date().toISOString(),items:[]};
 const other={...row,id:'b',order_id:'o2',reference:101};
 let rows=duplicate?[row,other]:[row], writes=[], readCount=0, rendered=0;
 const order={id:'o3',reference:102,technician:'Prueba',materials_state:{reason:'NO_QUOTE',ticket_total:9.95,entitlement:null}};
 const body=new E('body');
 const ctx=vm.createContext({document:{body},el:(...a)=>new E(...a),URL:{createObjectURL:()=> 'blob:test',revokeObjectURL:()=>{}},
   session:{expires_at:Date.now()+1e6},SB:'https://example.invalid',KEY:'fake-public',exigeEntorno:()=>{},authHdr:async()=>({}),refresh:async()=>{},confirm:()=>true,
   eur:n=>n+' €',renderSec:()=>rendered++,load:async()=>{},TEST:new Set(),M:null,RH:null,P:null,CTX:{},MAT:{old:[]},
   rpc:async(name)=>{
    if(name==='amj_admin_test_orders')return [];
    if(name==='amj_admin_materials_pending'){readCount++;return {receipts:rows.filter(r=>r.status==='pending_review').map(r=>({...r,...(stale&&readCount>1?{total:5}:{})})),orders:[order]}}
    if(name==='amj_admin_receipts_history')return rows.map(r=>({...r}));
    if(name==='amj_admin_payouts')return [];
    throw Error(name)
   },
   fetch:async(url,opts)=>{
    if(url.includes('/functions/'))return {ok:photo,status:photo?200:403,headers:{get:()=> 'image/jpeg'},blob:async()=>({size:10})};
    const args=JSON.parse(opts.body);writes.push({name:url.split('/').pop(),args});
    if(rejectWrite)throw Error('Conexión perdida');
    if(args.p_id){const r=rows.find(x=>x.id===args.p_id);if('p_approve'in args)r.status=args.p_approve?'approved':'rejected';if('p_total'in args)r.total=args.p_total}
    return {ok:true,text:async()=> '{}'}
   }});
 vm.runInContext(source(p)+'\nthis.ctrl={matAbrir,matPayload,matDuplicados,matMoney,matEscribir,get msg(){return matMsg}};',ctx);
 return {ctx,ctrl:ctx.ctrl,body,writes,button:t=>body.querySelectorAll('button').find(x=>x.textContent===t),note:()=>body.querySelectorAll('textarea')[0],click:async b=>{b.onclick({stopPropagation(){}});await tick()}};
}
test('Both variants have identical action logic and visible buttons',()=>{
 assert.equal(source(paths[0]),source(paths[1]));
 for(const p of paths){const s=fs.readFileSync(p,'utf8');for(const t of ['Revisar ticket','Resolver materiales','Ver justificante'])assert.ok(s.includes(t))}
});
for(const p of paths){
 test(p+' approval uses authenticated existing RPC and exact document total',async()=>{
  const f=fixture(p);await f.ctrl.matAbrir('ticket','a');const b=f.button('Aprobar ticket');assert.equal(b.disabled,false);await f.click(b);
  assert.equal(f.writes.length,1);assert.equal(f.writes[0].name,'amj_admin_review_receipt');assert.equal(f.writes[0].args.p_amount,4);assert.equal(f.writes[0].args.p_approve,true);assert.match(f.ctrl.msg,/registrada/);
 });
 test(p+' duplicate blocks approval; rejection is available with reason',async()=>{
  const f=fixture(p,{duplicate:true});await f.ctrl.matAbrir('ticket','a');assert.equal(f.button('Aprobar ticket').disabled,true);f.note().value='Duplicado del original';await f.click(f.button('Rechazar ticket'));assert.equal(f.writes.length,1);assert.equal(f.writes[0].args.p_approve,false);
 });
 test(p+' missing photo blocks approval and correction',async()=>{
  const f=fixture(p,{photo:false});await f.ctrl.matAbrir('ticket','a');assert.equal(f.button('Aprobar ticket').disabled,true);assert.equal(f.button('Corregir lectura').disabled,true);assert.equal(f.writes.length,0);
 });
 test(p+' stale data and uncertain write are not retried',async()=>{
  const s=fixture(p,{stale:true});await s.ctrl.matAbrir('ticket','a');await s.click(s.button('Aprobar ticket'));assert.equal(s.writes.length,0);
  const f=fixture(p,{rejectWrite:true});await f.ctrl.matAbrir('ticket','a');await f.click(f.button('Aprobar ticket'));assert.equal(f.writes.length,1);assert.match(f.ctrl.msg,/no confirmada/);assert.equal(f.button('Aprobar ticket').disabled,true);
 });
 test(p+' exception records justified amount; never calls payment',async()=>{
  const f=fixture(p);await f.ctrl.matAbrir('orden','o3');f.note().value='Material autorizado por AMJ';await f.click(f.button('Autorizar importe / excepción'));assert.equal(f.writes.length,1);assert.equal(f.writes[0].name,'amj_admin_material_exception');assert.equal(f.writes[0].args.p_amount,9.95);
 });
 test(p+' validates correction and refuses unrelated write',async()=>{
  const f=fixture(p);const r={id:'a',total:4};assert.throws(()=>f.ctrl.matPayload('corregir',r,{total:'4',base:'3',iva:'0,69',nota:'corrección válida'}));
  const [name,args]=f.ctrl.matPayload('corregir',r,{total:'4',base:'3,31',iva:'0,69',nota:'corrección válida'});assert.equal(name,'amj_admin_correct_receipt_reading');assert.equal(args.p_total,4);assert.equal(args.p_base,3.31);
  await assert.rejects(f.ctrl.matEscribir('amj_admin_pay',{}));assert.equal(f.writes.length,0)
 });
}

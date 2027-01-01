// AMJ-ARQ-027: motivos de revisión en español y aviso de ticket repetido antes de aprobar.
import fs from 'node:fs'; import assert from 'node:assert/strict'; import vm from 'node:vm';
for (const f of ['panel.js','beta/panel.js']) {
  const s=fs.readFileSync(f,'utf8'), i=s.indexOf('const TICKET_MOTIVO='), j=s.indexOf('function receiptApprovalButton(receipt){'), k=s.indexOf('function orderMaterialsAction');
  const c={pregunta:null,llamadas:[]};
  vm.runInNewContext(`const pendingReceiptApprovals=new Set();let receiptApprovalStatus='',M={receipts:[]},RH=null,sec='',session=1;const eur=v=>v+' €',load=async()=>{},renderSec=()=>{},rpcW=async(...a)=>{out.llamadas.push(a)},el=(t,c,x)=>({textContent:x}),window={confirm:x=>{out.pregunta=x;return false}};
  ${s.slice(i,j)}${s.slice(j,k)}
  out.m=ticketMotivos;out.b=receiptApprovalButton;`,{out:c,Number,Set});
  assert.equal(c.m(['UNREADABLE','DUPLICATE']),'⚠ Ticket repetido: ya se presentó antes · No se lee bien');
  assert.equal(c.m([]),'—'); assert.equal(c.m(null),'—'); assert.equal(c.m(['NUEVO']),'NUEVO');
  await c.b({id:1,reference:511,total:4,issues:['UNREADABLE','DUPLICATE']}).onclick();
  assert.match(c.pregunta,/ya se presentó antes[\s\S]*¿Aprobar 4 € del ticket de la orden AMJ-511\?/);
  await c.b({id:2,reference:512,total:4,issues:['UNREADABLE']}).onclick();
  assert.equal(c.pregunta,'¿Aprobar 4 € del ticket de la orden AMJ-512?'); assert.equal(c.llamadas.length,0);
}
console.log('OK');

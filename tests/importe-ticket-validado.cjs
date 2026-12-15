function testTicket(s){
 const x=s.slice(s.indexOf('function orderMaterialsAction('),s.indexOf('return button;',s.indexOf('function orderMaterialsAction('))+14);
 const fn=new Function('el','eur','pendingReceiptApprovals',x+'}\nreturn orderMaterialsAction')((a,b,label)=>({label}),n=>n.toFixed(2),new Set());
 const check=(v,d)=>{let r=fn({id:'test',reference:600,materials_state:{reason:'NO_QUOTE',rule:'validado',ticket_base:8.93,receipts_total:12,...v}});if((r.label||r)!==d)throw Error('control de importe')};
 check({ticket_total:10.80},'Autorizar 10.80');check({ticket_total:null},'Importe pendiente de revisión');check({ticket_total:0},'Importe pendiente de revisión');check({ticket_total:10.807},'Importe pendiente de revisión');check({ticket_total:11,frozen_by_invoice:true},'Orden facturada');check({reason:'EXCEEDS_QUOTE',ticket_total:41.67},'Autorizar 41.67');return 6
}
for(const path of ['panel.js','beta/panel.js'])testTicket(require('node:fs').readFileSync(path,'utf8'));

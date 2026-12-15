import {readFileSync} from 'node:fs';
async function prueba(src){
const uid='11111111-2222-4333-8444-555555555555',root="https://biwjrbcfupmbpoxnrolt.supabase.co",origin="https://19732607.github.io";
let n=0;
for(const caso of ['cuatro','sinCoincidencia','sinUsuario','sinRol','estado','sinConexion','alta','scope','cuentas','lectura','duplicado']){
 let handler;const calls=[];
 const fn=new Function('Deno','Response','fetch','AbortSignal','URLSearchParams','crypto','btoa',src);
 fn({env:{get:k=>k==='SUPABASE_URL'?root:'test'},serve:f=>handler=f},{json:(d,h)=>({d,...h})},async (url,opt)=>{
  calls.push(url);
  const ok=d=>({ok:true,status:200,json:async()=>d});
  if(url.endsWith('_config'))return caso==='sinRol'?{ok:false,status:403}:ok({terminacion:'1234',razon:'test',nif:'test',...(['alta','sinConexion'].includes(caso)?{}:{company:uid,connection:uid})});
  if(url.endsWith('/oauth/token'))return ok({access_token:'test',scope:caso==='scope'?'bank:read billing:write':opt.body.scope});
  if(url.endsWith('/companies'))return ok({id:uid});
  if(url.endsWith('/bank-connections'))return ok({id:uid,url:'https://accounting.igdrasil.se/bank-connect/test',return_url:origin+'/amj-panel/?seccion=banco'});
  if(url.endsWith('_lectura')||url.endsWith('_enlace'))return {ok:true,status:204};
  if(url.endsWith('/'+uid))return ok({id:uid,status:'connected'});
  if(url.endsWith('/bank-accounts'))return ok({has_more:caso==='cuentas',data:(caso==='cuatro'?['9999','1234','4567','2345']:[caso==='sinCoincidencia'?'0000':'1234']).map((last4,i)=>({id:uid.slice(0,-1)+i,last4,currency:'EUR',kind:'bank',bank_name:'Banco Santander'}))});
  if(url.includes('/bank-transactions?'))return ok({data:Array(caso==='duplicado'?2:1).fill({id:'m',date:'2026-12-08',currency:'EUR',bank_account_id:url.split('bank_account_id=')[1].split('&')[0],amount:'-10.00'})});
  throw Error()
 },{timeout:()=>0},class{constructor(x){Object.assign(this,x)}},{randomUUID:()=>uid},()=>'*');
 const r=await handler({headers:{get:k=>k==='origin'?origin:caso==='sinUsuario'?'':'Bearer test'},method:'POST',json:async()=>({action:caso==='alta'?'enlazar':caso==='estado'?'estado':'leer'})});
 if(r.status!==({sinUsuario:403,sinRol:403,scope:403,duplicado:502}[caso]||200))throw Error(caso);
 if(caso==='cuatro'&&(r.d.fin!=='1234'||r.d.cuentas.length!==4||r.d.movimientos.length!==1)||caso==='sinCoincidencia'&&r.d.estado!=='revisar_cuentas')throw Error(caso);if(caso==='alta'&&!r.d.url||caso==='lectura'&&r.d.movimientos.length!==1||caso==='cuentas'&&r.d.estado!=='revisar_cuentas'||['sinUsuario','sinRol','estado','sinConexion'].includes(caso)&&calls.length>1)throw Error(caso);
 n++
}
return n
}
console.log(await prueba(readFileSync(new URL('../supabase/functions/amj-finance-igdrasil/index.js',import.meta.url),'utf8')));

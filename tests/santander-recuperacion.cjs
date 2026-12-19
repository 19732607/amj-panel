const vm=require('node:vm'); const assert=require('node:assert/strict'); const src=require('node:fs').readFileSync('supabase/functions/amj-finance-santander-sync/index.js','utf8');
const cfg={run:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',company:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',connection:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',terminacion:'1340',desde:'2026-12-07'},acct='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
async function scenario(opts){
 let handler,requests=[],finishes=[],acctReads=0; const stamp=new Date().toISOString(), old='2026-12-01T10:00:00Z'; 
 const makeAcct=status=>({id:acct,currency:'EUR',bank_name:'Banco Santander',kind:'bank',masked_iban:'1340',balance:{date:'2026-12-19',amount:'100.00',as_of:opts.stale?old:stamp},available_balance:opts.available?{amount:'90.00',date:'2026-12-19',as_of:opts.staleAvailable?old:stamp}:null,feed:{status,last_synced_at:opts.stale?old:stamp,transactions_limited_until:opts.limited?'2099-01-01T00:00:00Z':null,balances_limited_until:opts.limited?'2099-01-01T00:00:00Z':null}});
 const fakeFetch=async(url,init={})=>{requests.push({path:new URL(url).pathname,method:init.method||'GET'});const p=new URL(url).pathname;
 if(p.endsWith('amj_santander_sync_claim'))return Response.json(cfg);
 if(p.endsWith('amj_santander_sync_finish')){const b=JSON.parse(init.body);finishes.push(b);return Response.json(!b.p_error);}
 if(p.endsWith('oauth/token'))return Response.json({access_token:'test',scope:'bank:read'});
 if(p.endsWith(cfg.connection))return Response.json({id:cfg.connection,status:opts.consent||'connected'});
 if(p.endsWith('/bank-accounts')){acctReads++;return Response.json({data:[makeAcct(acctReads===1?opts.before:opts.after)],has_more:false});}
 if(p.endsWith('/refresh')){if(opts.http)return new Response('',{status:opts.http,headers:{'x-request-id':'test-request'}});return Response.json({id:'test-refresh',status:opts.refStatus||'succeeded',accounts:[{bank_account_id:acct,status:opts.accountResult||'fetched',error_code:opts.reason}]},{headers:{'x-request-id':'test-request'}});}
 if(p.endsWith('/bank-transactions/pending'))return Response.json({data:[],has_more:false});
 if(p.endsWith('/bank-transactions'))return Response.json({data:[{id:'movement',bank_account_id:acct,currency:'EUR',amount:'-10.00',date:'2026-12-19',description:'test',status:'booked'}],has_more:false});
 throw Error('unexpected path '+p);
 };
 vm.runInNewContext(src,{Deno:{env:{get:k=>k==='SUPABASE_URL'?'https://biwjrbcfupmbpoxnrolt.supabase.co':'fake'},serve:f=>handler=f},fetch:fakeFetch,Response,Request,URLSearchParams,AbortSignal,btoa,Date,setTimeout,console});
 const res=await handler(new Request('https://example.test',{method:'POST',headers:{'x-amj-sync':'a'.repeat(64)}}));
 return {status:res.status,finishes,refresh:requests.filter(x=>x.path.endsWith('/refresh')).length};
}
(async()=>{
 let r=await scenario({before:'failing',after:'active',available:true});assert.equal(r.status,200);assert.equal(r.refresh,1);assert.equal(r.finishes[0].p_cuentas[0].disponible,'90.00');
 r=await scenario({before:'failing',after:'failing',refStatus:'failed',accountResult:'failed',reason:'bank_error'});assert.equal(r.refresh,1);assert.equal(r.status,502);assert.equal(r.finishes[0].p_cuentas,null);assert.match(r.finishes[0].p_error,/bank_error/);
 r=await scenario({before:'paused',after:'paused'});assert.equal(r.refresh,0);assert.equal(r.finishes[0].p_cuentas,null);
 r=await scenario({before:'active',after:'active',consent:'expired'});assert.equal(r.refresh,0);assert.match(r.finishes[0].p_error,/consentimiento/);
 r=await scenario({before:'active',after:'active',limited:true});assert.equal(r.refresh,0);assert.match(r.finishes[0].p_error,/limite_bancario_vigente/);
 r=await scenario({before:'active',after:'active',stale:true,accountResult:'fresh_already'});assert.equal(r.status,502);assert.equal(r.finishes[0].p_cuentas,null);
 r=await scenario({before:'active',after:'active',available:false});assert.equal(r.status,200);assert.equal(r.finishes[0].p_cuentas[0].disponible,null);
 r=await scenario({before:'active',after:'active',available:true,staleAvailable:true});assert.equal(r.status,200);assert.equal(r.finishes[0].p_cuentas[0].disponible,null);
 r=await scenario({before:'active',after:'active',http:429});assert.equal(r.status,502);assert.match(r.finishes[0].p_error,/http_429/);
 console.log('9 tests passed: retry, failure, pause, consent, limit, stale data, available missing, available stale, HTTP 429'); 
})().catch(e=>{console.error(e);process.exit(1)});
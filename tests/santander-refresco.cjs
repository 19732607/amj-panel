const assert=require("node:assert/strict"),fs=require("fs");
const worker=fs.readFileSync(__dirname+"/../supabase/functions/amj-finance-santander-sync/index.js","utf8");
const id="00000000-0000-4000-8000-000000000004",cn="00000000-0000-4000-8000-000000000001",co="00000000-0000-4000-8000-000000000002",rid="00000000-0000-4000-8000-000000000003";
async function run(mode){
 let handler,called=false,finished,posts=0,polls=0;
 const env={SUPABASE_URL:"https://biwjrbcfupmbpoxnrolt.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"test",IGDRASIL_LIVE_CLIENT_ID:"test",IGDRASIL_LIVE_CLIENT_SECRET:"test"};
 const Deno={env:{get:k=>env[k]},serve:f=>handler=f};
 const response=x=>Response.json(x);
 const fakeFetch=async(url,o={})=>{
  const u=new URL(url),p=u.pathname;
  if(p.endsWith("/amj_santander_sync_claim"))return response({run:rid,company:co,connection:cn,terminacion:"1340",desde:"2026-01-01"});
  if(p.endsWith("/oauth/token"))return response({access_token:"test",scope:"bank:read"});
  if(p.endsWith("/amj_santander_sync_finish")){finished=JSON.parse(o.body);return response(true)}
  if(p.endsWith("/bank-connections/"+cn))return response({id:cn,status:"connected"});
  if(p.endsWith("/bank-accounts")){
    const stamp=(mode!=="stale"&&called)?new Date().toISOString():new Date(Date.now()-6*3600000).toISOString();
    return response({data:[{id,currency:"EUR",bank_name:"Banco Santander",kind:"bank",masked_iban:"••1340",balance:{amount:"1000.00",date:"2026-01-08",as_of:stamp},feed:{status:"active",last_synced_at:stamp,pending_refreshed_at:stamp}}],has_more:false})
  }
  if(p.endsWith("/refresh")){
    posts++;called=true;
    const b=JSON.parse(o.body);assert.deepEqual(b,{scope:"all",bank_account_ids:[id],wait_seconds:8});assert.ok(!("customer" in b));
    return response({id:"refresh_123",status:mode==="queued"?"queued":mode==="stale"?"partial":"succeeded",accounts:[{bank_account_id:id,status:mode==="stale"?"bank_limited":"fetched"}]})
  }
  if(p.endsWith("/refreshes/refresh_123")){polls++;return response({id:"refresh_123",status:"succeeded",accounts:[{bank_account_id:id,status:"fetched"}]})}
  if(p.endsWith("/bank-transactions/pending"))return response({data:[{bank_account_id:id,currency:"EUR",amount:"-1.00",date:"2026-01-08",description:"Pendiente",status:"pending"}]});
  if(p.endsWith("/bank-transactions"))return response({data:[{id:rid,currency:"EUR",bank_account_id:id,amount:"-42.37",date:"2026-01-10",description:"Factura QA"}],has_more:false});
  assert.fail("Unexpected "+p);
 };
 new Function("Deno","fetch",worker)(Deno,fakeFetch);
 const res=await handler(new Request("https://test.invalid",{method:"POST",headers:{"x-amj-sync":"a".repeat(64)}}));
 assert.equal(res.status,200);assert.equal(posts,1);assert.equal(finished.p_movimientos.length,1);assert.equal(finished.p_cuentas[0].pendientes_no_contabilizados.length,1);
 assert.equal(finished.p_cuentas[0].actualizacion_banco,mode==="stale"?"no_verificada":"confirmada");assert.equal(polls,mode==="queued"?1:0);
}
(async()=>{for(const t of ["fresh","stale","queued"]){await run(t);console.log(t,"OK")}})().catch(e=>{console.error(e);process.exit(1)});

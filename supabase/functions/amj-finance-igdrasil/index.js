const root="https://biwjrbcfupmbpoxnrolt.supabase.co",api="https://accounting.igdrasil.se/api/v1";
const env=k=>Deno.env.get(k)||"";
const uuid=s=>typeof s==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
const headers={"Access-Control-Allow-Origin":"https://19732607.github.io","Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store"};
const send=(data,status=200)=>Response.json(data,{headers,status});
function urlBancoValida(value){
 return typeof value==='string'&&/^https:\/\/(accounting|connect)\.igdrasil\.se\/(bank-connect|bank-connections|connect-bank|connect|bank)\/[A-Za-z0-9._~-]+(?:[?#][^\s\\]*)?$/.test(value);
}
Deno.serve(async req=>{
 if(req.headers.get("origin")!==headers["Access-Control-Allow-Origin"]||env("SUPABASE_URL")!==root)return send({},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 const auth=req.headers.get("authorization");
 if(req.method!=="POST"||!auth?.startsWith("Bearer "))return send({},403);
 let phase="admin";
 const call=async(url,init)=>{
   const r=await fetch(url,{...init,redirect:"error",signal:AbortSignal.timeout(12000)});
   if(!r.ok)throw Error(String(r.status));
   return r.status===204?null:await r.json();
 };
 try{
   const cfg=await call(root+"/rest/v1/rpc/amj_finance_igdrasil_config",{method:"POST",headers:{apikey:env("SUPABASE_ANON_KEY"),Authorization:auth,"Content-Type":"application/json"},body:"{}"});
   if(!cfg?.razon||!cfg.nif)return send({},403);
   const {action}=await req.json();
   if(action==="estado")return send({enlace:!!cfg.connection});
   if(!["enlazar","leer"].includes(action))return send({},400);
   const alta=action==="enlazar";
   if(!alta&&(!uuid(cfg.company)||!uuid(cfg.connection)))return send({estado:"sin_enlace"});
   const id=env("IGDRASIL_LIVE_CLIENT_ID"),secret=env("IGDRASIL_LIVE_CLIENT_SECRET");
   if(!id||!secret)return send({error:"config"},503);
   phase="oauth";
   const scope=alta?"bank:connect companies:read":"bank:read";
   const token=await call(api+"/oauth/token",{method:"POST",headers:{Authorization:"Basic "+btoa(id+":"+secret)},body:new URLSearchParams({grant_type:"client_credentials",scope})});
   if(!token.access_token||token.scope?.split(" ").sort().join(" ")!==scope.split(" ").sort().join(" "))return send({error:"permisos"},403);
   const h={Authorization:"Bearer "+token.access_token};
   const companies=api+"/external/companies";
   if(alta){
     const post=(path,obj,key)=>call(companies+path,{method:"POST",headers:{...h,"Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify(obj)});
     phase="empresa";
     const company=cfg.company|| (await post("",{external_ref:"amj-finance-es",name:cfg.razon,registration:{country:"ES",number:cfg.nif}},"6630a10a-6b91-40f3-8217-7ac16b545b0f")).id;
     if(!uuid(company))throw Error();
     phase="consentimiento";
     const back="https://19732607.github.io/amj-panel/?seccion=banco";
     const c=await post("/"+company+"/bank-connections",{return_url:back,bank:{name:"Banco Santander",country:"ES"},psu_type:"business",accounts:"ask"},crypto.randomUUID());
     if(!uuid(c.id))return send({error:'identificador del enlace'},502);
     if(c.return_url!=null&&c.return_url!==back)return send({error:'dirección de retorno'},502);
     if(!urlBancoValida(c.url))return send({error:'destino del enlace'},502);
     phase="registro";
     const key=env("SUPABASE_SERVICE_ROLE_KEY");
     await call(root+"/rest/v1/rpc/amj_finance_igdrasil_enlace",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({empresa:company,conexion:c.id})});
     return send({url:c.url});
   }
   phase="lectura";
   const get=path=>call(companies+"/"+cfg.company+path,{headers:h});
   const c=await get("/bank-connections/"+cfg.connection);
   if(c.id!==cfg.connection)throw Error();
   if(c.status!=="connected")return send({estado:"sin_confirmar"});
   const accts=await get("/bank-accounts");
   if(accts.data.length!==1||accts.has_more)return send({estado:"revisar_cuentas"});
   const a=accts.data[0];
   if(!uuid(a.id)||a.currency!=="EUR"||a.bank_name!=="Banco Santander"||a.kind!=="bank")return send({estado:"revisar_cuentas"});
   const page=await get("/bank-transactions?bank_account_id="+a.id+"&limit=100");
   const seen=new Set(),movimientos=[];
   for(const t of page.data){
     if(!t.id||seen.has(t.id)||t.bank_account_id!==a.id||t.currency!=="EUR"||!/^[-]?\d+(\.\d+)?$/.test(t.amount))throw Error();
     seen.add(t.id);movimientos.push({fecha:t.date,concepto:t.description,importe:t.amount});
   }
   return send({estado:"conectado",saldo:a.balance?.amount,fecha:a.balance?.date,movimientos,mas:!!page.has_more});
 }catch(e){return send({error:phase,codigo:/^\d{3}$/.test(e.message)?e.message:null},phase==="admin"?403:502)}
});

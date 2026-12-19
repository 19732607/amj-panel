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
   if(action==="leer"){
     if(!uuid(cfg.company)||!uuid(cfg.connection))return send({estado:"sin_enlace"});
     phase="refresco";
     // Legacy manual reads now dispatch the same server-side refresh; never overwrite fresh evidence with a cached snapshot.
     const r=await call(root+"/rest/v1/rpc/amj_admin_santander_refrescar",{method:"POST",headers:{apikey:env("SUPABASE_ANON_KEY"),Authorization:auth,"Content-Type":"application/json"},body:"{}"});
     return send(r);
   }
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
   if(accts.has_more)return send({estado:"revisar_cuentas"});
   const validas=accts.data.filter(a=>uuid(a.id)&&a.currency==="EUR"&&a.bank_name==="Banco Santander"&&a.kind==="bank");
   const cuentas=validas.map(a=>{
     const numero=[a.iban,a.account_number,a.masked_iban,a.iban_last4,a.last4,a.account_number_last4,a.identifiers?.iban,a.name].find(v=>typeof v==="string"&&/\d{4}$/.test(v.trim()));
     return {id:a.id,fin:numero?.trim().slice(-4)||null,fecha:a.balance?.date,saldo:a.balance?.amount,disponible:a.available_balance?.amount??a.balance?.available??null,fechaDisponible:a.available_balance?.date,estado:a.feed?.status};
   });
   const objetivo=cuentas.filter(x=>x.fin&&x.fin===cfg.terminacion);
   const guardar=async movimientos=>{
     phase="lectura";
     const key=env("SUPABASE_SERVICE_ROLE_KEY");
     await call(root+"/rest/v1/rpc/amj_finance_santander_lectura",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({conexion_id:cfg.connection,cuentas_json:[objetivo[0]],movimientos_json:movimientos})});
   };
   if(objetivo.length!==1){return send({estado:"revisar_cuentas"})}
   const principal=objetivo[0],movimientos=[];
   for(const a of [principal]){
   const seen=new Set();
   let cursor="",mas=false;
   for(let n=0;n<10;n++){
     const page=await get("/bank-transactions?bank_account_id="+a.id+"&from_date=2026-12-07&limit=100"+(cursor?"&starting_after="+encodeURIComponent(cursor):""));
     for(const t of page.data){
       if(!t.id||seen.has(t.id)||t.bank_account_id!==a.id||t.currency!=="EUR"||!/^[-]?\d+(\.\d+)?$/.test(t.amount)||!/^\d{4}-\d{2}-\d{2}$/.test(t.date))throw Error();
       seen.add(t.id);
       if(t.date>="2026-12-07")movimientos.push({id:t.id,cuenta:a.id,fecha:t.date,concepto:String(t.description??'').replace(/\d{7,}/g,'…'),importe:t.amount,estado:t.status});
     }
     mas=!!page.has_more;
     if(!mas)break;
     if(!page.next_cursor||page.next_cursor===cursor||!page.data.length)throw Error();
     cursor=page.next_cursor;
   }
   if(mas)throw Error();
   }
   await guardar(movimientos);
   const a=principal;
   return send({estado:"conectado",cuentas:[a],fin:a.fin,saldo:a.saldo,fecha:a.fecha,disponible:a.disponible,movimientos:movimientos.filter(m=>m.cuenta===a.id).sort((a,b)=>b.fecha.localeCompare(a.fecha)),mas:false});
 }catch(e){return send({error:phase,codigo:/^\d{3}$/.test(e.message)?e.message:null},phase==="admin"?403:502)}
});

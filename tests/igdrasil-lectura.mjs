import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const src=readFileSync(new URL("../supabase/functions/amj-finance-igdrasil/index.js",import.meta.url),"utf8");
const uid="11111111-2222-4333-8444-555555555555",root="https://biwjrbcfupmbpoxnrolt.supabase.co",origin="https://19732607.github.io";
for(const caso of ["sinUsuario","sinRol","estado","sinConexion","leer","leer_error","alta","scope","url_mala"]){
 let handler;const calls=[];
 const fn=new Function("Deno","Response","fetch","AbortSignal","URLSearchParams","crypto","btoa",src);
 fn({env:{get:k=>k==="SUPABASE_URL"?root:"test"},serve:f=>handler=f},{json:(d,h)=>({d,...h})},async(url,opt)=>{
  calls.push(url);const ok=d=>({ok:true,status:200,json:async()=>d});
  if(url.endsWith("_config"))return caso==="sinRol"?{ok:false,status:403}:ok({terminacion:"1234",razon:"test",nif:"test",...(["alta","scope","url_mala","sinConexion"].includes(caso)?{}:{company:uid,connection:uid})});
  if(url.endsWith("amj_admin_santander_refrescar"))return caso==="leer_error"?{ok:false,status:502}:ok({estado:"solicitado",solicitud:1});
  if(url.endsWith("/oauth/token"))return ok({access_token:"test",scope:caso==="scope"?"bank:read billing:write":opt.body.get("scope")});
  if(url.endsWith("/companies"))return ok({id:uid});
  if(url.endsWith("/bank-connections"))return ok({id:uid,url:caso==="url_mala"?"https://example.invalid":"https://accounting.igdrasil.se/bank-connect/test",return_url:origin+"/amj-panel/?seccion=banco"});
  if(url.endsWith("_enlace"))return {ok:true,status:204};
  assert.fail("Unexpected cached or provider call: "+url);
 },{timeout:()=>0},URLSearchParams,{randomUUID:()=>uid},()=>"*");
 const action=["alta","scope","url_mala"].includes(caso)?"enlazar":caso==="estado"?"estado":"leer";
 const r=await handler({headers:{get:k=>k==="origin"?origin:caso==="sinUsuario"?"":"Bearer test"},method:"POST",json:async()=>({action})});
 assert.equal(r.status,({sinUsuario:403,sinRol:403,scope:403,url_mala:502,leer_error:502}[caso]||200),caso);
 if(caso==="leer"){assert.equal(r.d.estado,"solicitado");assert.equal(calls.length,2)}
 if(caso==="sinConexion"){assert.equal(r.d.estado,"sin_enlace");assert.equal(calls.length,1)}
 if(caso==="estado")assert.equal(r.d.enlace,true);
 if(caso==="alta")assert.ok(r.d.url);
 console.log(caso,"OK");
}
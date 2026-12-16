import * as pdfLib from "npm:pdf-lib@1.17.1";
import {LOGO_JPG_B64} from "../amj-informes/logo.ts";
import {propuestaPDF} from "./propuesta.mjs";
const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
const fallo = (status:number) => new Response(null,{status,headers});
Deno.serve(async req => {
  if(req.method==='OPTIONS')return new Response(null,{headers});
  if(req.method!=='POST')return fallo(405);
  const authorization=req.headers.get('authorization');
  if(!authorization)return fallo(401);
  try{
    const b=await req.json();
    if(!['vista','pdf'].includes(b.p_accion))return fallo(400);
    const r=await fetch(Deno.env.get('SUPABASE_URL')+'/rest/v1/rpc/amj_admin_presupuestos',{
      method:'POST', headers:{'Content-Type':'application/json','Authorization':authorization,'apikey':Deno.env.get('SUPABASE_ANON_KEY')!},
      body:JSON.stringify(b)});
    if(!r.ok)return fallo(r.status);
    const d=await r.json();
    const bytes=await propuestaPDF(d,pdfLib,LOGO_JPG_B64);
    return new Response(bytes,{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="AMJ-presupuesto.pdf"'}});
  }catch{return fallo(500);}
});
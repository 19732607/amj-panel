// AMJ FINANCE: lectura autónoma de datos Igdrasil; no inicia pagos ni consentimientos.
const root="https://biwjrbcfupmbpoxnrolt.supabase.co",api="https://accounting.igdrasil.se/api/v1";
const env=k=>Deno.env.get(k)||"";
const uuid=s=>typeof s==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
const refreshId=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{1,160}$/.test(s);
const send=(d,s=200)=>Response.json(d,{status:s,headers:{"Cache-Control":"no-store"}});
const safeCode=(v,max=45)=>typeof v==="string"&&/^[a-zA-Z0-9_:-]+$/.test(v)?v.slice(0,max):null;
const retryableFeed=s=>["active","failing","failed","error","syncing","sync_failing","sync_failed"].includes(s);
const diagnostic=(...parts)=>parts.map(v=>safeCode(v,45)).filter(Boolean).join(":").slice(0,110);
Deno.serve(async req=>{
 if(req.method!=="POST"||env("SUPABASE_URL")!==root)return send({},403);
 const token=req.headers.get("x-amj-sync")||"";
 if(!/^[a-f0-9]{64}$/.test(token))return send({},403);
 const svc=env("SUPABASE_SERVICE_ROLE_KEY");if(!svc)return send({},503);
 const rh={apikey:svc,Authorization:"Bearer "+svc,"Content-Type":"application/json"};
 const call=async(url,init)=>{const r=await fetch(url,{...init,redirect:"error",signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error(String(r.status));return r.status===204?null:await r.json()};
 const rpc=(name,data)=>call(root+"/rest/v1/rpc/"+name,{method:"POST",headers:rh,body:JSON.stringify(data)});
 let run=null,phase="claim";
 const finish=(error,cuentas=null,movimientos=null)=>rpc("amj_santander_sync_finish",{p_run:run,p_error:error,p_cuentas:cuentas,p_movimientos:movimientos});
 try{
   const cfg=await rpc("amj_santander_sync_claim",{p_token:token});
   if(!cfg)return send({},403);if(cfg.ocupado)return send({estado:"ocupado"});
   run=cfg.run;if(!uuid(run))return send({},503);
   phase="conexion";if(!uuid(cfg.company)||!uuid(cfg.connection))throw Error("sin_enlace");
   const id=env("IGDRASIL_LIVE_CLIENT_ID"),secret=env("IGDRASIL_LIVE_CLIENT_SECRET");
   if(!id||!secret)throw Error("config");
   phase="oauth";
   const access=await call(api+"/oauth/token",{method:"POST",headers:{Authorization:"Basic "+btoa(id+":"+secret)},body:new URLSearchParams({grant_type:"client_credentials",scope:"bank:read"})});
   if(!access?.access_token||access.scope?.trim()!=="bank:read")throw Error("permisos");
   const h={Authorization:"Bearer "+access.access_token};const companies=api+"/external/companies";
   phase="lectura";
   if(!/^\d{4}-\d{2}-\d{2}$/.test(cfg.desde||""))throw Error("desde_invalido");
   const get=path=>call(companies+"/"+cfg.company+path,{headers:h});
   const c=await get("/bank-connections/"+cfg.connection);
   if(c.id!==cfg.connection)throw Error();
   if(c.status!=="connected")throw Error("consentimiento_no_confirmado");
   const iso=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))?v:null;
   const refreshStart=new Date().toISOString();
   let refresh={status:"not_requested"},refreshError=null,requestId=null;
   const refreshPath="/bank-connections/"+cfg.connection;
   const refreshRequest=async id=>{
     const response=await fetch(companies+"/"+cfg.company+refreshPath+"/refresh",{
       method:"POST",headers:{...h,"Content-Type":"application/json"},body:JSON.stringify({scope:"all",bank_account_ids:[id],wait_seconds:8}),redirect:"error",signal:AbortSignal.timeout(12000)
     });
     requestId=safeCode(response.headers.get("x-request-id"),45);
     if(!response.ok){
       // Only record HTTP status and a safe request ID, never raw bodies, credentials or banking values.
       throw Error(diagnostic("http_"+response.status,requestId?"req_"+requestId:null));
     }
     return response.json();
   };
   const acctRows=async()=>{const r=await get("/bank-accounts");if(r.has_more||!Array.isArray(r.data))throw Error("cuentas_incompletas");return r.data};
   const mapAccounts=rows=>rows.filter(a=>uuid(a.id)&&a.currency==="EUR"&&a.bank_name==="Banco Santander"&&a.kind==="bank").map(a=>{
     const numero=[a.iban,a.account_number,a.masked_iban,a.iban_last4,a.last4,a.account_number_last4,a.identifiers?.iban,a.name].find(v=>typeof v==="string"&&/\d{4}$/.test(v.trim()));
     return {id:a.id,fin:numero?.trim().slice(-4)||null,fecha:a.balance?.date,saldo:a.balance?.amount,disponible:a.available_balance?.amount??a.balance?.available??null,fechaDisponible:a.available_balance?.amount!=null?a.available_balance.date:a.balance?.available!=null?a.balance?.date:null,estado:a.feed?.status,banco_movimientos_en:iso(a.feed?.last_synced_at),banco_saldo_en:iso(a.balance?.as_of),banco_disponible_en:a.available_balance?.amount!=null?iso(a.available_balance?.as_of):a.balance?.available!=null?iso(a.balance?.as_of):null,banco_pendientes_en:iso(a.feed?.pending_refreshed_at),limite_movimientos_hasta:iso(a.feed?.transactions_limited_until),limite_saldo_hasta:iso(a.feed?.balances_limited_until)};
   });
   const pick=rows=>{const a=mapAccounts(rows).filter(x=>x.fin&&x.fin===cfg.terminacion);if(a.length!==1)throw Error("cuenta_operativa_ambigua");return a[0]};
   const before=pick(await acctRows());
   phase="refresco_banco";
   // Only the operational account; no customer IP or browser is invented. Provider coalesces recent reads and enforces bank limits.
   const utcSeconds=v=>new Date(Date.parse(v)).toISOString().replace(/\.\d{3}Z$/,"Z");
   if(Date.parse(before.limite_movimientos_hasta||"")>Date.now()&&Date.parse(before.limite_saldo_hasta||"")>Date.now()){
     // Store the bank-authoritative retry horizon, not a local guess. No refresh request is made while both limits apply.
     throw Error(diagnostic("limite_bancario_vigente","mov_"+utcSeconds(before.limite_movimientos_hasta),"saldo_"+utcSeconds(before.limite_saldo_hasta),"feed_"+(safeCode(before.estado)||"desconocido")));
   }
   try{
     // A failed account on a connected consent can be retried. Never bypass inactive/paused or revoked/expired consent.
     if(!retryableFeed(before.estado))throw Error(diagnostic("feed_no_reintentable",before.estado||"sin_estado"));
     refresh=await refreshRequest(before.id);
     for(let i=0;i<6&&["queued","running"].includes(refresh?.status);i++){
       if(!refreshId(refresh.id))throw Error("refresco_sin_id");
       await new Promise(resolve=>setTimeout(resolve,1500));
       refresh=await get(refreshPath+"/refreshes/"+encodeURIComponent(refresh.id));
     }
     if(!["succeeded","partial","failed","queued","running"].includes(refresh?.status))throw Error("refresco_respuesta_no_valida");
   }catch(e){refreshError=safeCode(e?.message,100)||"consulta_fallida"}
   phase="lectura";
   const principal=pick(await acctRows()),movimientos=[];
   if(principal.id!==before.id)throw Error("cuenta_operativa_cambiada");
   const rs=Array.isArray(refresh?.accounts)?refresh.accounts.find(x=>x.bank_account_id===principal.id||x.id===principal.id):null;
   const recent=v=>v!=null&&Date.parse(v)>=Date.parse(refreshStart)-5*60000&&Date.parse(v)<=Date.now()+60000;
   const accountResult=safeCode(rs?.status)||"sin_estado_cuenta";
   const providerReason=safeCode(rs?.error_code)||safeCode(rs?.failure_code)||safeCode(rs?.reason_code)||safeCode(rs?.error?.code)||safeCode(refresh?.error_code)||safeCode(refresh?.error?.code);
   const detail=diagnostic("feed_"+(safeCode(principal.estado)||"desconocido"),"refresco_"+(safeCode(refresh?.status)||"desconocido"),accountResult,providerReason,refreshError,requestId?"req_"+requestId:null);
   const terminated=["succeeded","partial"].includes(refresh?.status)&&["fetched","fresh_already"].includes(accountResult)&&!refreshError&&principal.estado==="active";
   const actualMov=terminated&&recent(principal.banco_movimientos_en);
   const actualSaldo=terminated&&recent(principal.banco_saldo_en);
   Object.assign(principal,{refresco_solicitado_en:refreshStart,refresco_id:refreshId(refresh?.id)?refresh.id:null,refresco_estado:refresh?.status||"desconocido",refresco_cuenta_estado:typeof rs?.status==="string"?rs.status:null,refresco_error:refreshError,actualizacion_movimientos:actualMov?"confirmada":"no_verificada",actualizacion_saldo:actualSaldo?"confirmada":"no_verificada",refresco_request_id:requestId});
   principal.actualizacion_banco=actualMov&&actualSaldo?"confirmada":actualMov||actualSaldo?"parcial":"no_verificada";
   // Do not advance the last successful snapshot merely because we read the provider cache or a failed feed.
   // Preserve the last verified historical data and record the precise safe provider diagnosis.
   if(!actualMov||!actualSaldo){phase="refresco_banco";throw Error(detail);}
   if(principal.disponible!=null&&(!principal.banco_disponible_en||!recent(principal.banco_disponible_en))){
     principal.disponible=null;principal.fechaDisponible=null;principal.banco_disponible_en=null;
   }
   // Pending/held/scheduled are separate diagnostics, never posted as bank debits.
   try{
     const p=await get("/bank-transactions/pending?bank_account_id="+principal.id);
     if(!Array.isArray(p?.data)||p.has_more)throw Error("pendientes_incompletos");
     principal.pendientes_no_contabilizados=p.data.filter(t=>t.bank_account_id===principal.id&&t.currency==="EUR"&&/^[-]?\d+(\.\d+)?$/.test(t.amount)&&/^\d{4}-\d{2}-\d{2}$/.test(t.date)).map(t=>({fecha:t.date,concepto:String(t.description??"").replace(/\d{7,}/g,"…"),importe:t.amount,estado:t.status}));
   }catch(e){principal.pendientes_no_contabilizados=null;principal.pendientes_error="consulta_no_disponible";}
   if(principal.estado!=="active")throw Error(detail);
   if(principal.saldo==null||!/^\d{4}-\d{2}-\d{2}$/.test(principal.fecha||""))throw Error("saldo_sin_fecha_o_importe");
   for(const a of [principal]){
   const seen=new Set();
   let cursor="",mas=false;
   for(let n=0;n<10;n++){
     const page=await get("/bank-transactions?bank_account_id="+a.id+"&from_date="+encodeURIComponent(cfg.desde)+"&limit=100"+(cursor?"&starting_after="+encodeURIComponent(cursor):""));
     for(const t of page.data){
       if(!t.id||seen.has(t.id)||t.bank_account_id!==a.id||t.currency!=="EUR"||!/^[-]?\d+(\.\d+)?$/.test(t.amount)||!/^\d{4}-\d{2}-\d{2}$/.test(t.date))throw Error();
       seen.add(t.id);
       if(t.date>=cfg.desde)movimientos.push({id:t.id,cuenta:a.id,fecha:t.date,concepto:String(t.description??'').replace(/\d{7,}/g,'…'),importe:t.amount,estado:t.status});
     }
     mas=!!page.has_more;
     if(!mas)break;
     if(!page.next_cursor||page.next_cursor===cursor||!page.data.length)throw Error();
     cursor=page.next_cursor;
   }
   if(mas)throw Error();
   }

   phase="registro";
   const ok=await finish(null,[principal],movimientos);
   return send({estado:ok?"ok":"error_registro"},ok?200:502);
 }catch(e){
   const code=safeCode(e?.message,100)||"consulta_fallida";
   if(run)try{await finish(phase+":"+code)}catch{ /* el control registra timeout si no puede guardarse el resultado */ }
   return send({estado:"error",fase:phase,codigo:code},502);
 }
});
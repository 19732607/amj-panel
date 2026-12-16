// Solo Stripe TEST. El servidor obtiene importe y reserva del expediente autenticado.
const url=Deno.env.get('SUPABASE_URL')!, service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';
 if(!['https://19732607.github.io','https://panel.amjmaintenance.es'].includes(origin))return new Response(null,{status:403});
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Vary':'Origin'};
 const reply=(status:number,data:unknown)=>Response.json(data,{headers,status});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply(405,{});
 let stage='sesion';
 try{
 const auth=req.headers.get('authorization')||'';
 const user=await fetch(url+'/auth/v1/user',{headers:{authorization:auth,apikey:service}});
 if(!user.ok)return reply(403,{});
 const autor=(await user.json()).id;
 const {orden,total}=await req.json();
 if(!autor||typeof orden!=='string'||!Number.isSafeInteger(total)||total<7260||total>14520)return reply(400,{});
 const rpc=async(accion:string,extra={})=>{
 const res=await fetch(url+'/rest/v1/rpc/amj_sp_cierre_test',{method:'POST',headers:{apikey:service,authorization:'Bearer '+service,'Content-Type':'application/json'},body:JSON.stringify({p:{autor,orden,total,accion,...extra}})});
 if(!res.ok)throw Error();return await res.json()};
 stage='expediente';
 const x=await rpc('consultar');
 if(x.ok===true)return reply(200,{ok:true});
 if(!/^(sk|rk)_test_/.test(x.key)||!/^pi_[a-zA-Z0-9]+$/.test(x.pi)||x.total!==total)throw Error();
 const stripe=async(capture=false)=>{
 const h:Record<string,string>={Authorization:'Bearer '+x.key,'Stripe-Version':'2026-08-26.dahlia'};
 if(capture){h['Idempotency-Key']='sp-test-cierre-'+x.reserva;h['Content-Type']='application/x-www-form-urlencoded'}
 const res=await fetch('https://api.stripe.com/v1/payment_intents/'+x.pi+(capture?'/capture':'?expand[]=latest_charge.balance_transaction'),{headers:h,method:capture?'POST':'GET',body:capture?'amount_to_capture='+total:undefined,redirect:'error'});
 if(!res.ok)throw Error();
 const pi=await res.json();
 if(pi.livemode!==false||pi.id!==x.pi||pi.currency!=='eur'||pi.metadata?.sp_test!==x.reserva||pi.capture_method!=='manual'||pi.amount!==14520)throw Error();
 return pi};
 stage='garantia';
 let pi=await stripe();
 if(pi.status==='requires_capture'){
 if(pi.amount_capturable!==14520||!(pi.latest_charge?.payment_method_details?.card?.capture_before>Date.now()/1000))throw Error();
 stage='captura_test';await stripe(true);stage='movimiento';pi=await stripe();
 }
 stage='conciliacion';
 const ch=pi.latest_charge,b=ch?.balance_transaction;
 if(pi.status!=='succeeded'||pi.amount_received!==total||ch?.livemode!==false||ch?.payment_intent!==pi.id||!ch.captured||ch.amount_captured!==total||ch.amount_refunded!==0||b?.source!==ch.id||b.currency!=='eur'||b.amount!==total||b.net+b.fee!==total)throw Error();
 const r=await rpc('conciliar',{pi:pi.id,cargo:ch.id,movimiento:b.id,comision:b.fee,neto:b.net});
 return reply(200,{ok:r.ok===true});
 }catch{return reply(409,{error:stage})}
});
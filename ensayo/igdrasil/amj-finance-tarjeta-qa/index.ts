// Solo lectura, destino y modo de prueba fijos. No se registran secretos ni respuestas.
const url = 'https://gktignfhalpwhewhkzya.supabase.co'
async function rpc(name:string,args:unknown){
 const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
 const res=await fetch(url+'/rest/v1/rpc/amj_tarjeta_qa_'+name,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(args),redirect:'error'})
 if(!res.ok)throw Error('rpc')
 return name==='ticket'?await res.json():null
}
Deno.serve(async req=>{
 const t=req.headers.get('x-amj-qa')
 if(req.method!=='POST'||!t||!/^[a-f0-9-]{36}$/.test(t)||Deno.env.get('SUPABASE_URL')!==url)return new Response(null,{status:403})
 let n:number|undefined
 try{
  const a=await rpc('ticket',{t}); n=a.id
  if(!/^(sk|rk)_test_/.test(a.test))throw Error('mode')
  async function list(path:string,q:URLSearchParams){
   const lines:any[]=[]
   for(let page=0;page<20;page++){
    const r=await fetch('https://api.stripe.com/v1/'+path+'?'+q,{headers:{Authorization:'Bearer '+a.test},redirect:'error',signal:AbortSignal.timeout(9000)})
    if(!r.ok)throw Error(path+'_'+r.status)
    const data=await r.json()
    if(!Array.isArray(data.data)||data.data.some((x:any)=>x.livemode===true))throw Error('mode')
    lines.push(...data.data)
    if(!data.has_more)return lines
    q.set('starting_after',lines.at(-1).id)
   }
   throw Error('pagination')
  }
  const lotes=[]
  const ps=await list('payouts',new URLSearchParams({limit:'100','created[gte]':String(Math.floor(Date.now()/1000)-90*86400)}))
  for(const p of ps){
   if(p.livemode!==false||p.currency!=='eur'||p.amount<=0)continue
   const lines=p.automatic&&p.status==='paid'?await list('balance_transactions',new URLSearchParams({limit:'100',payout:p.id,'expand[]':'data.source'})):[]
   if(lines.some(x=>x.currency!=='eur'||x.source?.livemode===true))throw Error('mode')
   lotes.push({id:p.id,prueba:true,moneda:p.currency,fecha:new Date(p.arrival_date*1000).toISOString().slice(0,10),ct:p.amount,ref:p.statement_descriptor||p.id,estado:p.automatic?p.status:'manual',lineas:lines.map(x=>({id:x.id,pi:x.source?.payment_intent||null,clase:x.type,bruto:x.amount,comision:x.fee,neto:x.net}))})
  }
  await rpc('guardar',{n,lotes,resultado:'correcta'})
  return Response.json({ok:true,total:lotes.length})
 }catch(e){
  const code=e instanceof Error&&/^(payouts_\d+|balance_transactions_\d+|pagination|rpc|mode)$/.test(e.message)?e.message:'red'
  if(n)await rpc('guardar',{n,lotes:[],resultado:code}).catch(()=>{})
  return new Response(null,{status:n?502:403})
 }
})
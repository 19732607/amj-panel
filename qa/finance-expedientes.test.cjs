const fs=require('fs'),vm=require('vm'),assert=require('assert');
class E {constructor(tag,s=''){this.tag=tag;this.textContent=s;this.children=[];this.handlers={}} append(...c){this.children.push(...c)} replaceChildren(...c){this.children=c} addEventListener(k,v){this.handlers[k]=v} }
const el=(tag,c,t)=>new E(tag,t||''), src=t=>el('div',null,t), eur=n=>Number(n).toFixed(2)+' €';
const card=(title,head,rows)=>{const a=el('div',null,title);rows.forEach(row=>row.forEach(v=>a.append(v instanceof E?v:el('span',null,String(v??'')))));return a};
const flatten=n=>[n.textContent,...n.children.flatMap(x=>x instanceof E?flatten(x):[String(x)])].join(' ');
const o={referencia:628,canal:'spotahome',revision:5,estado_operativo:'scheduled',fotos_verificadas:0,materiales_registrados:0};
const f={referencia:628,canal:'spotahome',expediente_sp:'SP-QA',garantia_inicial_ct:14520,garantias_abiertas:1,bruto_ct:0,devuelto_ct:0,cobrado_neto_ct:0,estado_finance:'sin_captura',movimientos:[]};
let calls=[];
const ctx={el,src,eur,card,rpc:async (name,p)=>{calls.push([name,p]);return name==='amj_admin_expediente_integral'?{ordenes:[o],solicitudes_sp:[],eventos:[{revision:5,accion:'accept',actor:'tecnico-qa'}],finance:[f]}:[f]}};
vm.createContext(ctx);const panel=fs.readFileSync(__dirname+'/../panel.js','utf8');const inicio=panel.indexOf('/* Plan Director · expediente integral y FINANCE real, solo lectura. */');assert(inicio>=0);const fin=panel.lastIndexOf('})();');assert(fin>inicio,'El componente debe estar dentro del cierre del panel');vm.runInContext(panel.slice(inicio,fin),ctx);
(async()=>{let d=ctx.finExpedienteReal(628);await d.children[1].onclick();let s=flatten(d);assert(s.includes('145.20 €'));assert(s.includes('Sin captura'));assert(s.includes('tecnico-qa'));assert(s.includes('no es ingreso'));assert(calls[0][1].p_ref===628);
d=ctx.finExpedienteReal(null);await d.children[1].onclick();s=flatten(d);assert(s.includes('AMJ-628'));assert(calls[1][0]==='amj_admin_finance_expedientes');assert(calls[1][1].p_ref===null);console.log('OK: ficha, garantía, actor, FINANCE y RPC correcto')})().catch(e=>{console.error(e);process.exit(1)});

function testDireccion(js){
 const {finEscenario,finTerritorio,finLaborSum,finLaborBase}=new Function(js.slice(js.indexOf('function finLaborBaseCents('),js.indexOf('function spPayLabel('))+js.slice(js.indexOf('function finTerritorio('),js.indexOf('function finBloque(C)'))+';return {finEscenario,finTerritorio,finLaborSum,finLaborBase}')();
 const check=(v)=>{if(!v)throw Error('control FINANCE')};
 const spot=[{labor_base_ct:3750,labor_total:45.38},{labor_base_ct:3750,labor_total:45.37},{labor_base_ct:3750,labor_total:45.38}];
 check(finLaborSum(spot)===112.5);check(finLaborBase(spot[1])===37.5);check(finLaborBase({labor_base_ct:0,labor_total:10})===0);check(finLaborBase(null)===null);
 const filas=[{ref:1,orden:{loc:'Valencia',piso:'P1'},pagos:[{labor_total:121,materials_total:12.1}],problemas:[]}];
 const base=[{clase:'fijo',concepto:'Contrato · Valencia',base:200},{clase:'extra',concepto:'Obra · Madrid',base:150},{clase:'extra',base:90,x:{orden_ref:1}},{clase:'mat',refs:['AMJ-1'],base:20},{clase:'extra',base:75}];
 const a=finTerritorio({filas},base,()=>null,()=>20),p=a.pisos[0];
 check(a.zonas.length===3);check(p.cuota===0&&p.mat===20&&p.extras===90);check(Math.abs(p.coste-110)<0.001);check(a.zonas.find(z=>z.nombre==='Valencia').cuota===200);
 check(a.zonas.find(z=>z.nombre==='Sin asignar').extras===75);
 const b=finTerritorio({filas},base,()=>null,()=>25);check(b.zonas.find(z=>z.nombre==='Sin asignar').mat===20);
 const sc=finEscenario([{cod:'A',items:[{e:'fx',pend:25},{e:'fp',pend:100},{e:'co',pend:90},{e:'pf',pend:10},{e:'pr',pend:15}],costes:[{pending_gross:9}]}]);
 check(JSON.stringify(sc.sum)==='[12500,1000,1500,900]');check(!sc.faltan);check(finEscenario([{cod:'A',items:[],costes:[{}]}]).faltan);const multi=finTerritorio({filas:[]},[{clase:'extra',base:95,x:{cliente:'X',reparto_verificado:[{ciudad:'Madrid',inmueble:'A',base_ct:7500},{ciudad:'Valencia',inmueble:'B',base_ct:2000}]}}],()=>null,()=>0);check(multi.zonas.length===2);check(multi.zonas.reduce((n,z)=>n+z.extras,0)===95);check(multi.pisos.every(p=>!p.n));return 12
}
for(const path of ['panel.js','beta/panel.js'])testDireccion(require('node:fs').readFileSync(path,'utf8'));

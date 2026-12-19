const assert=require('node:assert/strict'),fs=require('node:fs');
for(const p of ['panel.js','beta/panel.js']){
 const s=fs.readFileSync(p,'utf8');new Function(s);
 const f=new Function(s.slice(s.indexOf('function finSaldoExtractoOficial'),s.indexOf('function finTarjetaExtractoOficial'))+'return finSaldoExtractoOficial')();
 const e={"verificado_aritmetico":true,"emitido_en":"2026-01-01T12:00:00Z","saldo_disponible":"95.00","saldo_real":"100.00","retenciones":"5.00","saldo_consolidado":"80.00","apertura":"20.00","abonos":"100.00","cargos":"40.00","numero":4};
 assert.equal(f({extracto_oficial:e}).disponibleCt,9500);
 for(const a of [{saldo_disponible:null},{saldo_disponible:'96'},{saldo_consolidado:'81'},{verificado_aritmetico:false},{emitido_en:'bad'}])assert.equal(f({extracto_oficial:{...e,...a}}),null);
 assert.equal(f({}),null);
 const l=new Function(s.slice(s.indexOf('function finSaldoDisponibleEstado('),s.indexOf('function finSaldoDisponibleKpi('))+'return finSaldoDisponibleEstado')();
 assert.equal(l({saldo:100,disponible:null,estado:'active'}).vigente,false);
 console.log(p+': evidence validation and no live balance substitution OK');
}
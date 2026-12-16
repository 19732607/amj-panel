const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({executablePath:await (await import('@sparticuz/chromium')).default.executablePath(),args:['--no-sandbox']});
try{
for(const width of [390,1440]){
const page=await browser.newPage({viewport:{width,height:850}});
page.setDefaultTimeout(2500);
const faults=[];page.on('pageerror',e=>faults.push(e.message));
let saved=0;
await page.route('**/*',route=>{
const r=route.request(),url=new URL(r.url());
if(r.isNavigationRequest())return route.fulfill({contentType:'text/html',path:'index.html'});
if(url.pathname.endsWith('/recepcion.js'))return route.fulfill({path:'recepcion.js'});
if(url.pathname.endsWith('/solicitudes.css'))return route.fulfill({path:'solicitudes.css'});
if(url.pathname.endsWith('/recepcion.css'))return route.fulfill({path:'recepcion.css'});
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'POST, OPTIONS'};
if(r.method()==='OPTIONS')return route.fulfill({headers,status:204});
if(url.pathname.endsWith('amj_sp_bandeja'))return route.fulfill({headers,json:{prueba:true,avisos:[{ref:'SP-0123456789abcdef',entrada:true,piloto:true,gmail:'abcdef0123456789',nombre:'Ensayo',direccion:'Calle de ensayo',trabajo:'Ventana, enchufe y puerta',datos:{ciudad:'Madrid',fecha:'2026-12-23',cp:'28004',franja:'am'}}]}});
if(url.pathname.endsWith('amj_sp_plan')){
 const {p}=r.postDataJSON();
 if(p.op==='guardar'){assert.equal(p.clase,'maintenance');assert.equal(p.tecnico,'abc');assert.equal(p.ficticio,false);saved++}
 return route.fulfill({headers,json:{estado:saved?'canal':'pendiente',revision:saved,piloto:true,opciones:[{id:'abc',nombre:'Técnico de ensayo'}]}});
}
return route.fulfill({body:''});
});
await page.addInitScript(()=>sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'dummy',expires_at:Date.now()+60000})));
await page.goto('https://19732607.github.io/amj-panel/solicitudes/');
await page.getByText('Gestionar solicitud').click();
await page.locator('select').first().selectOption('maintenance');
await page.locator('select').last().selectOption('abc');
await page.getByText('Guardar propuesta').click();
await page.getByText(/Propuesta guardada/).waitFor();
assert.equal(saved,1);assert.deepEqual(faults,[]);
assert.equal(await page.locator('#sp-recepcion').evaluate(e=>e.scrollWidth<=e.clientWidth),true);
console.log(width,'OK');
await page.close();
}
}finally{await browser.close()}
})()
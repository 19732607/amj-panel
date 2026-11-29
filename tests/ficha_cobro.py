import os
from pathlib import Path
from playwright.sync_api import sync_playwright
s=(Path(__file__).resolve().parents[1] / 'beta' / 'panel.js').read_text()
block=s[s.index('const DRM='):s.index('/* ---------- gráficos (SVG')]
load=s[s.index('async function load(){'):s.index('function showErr(')]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox'])
 page=b.new_page()
 page.set_content('<div id="dr" class="open"><div id="f"></div></div><div id="err"></div>')
 page.add_script_tag(content="""
const $=id=>document.getElementById(id), eur=v=>v.toFixed(2), el=(tag,cl,t)=>{const n=document.createElement(tag);if(cl)n.className=cl;if(t)n.textContent=t;return n};
let CTX={},RH=[],VIG,T,M,RV,TEST,WARN,CP=[],P=[],ING=[],O=[],prevRev={},lastOk=0,loading=false,sec='ordenes',payForm=false,ingForm=false;
const MAXPAGES=1,PAGE=50,normalize=a=>a,computeTags=()=>{},render=()=>{},fillFilters=()=>{},renderSec=()=>{},liveLabel=()=>{},showErr=m=>{throw Error(m)};
let reply={ordenes:[{ref:77,factura_cliente:[{numero:'F77',total:25.89,cobrado:10}]}]};
async function rpc(n){if(n==='amj_admin_hilo')return reply;return []}
async function rest(){return []}
"""+block+load)
 page.evaluate("drCarga({id:'fixture',ref:77,test:true},$('f'))")
 page.get_by_text('15.89',exact=True).wait_for(timeout=5000)
 for value,expect,absent in [
 ("[{numero:'F77',total:25.89,cobrado:20}]",'5.89','15.89'),
 ('null','Sin facturas vinculadas a esta orden.','No se pudo leer'),
 ("[{numero:null,total:25.89,cobrado:0}]",'Pendiente de facturación','Pendiente de cobro')]:
  page.evaluate("async()=>{reply.ordenes[0].factura_cliente="+value+";await load()}")
  assert expect in page.locator('#f').inner_text() and absent not in page.locator('#f').inner_text()
  print('OK',expect)
 page.evaluate("async()=>{reply={ordenes:[]};await load()}")
 assert 'No se pudo leer' in page.locator('#f').inner_text()
 print('OK orden ausente distinguida de factura nula')
 page.evaluate("drCarga({id:'fixture',ref:77,st:'pending_review',test:true},$('f'))")
 page.get_by_text('Esta orden está pendiente de revisión. El informe de facturación solo incluye órdenes completadas.',exact=True).wait_for(timeout=5000)
 page.evaluate("async()=>{reply=null;await load()}")
 assert 'No se pudo leer' in page.locator('#f').inner_text()
 print('OK orden pendiente y fallo de lectura diferenciados')
 b.close()

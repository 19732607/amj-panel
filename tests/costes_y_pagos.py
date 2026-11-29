import os
from pathlib import Path
from playwright.sync_api import sync_playwright
s=(Path(__file__).resolve().parents[1] / 'beta' / 'panel.js').read_text()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox'])
 page=b.new_page()
 page.add_script_tag(content="""
const el=(t)=>document.createElement(t), card=()=>{const c=el('div');c.append(el('h3'),el('table'));return c};
const finMes={},todayStr=()=>'2026-11-29',finPer=()=>['2026-11-01','2026-11-30'],dayOf=x=>x,finFila=()=>[],ingMini=el.bind(null,'button'),mesTxt=x=>x,src=el.bind(null,'span'),eur=x=>Math.round(x*100)/100,CTX={},HILO={},ING={},kpis=a=>{window.valores=Object.fromEntries(a.map(([x,k])=>[k,x]));return el('div')};
"""+s[s.index('function finBloque(C)'):s.index('/* COBROS (27/11)')])
 values=page.evaluate("""()=>{finBloque({fi:{},cod:'QA',hoyM:'2026-11',items:[{clase:'extra',fecha:'2026-11-05',base:100,tot:121,e:'pf'}],costes:[{finished_at:'2026-11-10',labor_total:12.1,materials_total:24.2,materials_paid:5}]});return window.valores}""")
 assert list(values.values())[:5]==[100,10,20,5,70],values
 print(values)
 b.close()

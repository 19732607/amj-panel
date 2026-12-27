"""Panel por cliente y situación (27/12/2026), solo en beta: Inicio, ficha de cliente y menú nuevo. Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/diseno-clientes.py [carpeta para capturas]"""
import datetime, mimetypes, pathlib, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; BASE = 'https://19732607.github.io/amj-panel/'
I = lambda n: f'00000000-0000-4000-8000-000000000{n:03d}'
HOY = datetime.datetime(2026, 12, 20, 12, tzinfo=datetime.timezone.utc)
def orden(ref, piso, st='completed', fin='2026-12-15T10:00:00Z', trabajo=None): return dict(id=I(ref), reference=ref, revision=1, status=st, service='General', description=(f'{piso} | ' if piso else '') + (trabajo or f'Trabajo {ref}'), address='Calle 1', started_at='2026-12-15T09:00:00Z' if fin else None, finished_at=fin, created_at='2026-12-14T08:00:00Z', confirmed_time='2026-12-15T09:00:00Z', technician_name='Técnico Uno', technician_id=I(900), customer_name='Persona Particular', report='Hecho')
def ficha(cod, pre, nom, cupo, cierre): return dict(codigo=cod, prefijo=pre, nombre=nom, ciudad='Barcelona' if 'BCN' in cod else 'Valencia', no_aplica=[], control=[], pisos=[], contrato={}, facturacion=dict(dia_cierre=cierre, sociedades=[]), servicio=dict(cupo=cupo), tarifas={}, informes=dict(correos=[], calendario=[]))
X = lambda n, c, t, imp, fac=None, notas=None, ref=None: dict(id=I(n), cliente=c, concepto=t, importe=imp, iva_pct=21, total_con_iva=round(imp * 1.21, 2), fecha='2026-12-10', numero_factura=fac, fecha_factura='2026-12-11' if fac else None, notas=notas, orden_ref=ref, anulado_en=None)
def prueba(b, ancho, cap):
    O = [orden(501, 'ENSO-A1_2'), orden(502, 'ENSO-B1_1', 'in_progress', None), orden(503, 'HELP-C1_1'), orden(504, 'HELPBCN-D1_1'), orden(505, 'ENSO-E1_1', 'cancelled', None), orden(506, 'ENSO-F1_1', fin='2026-11-20T10:00:00Z'), orden(507, '', 'scheduled', None, 'Trabajo particular')]
    F = [ficha('HELPBCN', 'HELPBCN', 'Help Barcelona', 100, None), ficha('ENSO', 'ENSO', 'Enso Spaces', None, 27), ficha('HELPHOUSING', 'HELP', 'HELPHOUSING', 100, 27)]
    PEN = [dict(id=I(501), ref=501, prefijo='ENSO', cliente='ENSO', piso='A1_2', visita='2026-12-15T10:00:00Z', dias=5, texto='Falta el sí a la caldera', abierto=True, espera='2026-12-16T10:00:00Z', candidatas=[]), dict(id=I(503), ref=503, prefijo='HELP', cliente='HELPHOUSING', piso='C1_1', visita='2026-12-15T10:00:00Z', dias=5, texto='Falta cambiar el grifo', abierto=True, espera=None, candidatas=[])]
    ING = dict(fijos=[dict(id=I(800), cliente='ENSO', concepto='Tarifa plana', importe_mensual=1000, iva_pct=21, desde='2026-11-01', hasta=None, anulado_en=None)], meses=[dict(fijo_id=I(800), mes='2026-11-01', importe=1000, numero_factura='F-1', fecha_factura='2026-11-28')], cobros=[dict(tipo='extra', extra_id=I(801), importe=121, anulado_en=None)], fichas=[dict(codigo=f['codigo'], nombre=f['nombre'], dia_cierre=f['facturacion']['dia_cierre']) for f in F],
               extras=[X(801, 'ENSO', 'Pintura cobrada', 100, 'F-2'), X(802, 'ENSO', 'Puerta por cobrar', 200, 'F-3'), X(803, 'ENSO', 'Extra sin factura', 300), X(804, 'ENSO', 'Persiana como material', 154.38, 'F-4', 'materiales:ENSO:2026-12 · indicado', 501)])
    V = [dict(clave='horas:AMJ-503', detalle='AMJ-503 · Uno: 5 h de trabajo.', desde='2026-12-20T09:00:00Z', clase='dinero', conexion=9, prioridad=1), dict(clave='migracion:1', detalle='Cosa técnica', desde='2026-12-20T09:00:00Z', clase='tecnico', conexion=10, prioridad=2)]
    IE = dict(envios=[dict(clave='k', cliente='HELPHOUSING', nombre='HELPHOUSING', tipo='semanal', desde='2026-12-07', hasta='2026-12-13', enviado='2026-12-14T09:00:00Z', para=['x@y.z'], ordenes=[], pdf=True)], cambiadas=[], sin_informar=[])
    L, E, modo = [], [], {}; cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block'); p = cx.new_page(); p.clock.install(time=HOY); p.on('pageerror', lambda e: (E.append(str(e)), print('ERR', e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if '/rpc/' not in u: return route.fulfill(json=[]) if '/rest/v1/' in u else route.abort()
        n = u.rsplit('/', 1)[1]; a = route.request.post_data_json or {}; L.append(n)
        if n in modo.get('caen', ()): return route.fulfill(status=500, json=dict(message='caído'))
        if n == 'amj_admin_cupo': return route.fulfill(json=dict(cupo=100, consumidos=21))
        return route.fulfill(json={'amj_admin_orders': O if not a.get('p_before') else [], 'amj_admin_vigilancia': V, 'amj_admin_payouts': [], 'amj_admin_technicians': [dict(id=I(900), name='Técnico Uno', phone='600000000')], 'amj_admin_ficha_clientes': F, 'amj_admin_pendientes': dict(dias=3, dias_espera=7, pendientes=PEN), 'amj_admin_informados': IE,
            'amj_admin_informe_ordenes': [dict(id=o['id']) for o in O], 'amj_admin_hilo': dict(ordenes=[]), 'amj_admin_materials_pending': dict(receipts=[], orders=[]), 'amj_admin_ingresos': ING, 'amj_client_properties': [dict(client_code=c, code='A') for c in ('ENSO', 'HELP', 'HELPBCN')]}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+9e6,email:'a@b.c'}))")
    w = lambda ms=900: p.wait_for_timeout(ms); t = p.locator('#obody'); foto = lambda n: OUT and p.screenshot(path=str(OUT / f'dis-{cap}-{n}.png'), full_page=True)
    ancho_ok = lambda: not p.evaluate("document.documentElement.scrollWidth>innerWidth+1||[...document.querySelectorAll('#obody *')].some(e=>e.getBoundingClientRect().right>innerWidth+1)")
    limpio = lambda x: not any(z in x for z in ('undefined', 'NaN', 'null', '[object'))
    elige = lambda txt, val: p.locator('.dcm').get_by_role('button', name=txt).click() if cap == 'pc' else p.select_option('#seccion-movil', val)
    p.goto(BASE + 'beta/'); w(2500); x = t.inner_text(); foto('inicio')
    assert 'Te toca a ti · 1' in x and 'AMJ-503' in x and 'Cosa técnica' not in x, x; assert limpio(x) and ancho_ok(), x
    c = t.locator('.dcr > .dcc'); assert c.count() == 3; e = c.nth(0).inner_text(); h = c.nth(1).inner_text(); assert 'ENSO' in e and 'Valencia' in h and 'Barcelona' in c.nth(2).inner_text(), 'orden fijo de clientes'
    assert 'AMJ-502 · B1_1' in e and 'AMJ-501 · A1_2' in e and 'AMJ-505' not in e, e; assert '1.638,80 €' in e or '1638,80 €' in e, e   # 1.210 + 242 + 186,80
    assert 'Sin facturar' in e and '363,00 €' in e and 'Ninguno enviado' in e and 'Sin cupo' in e and 'Del 28/11 al 27/12' in e, e
    assert 'Cupo: 21 de 100 avisos' in h and 'Por terminar' in h and 'Todo cobrado' in h and 'Semanal' in h and 'Del 01/12 al 31/12' in c.nth(2).inner_text(), h
    assert 'Spotahome, particulares e internas' in x and 'AMJ-507' in x; assert all(p.evaluate("[...document.images].filter(i=>i.src.includes('/diseno/')).map(i=>i.naturalWidth>0)")), 'logos'
    c.nth(0).locator('.dcl', has_text='AMJ-502').click(); w(); dr = p.locator('#dr'); assert 'AMJ-502' in dr.inner_text() and dr.get_attribute('data-cli') == 'ENSO'; foto('orden')
    arriba = lambda: p.evaluate("(()=>{const h=document.querySelector('#dr .dh'),r=h.getBoundingClientRect(),e=document.elementFromPoint(r.left+30,r.top+8);return r.top===0&&h.contains(e)})()"); assert arriba(), 'la cabecera de la orden no queda tapada'; p.evaluate("document.querySelector('#dr').scrollTop=400"); w(200); assert arriba(), 'ni al bajar'
    p.keyboard.press('Escape'); w(300)
    c.nth(0).locator('.dch').click(); w(1500); x = t.inner_text(); foto('ficha'); assert limpio(x) and ancho_ok(), x
    y = t.locator('.dcc', has=p.get_by_role('heading', name='Trabajos extra', exact=True)).inner_text(); assert '3 trabajos' in y and '600,00 €' in y and 'Persiana' not in y and all(z in y for z in ('Cobrado', 'Por cobrar', 'Sin facturar')), y
    assert 'Persiana como material' in x and 'Factura F-4' in x and 'AMJ-506' not in x and 'No se ha enviado ninguno' in x, x
    t.get_by_role('button', name='Nueva orden', exact=True).click(); w(); assert p.locator('#gx').is_visible() or p.locator('#nw').is_visible(), 'Nueva orden abre su ventana'; foto('nueva'); p.reload(); w(2000)
    elige('Barcelona', 'cli:HELPBCN'); w(1500); assert 'HELPHOUSING Barcelona' in t.inner_text() and 'AMJ-504' in t.inner_text()
    p.clock.run_for(20000); w(); assert 'AMJ-504' in t.inner_text() and p.locator('.dchg').count() == 1, 'la actualización automática no cambia de pantalla'
    elige('Banco y gastos', 'ingresos'); w(1500); assert 'FINANCE' in p.locator('#otitle').inner_text(); foto('finance'); 
    if cap == 'pc': V2 = p.locator('.dcpest .nav:visible').all_inner_texts(); assert any('FINANCE' in z for z in V2) and any('Banco' in z for z in V2) and not any('KPI' in z for z in V2), V2; p.locator('.dcm').get_by_role('button', name='Todas las órdenes').click(); w(); assert p.locator('#sec-ordenes').is_visible(); Q = p.evaluate("Object.fromEntries([...document.querySelectorAll('#tb tr.r')].map(r=>[r.querySelector('.ref').textContent,[r.dataset.cli||'',r.querySelector('.cl').textContent]]))"); assert Q['AMJ-501'] == ['ENSO', 'ENSO'] and Q['AMJ-503'] == ['HELP', 'HELPHOUSING Valencia'] and Q['AMJ-504'] == ['HELPBCN', 'HELPHOUSING Barcelona'] and Q['AMJ-507'][0] == '', Q; foto('ordenes'); p.locator('.dcm').get_by_role('button', name='Avisos y control').click(); w(); assert p.locator('#otitle').inner_text() == 'Alertas' and any('Informes' in z for z in p.locator('.dcpest .nav:visible').all_inner_texts()); foto('avisos')
    tod = p.evaluate("[...document.querySelectorAll('.dcpest .nav')].length"); assert tod == p.evaluate("fetch('index.html').then(r=>r.text()).then(h=>(h.match(/class=\"nav/g)||[]).length)"), 'no se pierde ninguna pantalla'
    elige('Inicio', 'inicio'); w(); assert t.locator('.dcr > .dcc').count() == 3
    modo['caen'] = ('amj_admin_vigilancia', 'amj_admin_cupo', 'amj_admin_ingresos'); p.reload(); w(2500); x = t.inner_text(); assert 'No tienes nada pendiente' not in x and 'No se han podido leer los avisos' in x and 'Todo cobrado' not in x and limpio(x), x
    modo.clear(); p.goto(BASE); w(2000); assert p.locator('.dcm').count() == 0 and p.locator('#sec-ordenes').is_visible(), 'el Panel principal no cambia'
    assert not [n for n in L if any(z in n for z in ('guardar', 'decidir', 'crear', 'resolver', 'cambiar', 'anular'))], 'solo lee'; assert not E, E; cx.close()
with sync_playwright() as q:
    b = q.chromium.launch()
    for a, c in ((1440, 'pc'), (390, 'movil')): prueba(b, a, c); print('PASS', c)

"""Estado del material (AMJ-ARQ-008): ficha de la orden, «Material sin comprar» y orden cancelada. Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/estado-material.py [carpeta para capturas]"""
import mimetypes, pathlib, re, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; BASE = 'https://19732607.github.io/amj-panel/'
I = lambda n: f'00000000-0000-4000-8000-000000000{n}'
orden = lambda ref, d, st='completed': dict(id=I(ref), reference=ref, revision=3, status=st, service='Mantenimiento general', description=d, address='Calle de Ensayo 1', locality='Barcelona', customer_kind='company', customer_name='Cliente', technician_name='Técnico', technician_id=I(900), created_at='2026-12-18T11:00:00Z', started_at='2026-12-18T11:00:00Z', finished_at='2026-12-18T12:00:00Z' if st == 'completed' else None, report='Informe.')
def prueba(b, ancho, cap):
    O = [orden(621, 'HELPBCN-TRA13_22 | Caldera'), orden(658, 'ENSO-PX13_49 | Calentador'), orden(609, 'HELPBCN-X1 | Puerta', 'cancelled'), orden(700, 'ENSO-A1 | Grifo'), orden(670, 'HELPBCN-P2 | Cerradura')]
    x = lambda ref, cli, e, fu, **m: dict(id=I(ref), ref=ref, cliente=cli, inmueble='P', fuera_cliente=False, por_prefijo=False, mat_informe=dict(fuente=fu, total=m.pop('total', 0), base_cobro=0), material=dict(dict(estado=e, declarado=None, declarado_base=0, nombre=None, falta=None, autorizar=False), **m))
    C = [x(621, 'HELPBCN', 'declarado', 'pendiente', falta='Válvula; Sonda NTC', declarado_base=224.59, autorizar=True), x(658, 'ENSO', 'instalado', 'ticket', total=4.95, nombre='pilas'), x(609, 'HELPBCN', 'cancelada', 'ticket', total=3.39), x(700, 'ENSO', 'aprobado', 'pendiente', falta='Grifo', declarado_base=40), x(670, 'HELPBCN', 'instalado', 'ticket', total=38.15, nombre='Pomo')]
    MA = {621: [('Válvula', 179.59), ('Sonda NTC', 45)], 658: [('pilas tipo D', 4.95)], 700: [('Grifo', 40)]}
    AP = dict(hoy='2026-12-24', dias_espera=7, clientes=[dict(prefijo='HELPBCN', por_escrito=True, limite=150), dict(prefijo='ENSO', por_escrito=False, limite=None)], compras=[], finance=[], casos=[]); L, E, modo = [], [], {}
    cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block'); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if u.endswith('/amj_order_materials'):
            ref = next((k for k in MA if I(k) in route.request.url), None)
            return route.fulfill(json=[dict(order_id=I(ref), position=i, description=d, quantity=1, unit_price=v, subtotal=v, iva=round(v * .21, 2), total=round(v * 1.21, 2)) for i, (d, v) in enumerate(MA.get(ref, []))])
        if u.endswith('/amj_service_media'): return route.fulfill(json=[])
        if '/rpc/' not in u: return route.abort()
        n = u.rsplit('/', 1)[1]; a = route.request.post_data_json or {}
        if n == 'amj_admin_aprobacion_guardar': L.append(a); return route.fulfill(json=dict(guardado=a['p_guardar'], id=a['p_id'], antes='Sin aprobación anotada', despues='Esperando al cliente', efecto=[dict(area='FINANCE', texto='No se cobra')], revision='r1'))
        c = [{k: v for k, v in y.items() if k != 'material'} for y in C] if modo.get('viejo') else C
        return route.fulfill(json={'amj_admin_orders': O if not a.get('p_before') else [], 'amj_admin_aprobaciones': AP, 'amj_admin_informe_ordenes': c, 'amj_admin_materials_pending': dict(receipts=[], orders=[]), 'amj_admin_ingresos': dict(fijos=[], extras=[], meses=[], cobros=[])}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+9e6,email:'a@b.c'}))")
    foto = lambda n: OUT and p.screenshot(path=str(OUT / f'mat-{cap}-{n}.png'), full_page=True)
    def abre(base, sec): p.goto(BASE + base); p.wait_for_timeout(1200); p.evaluate(f"document.querySelector('.nav[data-sec={sec}]').click()"); p.wait_for_timeout(900)
    D = p.locator('#fcd'); dr = p.locator('#dr'); t = p.locator('#obody')
    modo['viejo'] = 1; abre('', 'materiales'); assert 'Material sin comprar' not in t.inner_text() and 'Tickets por revisar' in t.inner_text(), 'con el servidor anterior, la sección de siempre'; assert not E, E; modo.clear()
    for base in ('beta/', ''):
        abre(base, 'materiales'); y = t.inner_text(); assert 'Material sin comprar' in y or 'MATERIAL SIN COMPRAR' in y, y
        assert 'Válvula; Sonda NTC' in y and '224,59' in y and 'Declarado, sin comprar' in y and 'Aprobado, falta comprar' in y and 'AMJ-658' not in y and 'AMJ-609' not in y, y
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), 'la página desborda'; foto('lista' + base[:4])
    assert t.get_by_role('button', name='Anotar aprobación de AMJ-700').count() == 0, 'lo aprobado no pide otra respuesta'
    t.get_by_role('button', name='Anotar aprobación de AMJ-621').click(); D.wait_for(); D.get_by_label('Respuesta').first.select_option('pedida'); p.wait_for_timeout(700); a = L[-1]; assert (a['p_tipo'], a['p_importe'], a['p_concepto'], a['p_guardar']) == ('material', 224.59, 'Válvula; Sonda NTC', False), a; D.get_by_role('button', name='Cancelar').click()
    def ficha(ref): abre('', 'ordenes'); p.locator('#sec-ordenes tr', has_text=f'AMJ-{ref}').first.click(); p.wait_for_timeout(900); return dr.inner_text()
    y = ficha(621); assert 'Declarado, sin comprar' in y and '179,59' in y and '224,59' in y and '271,75' not in y and 'falta instalar' in y, y; foto('ficha')
    y = ficha(658); assert 'Comprado e instalado' in y and '4,95' in y and '5,99' not in y, 'al precio que escribió el técnico no se le suma el IVA: ' + y
    y = ficha(670); assert 'Comprado e instalado' in y and 'no ha declarado materiales' in y, y
    y = ficha(609) if p.locator('#sec-ordenes tr', has_text='AMJ-609').count() else None
    if y: assert 'Orden cancelada: no cuenta' in y and 'no gasta el límite' in y and 'En el informe al cliente' not in y, y
    assert not E, E; cx.close(); return bool(y)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); v = [prueba(b, 1360, 'pc'), prueba(b, 390, 'movil')]; b.close()
print('PASA: estado del material: lista, ficha' + (', orden cancelada' if all(v) else ' (la cancelada no estaba a la vista)') + ' y servidor anterior; ordenador y móvil, Panel principal y beta.')

"""Localidad del técnico junto a su nombre (AMJ-ARQ-017). Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/zona-tecnicos.py [carpeta para capturas]"""
import mimetypes, pathlib, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; BASE = 'https://19732607.github.io/amj-panel/'
I = lambda n: f'00000000-0000-4000-8000-000000000{n}'
ZON = [dict(codigo='VLC', nombre='Valencia'), dict(codigo='BCN', nombre='Barcelona'), dict(codigo='MAD', nombre='Madrid'), dict(codigo='MASTER', nombre='Dirección de AMJ')]
def prueba(b, ancho, cap):
    TEC = [[901, 'Jorge Ejemplo', 'VLC'], [902, 'Luis Ejemplo', 'BCN'], [903, 'Antonio Ejemplo', 'MASTER'], [904, 'Nuevo Ejemplo', None], [905, 'Revisor Google Play · NO ASIGNAR', None]]; modo = {}; G = []; E = []
    rot = lambda n, z: n + (' - ' + z if z and not modo.get('viejo') else '')
    zde = lambda n: next(z for i, m, z in TEC if m == n)
    def orden(ref, st, tec, loc): return dict(id=I(ref), reference=ref, revision=1, status=st, service='General', description=f'ENSO-A1_{ref} | Trabajo {ref}', address='Calle 1', locality=loc, started_at='2026-12-20T09:00:00Z' if tec else None, finished_at='2026-12-20T10:00:00Z' if tec else None, created_at='2026-12-20T08:00:00Z', confirmed_time=None, technician_name=rot(tec, zde(tec)) if tec else None, technician_id=next((I(i) for i, m, z in TEC if m == tec), None), customer_name='Cliente', report='Hecho')
    cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block'); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if '/rpc/' not in u: return route.fulfill(json=[]) if '/rest/v1/' in u else route.abort()
        n = u.rsplit('/', 1)[1]; a = route.request.post_data_json or {}
        if n == 'amj_admin_tecnico_zona':
            if modo.get('viejo'): return route.fulfill(status=404, json=dict(message='no'))
            if a.get('p_tecnico'):
                G.append(a)
                if modo.get('cae'): return route.fulfill(status=500, json=dict(message='caído'))
                next(t for t in TEC if I(t[0]) == a['p_tecnico'])[2] = a['p_zona']
            return route.fulfill(json=dict(zonas=ZON, zona=a.get('p_zona')))
        T = [dict(id=I(i), name=rot(m, z), email='t@example.org', available=True, open_orders=0, phone='600000000', **({} if modo.get('viejo') else dict(nombre=m, zona=z))) for i, m, z in TEC]
        P = [dict(reference=701, technician='Jorge Ejemplo', technician_id=I(901), finished_at='2026-12-20T10:00:00Z', service='General', billable_minutes=60, hourly_gross=19.36, labor_total=19.36, materials_total=0, labor_paid=0, materials_paid=0, pending_gross=19.36, adjusted=False, external_invoice=False, invoiced=False)]
        O = [orden(701, 'completed', 'Jorge Ejemplo', 'Valencia'), orden(702, 'completed', 'Luis Ejemplo', 'Barcelona'), orden(703, 'pending_assignment', None, 'Barcelona')]
        return route.fulfill(json={'amj_admin_orders': O if not a.get('p_before') else [], 'amj_admin_technicians': T, 'amj_admin_payouts': P, 'amj_admin_vigilancia': [], 'amj_admin_ficha_clientes': [], 'amj_client_properties': [], 'amj_admin_materials_pending': dict(receipts=[], orders=[]), 'amj_admin_ingresos': dict(fijos=[], extras=[], meses=[], cobros=[])}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+9e6,email:'a@b.c'}))")
    w = lambda ms=900: p.wait_for_timeout(ms); t = p.locator('#obody'); foto = lambda n: OUT and p.screenshot(path=str(OUT / f'zona-{cap}-{n}.png'), full_page=True)
    def abre(base, s): p.goto(BASE + base); w(1600); p.evaluate(f"document.querySelector('.nav[data-sec={s}]').click()"); w()
    for base in ('beta/', ''):
        abre(base, 'ordenes'); x = p.locator('#tb').text_content(); assert 'Jorge Ejemplo - VLC' in x and 'Luis Ejemplo - BCN' in x, x
        abre(base, 'tecnicos'); x = t.inner_text(); assert all(z in x for z in ('Jorge Ejemplo - VLC', 'Luis Ejemplo - BCN', 'Antonio Ejemplo - MASTER', 'Localidad')) and 'NO ASIGNAR' not in x and 'null' not in x and 'undefined' not in x, x
        assert t.get_by_label('Localidad de Jorge Ejemplo').input_value() == 'VLC' and t.get_by_label('Localidad de Nuevo Ejemplo').input_value() == ''
        abre(base, 'pagos'); x = t.inner_text(); assert x.count('Jorge Ejemplo - VLC') >= 2 and ' - VLC - VLC' not in x, x
        t.get_by_role('button', name='Informe de trabajos').first.click(); w(); x = t.inner_text(); assert 'Jorge Ejemplo' in x and '- VLC' not in x, 'el informe que ve el técnico lleva su nombre limpio'
        abre(base, 'alertas'); x = t.inner_text(); assert x.count('Técnico sin localidad') == 1 and 'Nuevo Ejemplo' in x, x
        p.evaluate(f"AMJGestion.asignar({{id:'{I(703)}',reference:703,revision:1,status:'pending_assignment',locality:'Barcelona',address:'Calle 1'}},()=>{{}})"); w(); s = p.locator('.gx select').first; ops = s.locator('option').all_inner_texts()
        assert s.locator('optgroup').first.get_attribute('label') == 'De Barcelona' and ops[1].startswith('Luis Ejemplo - BCN · disponible') and len(ops) == 6, ops
    foto('asignar'); abre('beta/', 'alertas'); t.get_by_role('button', name='Elegir su localidad').first.click(); w(); q = t.get_by_label('Localidad de Nuevo Ejemplo'); foto('tecnicos')
    p.once('dialog', lambda d: d.dismiss()); q.select_option('BCN'); w(); assert not G and q.input_value() == '', 'cancelar no guarda'
    modo['cae'] = 1; p.once('dialog', lambda d: d.accept()); q.select_option('BCN'); w(); assert 'No se ha guardado' in t.inner_text(); modo.pop('cae')
    p.once('dialog', lambda d: d.accept()); t.get_by_label('Localidad de Nuevo Ejemplo').select_option('BCN'); w(1500); assert G[-1] == dict(p_tecnico=I(904), p_zona='BCN') and 'Nuevo Ejemplo - BCN' in t.inner_text() and 'Guardado' in t.inner_text(), t.inner_text()
    abre('beta/', 'alertas'); assert 'Técnico sin localidad' not in t.inner_text(), 'la alerta desaparece'
    modo['viejo'] = 1; abre('', 'tecnicos'); x = t.inner_text(); assert 'Jorge Ejemplo' in x and '- VLC' not in x and 'Localidad' not in x; p.evaluate(f"AMJGestion.asignar({{id:'{I(703)}',reference:703,revision:1,status:'pending_assignment',locality:'Barcelona'}},()=>{{}})"); w(); assert p.locator('.gx select option').count() >= 6 and p.locator('.gx optgroup').count() == 0
    assert not E, E; cx.close()
with sync_playwright() as q:
    b = q.chromium.launch()
    for a, c in ((1440, 'pc'), (390, 'movil')): prueba(b, a, c); print('PASS', c)

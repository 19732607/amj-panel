"""La actualización automática no redibuja lo que no ha cambiado (Antonio, 25/12/2026). Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/sin-parpadeo.py"""
import mimetypes, pathlib
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; BASE = 'https://19732607.github.io/amj-panel/'
I = lambda n: f'00000000-0000-4000-8000-000000000{n}'
o = lambda ref, st='completed', tec='Técnico Uno', rev=1: dict(id=I(ref), reference=ref, revision=rev, status=st, service='General', description=f'ENSO-A{ref}_2 | Trabajo {ref}', address='Calle 1', locality='Valencia', technician_id=I(900), technician_name=tec, created_at='2026-12-20T09:00:00Z', started_at='2026-12-20T10:00:00Z', finished_at='2026-12-20T11:00:00Z' if st == 'completed' else None)
SECS = ['alertas', 'estado', 'pagos', 'tecnicos', 'clientes', 'materiales', 'kpi', 'hoy', 'banco', 'comercial', 'aprobaciones', 'pendientes', 'informes', 'gastos']
def prueba(b, base):
    D = {'amj_admin_orders': [o(n) for n in range(140, 100, -1)], 'amj_admin_vigilancia': [dict(clave='banco_decidir:1340', detalle='Hay 1 movimiento.', desde='2026-12-24T09:00:00Z', clase='dinero', conexion=9, prioridad=3)],
         'amj_admin_technicians': [dict(id=I(900), name='Técnico Uno', phone='600000000', open_orders=0, available=True)], 'amj_admin_payouts': [dict(reference=140, technician='Técnico Uno', technician_id=I(900), finished_at='2026-12-20T11:00:00Z', service='General', billable_minutes=60, hourly_gross=19.36, labor_total=19.36, materials_total=0, labor_paid=0, materials_paid=0, pending_gross=19.36)],
         'amj_admin_ingresos': dict(fijos=[], extras=[], cobros=[], meses=[], fichas=[]), 'amj_admin_materials_pending': dict(receipts=[], orders=[]), 'amj_admin_pendientes': dict(pendientes=[], dias_espera=7), 'amj_admin_aprobaciones': dict(casos=[], finance=[], clientes=[], compras=[], dias_espera=7, hoy='2026-12-25')}
    CT = dict(facturas=[], cotejo=None); falla = [1]; hora = [0]; E = []; cx = b.new_context(viewport=dict(width=1440, height=900), service_workers='block'); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if '/rpc/' not in u: return route.fulfill(json=[]) if '/rest/v1/' in u else route.abort()
        n = u.rsplit('/', 1)[1]; a = route.request.post_data_json or {}
        if n == 'amj_admin_estado_amj': hora[0] += 1; return route.fulfill(json=dict(ahora=f'2026-12-24T22:00:{hora[0] % 60:02}Z', vigilante='2026-12-24T21:55:00Z', vigilante_ok=True, conexiones=[dict(n=1, nombre='Clientes', que='x', para_ti=0, tecnicas=0)], vigilado=[]))
        if n == 'amj_admin_vigilancia': hora[0] += 1; return route.fulfill(json=[{**x, 'visto': f'2026-12-28T14:22:{hora[0] % 60:02}.{hora[0]:06}Z'} for x in D[n]])   # «codigo_cambiado» llega con la hora de cada consulta (28/12/2026)
        if n == 'amj_admin_control_pagos_tecnicos': return route.fulfill(status=500, json=dict(message='x')) if falla[0] else route.fulfill(json=CT)
        if n == 'amj_admin_orders' and a.get('p_before'): return route.fulfill(json=[])
        return route.fulfill(json=D[n]) if n in D else route.fulfill(status=404, json=dict(message='no')) if n in ('amj_admin_informados', 'amj_admin_banco', 'amj_admin_comercial') else route.fulfill(json=[])
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+9e6,email:'a@b.c'}))")
    w = p.wait_for_timeout
    def cambios():   # lo que toca una actualización automática
        p.evaluate("()=>{window.n=0;window.ob&&ob.disconnect();window.ob=new MutationObserver(l=>l.forEach(x=>n+=x.addedNodes.length+x.removedNodes.length));for(const i of ['tb','chips','views','obody','ft','fs','fc'])ob.observe(document.getElementById(i),{childList:true,subtree:true})}")
        p.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); w(1000); return p.evaluate('n')
    p.goto(BASE + base + '?seccion=ordenes'); w(1300); assert p.locator('#tb tr.r').count() == 40 and p.locator('#chips .chip').count() == 5 and p.locator('#views .v').count() == 10
    assert cambios() == 0, 'órdenes: datos iguales, nada se toca'
    assert not p.evaluate("document.getAnimations().filter(a=>a.playState==='running').length"), 'nada parpadea en reposo'
    D['amj_admin_orders'][5] = o(135, 'in_progress', rev=2); n = cambios(); assert 2 <= n <= 60 and p.locator('#tb tr.flash').count() == 1 and 'AMJ-135' in p.locator('#tb tr.flash').inner_text(), n
    assert p.locator('#tb tr.r').first.evaluate('(e)=>e.dataset.x=1') == 1; D['amj_admin_orders'].insert(0, o(141)); cambios()
    assert [x.split('\n')[0] for x in p.locator('#tb .ref').all_inner_texts()][:3] == ['AMJ-141', 'AMJ-140', 'AMJ-139'] and p.locator('#tb tr.r').count() == 41 and p.locator('#tb tr[data-x]').count() == 1, 'entra arriba y la fila de antes es la misma'
    D['amj_admin_orders'].pop(); cambios(); assert p.locator('#tb tr.r').count() == 40, 'la que desaparece se va'
    p.locator('#tb tr.r', has_text='AMJ-140').click(); w(500); assert 'AMJ-140' in p.locator('#dr').inner_text(); p.keyboard.press('Escape'); p.locator('#q').fill('AMJ-139'); assert p.locator('#tb tr.r').count() == 1; p.locator('#q').fill(''); assert p.locator('#tb tr.r').count() == 40
    for s in SECS:
        p.evaluate(f"document.querySelector('.nav[data-sec={s}]').click()"); w(900); assert p.locator('#obody').inner_html(), s; cambios(); n = cambios(); assert n == 0, f'{s}: datos iguales y ha tocado {n}'
    p.evaluate("document.querySelector('.nav[data-sec=alertas]').click()"); w(600); D['amj_admin_vigilancia'].append(dict(D['amj_admin_vigilancia'][0], clave='banco_extracto:9', detalle='Aviso nuevo de prueba.')); assert cambios() > 0 and 'Aviso nuevo de prueba' in p.locator('#obody').inner_text(), 'un dato nuevo sí se ve'
    D['amj_admin_vigilancia'].clear(); cambios(); assert 'Aviso nuevo' not in p.locator('#obody').inner_text(), 'y lo resuelto desaparece'
    # el control de pagos se recupera solo, y solo se toca si cambia
    pasa = lambda s: p.evaluate(f"()=>{{const r=Date.now;const d={s}*1000;Date.now=()=>r()+d}}")
    p.evaluate("document.querySelector('.nav[data-sec=pagos]').click()"); w(900); assert 'No se pudo verificar el pago' in p.locator('#obody').inner_text(); falla[0] = 0; pasa(35); cambios(); x = p.locator('#obody').inner_text(); assert 'No se pudo verificar' not in x and 'Sin facturas de mantenimiento' in x, x[:900]
    pasa(35); assert cambios() == 0, 'control igual: no se toca'
    # «hace X min» avanza
    D['amj_admin_orders'][3].update(status='in_progress', finished_at=None, started_at=p.evaluate("new Date(Date.now()-300000).toISOString()")); p.evaluate("document.querySelector('.nav[data-sec=tecnicos]').click()"); cambios(); assert '· 5 min' in p.locator('#obody').inner_text(), p.locator('#obody').inner_text()[:500]; pasa(1200); cambios(); assert '· 25 min' in p.locator('#obody').inner_text()
    # salir y volver a entrar
    p.locator('#logout2').click(); w(200); assert p.locator('#login').is_visible()
    assert not E, E; cx.close()
with sync_playwright() as q:
    b = q.chromium.launch()
    for x in ('', 'beta/'): prueba(b, x); print('PASS', x or 'principal')

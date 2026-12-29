"""Cancelar una orden y añadirle fotos desde el Panel (29/12/2026). Navegador real, servidor simulado; nada sale a Internet.
Uso: python3 tests/cancelar-y-fotos.py [carpeta para capturas]"""
import mimetypes, pathlib, re, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; BASE = 'https://19732607.github.io/amj-panel/'
CORS = {'Access-Control-Allow-Origin': 'https://19732607.github.io', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-amj-bytes, x-amj-sha256', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'}
PEGA = """async () => { const c = document.createElement('canvas'); c.width = 60; c.height = 40; c.getContext('2d').fillRect(0, 0, 60, 40); const b = await new Promise(o => c.toBlob(o, 'image/png')), d = new DataTransfer(); d.items.add(new File([b], 'image.png', { type: 'image/png' })); document.querySelector('.pegar-zona').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }"""
I = lambda i: f'00000000-0000-4000-8000-0000000000{i:02d}'
def orden(i, ref, st, quien='AMJ MAINTENANCE', kind='company', tec='Técnico Uno', **k): return dict(id=I(i), reference=ref, revision=3, status=st, service='Fontanería', description='ENSO-W4 | Grifo ' + str(ref), address='Calle de Ensayo 4', locality='Madrid', customer_kind=kind, customer_name=quien, technician_id=I(90) if tec else None, technician_name=tec, created_at='2026-12-29T08:00:00Z', started_at=None, finished_at=None, report=None, preferred_date='2026-12-30', preferred_time='10:00') | k
def prueba(b, ancho, cap):
    O = [orden(1, 901, 'scheduled'), orden(2, 902, 'in_progress', started_at='2026-12-29T09:00:00Z'), orden(3, 903, 'scheduled', 'Persona Ejemplo', 'individual'), orden(4, 904, 'completed', started_at='2026-12-28T09:00:00Z', finished_at='2026-12-28T10:00:00Z'), orden(5, 905, 'pending_assignment', tec=None)]
    L, S, E, modo = [], [], [], {}; cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block'); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        q = route.request; u = q.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if u.endswith('/functions/v1/amj-service-media'):
            if q.method == 'POST': S.append(q.url)
            if modo.get('lleno') and q.method == 'POST': return route.fulfill(status=400, headers=CORS, json=dict(error='MEDIA_LIMIT'))
            return route.fulfill(status=200, headers=CORS, json=dict(state='verified'))
        if '/rest/v1/amj_service_media' in u: return route.fulfill(json=[])
        if '/rpc/' not in u: return route.abort()
        n = u.rsplit('/', 1)[1]; a = q.post_data_json or {}
        if n == 'amj_admin_orders':
            l = sorted(O, key=lambda x: -x['reference']); l = [x for x in l if not a.get('p_before') or x['reference'] < a['p_before']]; return route.fulfill(json=l[:a.get('p_limit') or 100])
        if n == 'amj_service_action':
            L.append(a); x = next(z for z in O if z['id'] == a['p_id'])
            if modo.pop('vieja', None): return route.fulfill(status=400, json=dict(message='STALE_REVISION'))
            assert a['p_action'] == 'cancel' and a['p_revision'] == x['revision']; x.update(status='cancelled', revision=x['revision'] + 1); return route.fulfill(json=dict(order=x))
        return route.fulfill(json={'amj_admin_technicians': [dict(id=I(90), name='Técnico Uno', phone='600000000', available=True, open_orders=1)], 'amj_admin_ingresos': dict(fijos=[], extras=[], meses=[], cobros=[]), 'amj_admin_materials_pending': dict(receipts=[], orders=[])}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+36e5,email:'e@e.invalid'}))")
    g = p.locator('#gx'); dr = p.locator('#dr'); bt = lambda n: g.get_by_role('button', name=n, exact=True); foto = lambda n: OUT and p.screenshot(path=OUT / f'{cap}-{n}.png')
    def abre(base): p.goto(BASE + base); p.wait_for_function('window.AMJGestion'); p.wait_for_timeout(900)
    fila = lambda ref: g.locator('.ord', has_text=f'AMJ-{ref}')
    abre(''); p.evaluate("AMJGestion.gestionar('todas')"); fila(901).wait_for(); assert g.get_by_role('button', name='Cancelar orden').count() == 0, 'el principal sigue igual'
    abre('beta/'); p.evaluate("AMJGestion.gestionar('todas')"); fila(901).wait_for()
    assert [fila(x).get_by_role('button', name='Cancelar orden').count() for x in (901, 902, 903, 904, 905)] == [1, 1, 0, 0, 1] and [fila(x).get_by_role('button', name='Añadir fotos').count() for x in (901, 903, 904)] == [1, 0, 0], 'solo las de AMJ sin cerrar'
    # cancelar: motivo, confirmación y aviso
    fila(901).get_by_role('button', name='Cancelar orden').click(); bt('Cancelar la orden').wait_for(); t = g.inner_text(); assert 'A Técnico le llega el aviso' in t and 'No gasta cupo' in t and 'No se puede recuperar' in t and 'ya ha empezado' not in t, t
    bt('Cancelar la orden').click(); assert 'Escribe el motivo' in g.inner_text() and not L; g.get_by_label('Motivo').fill('El cliente ya no lo necesita'); bt('Cancelar la orden').click(); assert not L, 'pide confirmar'; foto('cancelar')
    g.get_by_label('Motivo').fill('El cliente ya no lo quiere'); assert bt('Cancelar la orden').is_visible() and not L, 'si cambia el motivo, vuelve a pedir confirmación'
    bt('Cancelar la orden').click(); modo['vieja'] = 1; bt('Sí, cancelar AMJ-901').click(); g.get_by_text('ha cambiado mientras tanto').wait_for(); assert O[0]['status'] == 'scheduled'
    bt('Cancelar la orden').click(); bt('Sí, cancelar AMJ-901').click(); g.get_by_text('AMJ-901 cancelada').wait_for(); assert L[-1]['p_input'] == dict(reason='El cliente ya no lo quiere') and L[0]['p_event'] == L[-1]['p_event'] and O[0]['status'] == 'cancelled'
    bt('Cerrar').last.click(); fila(902).get_by_role('button', name='Cancelar orden').click(); bt('Cancelar la orden').wait_for(); assert 'ya ha empezado' in g.inner_text() and 'no cobra ese tiempo' in g.inner_text(); foto('cancelar-empezada')
    n = len(L); O[1]['status'] = 'completed'; p.evaluate(f"AMJGestion.cancelar({{id:'{I(2)}',reference:902}},()=>{{}})"); g.get_by_text('ya no se puede cancelar').wait_for(); p.evaluate(f"AMJGestion.cancelar({{id:'{I(3)}',reference:903}},()=>{{}})"); g.get_by_text('puede cobrarle al cliente').wait_for(); assert bt('Cancelar la orden').count() == 0 and len(L) == n
    # desde la ficha: fotos
    p.reload(); p.wait_for_function('window.AMJGestion'); p.wait_for_timeout(900); p.goto(BASE + 'beta/?orden=905'); p.wait_for_timeout(2500); f = dr.get_by_role('button', name='Añadir fotos o vídeos'); f.wait_for(); f.click(); bt('Subir').wait_for(); bt('Subir').click(); assert 'al menos una foto' in g.inner_text()
    p.evaluate(PEGA); p.evaluate(PEGA); assert g.locator('.adj').count() == 2 and 'No le llega aviso' in g.inner_text(); foto('fotos'); assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"); bt('Subir').click(); g.get_by_text('2 de 2 subidas a AMJ-905').wait_for(); assert len(S) == 2 and all('order=' + I(5) in x for x in S), S
    bt('Cerrar').last.click(); p.wait_for_timeout(900); assert g.is_hidden() and 'AMJ-905' in dr.inner_text()
    modo['lleno'] = 1; dr.get_by_role('button', name='Añadir fotos o vídeos').click(); bt('Subir').wait_for(); p.evaluate(PEGA); bt('Subir').click(); g.get_by_text('ya tiene 20 archivos').wait_for(); bt('Cerrar').last.click(); p.wait_for_timeout(600)
    dr.get_by_role('button', name='Cancelar orden').click(); bt('Cancelar la orden').wait_for(); assert 'no se avisa a nadie' in g.inner_text(); g.get_by_label('Motivo').fill('Duplicada'); bt('Cancelar la orden').click(); bt('Sí, cancelar AMJ-905').click(); g.get_by_text('AMJ-905 cancelada').wait_for(); bt('Cerrar').last.click(); p.wait_for_timeout(1200)
    assert 'Cancelada' in dr.inner_text() and dr.get_by_role('button', name='Cancelar orden').count() == 0, dr.inner_text()[:300]; assert not E, E; cx.close()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); prueba(b, 1360, 'pc'); prueba(b, 390, 'movil'); b.close()
print('PASA: cancelar una orden y añadirle fotos, desde la lista y desde la ficha; ordenador y móvil. El principal, igual.')

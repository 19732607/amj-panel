"""Facturas recibidas y correos sin contestar (AMJ-ARQ-014): lista, decidir, corregir, deshacer, correos, alertas y solo beta. Navegador real, servidor simulado, datos ficticios, nada sale a Internet.
Uso: python3 tests/facturas-correos.py [carpeta para capturas]"""
import base64, mimetypes, pathlib, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; BASE = 'https://19732607.github.io/amj-panel/'
I = lambda n: f'00000000-0000-4000-8000-000000000{n}'
PDF = base64.b64encode(b'%PDF-1.4 ficticio').decode()
TXT = 'Hola:\n\nHemos recibido vuestra factura 9 y, para poder pagarla, falta corregir lo siguiente:\n\n· Las sumas no cuadran: base 363,00 €, IVA 63,00 € y total 363,00 €.\n\nEnviad la factura corregida a facturas@amjmaintenance.es. Gracias.'
def prueba(b, ancho, cap):
    fa = lambda n, est, em, **k: dict(dict(id=I(n), estado=est, emisor=em, numero=str(n), fecha='2026-12-20', total_ct=36300, tipo='factura', remitente='proveedor@example.org', alta='2026-12-27T09:00:00Z', rojos=[], amarillos=[], cuenta='1332', cuenta_antes=None, tecnico=True, debe_ct=None, bandeja=I(900 + n % 10), correo=None, correo_estado=None, correo_en=None, decidido_en=None), **k)
    F = [fa(101, 'rojo', 'Técnico Uno', rojos=['cuenta_distinta'], cuenta='9999', cuenta_antes='1332'), fa(102, 'rojo', 'Técnico Dos', rojos=['importe', 'repetida'], amarillos=['receptor'], debe_ct=18150, correo=TXT), fa(103, 'amarillo', 'Técnico Tres', amarillos=['sumas'], correo=TXT), fa(104, 'amarillo', 'Sin Correo SL', amarillos=['proforma'], remitente=None, bandeja=None, correo=TXT), fa(105, 'verde', 'Suministros Cinco SL', parte=dict(ct=30000, desde='2026-12-15', n=1)), fa(106, 'pagada_banco', 'Pagada Seis SL', pago=dict(fecha='2026-12-10', ct=36300)), fa(107, 'sola', 'Programas Siete', sola=True), fa(108, 'rojo', 'Ocho SL', rojos=['posible_pago'], posible=dict(fecha='2026-12-16', ct=36300, concepto='Transferencia a otro nombre'))]
    C = [dict(hilo='h1', buzon='clientes', de='Ana Ejemplo <ana@example.org>', asunto='Fuga en la cocina', texto='Buenos días, sigue goteando.', recibido='2026-12-27T01:00:00Z', mid='1@x'), dict(hilo='h2', buzon='spotahome', de='pat@example.com', asunto=None, texto=None, recibido='2026-12-24T01:00:00Z', mid='2@x')]
    X, G, E, modo = [], [], [], {}
    cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block', accept_downloads=True); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if u.endswith('/functions/v1/amj-factura-correccion'):
            i = route.request.post_data_json['id']; G.append(('correo', i)); f = next(x for x in F if x['id'] == i)
            if modo.pop('falla', None): f.update(estado='pedida', correo_estado='enviando', decidido_en='2026-12-27T10:00:00Z'); return route.fulfill(status=502, json=dict(error='SIN_CONFIRMAR'))
            f.update(estado='pedida', correo_estado='enviado', correo_en='2026-12-27T10:00:00Z', decidido_en='2026-12-27T10:00:00Z'); return route.fulfill(json=dict(estado='enviado'))
        if '/rpc/' not in u: return route.fulfill(json=[]) if '/rest/v1/' in u else route.abort()
        n = u.rsplit('/', 1)[1]; a = route.request.post_data_json or {}
        if n in ('amj_admin_facturas_control', 'amj_admin_correos'):
            G.append((n, None))
            if modo.get('viejo'): return route.fulfill(status=404, json=dict(message='no'))
            return route.fulfill(json=dict(activo=True, banco_hasta='2026-12-24', facturas=F) if n.endswith('control') else dict(activo=True, horas=4, correos=C, cerrados=X))
        if n == 'amj_admin_factura_control_decidir':
            G.append((n, a)); f = next(x for x in F if x['id'] == a['p_id'])
            if modo.pop('pagada', None): return route.fulfill(status=400, json=dict(message='YA_PAGADA'))
            f.update(estado={'buena': 'verde', 'no_pagar': 'no_pagar', 'deshacer': 'rojo', 'otro_pago': 'verde'}[a['p_accion']], decidido_en=None if a['p_accion'] == 'deshacer' else '2026-12-27T10:00:00Z'); return route.fulfill(json=dict(ok=True))
        if n == 'amj_admin_correo_cerrar':
            G.append((n, a))
            if a['p_accion'] == 'deshacer': X.clear()
            else: c = next(x for x in C if x['hilo'] == a['p_hilo']); C.remove(c); X.append(dict(hilo=c['hilo'], asunto=c['asunto'], de=c['de'], cierre=a['p_accion'], en='2026-12-27T10:00:00Z'))
            return route.fulfill(json=dict(ok=True))
        if n == 'amj_admin_factura_revisar': return route.fulfill(json=dict(pdf=PDF, nombre='f.pdf'))
        al = lambda k, t: dict(clave=k, detalle=t, desde='2026-12-27T09:00:00Z')
        return route.fulfill(json={'amj_admin_vigilancia': [al('factura_control', 'Hay 2 facturas recibidas que tienes que decidir.'), al('correo_espera:h1', 'Un cliente espera respuesta.'), al('correo_espera:zz', 'ya contestado')], 'amj_client_properties': [], 'amj_admin_ficha_clientes': [], 'amj_admin_cierre_banco': None}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+9e6,email:'a@b.c'}))")
    foto = lambda n: OUT and p.screenshot(path=str(OUT / f'fc-{cap}-{n}.png'), full_page=True)
    t = p.locator('#obody'); B = lambda n: t.get_by_role('button', name=n, exact=True); w = lambda: p.wait_for_timeout(700)
    def abre(base): p.goto(BASE + base); p.wait_for_timeout(1300)
    def ve(s): p.evaluate(f"document.querySelector('.nav[data-sec={s}]').click()"); p.wait_for_timeout(400)
    cabe = lambda: not p.evaluate("[...document.querySelectorAll('#obody *')].some(e=>e.getBoundingClientRect().right>innerWidth+1&&!e.closest('table'))")
    # el Panel principal ni lo pide ni lo enseña; y el beta con un servidor sin estas funciones, tampoco
    abre(''); assert not G and p.locator('#navfr').is_hidden() and p.locator('#navce').is_hidden(), G
    modo['viejo'] = 1; abre('beta/'); assert p.locator('#navfr').is_hidden() and not E, E; modo.pop('viejo'); G.clear()
    abre('beta/'); ve('recibidas'); x = t.inner_text()
    for z in ('Decides tú · 3', 'La cuenta bancaria ha cambiado', 'acabada en 9999. Hasta ahora era la acabada en 1332', 'Pide 363,00 €. Según AMJ se le deben 181,50 €', 'Mal hechas · 2', 'Las sumas no cuadran', 'Enviad la factura corregida', 'No tenemos su correo', 'listas para pagar · 1', 'Que no está repetida ni pagada ya', 'Ya la pagaste el 10/12/2026. No la pagues otra vez', 'cobra solo', 'Hay un pago del mismo importe del 16/12/2026 · Transferencia a otro nombre', 'Le has pagado 300,00 € desde el 15/12/2026', 'He mirado tus pagos hasta el 24/12/2026', 'No las pagues · 2'): assert z in x, (z, x)
    assert 'undefined' not in x and 'null' not in x and 'NaN' not in x and cabe() and not t.locator('details').count(), x; foto('facturas')
    assert B('Enviar este correo · Técnico Tres · n.º 103').count() == 1 and B('Enviar este correo · Sin Correo SL · n.º 104').count() == 0
    with p.expect_download(): B('Ver PDF · Técnico Uno · n.º 101').click()
    B('Es correcta · Técnico Uno · n.º 101').click(); w(); assert 'Decides tú · 2' in t.inner_text() and 'Queda lista para pagar' in t.inner_text(); B('Deshacer · Técnico Uno · n.º 101').click(); w(); assert 'Decides tú · 3' in t.inner_text()
    B('No es ese pago · Pagada Seis SL · n.º 106').click(); w(); assert G[-3][1] == dict(p_id=I(106), p_accion='otro_pago') or any(g[1] == dict(p_id=I(106), p_accion='otro_pago') for g in G); assert 'No las pagues · 1' in t.inner_text() and 'listas para pagar · 2' in t.inner_text()
    modo['pagada'] = 1; B('No pagar · Técnico Uno · n.º 101').click(); w(); assert 'Ya está pagada.' in t.inner_text(); B('No pagar · Técnico Uno · n.º 101').click(); w(); assert 'No se paga' in t.inner_text()
    modo['falla'] = 1; B('Enviar este correo · Técnico Tres · n.º 103').click(); w(); assert 'no se envía dos veces' in t.inner_text(); B('Volver a enviar · Técnico Tres · n.º 103').click(); w(); assert 'Correo enviado a proveedor@example.org' in t.inner_text()
    assert B('Deshacer · Técnico Tres · n.º 103').count() == 0, 'un correo enviado no se deshace'; assert [g for g in G if g[0] == 'correo'] == [('correo', I(103))] * 2
    ve('correos'); x = t.inner_text(); assert all(z in x for z in ('Sin contestar · 2', 'Ana Ejemplo', 'Fuga en la cocina', 'Sin asunto', 'días')) and 'null' not in x and cabe(), x; foto('correos')
    a = t.get_by_role('link', name='Contestar en Gmail a Ana Ejemplo'); assert a.get_attribute('href').endswith('#search/rfc822msgid%3A1%40x') and a.get_attribute('rel') == 'noopener'
    B('Ya lo hablé por teléfono · pat@example.com').click(); w(); assert 'Sin contestar · 1' in t.inner_text() and 'Hablado por teléfono' in t.inner_text()
    ve('alertas'); x = t.inner_text(); assert 'Correo sin contestar' in x and 'Ana Ejemplo · Fuga en la cocina' in x and 'ya contestado' not in x and 'Facturas por decidir' in x, x; foto('alertas')
    t.get_by_role('button', name='Ver el correo').first.click(); w(); assert 'Sin contestar · 1' in t.inner_text()
    assert not E, E; cx.close()
with sync_playwright() as pw:
    b = pw.chromium.launch(); prueba(b, 1280, 'pc'); prueba(b, 390, 'movil'); b.close(); print('FACTURAS Y CORREOS CORRECTO')

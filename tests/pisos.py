"""Pisos del cliente (AMJ-ARQ-003): lista, alta, cambio, historial y listado. Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/pisos.py [carpeta para capturas]"""
import copy, mimetypes, pathlib, re, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
ns = {'__file__': str(R / 'tests/ficha-cliente.py')}; exec((R / 'tests/ficha-cliente.py').read_text().split('def prueba(')[0], ns); BASE = ns['BASE']
P = lambda c, d, e='activo', **k: dict(dict(codigo=c, direccion=d, localidad='Valencia', sociedad_nif=None, calle=None, puerta=None, baja_desde=None, estado=e, ordenes=None, ultima=None), **k)
def datos():
    F = copy.deepcopy(ns['FICHAS'])
    for x in F: x.update(historial=[], camino_conectado=True, pisos=[])
    H = next(x for x in F if x['prefijo'] == 'HELP'); B = next(x for x in F if x['prefijo'] == 'HELPBCN')
    H['ciudad'] = 'Valencia'; H['pisos'] = [P('CE10_21', 'Calle de Ensayo 10, 2-1, 46010, Valencia', calle='Calle de Ensayo 10', puerta='2-1', ordenes=3, ultima='2026-12-14T10:00:00Z'), P('CE11', 'Calle de Ensayo 11, Valencia', 'pendiente'), P('CE12_1', 'Calle de Ensayo 12, 1, 46010, Valencia', 'propietaria'), P('CE13', 'Calle de Ensayo 13, 46010, Valencia', 'baja', baja_desde='2026-12-20')]
    B['pisos'] = [P('EN1_2', 'C. Ensayo 1, 2º, 08002', localidad='Barcelona', sociedad_nif='A1')]
    return F, H
def prueba(b, ancho, cap):
    F, H = datos(); L, E, modo = [], [], {}; cx = b.new_context(viewport=dict(width=ancho, height=900)); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if '/rpc/' not in u: return route.abort()
        n = u.rsplit('/', 1)[1]
        if n in ('amj_admin_piso_cambiar', 'amj_admin_ficha_deshacer'):
            a = route.request.post_data_json; L.append((n, a))
            if modo.get('error'): return route.fulfill(status=400, json=dict(message=modo['error']))
            if a['p_guardar'] and n.endswith('piso_cambiar'):
                H['pisos'].append(P(a['p_codigo'], 'Calle Nueva 5, 3-2, 46011, Valencia')); H['historial'].insert(0, dict(id=a['p_id'], dato='piso', codigo=a['p_codigo'], antes='No estaba', despues='Calle Nueva 5, 3-2, 46011, Valencia · Activo', vale_desde='2026-12-23', soporte=a['p_soporte'], en='2026-12-23T13:00:00Z', por='Antonio', deshecho_en=None))
            return route.fulfill(json=dict(guardado=a['p_guardar'], id=a['p_id'], antes='No estaba', despues='Calle Nueva 5 · Activo', efecto=[dict(area='Órdenes', texto='Se podrá elegir al crear una orden'), dict(area='Airtable', texto='Se creará su ficha sola')], revision='r1'))
        return route.fulfill(json={'amj_admin_ficha_clientes': F, 'amj_client_properties': []}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+36e5,email:'e@e.invalid'}))")
    foto = lambda n, q=None: OUT and (q or p).screenshot(path=OUT / f'{cap}-{n}.png')
    for base in ('', 'beta/'):
        p.goto(BASE + base + '?seccion=clientes&cliente=HELPHOUSING'); p.evaluate("document.querySelector('.nav[data-sec=clientes]').click()"); p.wait_for_selector('.fcb')
        p.locator('[role=tab]', has=p.locator('.nombre-corto', has_text=re.compile('^HELPHOUSING$'))).click(); p.wait_for_selector('.pz'); t = p.locator('#obody').inner_text()
        assert 'Pisos · 3' in t and 'De baja · 1 piso' in t and 'De baja desde el 20/12/2026' in t and '3 órdenes' in t and 'Avisar antes a la propietaria' in t, t[-1500:]
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), 'la página desborda'
    p.locator('.pzc').scroll_into_view_if_needed(); foto('lista'); D = p.locator('#fcd'); go = D.locator('.go'); n0 = len(L)
    p.get_by_role('button', name='Añadir piso').click(); D.wait_for(); assert 'De baja' not in D.get_by_label('Estado').inner_text(); D.get_by_label('Calle y número').fill('Avenida del Ensayo Nuevo 5'); D.get_by_label('Piso y puerta').fill('3-2'); assert D.get_by_label('Código', exact=True).input_value() == 'EN5_32', D.get_by_label('Código', exact=True).input_value()
    p.wait_for_timeout(600); assert len(L) == n0, 'sin código postal no pregunta al servidor'; D.get_by_label('Código postal').fill('46011'); p.wait_for_timeout(700); a = L[-1][1]
    assert a['p_accion'] == 'alta' and a['p_codigo'] == 'EN5_32' and a['p_valor'] == dict(calle='Avenida del Ensayo Nuevo 5', puerta='3-2', cp='46011', ciudad='Valencia', estado='activo') and not a['p_guardar'], a; assert go.is_disabled()
    D.get_by_label('Código', exact=True).fill('ENS5_32'); D.get_by_label('Piso y puerta').fill('3-3'); p.wait_for_timeout(600); assert L[-1][1]['p_codigo'] == 'ENS5_32', 'el código escrito a mano se respeta'; foto('alta')
    modo['error'] = 'CODIGO_REPETIDO'; D.get_by_label('Ciudad').fill('València'); p.wait_for_timeout(700); assert 'ya existe en AMJ' in D.inner_text() and go.is_disabled(); modo.clear(); D.get_by_label('Ciudad').fill('Valencia'); p.wait_for_timeout(700)
    D.get_by_label('Quién lo pide').fill('Correo del 23/12'); go.click(); D.wait_for(state='detached'); assert L[-1][1]['p_guardar'] and L[-1][1]['p_revision'] == 'r1'; p.wait_for_timeout(400); t = p.locator('#obody').inner_text(); assert 'Piso ENS5_32: No estaba → Calle Nueva 5' in t and 'Pisos · 4' in t
    p.get_by_role('button', name='Deshacer Piso ENS5_32').click(); D.locator('.fcdf').first.wait_for(); assert L[-1][0] == 'amj_admin_ficha_deshacer'; D.get_by_role('button', name='Cancelar').click()
    n0 = len(L); p.get_by_role('button', name='Cambiar el piso CE10_21').click(); p.wait_for_timeout(600); assert len(L) == n0, 'sin cambios no pregunta'; D.get_by_label('Estado').select_option('baja'); p.wait_for_timeout(700); assert L[-1][1]['p_valor'] == dict(estado='baja') and L[-1][1]['p_accion'] == 'cambio', L[-1]
    modo['error'] = 'PISO_CON_ORDENES_ABIERTAS'; D.get_by_label('Código postal').fill('46012'); p.wait_for_timeout(700); assert 'tiene una orden sin cerrar' in D.inner_text() and L[-1][1]['p_valor']['calle'] == 'Calle de Ensayo 10'; foto('orden-abierta'); modo.clear(); D.get_by_role('button', name='Cancelar').click()
    p.get_by_role('button', name='Cambiar el piso CE11').click(); D.get_by_label('Estado').select_option('activo'); p.wait_for_timeout(700); assert L[-1][1]['p_valor'] == dict(estado='activo'), 'sin código postal también se puede abrir'; D.get_by_role('button', name='Cancelar').click()
    p.get_by_role('button', name='Listado para imprimir o PDF').click(); Z = p.locator('#pzl'); Z.wait_for(); t = Z.inner_text(); assert 'Listado de inmuebles' in t and '4 inmuebles' in t and 'CE13' not in t and 'CE12_1 *' in t and 'CE11 **' in t and 'ASSET MAINTENANCE JUST IN TIME' in t; assert Z.evaluate('e=>e.scrollWidth<=e.clientWidth+1'), 'el listado desborda'; foto('listado')
    if ancho > 700 and OUT: p.pdf(path=str(OUT / 'listado.pdf'), format='A4', margin=dict(top='14mm', bottom='14mm', left='19mm', right='19mm'))
    Z.get_by_role('button', name='Cerrar').click(); assert Z.count() == 0
    p.locator('[role=tab]', has=p.locator('.nombre-corto', has_text=re.compile('^HELPBCN$|Barcelona'))).click(); p.get_by_role('button', name='Cambiar el piso EN1_2').click(); assert D.get_by_label('Calle y número').input_value() == 'C. Ensayo 1, 2º'; D.get_by_label('Factura los materiales a').select_option('B1'); p.wait_for_timeout(700); assert L[-1][1]['p_valor'] == dict(sociedad='B1'), L[-1]; D.get_by_role('button', name='Cancelar').click()
    assert not E, E; cx.close()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); prueba(b, 1360, 'pc'); prueba(b, 390, 'movil'); b.close()
print('PASA: pisos, alta, cambio, historial y listado; ordenador y móvil, Panel principal y beta.')

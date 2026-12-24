"""Presupuestos por aprobar (AMJ-ARQ-007): lista, anotar sí, no y pedida, extra sin orden, ficha, alerta y deshacer. Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/presupuestos-por-aprobar.py [carpeta para capturas]"""
import mimetypes, pathlib, re, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; BASE = 'https://19732607.github.io/amj-panel/'
I = lambda n: f'00000000-0000-4000-8000-000000000{n}'; X = '00000000-0000-4000-9000-000000000001'
orden = lambda ref, d, fin: dict(id=I(ref), reference=ref, revision=3, status='completed', service='Mantenimiento general', description=d, address='Calle de Ensayo 1', locality='Barcelona', customer_kind='company', customer_name='Cliente', technician_name='Técnico', technician_id=I(900), created_at=fin, started_at=fin, finished_at=fin, report='Informe.')
def prueba(b, ancho, cap):
    O = [orden(621, 'HELPBCN-TRA13_22 | Revisar caldera', '2026-12-18T11:00:00Z'), orden(577, 'ENSO-SVM172_519 | Aire', '2026-12-11T11:00:00Z'), orden(658, 'ENSO-PX13_49 | Caldera', '2026-12-21T11:00:00Z'), orden(593, 'HELPBCN-SP22_4 | Termo', '2026-12-16T11:00:00Z'), orden(700, 'ENSO-A1 | Grifo', '2026-12-20T11:00:00Z')]
    C = lambda ref, pre, piso, g, t, imp, **k: dict(dict(orden=I(ref) if ref else None, extra=None, ref=ref, prefijo=pre, cliente='HELPHOUSING Barcelona' if pre == 'HELPBCN' else pre, piso=piso, desde='2026-12-18T11:00:00Z', grupo=g, texto=t, importe=imp, nota=None, extra_importe=None, por_escrito=pre == 'HELPBCN', tipo='trabajo', cerrada=False, por_hacer=False, respuesta=None, aprobado=None, historial=[]), **k)
    AP = dict(hoy='2026-12-24', dias_espera=7, clientes=[dict(prefijo='HELPBCN', por_escrito=True, limite=150), dict(prefijo='ENSO', por_escrito=False, limite=None)], compras=[dict(cliente='HELPHOUSING Barcelona', prefijo='HELPBCN', limite=150, gastado=54.83, quedan=95.17)], finance=[dict(orden=I(593), ref=593, numero='PRE-2026-00001', estado='convertido', importe=850)],
        casos=[C(621, 'HELPBCN', 'TRA13_22', 'espera', 'Válvula y sonda', 224.59, tipo='material'), C(577, 'ENSO', 'SVM172_519', 'pedir', 'Sustituir el aire', None, por_hacer=True), C(658, 'ENSO', 'PX13_49', 'extra', 'Calentador', 180, extra_importe=180), C(None, 'HELPHOUSING', None, 'extra', 'reparación lavadora', 160, extra=X, extra_importe=160, nota='autorización laura WHATSAPP')])
    PD = dict(dias=3, dias_espera=7, pendientes=[dict(id=I(621), ref=621, prefijo='HELPBCN', cliente='HELPHOUSING Barcelona', piso='TRA13_22', visita='2026-12-18T11:00:00Z', dias=6, texto='Revisión urgente.', fallida=False, abierto=True, resuelto=None, espera='2026-12-24T08:00:00Z', aprobada=None, en_id=None, propuesta=None, intento=None, ordenes=[], mismos=[], historial=[])])
    VIG = [dict(clave=k, detalle=d, desde='2026-12-24T08:00:00Z', visto='2026-12-24T09:00:00Z') for k, d in (('aprobacion:AMJ-658', 'AMJ-658 · ENSO: extra de 180,00 € sin aprobación'), ('aprobacion:' + X, 'HELPHOUSING: extra de 160,00 € sin aprobación'))]; L, E, modo = [], [], {}
    cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block'); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    des = lambda a: {'pedida': 'Esperando al cliente', 'aprobada': 'Aprobado', 'rechazada': 'No aprobado'}[a['p_estado']] + (f" · {a['p_importe']} €" if a['p_importe'] else '')
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if '/rpc/' not in u: return route.abort()
        n = u.rsplit('/', 1)[1]; a = route.request.post_data_json or {}
        if modo.get('viejo') and n == 'amj_admin_aprobaciones': return route.fulfill(status=404, json=dict(message='no existe'))
        if n in ('amj_admin_aprobacion_guardar', 'amj_admin_aprobacion_deshacer'):
            L.append((n, a))
            if modo.get('error') and (a['p_guardar'] or modo.get('ver')): return route.fulfill(status=400, json=dict(message=modo['error']))
            if n.endswith('guardar'):
                c = next((c for c in AP['casos'] if (c['orden'] == a['p_orden'] if a['p_orden'] else c['extra'] == a['p_extra'])), None); d = des(a)
                if a['p_guardar']:
                    if not c: c = C(700, 'ENSO', 'A1', 'nada', '', None); AP['casos'].append(c)
                    for h in c['historial']: h['vigente'] = False
                    c.update(grupo={'pedida': 'espera', 'aprobada': 'aprobado', 'rechazada': 'rechazado'}[a['p_estado']], texto=a['p_concepto'], importe=a['p_importe'])
                    c['historial'].insert(0, dict(id=a['p_id'], estado=a['p_estado'], despues=d, concepto=a['p_concepto'], quien=a['p_quien'], dia=a['p_dia'], medio=a['p_medio'], prueba=a['p_prueba'], motivo=a['p_motivo'], en='2026-12-24T09:00:00Z', por='Antonio', deshecho_en=None, vigente=True, usada=False))
                    if c['ref'] == 621: PD['pendientes'][0].update(espera=None, aprobada='2026-12-24T09:00:00Z' if a['p_estado'] == 'aprobada' else None)
            else:
                c = next(c for c in AP['casos'] if any(h['id'] == a['p_id'] for h in c['historial'])); d = 'Sin aprobación anotada'
                if a['p_guardar']: c['historial'][0].update(deshecho_en='2026-12-24T09:10:00Z', vigente=False); c['grupo'] = 'extra' if c['extra_importe'] else 'espera'
            return route.fulfill(json=dict(guardado=a['p_guardar'], id=a['p_id'], antes='Sin aprobación anotada', despues=d, efecto=[dict(area='FINANCE', texto='El extra ya se puede facturar')], revision='r1'))
        return route.fulfill(json={'amj_admin_orders': O if not a.get('p_before') else [], 'amj_admin_aprobaciones': AP, 'amj_admin_pendientes': PD, 'amj_admin_vigilancia': VIG, 'amj_admin_ingresos': dict(fijos=[], extras=[], meses=[], cobros=[])}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+9e6,email:'a@b.c'}))")
    foto = lambda n: OUT and p.screenshot(path=str(OUT / f'apr-{cap}-{n}.png'), full_page=True)
    def abre(base, sec): p.goto(BASE + base); p.wait_for_timeout(1200); p.evaluate(f"document.querySelector('.nav[data-sec={sec}]').click()"); p.wait_for_timeout(500)
    D = p.locator('#fcd'); go = D.locator('.go'); dr = p.locator('#dr'); t = p.locator('#obody'); F = lambda n: D.get_by_label(re.compile('^' + n)).first
    cabe = lambda: p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    modo['viejo'] = 1; p.goto(BASE); p.wait_for_timeout(1200); assert p.locator('#navap').evaluate("e=>getComputedStyle(e).display==='none'"), 'sin la función del servidor no aparece la sección'; assert not E, E; modo.clear()
    for base in ('beta/', ''):
        abre(base, 'aprobaciones'); x = t.inner_text()
        for y in (r'1\s*esperan respuesta', r'1\s*falta pasar', r'2\s*extras sin', r'54,83 €\s*gastados', r'95,17 €\s*quedan'): assert re.search(y, x), (y, x)
        assert 'Nota: autorización laura WHATSAPP' in x and 'falta el importe' in x and '224,59' in x; assert cabe(), 'la página desborda'; foto('lista' + base[:4])
        abre(base, 'alertas'); assert 'AMJ-658' in t.inner_text()
        if base: t.locator('.ali', has_text='AMJ-658').first.click(); t.get_by_role('button', name='Anotar la respuesta del cliente').click(); D.wait_for(); D.get_by_role('button', name='Cancelar').click()
    # Barcelona: solo por escrito, y material aparte del trabajo
    abre('', 'aprobaciones'); t.get_by_role('button', name='Anotar respuesta de AMJ-621').click(); D.wait_for(); n0 = len(L); p.wait_for_timeout(600); assert len(L) == n0 and go.is_disabled(), 'sin elegir no pregunta'
    F('Respuesta').select_option('aprobada'); p.wait_for_timeout(700); a = L[-1][1]; assert (a['p_tipo'], a['p_importe'], a['p_guardar'], a['p_extra'], a['p_orden']) == ('material', 224.59, False, None, I(621)), a
    assert F('Por dónde').locator('option:not([disabled])').count() == 2 and 'Obligatoria' in D.inner_text(); assert D.evaluate('e=>e.scrollWidth<=e.clientWidth+1'), 'la ventana desborda'; foto('ventana')
    modo['error'] = 'FALTA_PRUEBA'; go.click(); p.wait_for_timeout(400); assert 'el contrato lo exige' in D.inner_text(); modo.clear(); F('Quién').fill('Mafer'); F('Prueba').fill('correo del 24/12'); p.wait_for_timeout(700); go.click(); D.wait_for(state='detached'); p.wait_for_timeout(500)
    a = L[-1][1]; assert a['p_guardar'] and a['p_revision'] == 'r1' and (a['p_quien'], a['p_medio'], a['p_prueba'], a['p_dia']) == ('Mafer', 'correo', 'correo del 24/12', '2026-12-24'), a; x = t.inner_text(); assert 'Contestados' in x and 'Mafer · 24/12/2026 · Correo · correo del 24/12' in x, x
    t.get_by_role('button', name='AMJ-621', exact=True).click(); x = dr.inner_text(); assert 'Presupuesto aprobado por el cliente' in x and 'Aprobado, falta la visita' in x, x; foto('ficha'); dr.get_by_role('button', name='Resolver').click(); D.wait_for(); assert 'Esperando' not in ' '.join(F('Cómo').locator('option').all_inner_texts()); D.get_by_role('button', name='Cancelar').click()
    dr.get_by_role('button', name='Deshacer').click(); D.wait_for(); p.wait_for_timeout(500); assert go.is_disabled(); D.get_by_label('Motivo').fill('Era otra orden'); go.click(); D.wait_for(state='detached'); p.wait_for_timeout(500); assert L[-1][0].endswith('deshacer') and 'Deshecho el' in dr.inner_text(); dr.get_by_role('button', name='Cerrar').click()
    # extra sin orden, ya pedida, no aprobada
    abre('', 'aprobaciones'); t.get_by_role('button', name='Anotar aprobación de reparación lavadora').click(); D.wait_for(); F('Respuesta').select_option('aprobada'); F('Por dónde').select_option('whatsapp'); F('Quién').fill('Laura'); p.wait_for_timeout(700); assert D.get_by_label('Qué aprueba').count() == 0; go.click(); D.wait_for(state='detached'); p.wait_for_timeout(400); a = L[-1][1]; assert a['p_orden'] is None and a['p_extra'] == X and a['p_importe'] == 160, a
    abre('', 'alertas'); assert 'HELPHOUSING: extra' not in t.inner_text() and 'AMJ-658' in t.inner_text(), 'la alerta contestada desaparece al momento'
    abre('', 'aprobaciones'); t.get_by_role('button', name='Anotar aprobación de AMJ-577').click(); D.wait_for(); F('Respuesta').select_option('aprobada'); p.wait_for_timeout(600); assert 'importe' in D.inner_text() and go.is_disabled(), 'sí sin importe: no'; D.get_by_label('Importe').fill('575'); D.get_by_label('¿Está hecho').select_option('1'); p.wait_for_timeout(700); assert L[-1][1]['p_hecho'] is True and L[-1][1]['p_importe'] == 575; D.get_by_label('Importe').fill(''); F('Respuesta').select_option('pedida'); p.wait_for_timeout(700); assert L[-1][1]['p_hecho'] is False and not F('Quién').is_visible() and L[-1][1]['p_quien'] is None and L[-1][1]['p_importe'] is None; go.click(); D.wait_for(state='detached'); p.wait_for_timeout(400)
    t.get_by_role('button', name='Anotar respuesta de AMJ-577').click(); D.wait_for(); F('Respuesta').select_option('rechazada'); F('Quién').fill('Ana'); p.wait_for_timeout(700); assert go.is_disabled(), 'no aprobarlo pide el motivo'; D.get_by_label('Nota o motivo').fill('Lo hace su seguro'); go.click(); D.wait_for(state='detached'); p.wait_for_timeout(400); x = t.inner_text(); assert 'No aprobado' in x and 'Lo hace su seguro' in x, x; foto('contestados'); assert cabe()
    # ficha: cualquier orden de cliente; la que se lleva en FINANCE, solo se enseña
    abre('', 'ordenes'); fila = lambda ref: p.locator('#sec-ordenes tr', has_text=f'AMJ-{ref}').first.click(); fila(700); assert 'No hay ninguna anotada.' in dr.inner_text() and dr.get_by_role('button', name='Anotar aprobación de AMJ-700').count() == 1; dr.get_by_role('button', name='Cerrar').click(); fila(593); x = dr.inner_text(); assert 'Presupuesto PRE-2026-00001' in x and 'Aprobado y pasado a FINANCE' in x and dr.get_by_role('button', name='Anotar').count() == 0, x
    modo.update(error='YA_FACTURADO', ver=1); dr.get_by_role('button', name='Cerrar').click(); fila(658); dr.get_by_role('button', name='Anotar aprobación de AMJ-658').click(); D.wait_for(); F('Respuesta').select_option('aprobada'); p.wait_for_timeout(700); assert 'Ya está facturado' in D.inner_text() and go.is_disabled()
    assert not E, E; cx.close()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); prueba(b, 1360, 'pc'); prueba(b, 390, 'movil'); b.close()
print('PASA: presupuestos por aprobar: lista, sí, no, pedida, extra sin orden, ficha, alerta y deshacer; ordenador y móvil, Panel principal y beta.')

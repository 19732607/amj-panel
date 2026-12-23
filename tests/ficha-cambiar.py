"""Cambiar y deshacer datos de la ficha (AMJ-ARQ-002). Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/ficha-cambiar.py [carpeta para capturas]"""
import copy, importlib.util, json, mimetypes, pathlib, re, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
fuente = (R / 'tests/ficha-cliente.py').read_text().split('def prueba(')[0]; ns = {'__file__': str(R / 'tests/ficha-cliente.py')}; exec(fuente, ns); BASE = ns['BASE']
def datos():
    F = copy.deepcopy(ns['FICHAS'])
    for x in F: x.update(historial=[], camino_conectado=x['codigo'] != 'ENSO')
    for i, q in enumerate(F[0]['contrato']['cuotas_finance']): q['id'] = f'f{i}'
    F[2]['contrato']['cuotas_finance'] = [dict(id='b1', concepto='Contrato · Barcelona', importe=2390, desde='2026-12-01')]
    return F
EFECTO = [dict(area='FINANCE', texto='Barcelona, 01/2027: 2.235,81 € → 2.390 €'), dict(area='FINANCE', texto='Barcelona, desde 02/2027: sin cuota → 2.390 €'), dict(area='Operación', texto='Admite órdenes de este cliente con fecha hasta el 30/06/2027'), dict(area='Vigilancia', texto='El aviso de fin de contrato saltará el 09/06/2027')]
def prueba(b, ancho, cap):
    F = datos(); L, E = [], []; modo = {}; cx = b.new_context(viewport=dict(width=ancho, height=900)); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if '/rpc/' not in u: return route.abort()
        n = u.rsplit('/', 1)[1]
        if n in ('amj_admin_ficha_cambiar', 'amj_admin_ficha_deshacer'):
            a = route.request.post_data_json; L.append((n, a))
            if modo.get('corte') and a['p_guardar']: return route.abort()
            if modo.get('error'): return route.fulfill(status=400, json=dict(message=modo['error']))
            if a['p_guardar']:
                if n.endswith('cambiar'): F[2]['contrato']['fin'] = a['p_valor'].get('fecha', F[2]['contrato']['fin']); F[2]['historial'].insert(0, dict(id=a['p_id'], dato=a['p_dato'], antes='29/01/2027', despues='30/06/2027', vale_desde=a['p_desde'], soporte=a['p_soporte'], por='Antonio', en='2026-12-23T13:00:00Z', deshecho_en=None))
                else: F[2]['contrato']['fin'] = '2027-01-29'; F[2]['historial'][0].update(deshecho_en='2026-12-23T13:05:00Z', deshecho_motivo=a['p_motivo'])
            return route.fulfill(json=dict(guardado=a['p_guardar'], id=a['p_id'], antes='29/01/2027', despues='30/06/2027', efecto=EFECTO, revision='rev-' + json.dumps(a.get('p_valor'))))
        return route.fulfill(json={'amj_admin_ficha_clientes': F, 'amj_client_properties': ns['PISOS']}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+36e5,email:'e@e.invalid'}))")
    p.goto(BASE + 'beta/?seccion=clientes&cliente=HELPBCN'); p.evaluate("document.querySelector('.nav[data-sec=clientes]').click()"); p.wait_for_selector('.fcb')
    tab = lambda n: p.locator('[role=tab]', has=p.locator('.nombre-corto', has_text=re.compile(f'^{n}$'))).click(); D = p.locator('#fcd'); foto = lambda n: OUT and p.screenshot(path=OUT / f'{cap}-{n}.png')
    B = lambda n: p.get_by_role('button', name='Cambiar ' + n, exact=True)
    assert B('Inicio').count() == 0, 'el inicio ya fijado no se cambia'
    B('Fin').click(); D.wait_for(); assert 'Sin fecha de fin' not in D.inner_text(); go = D.locator('.go'); D.locator('.fcdf').first.wait_for()
    D.locator('input[type=date]').fill('2027-06-30'); p.wait_for_timeout(700); assert L[-1][1]['p_valor'] == dict(fecha='2027-06-30') and not L[-1][1]['p_guardar']; assert go.is_disabled(), 'sin acuerdo no se guarda'
    n = len(L); D.get_by_label('Acuerdo que lo respalda').fill('Correo del cliente del 20/01'); p.wait_for_timeout(600); assert len(L) == n, 'escribir el acuerdo no repite la simulación'; t = D.inner_text(); assert '2.235,81 € → 2.390 €' in t and 'Operación' in t and 'No se toca' in t; foto('cambiar')
    assert D.evaluate('e=>e.scrollWidth<=e.clientWidth+1'), 'la ventana desborda'
    p.wait_for_timeout(16500 if ancho > 700 else 100); assert D.is_visible() and D.locator('input[type=date]').input_value() == '2027-06-30', 'el refresco no borra lo escrito'
    modo['error'] = 'DEJA_DATOS_DISTINTOS'; go.click(); p.wait_for_timeout(300); assert 'dos áreas quedarían con datos distintos' in D.inner_text() and D.is_visible(); modo['corte'] = True; go.click(); p.wait_for_timeout(300); assert 'no sabemos si se ha guardado' in D.inner_text() and go.is_enabled(); modo.clear()
    v = [a for _, a in L if not a['p_guardar']][-1]; go.click(); D.wait_for(state='detached'); g = L[-1][1]; assert g['p_guardar'] and g['p_id'] == v['p_id'] and g['p_revision'] == 'rev-' + json.dumps(v['p_valor']) and g['p_soporte'].startswith('Correo'), g
    p.wait_for_timeout(300); t = p.locator('#obody').inner_text(); assert '30/06/2027' in t and 'Fin de contrato: 29/01/2027 → 30/06/2027' in t; p.locator('.fch1').first.scroll_into_view_if_needed(); foto('historial')
    p.get_by_role('button', name='Deshacer Fin de contrato').click(); D.wait_for(); D.locator('.fcdf').first.wait_for(); assert D.locator('.go').is_disabled(); D.get_by_label('Motivo').fill('Fecha equivocada'); D.locator('.go').click(); D.wait_for(state='detached'); assert L[-1][0].endswith('deshacer') and L[-1][1]['p_guardar']
    p.wait_for_timeout(300); assert 'Deshecho el' in p.locator('#obody').inner_text() and p.get_by_role('button', name='Deshacer Fin de contrato').count() == 0
    B('Calendario de informes').click(); D.get_by_label('Informe de trabajos').select_option('semanal'); D.get_by_label('Informe de materiales').select_option('quincenal'); D.get_by_label('Informe de cierre').select_option('mensual'); p.wait_for_timeout(700); assert L[-1][1]['p_valor'] == dict(servicio='semanal', materiales='quincenal', cierre_mensual='mensual'); D.get_by_role('button', name='Cancelar').click()
    tab('ENSO'); B('Avisos al mes').click(); assert D.locator('input[type=checkbox]').is_checked() and D.locator('select').count() == 1; D.locator('input[type=checkbox]').uncheck(); D.locator('input[type=text]').first.fill('60'); p.wait_for_timeout(700); a = L[-1][1]; assert a['p_valor'] == dict(numero=60) and a['p_desde'].endswith('-01'), a; p.keyboard.press('Escape'); assert D.count() == 0
    B('Cuota mensual').click(); assert D.get_by_label('Madrid').input_value() == '2000'; D.get_by_label('Madrid').fill('2.100,50'); p.wait_for_timeout(700); a = L[-1][1]; assert a['p_valor']['cuotas'][0] == dict(fijo='f0', importe=2100.5) and len(a['p_valor']['cuotas']) == 2, a; foto('cuota'); n = len(L); D.get_by_label('Madrid').fill('dos mil'); p.wait_for_timeout(600); assert len(L) == n and D.locator('.go').is_disabled() and 'número válido' in D.inner_text(); D.get_by_role('button', name='Cancelar').click()
    B('Aviso «técnico en camino»').click(); assert D.locator('input[type=email]').count() == 0 and 'solo está conectado para HELPHOUSING' in D.inner_text(); D.get_by_role('button', name='Cancelar').click()
    modo['error'] = 'CAMBIA_HISTORICO'; tab('HELPHOUSING'); B('Plazo de urgencia').click(); D.locator('input[type=text]').first.fill('5'); p.wait_for_timeout(700); assert 'cambiaría mediciones' in D.inner_text() and D.locator('.go').is_disabled(); assert not E, E; cx.close()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); prueba(b, 1360, 'pc'); prueba(b, 390, 'movil'); b.close()
print('PASA: cambiar, vista previa, guardar, historial y deshacer; ordenador y móvil.')

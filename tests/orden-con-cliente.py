"""Orden siempre con cliente (AMJ-ARQ-005): corregir desde la ficha y la alerta, deshacer, y «Nueva orden» para particular o interna. Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/orden-con-cliente.py [carpeta para capturas]"""
import copy, mimetypes, pathlib, re, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
ns = {'__file__': str(R / 'tests/ficha-cliente.py')}; exec((R / 'tests/ficha-cliente.py').read_text().split('def prueba(')[0], ns); BASE = 'https://19732607.github.io/amj-panel/'
orden = lambda i, ref, d, dir_, st='completed': dict(id=f'00000000-0000-4000-8000-0000000000{i:02d}', reference=ref, revision=3, status=st, service='Mantenimiento general', description=d, address=dir_, locality='Barcelona', customer_kind='company', customer_name='AMJ', technician_name='Técnico Ejemplo', technician_id='t1', created_at='2026-12-21T07:00:00Z', started_at='2026-12-21T08:20:00Z', finished_at='2026-12-21T08:39:00Z', preferred_date='2026-12-21', preferred_time='09:00', proposed_time=None, confirmed_time=None, report='')
def prueba(b, ancho, cap):
    O = [orden(1, 901, 'Recoger llaves en la OFICINA', 'Plaza Ejemplo 18'), orden(2, 902, 'AMJ-PARTICULAR | Grifo roto', 'Calle Mayor 3'), orden(3, 903, 'ENSO-W4 | Luz', 'Calle de Ensayo 4'), orden(4, 904, 'HELP-H6_23 | Cortinas', 'Calle de Ensayo 6')]
    OC = [dict(id=O[0]['id'], ref=901, clase='sin_cliente', prefijo=None, piso=None, corregible=True, historial=[]), dict(id=O[1]['id'], ref=902, clase='particular', prefijo=None, piso=None, corregible=True, contacto='Persona Ejemplo', historial=[]), dict(id=O[3]['id'], ref=904, clase='contrato', prefijo='HELP', piso='H6_23', corregible=False, historial=[])]
    F = copy.deepcopy(ns['FICHAS']); [x.update(historial=[], alta_clientes=True, pisos=[dict(codigo='PR18_OFI', direccion='Plaza Ejemplo 18, 2', localidad='Barcelona', estado='activo'), dict(codigo='VIE1', direccion='Vieja 1', localidad='Barcelona', estado='baja')]) for x in F]; P0 = next(x for x in F if x['prefijo'] == 'HELPBCN')
    VIG = [dict(clave='aviso_op_sin_cliente:AMJ-901', detalle='AMJ-901 · sin cliente: No tiene cliente', desde='2026-12-23T07:00:00Z', visto='2026-12-23T07:00:00Z')]; L, E, modo = [], [], {}
    cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block'); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if '/rpc/' not in u: return route.abort()
        n = u.rsplit('/', 1)[1]; a = route.request.post_data_json or {}
        if modo.get('viejo') and n in ('amj_admin_ordenes_cliente',): return route.fulfill(status=404, json=dict(message='no existe'))
        if n in ('amj_admin_orden_cliente', 'amj_admin_orden_cliente_deshacer'):
            L.append((n, a))
            if modo.get('error'): return route.fulfill(status=400, json=dict(message=modo['error']))
            if a['p_guardar'] and n.endswith('cliente'): OC[0].update(clase='contrato', prefijo=a['p_cliente'], piso=a['p_piso'], corregible=False, historial=[dict(id=a['p_id'], antes='Sin cliente', despues='HELPHOUSING Barcelona · HELPBCN-PR18_OFI', soporte=a['p_soporte'], en='2026-12-23T19:00:00Z', por='AMJ', deshecho_en=None)]); VIG.clear()
            if a['p_guardar'] and n.endswith('deshacer'): OC[0].update(clase='sin_cliente', prefijo=None, piso=None, corregible=True); OC[0]['historial'][0]['deshecho_en'] = '2026-12-23T19:10:00Z'
            return route.fulfill(json=dict(guardado=a['p_guardar'], id=a['p_id'], antes='Sin cliente', despues='HELPHOUSING Barcelona', efecto=[dict(area='Cupo', texto='HELPHOUSING Barcelona, 12/2026: queda en 30 de 100 avisos')], revision='r1'))
        if n in ('amj_admin_crear_orden_libre', 'amj_admin_crear_orden'): L.append((n, a)); return route.fulfill(json=dict(id=a['p_event'], reference=950, status='pending_review', replayed=False))
        return route.fulfill(json={'amj_admin_orders': O if not a.get('p_before') else [], 'amj_admin_ordenes_cliente': OC, 'amj_admin_ficha_clientes': F, 'amj_admin_vigilancia': VIG, 'amj_admin_pisos': [dict(codigo='PR18_OFI', direccion='Plaza Ejemplo 18', localidad='Barcelona', estado='activo')],
            'amj_admin_payouts': [dict(reference=x['reference'], technician='Técnico Ejemplo', finished_at=x['finished_at'], labor_total=19.36, materials_total=0, labor_paid=0, materials_paid=0) for x in O], 'amj_admin_ingresos': dict(fijos=[], extras=[], meses=[], cobros=[])}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+36e5,email:'e@e.invalid'}))")
    foto = lambda n: OUT and p.screenshot(path=OUT / f'{cap}-{n}.png')
    D = p.locator('#fcd'); go = D.locator('.go'); dr = p.locator('#dr')
    fila = lambda t: p.locator('#sec-ordenes tr', has_text=t).first
    def abre(base, sec='ordenes'):
        p.goto(BASE + base); p.wait_for_function("document.querySelectorAll('#sec-ordenes').length&&/al día/.test(document.body.innerText)")
        if sec == 'ordenes': p.evaluate("[...document.querySelectorAll('#views .v')].find(e=>e.textContent.startsWith('Todas')).click()")
        else: p.evaluate(f"document.querySelector('.nav[data-sec={sec}]').click()")
        p.wait_for_timeout(200)
    modo['viejo'] = 1; abre(''); assert 'Sin cliente' not in fila('AMJ-901').inner_text(), fila('AMJ-901').inner_text(); fila('AMJ-901').click(); assert dr.get_by_role('button', name='Elegir de quién es').count() == 0, 'sin servidor nuevo, todo como antes'; modo.clear()
    for base in ('beta/', ''):
        abre(base); x = [fila(f'AMJ-90{k}').inner_text() for k in (1, 2, 3)]; assert 'Sin cliente' in x[0] and 'Particulares' in x[1] and 'AMJ-PARTICULAR' not in x[1] and 'ENSO' in x[2] and 'Particulares' not in x[2], x; y = fila('AMJ-904').inner_text(); assert 'Cortinas' in y and '| Cortinas' not in y, y
        if not base: fila('AMJ-902').click(); p.wait_for_timeout(400); assert 'Persona Ejemplo' in dr.inner_text(); dr.get_by_role('button', name='Cerrar').click()
        abre(base, 'alertas'); t = p.locator('#obody'); assert 'AMJ-901' in t.inner_text()
        if base: t.locator('.ali', has_text='AMJ-901').first.click(); t.get_by_role('button', name='Elegir de quién es').click(); D.wait_for(); D.get_by_role('button', name='Cancelar').click()
        else: t.locator('tr.r', has_text='AMJ-901').first.click(); dr.get_by_role('button', name='Elegir de quién es').click()
    D.wait_for(); p.wait_for_timeout(500); assert not L, 'sin elegir no pregunta al servidor'; G = lambda n: D.get_by_label(re.compile('^' + n)).first
    G('Cliente').select_option('HELPBCN'); assert G('Piso o lugar').locator('option').count() == 2, 'el piso de baja no sale'; G('Piso o lugar').select_option('PR18_OFI'); p.wait_for_timeout(600)
    a = L[-1][1]; assert (a['p_clase'], a['p_cliente'], a['p_piso'], a['p_orden'], a['p_guardar']) == ('contrato', 'HELPBCN', 'PR18_OFI', O[0]['id'], False), a; assert '30 de 100' in D.inner_text() and 'el pago al técnico' in D.inner_text() and go.is_disabled(); foto('corregir')
    G('Para quién es').select_option('interna'); p.wait_for_timeout(600); assert not G('Cliente').is_visible() and not G('Piso o lugar').is_visible(), 'interna no pide piso'; a = L[-1][1]; assert (a['p_clase'], a['p_cliente'], a['p_piso']) == ('interna', None, None), a
    modo['error'] = 'INFORME_YA_ENVIADO'; G('Para quién es').select_option('contrato'); p.wait_for_timeout(600); assert 'ya se envió al cliente' in D.inner_text() and go.is_disabled(); modo.clear(); G('Para quién es').select_option('contrato'); p.wait_for_timeout(600)
    G('Por qué').fill('Llaves con Mafer'); go.click(); D.wait_for(state='detached'); p.wait_for_timeout(500); assert L[-1][1]['p_guardar'] and L[-1][1]['p_revision'] == 'r1'; t = dr.inner_text(); assert 'De quién es: HELPHOUSING' in t.replace('\n', ' ') or 'HELPBCN' in t, t; assert 'Sin cliente → HELPHOUSING Barcelona' in t and 'Llaves con Mafer' in t and dr.get_by_role('button', name='Elegir de quién es').count() == 0; foto('corregida')
    assert 'HELPBCN-PR18_OFI' in t; assert not p.locator('#obody tr.r', has_text='AMJ-901 · sin cliente').count(), 'la alerta desaparece'
    dr.get_by_role('button', name='Deshacer').click(); D.locator('.fcdf').first.wait_for(); D.get_by_label('Motivo').fill('Era un ensayo'); go.click(); D.wait_for(state='detached'); p.wait_for_timeout(500); assert 'Deshecho el' in dr.inner_text() and dr.get_by_role('button', name='Elegir de quién es').count() == 1
    dr.get_by_role('button', name='Cerrar').click(); p.evaluate("document.querySelector('.nav[data-sec=ingresos]').click()"); p.wait_for_timeout(500); t = p.locator('#obody').inner_text(); assert 'Órdenes fuera de contrato' in t and 'Particulares: 1 orden' in t and 'Sin cliente: 1 orden' in t and 'AMJ-901' in t, t[-1500:]; assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), 'la página desborda'; foto('finance')
    # nueva orden
    p.evaluate("AMJGestion.nuevaOrden()"); g = p.locator('#gx'); C = lambda n: g.get_by_label(re.compile('^' + n)).first; C('Para quién es').wait_for(); assert C('Piso o lugar').is_visible() and not C('Nombre').is_visible() and not C('Dirección').is_visible(); foto('nueva')
    C('Para quién es').select_option('particular'); assert not C('Piso o lugar').is_visible() and C('Nombre').is_visible(); C('Servicio').select_option('Fontanería'); C('Incidencia').fill('Grifo roto en la cocina'); n0 = len(L); g.get_by_role('button', name='Crear orden').click(); assert 'nombre y el teléfono' in g.inner_text() and len(L) == n0
    C('Nombre').fill('Persona Ejemplo'); C('Teléfono').fill('600 000 000'); g.get_by_role('button', name='Crear orden').click(); assert 'dirección y la localidad' in g.inner_text(); C('Dirección').fill('Calle Mayor 3, 2º'); C('Localidad').fill('Madrid'); foto('particular'); assert g.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
    g.get_by_role('button', name='Crear orden').click(); g.get_by_text('AMJ-950 creada').wait_for(); n, a = L[-1]; assert n == 'amj_admin_crear_orden_libre' and a['p_clase'] == 'particular' and a['p_nombre'] == 'Persona Ejemplo' and a['p_localidad'] == 'Madrid', a
    p.evaluate("AMJGestion.nuevaOrden()"); C('Para quién es').wait_for(); C('Para quién es').select_option('interna'); assert not C('Nombre').is_visible() and C('Dirección').is_visible(); C('Para quién es').select_option('contrato'); C('Cliente').select_option('HELPBCN'); p.wait_for_timeout(300); C('Piso o lugar').select_option('PR18_OFI'); C('Servicio').select_option('Fontanería'); C('Incidencia').fill('Grifo roto'); g.get_by_role('button', name='Crear orden').click(); g.get_by_text('AMJ-950 creada').wait_for(); assert L[-1][0] == 'amj_admin_crear_orden' and L[-1][1]['p_codigo'] == 'PR18_OFI', L[-1]
    assert not E, E; cx.close()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); prueba(b, 1360, 'pc'); prueba(b, 390, 'movil'); b.close()
print('PASA: orden siempre con cliente: corregir, alerta, deshacer, FINANCE y nueva orden; ordenador y móvil, Panel principal y beta.')

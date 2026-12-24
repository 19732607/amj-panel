"""Continuación de un pendiente (AMJ-ARQ-009): nueva visita, presupuesto, enlazar, quitar enlace y aviso al crear una orden. Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/continuacion.py [carpeta para capturas]"""
import mimetypes, pathlib, re, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; BASE = 'https://19732607.github.io/amj-panel/'
I = lambda n: f'00000000-0000-4000-8000-000000000{n}'
orden = lambda ref, d, st='completed': dict(id=I(ref), reference=ref, revision=3, status=st, service='Mantenimiento general', description=d, address='Calle de Ensayo 1', locality='Barcelona', customer_kind='company', customer_name='Cliente', technician_name='Técnico', technician_id=I(900), created_at='2026-12-09T11:00:00Z', started_at='2026-12-09T11:00:00Z' if st == 'completed' else None, finished_at='2026-12-09T12:00:00Z' if st == 'completed' else None, report='Informe.' if st == 'completed' else None)
def prueba(b, ancho, cap):
    O = [orden(491, 'HELPBCN-BL199_4D | Persiana'), orden(539, 'HELPBCN-PI32_E1 | Pintar'), orden(577, 'ENSO-SVM172_519 | Aire'), orden(541, 'HELPBCN-MO5_42 | Persiana'), orden(700, 'HELPBCN-MO5_42 | Otra cosa', 'scheduled'), orden(672, 'ENSO-B58_59 | Persiana'), orden(505, 'ENSO-C1 | Luz'), orden(701, 'ENSO-C1 | Luz', 'scheduled')]
    P = lambda ref, pre, piso, t, **k: dict(dict(id=I(ref), ref=ref, prefijo=pre, cliente=pre, piso=piso, visita='2026-12-09T12:00:00Z', dias=15, texto=t, fallida=False, abierto=True, resuelto=None, espera=None, aprobada=None, en_id=None, propuesta=None, intento=None, ordenes=[], mismos=[], historial=[], servicio='Mantenimiento general', sigue=None, candidatas=[]), **k)
    L = [P(491, 'HELPBCN', 'BL199_4D', 'Intervenir en la persiana.'), P(539, 'HELPBCN', 'PI32_E1', 'Pintar toda la habitación 3.'), P(577, 'ENSO', 'SVM172_519', 'Sustituir el aire.', aprobada='2026-12-24T09:00:00Z'), P(541, 'HELPBCN', 'MO5_42', 'Sustituir la persiana.', candidatas=[dict(id=I(700), ref=700, trabajo='Otra cosa')]), P(672, 'ENSO', 'B58_59', 'Persiana del salón.', espera='2026-12-24T09:00:00Z'), P(505, 'ENSO', 'C1', 'Cambiar la luz.', sigue=dict(enlace=I(801), id=I(701), ref=701, estado='scheduled', fecha='2026-12-28T09:00:00Z', tecnico='Aquilino', tipo='continua'))]
    AP = dict(hoy='2026-12-24', dias_espera=7, clientes=[dict(prefijo='HELPBCN', por_escrito=True, limite=150), dict(prefijo='ENSO', por_escrito=False, limite=None)], compras=[], finance=[], casos=[]); G, E, modo = [], [], {}
    ef = [dict(area='Orden', texto='La orden nueva queda enlazada'), dict(area='Cupo', texto='Cuenta como un aviso')]
    cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block'); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if '/rpc/' not in u: return route.fulfill(json=[]) if '/rest/v1/' in u else route.abort()
        n = u.rsplit('/', 1)[1]; a = route.request.post_data_json or {}
        if n.startswith('amj_admin_continuacion_'):
            G.append((n, a)); j = dict(guardado=a['p_guardar'], antes='Sin nueva visita', despues='Con nueva visita', efecto=ef, revision='r1')
            if a['p_guardar'] and n.endswith('crear'):
                j.update(id=I(702), reference=702, status='pending_assignment')
                for x in L:
                    if x['id'] in a['p_origenes']: x['sigue'] = dict(enlace=I(802), id=I(702), ref=702, estado='pending_assignment', fecha='2026-12-28T09:00:00Z', tecnico=None, tipo='continua')
            if a['p_guardar'] and n.endswith('deshacer'): next(x for x in L if x['ref'] == 505)['sigue'] = None
            return route.fulfill(json=j)
        if n in ('amj_admin_aprobacion_guardar', 'amj_admin_crear_orden'): G.append((n, a)); return route.fulfill(json=dict(guardado=False, efecto=ef, revision='r1', id=I(703), reference=703, status='pending_assignment'))
        ps = [{k: v for k, v in x.items() if k not in ('sigue', 'candidatas', 'servicio')} for x in L] if modo.get('viejo') else L
        return route.fulfill(json={'amj_admin_orders': O if not a.get('p_before') else [], 'amj_admin_pendientes': dict(dias=3, dias_espera=7, pendientes=ps), 'amj_admin_aprobaciones': AP, 'amj_admin_ordenes_cliente': [], 'amj_admin_technicians': [], 'amj_admin_ficha_clientes': [], 'amj_admin_pisos': [dict(codigo='PI32_E1', direccion='Calle 1', localidad='Barcelona', estado='Activo'), dict(codigo='SVM172_519', direccion='Calle 2', localidad='Valencia', estado='Activo')], 'amj_admin_ingresos': dict(fijos=[], extras=[], meses=[], cobros=[])}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+9e6,email:'a@b.c'}))")
    foto = lambda n: OUT and p.screenshot(path=str(OUT / f'con-{cap}-{n}.png'), full_page=True)
    def abre(base, sec): p.goto(BASE + base); p.wait_for_timeout(1300); p.evaluate(f"document.querySelector('.nav[data-sec={sec}]').click()"); p.wait_for_timeout(700)
    D = p.locator('#fcd'); go = D.locator('.go'); t = p.locator('#obody'); dr = p.locator('#dr'); B = lambda n: t.get_by_role('button', name=n)
    modo['viejo'] = 1; abre('', 'pendientes'); x = t.inner_text(); assert B('Nueva visita para AMJ-491').count() == 0 and B('Resolver el pendiente de AMJ-491').count() == 1, 'con el servidor anterior, solo Resolver'; assert not E, E; modo.clear()
    for base in ('beta/', ''):
        abre(base, 'pendientes'); x = t.inner_text(); assert re.search(r'3\s*sin siguiente paso', x) or re.search(r'4\s*sin siguiente paso', x), x
        assert 'Nueva visita: AMJ-701 · aceptada · 28/12/2026 · Aquilino' in x or 'Nueva visita: AMJ-701 · aceptada' in x, x
        assert 'AMJ-700 está en marcha en este piso' in x and re.search('visita del 0?9/12', x), x; assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), 'la página desborda'; foto('lista' + base[:4])
    assert B('Pasar presupuesto para AMJ-577').count() == 0 and B('Nueva visita para AMJ-577').count() == 1 and B('Resolver el pendiente de AMJ-505').count() == 0
    # nueva visita: rellena, vista previa y creación una sola vez
    B('Nueva visita para AMJ-491').click(); D.wait_for(); assert go.is_disabled() and D.get_by_label('Qué hay que hacer').input_value() == 'Intervenir en la persiana.' and D.get_by_label('Servicio').input_value() == 'Mantenimiento general'
    D.get_by_label('Fecha').fill('2026-12-28'); p.wait_for_timeout(700); n, a = G[-1]; assert n.endswith('crear') and (a['p_origenes'], a['p_tipo'], a['p_fecha'], a['p_hora'], a['p_guardar']) == ([I(491)], 'continua', '2026-12-28', '10:00', False), a; foto('nueva')
    D.get_by_label('Instrucciones de acceso').fill('Llaves en portería'); go.click(); D.wait_for(state='detached'); p.wait_for_timeout(700); n, a = G[-1]; assert a['p_guardar'] and a['p_revision'] == 'r1' and a['p_acceso'] == 'Llaves en portería', a
    assert p.locator('#gx').is_visible() and 'AMJ-702' in p.locator('#gx').inner_text(), 'después se elige el técnico'
    abre('', 'pendientes'); assert 'Nueva visita: AMJ-702 · sin técnico' in t.inner_text(); assert len([1 for n, a in G if n.endswith('crear') and a['p_guardar']]) == 1
    # presupuesto, enlazar y quitar enlace
    assert B('Anotar respuesta para AMJ-672').count() == 1 and B('Nueva visita para AMJ-672').count() == 0
    B('Pasar presupuesto para AMJ-539').click(); D.wait_for(); assert D.get_by_label('Respuesta').first.input_value() == 'pedida'; p.wait_for_timeout(700); n, a = G[-1]; assert n == 'amj_admin_aprobacion_guardar' and (a['p_estado'], a['p_tipo'], a['p_concepto']) == ('pedida', 'trabajo', 'Pintar toda la habitación 3.'), a; D.get_by_role('button', name='Cancelar').click()
    B('AMJ-700 es la continuación de AMJ-541').click(); D.wait_for(); p.wait_for_timeout(700); assert not go.is_disabled() and 'avisa al técnico' in D.inner_text(); go.click(); D.wait_for(state='detached'); assert (G[-1][1]['p_origen'], G[-1][1]['p_destino'], G[-1][1]['p_guardar']) == (I(541), I(700), True)
    p.wait_for_timeout(500); B('Quitar enlace para AMJ-505').click(); D.wait_for(); p.wait_for_timeout(600); assert go.is_disabled(); D.get_by_label('Motivo').fill('Era otra cosa'); go.click(); D.wait_for(state='detached'); assert G[-1][0].endswith('deshacer') and G[-1][1]['p_id'] == I(801)
    # orden normal en un piso con algo pendiente
    p.evaluate("window.AMJGestion.nuevaOrden()"); gx = p.locator('#gx'); C = lambda n: gx.locator('label').filter(has=p.locator('span', has_text=re.compile('^' + n))).locator('select,textarea,input').first; p.wait_for_timeout(800); C('Cliente').select_option('HELPBCN'); p.wait_for_timeout(500); C('Piso o lugar').select_option('PI32_E1'); p.wait_for_timeout(200); assert 'Este piso tiene algo pendiente' in gx.inner_text() and 'Pintar toda la habitación 3.' in gx.inner_text(), gx.inner_text(); foto('orden')
    gx.get_by_label('Añadir a esta visita').check(); C('Servicio').select_option('Fontanería'); C('Incidencia').fill('Desatascar la ducha'); gx.get_by_role('button', name='Crear orden').click(); p.wait_for_timeout(900)
    n, a = G[-1]; assert n.endswith('crear') and a['p_guardar'] and a['p_tipo'] == 'anadido' and a['p_origenes'] == [I(539)] and a['p_descripcion'] == 'Desatascar la ducha\nAdemás, pendiente de una visita anterior: Pintar toda la habitación 3.', a; assert 'AMJ-702 creada' in gx.inner_text()
    p.evaluate("window.AMJGestion.nuevaOrden()"); p.wait_for_timeout(700); C('Cliente').select_option('ENSO'); p.wait_for_timeout(500); C('Piso o lugar').select_option('SVM172_519'); p.wait_for_timeout(200); assert 'va en su propia orden' in gx.inner_text() and gx.get_by_label('Añadir a esta visita').count() == 0
    C('Servicio').select_option('Fontanería'); C('Incidencia').fill('Otra avería'); gx.get_by_role('button', name='Crear orden').click(); p.wait_for_timeout(700); assert G[-1][0] == 'amj_admin_crear_orden', G[-1]
    # ficha
    abre('', 'ordenes'); p.locator('#sec-ordenes tr', has_text='AMJ-701').first.click(); p.wait_for_timeout(500); 
    assert not E, E; cx.close()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); prueba(b, 1360, 'pc'); prueba(b, 390, 'movil'); b.close()
print('PASA: continuación de un pendiente: nueva visita, presupuesto, enlazar, quitar enlace y aviso al crear una orden; ordenador y móvil, Panel principal y beta.')

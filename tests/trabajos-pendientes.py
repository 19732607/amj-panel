"""Trabajos pendientes (AMJ-ARQ-006): lista, confirmar lo propuesto, resolver de las cuatro formas, ficha, alerta y deshacer. Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/trabajos-pendientes.py [carpeta para capturas]"""
import mimetypes, pathlib, re, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; BASE = 'https://19732607.github.io/amj-panel/'
I = lambda n: f'00000000-0000-4000-8000-000000000{n}'
orden = lambda ref, d, fin: dict(id=I(ref), reference=ref, revision=3, status='completed', service='Mantenimiento general', description=d, address='Calle de Ensayo 1', locality='Barcelona', customer_kind='company', customer_name='AMJ', technician_name='Técnico Ejemplo', technician_id='t1', created_at='2026-12-08T07:00:00Z', started_at=fin, finished_at=fin, preferred_date='2026-12-09', preferred_time='09:00', proposed_time=None, confirmed_time=None, report='x')
def prueba(b, ancho, cap):
    O = [orden(533, 'HELPBCN-SP22_4 | Termo pierde agua', '2026-12-09T11:00:00Z'), orden(593, 'HELPBCN-SP22_4 | Sustitución Termo', '2026-12-16T11:00:00Z'), orden(541, 'HELPBCN-MO5_42 | Persiana rota', '2026-12-09T12:00:00Z'), orden(622, 'HELPBCN-MO5_42 | Persiana lamas', '2026-12-18T12:00:00Z')]
    P = lambda ref, piso, texto, dias, **k: dict(dict(id=I(ref), ref=ref, prefijo='HELPBCN', cliente='HELPHOUSING Barcelona', piso=piso, visita='2026-12-09T11:00:00Z', dias=dias, texto=texto, fallida=False, abierto=True, resuelto=None, en_id=None, propuesta=None, intento=None, espera=None, ordenes=[], mismos=[], historial=[]), **k)
    PD = dict(dias=3, dias_espera=7, pendientes=[P(533, 'SP22_4', 'Sustituir el termo eléctrico.', 15, propuesta=dict(id=I(593), ref=593, fin='2026-12-16T11:00:00Z', texto='Se sustituyó el termo.'), ordenes=[dict(id=I(610), ref=610, fin='2026-12-17T11:00:00Z', trabajo='Iluminación pasillo'), dict(id=I(593), ref=593, fin='2026-12-16T11:00:00Z', trabajo='Sustitución Termo')]),
        P(541, 'MO5_42', 'Sustituir la persiana completa.', 15, intento=dict(ref=622, fin='2026-12-18T12:00:00Z'), mismos=[dict(id=I(622), ref=622, texto='Completar el trabajo en una nueva visita.')]), P(622, 'MO5_42', 'Completar el trabajo en una nueva visita.', 1, fallida=True, mismos=[dict(id=I(541), ref=541, texto='Sustituir la persiana completa.')])])
    VIG = [dict(clave=f'aviso_op_pendiente_visita:AMJ-{x}', detalle=f'AMJ-{x} · HELPBCN: Pendiente de la visita desde hace 15 días', desde='2026-12-09T12:00:00Z', visto='2026-12-24T07:00:00Z') for x in (533, 541)]; L, E, modo = [], [], {}
    como = dict(hecho='Hecho, sin otra orden', espera='Esperando al cliente', orden='Hecho en AMJ-593 (16/12/2026)', cliente='Lo hace el cliente', no_hace_falta='Ya no hace falta', mismo='Es el mismo trabajo que AMJ-541')
    cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block'); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if '/rpc/' not in u: return route.abort()
        n = u.rsplit('/', 1)[1]; a = route.request.post_data_json or {}
        if modo.get('viejo') and n == 'amj_admin_pendientes': return route.fulfill(status=404, json=dict(message='no existe'))
        if n in ('amj_admin_pendiente_resolver', 'amj_admin_pendiente_deshacer'):
            L.append((n, a))
            if modo.get('error'): return route.fulfill(status=400, json=dict(message=modo['error']))
            if n.endswith('resolver'):
                x = next(x for x in PD['pendientes'] if x['id'] == a['p_orden'])
                esp = a['p_como'] == 'espera'
                if a['p_guardar']: x.update(abierto=esp, espera='2026-12-24T08:00:00Z' if esp else None, resuelto=None if esp else como[a['p_como']], en_id=a['p_en'], historial=[dict(id=a['p_id'], despues=como[a['p_como']], motivo=a['p_motivo'], en='2026-12-24T08:00:00Z', por='Antonio', deshecho_en=None, vigente=True)] + x['historial'])
                d = como[a['p_como']]
            else:
                x = next(x for x in PD['pendientes'] if x['historial'] and x['historial'][0]['id'] == a['p_id']); d = 'Pendiente'
                if a['p_guardar']: x.update(abierto=True, espera=None, resuelto=None, en_id=None); x['historial'][0].update(deshecho_en='2026-12-24T08:10:00Z', vigente=False)
            return route.fulfill(json=dict(guardado=a['p_guardar'], id=a['p_id'], antes='Pendiente', despues=d, efecto=[dict(area='Informes', texto='Deja de salir como pendiente'), dict(area='Vigilancia', texto='No vuelve a avisar')], revision='r1'))
        return route.fulfill(json={'amj_admin_orders': O if not a.get('p_before') else [], 'amj_admin_pendientes': PD, 'amj_admin_vigilancia': VIG, 'amj_admin_ingresos': dict(fijos=[], extras=[], meses=[], cobros=[])}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+9e6,email:'a@b.c'}))")
    foto = lambda n: OUT and p.screenshot(path=str(OUT / f'pend-{cap}-{n}.png'), full_page=True)
    def abre(base, sec): p.goto(BASE + base); p.wait_for_timeout(1200); p.evaluate(f"document.querySelector('.nav[data-sec={sec}]').click()"); p.wait_for_timeout(500)
    D = p.locator('#fcd'); go = D.locator('.go'); dr = p.locator('#dr'); t = p.locator('#obody'); S = lambda n: D.get_by_label(re.compile('^' + n)).first
    modo['viejo'] = 1; p.goto(BASE); p.wait_for_timeout(1200); assert p.locator('#navpd').evaluate("e=>getComputedStyle(e).display==='none'"), 'sin la función del servidor no aparece la sección'; assert not E, E; modo.clear()
    for base in ('beta/', ''):
        abre(base, 'pendientes'); x = t.inner_text(); assert re.search(r'2\s*sin siguiente paso', x) and re.search(r'1\s*quizá ya resueltos', x) and re.search(r'0\s*resueltos', x), x; assert 'AMJ-593 (16/12): Se sustituyó el termo.' in x and 'Se volvió el 18/12 (AMJ-622) y no se pudo hacer' in x and '15 días' in x and '1 día' in x, x
        assert p.locator('#pdn').inner_text() == '3' or ancho < 900; assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), 'la página desborda'; foto('lista' + base[:4])
        abre(base, 'alertas'); assert 'AMJ-541' in t.inner_text()
        if base: t.get_by_role('button', name='Resolver el pendiente · AMJ-541').first.click(); D.wait_for(); D.get_by_role('button', name='Cancelar').click()
        else: t.locator('.pdf', has_text='AMJ-541').first.get_by_role('button', name=re.compile('Abrir la orden')).click(); assert 'Pendiente desde hace 15 días' in dr.inner_text(); foto('ficha'); dr.get_by_role('button', name='Cerrar').click()
    # confirmar lo propuesto: un toque y guardar, sin escribir nada
    abre('', 'pendientes'); t.get_by_role('button', name='Confirmar el pendiente de AMJ-533').click(); D.wait_for(); p.wait_for_timeout(600); a = L[-1][1]; assert (a['p_como'], a['p_en'], a['p_guardar']) == ('orden', I(593), False), a; assert 'el pago al técnico' in D.inner_text() and go.is_enabled(); foto('confirmar')
    go.click(); D.wait_for(state='detached'); p.wait_for_timeout(500); assert L[-1][1]['p_guardar'] and L[-1][1]['p_revision'] == 'r1'; x = t.inner_text(); assert 'Hecho en AMJ-593' in x and re.search(r'1\s*resueltos', x), x; foto('resuelto')
    abre('', 'alertas'); fa = lambda n: t.locator('.pdf', has_text=n).filter(has_text='Trabajo pendiente').count(); assert fa('AMJ-533') == 0 and fa('AMJ-541') == 1, 'la alerta resuelta desaparece al momento'
    # las otras formas
    abre('', 'pendientes'); t.get_by_role('button', name='Resolver el pendiente de AMJ-622').click(); D.wait_for(); n0 = len(L); p.wait_for_timeout(600); assert len(L) == n0 and not S('Orden').is_visible(), 'sin elegir no pregunta'; assert S('Cómo').locator('option').all_inner_texts() == ['Elige una', 'Hecho, sin otra orden', 'Esperando al cliente (sigue pendiente)', 'Lo hace el cliente', 'Ya no hace falta', 'Es el mismo trabajo que otra orden pendiente']
    S('Cómo').select_option('no_hace_falta'); p.wait_for_timeout(600); assert go.is_disabled(), 'ya no hace falta pide el motivo'; S('Cómo').select_option('cliente'); p.wait_for_timeout(600); assert go.is_enabled() and L[-1][1]['p_en'] is None
    modo['error'] = 'YA_RESUELTO'; S('Cómo').select_option('mismo'); p.wait_for_timeout(600); assert 'ya está resuelto' in D.inner_text() and go.is_disabled(); modo.clear(); S('Orden').select_option(I(541)); p.wait_for_timeout(600); assert (L[-1][1]['p_como'], L[-1][1]['p_en']) == ('mismo', I(541)); S('Nota').fill('La misma persiana'); go.click(); D.wait_for(state='detached'); p.wait_for_timeout(500); assert L[-1][1]['p_motivo'] == 'La misma persiana'
    # ficha: la enlazada, historial y deshacer
    t.get_by_role('button', name='AMJ-541', exact=True).click(); x = dr.inner_text(); assert 'Enlazada con un pendiente' in x and 'AMJ-622' in x, x; dr.get_by_role('button', name='Abrir AMJ-622').click(); x = dr.inner_text(); assert 'Pendiente resuelto' in x and 'La misma persiana' in x, x; foto('enlazada')
    dr.get_by_role('button', name='Deshacer').click(); D.wait_for(); p.wait_for_timeout(500); assert go.is_disabled(); D.get_by_label('Motivo').fill('Era otra cosa'); go.click(); D.wait_for(state='detached'); p.wait_for_timeout(500); x = dr.inner_text(); assert 'Deshecho el' in x and 'Pendiente desde hace 1 día' in x, x
    dr.get_by_role('button', name='Cerrar').click()
    # esperando al cliente: no se cierra, sale aparte y deja de avisar
    abre('', 'pendientes'); t.get_by_role('button', name='Resolver el pendiente de AMJ-541').click(); D.wait_for(); S('Cómo').select_option('espera'); p.wait_for_timeout(600); assert L[-1][1]['p_como'] == 'espera' and L[-1][1]['p_en'] is None; S('Nota').fill('Falta su sí al presupuesto'); go.click(); D.wait_for(state='detached'); p.wait_for_timeout(500)
    x = t.inner_text(); assert re.search(r'1\s*esperando al cliente', x) and 'Esperando al cliente desde el 24/12 · Falta su sí al presupuesto' in x, x; assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'); foto('espera')
    abre('', 'alertas'); assert 'AMJ-541 · HELPBCN: Pendiente' not in t.inner_text(), 'mientras espera no avisa'
    abre('', 'pendientes'); t.get_by_role('button', name='Resolver el pendiente de AMJ-541').click(); D.wait_for(); assert 'Esperando al cliente (sigue pendiente)' not in S('Cómo').locator('option').all_inner_texts(); S('Cómo').select_option('hecho'); p.wait_for_timeout(600); go.click(); D.wait_for(state='detached'); p.wait_for_timeout(500); assert 'Hecho, sin otra orden' in t.inner_text()
    # servidor sin las opciones nuevas: no se ofrecen
    PD.pop('dias_espera'); abre('', 'pendientes'); assert 'esperando al cliente' not in t.inner_text(); t.get_by_role('button', name='Resolver el pendiente de AMJ-622').click(); D.wait_for(); assert S('Cómo').locator('option').all_inner_texts() == ['Elige una', 'Lo hace el cliente', 'Ya no hace falta', 'Es el mismo trabajo que otra orden pendiente']; D.get_by_role('button', name='Cancelar').click()
    assert not E, E; cx.close()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); prueba(b, 1360, 'pc'); prueba(b, 390, 'movil'); b.close()
print('PASA: trabajos pendientes: lista, confirmar, resolver, ficha, alerta y deshacer; ordenador y móvil, Panel principal y beta.')

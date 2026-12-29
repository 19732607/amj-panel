"""Vigilancia (AMJ-ARQ-013): alertas con botones en los dos Paneles, horas, estado de AMJ, bajas en espera y enlaces directos. Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/vigilancia.py [carpeta para capturas]"""
import re, mimetypes, pathlib, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; BASE = 'https://19732607.github.io/amj-panel/'
I = lambda n: f'00000000-0000-4000-8000-000000000{n}'
def orden(ref, tec, ini, fin, st='completed', piso='ENSO-A1_2', **k): return dict(dict(id=I(ref), reference=ref, revision=3, status=st, service='General', description=f'{piso} | Trabajo {ref}', address='Calle 1', started_at=ini, finished_at=fin, created_at='2026-12-14T08:00:00Z', confirmed_time='2026-12-14T09:00:00Z', technician_name=tec, technician_id=I(900), customer_name='Cliente', report='Hecho'), **k)
def prueba(b, ancho, cap):
    O = [orden(586, 'Técnico Uno', '2026-12-14T10:12:00Z', '2026-12-15T09:39:00Z'), orden(602, 'Técnico Uno', '2026-12-14T10:25:00Z', '2026-12-14T13:16:00Z', piso='HELP-C1_1'), orden(658, 'Técnico Dos', '2026-12-14T10:00:00Z', '2026-12-14T11:00:00Z'),
         orden(701, 'Técnico Uno', '2026-12-24T10:00:00Z', None, 'in_progress', piso='ENSO-B1_1'), orden(702, 'Técnico Dos', None, None, 'scheduled', piso='ENSO-C1_1'), orden(703, 'Técnico Dos', None, None, 'scheduled', piso='ENSO-C1_1'), orden(302, 'Técnico Tres', '2026-11-05T10:00:00Z', '2026-11-05T12:30:00Z')]
    al = lambda k, t, c, x, p=2: dict(clave=k, detalle=t, desde='2026-12-24T09:00:00Z', clase=c, conexion=x, prioridad=p)
    V = [al('horas:AMJ-586', 'AMJ-586 · Uno: 23 h 27 min de trabajo. A la vez contaba AMJ-602 (2 h 51 min). Se le pagarían 465,45 € el 28/12.', 'dinero', 9, 1), al('horas:AMJ-701', 'AMJ-701 · Uno: la app sigue contando.', 'dinero', 9, 1), al('pago_tecnico_vence:x:20261228', 'Uno: su ciclo de pago vence el 28/12 · 3 órdenes · 90,00 € pendientes.', 'dinero', 9),
         al('banco_decidir:1340', 'Hay 11 movimientos por decidir en la cuenta ····1340.', 'dinero', 9, 3), al('aprobacion:AMJ-658', 'AMJ-658 · ENSO: extra de 180,00 € sin aprobación del cliente anotada. Su informe cierra el 27/12', 'clientes', 4), al('algo_nuevo:1', 'Algo que nadie ha clasificado: míralo.', 'ordenes', 10, 3)] + [al(f'migracion_sin_registrar:{i}', f'Migración {i} sin registrar', 'tecnico', 10, 3) for i in range(14)]
    P = [dict(reference=586, technician='Técnico Uno', technician_id=I(900), finished_at='2026-12-15T09:39:00Z', service='General', billable_minutes=1410, hourly_gross=19.36, labor_total=454.96, materials_total=10.49, labor_paid=0, materials_paid=0, pending_gross=465.45, adjusted=False, external_invoice=False, invoiced=False, cycle_due='2026-12-28', cycle_start='2026-12-13'),
         dict(reference=302, technician='Técnico Tres', technician_id=I(903), finished_at='2026-11-05T12:30:00Z', service='General', billable_minutes=150, hourly_gross=19.36, labor_total=48.4, materials_total=0, labor_paid=0, materials_paid=0, pending_gross=48.4, adjusted=False, external_invoice=False, invoiced=False, tech_left_at='2026-12-20T10:00:00Z')]
    EST = dict(ahora='2026-12-24T22:00:00Z', vigilante='2026-12-24T21:55:00Z', vigilante_ok=True, conexiones=[dict(n=i, nombre=f'Conexión {i}', que='Comprueba algo.', para_ti=2 if i == 9 else 1 if i == 4 else 0, tecnicas=14 if i == 10 else 0) for i in range(1, 11)],
               vigilado=[dict(nombre='Copias', ok=True, detalle='Copia diaria', cuando='2026-12-24T17:00:00Z'), dict(nombre='El Panel', ok=None, detalle='Se comprueba cada 15 minutos', cuando=None), dict(nombre='Correo', ok=False, detalle='Se repasa cada día', cuando='2026-12-21T08:00:00Z')])
    USO = dict(mes='2026-12', avisa_desde='2026-12-26T10:00:00Z', por_tecnico=[dict(id=I(900), nombre='Técnico Uno', ordenes=64, con_algo=2, motivos=dict(horas=2, vez=1), casos=[dict(orden=602, motivos='2 h 51 min de trabajo'), dict(orden=586, motivos='23 h 27 min de trabajo, con AMJ-602 (2 h 51 min) abierta a la vez')]), dict(id=I(901), nombre='Técnico Dos', ordenes=1, con_algo=0, motivos={}, casos=[])])
    G, E, modo = [], [], {}; cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block'); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if '/rpc/' not in u: return route.fulfill(json=[]) if '/rest/v1/' in u else route.abort()
        n = u.rsplit('/', 1)[1]; a = route.request.post_data_json or {}
        if n == 'amj_admin_estado_amj': return route.fulfill(status=404, json=dict(message='no')) if modo.get('viejo') else route.fulfill(json=EST)
        if n == 'amj_admin_horas_corregir':
            G.append((n, a)); h = a['p_horas']
            if h == 9: return route.fulfill(status=400, json=dict(message='INVOICED_OR_PAID'))
            if a['p_guardar']: assert a['p_revision'] == f'r{h}'; P[0].update(billable_minutes=int((h or 23.5) * 60), adjusted=True); V[:] = [v for v in V if v['clave'] != 'horas:AMJ-586']
            return route.fulfill(json=dict(guardado=a['p_guardar'], revision=f'r{h}', antes='23 h 30 min', despues='2 h', efecto=[dict(area='Pago al técnico', texto='De 465,45 € a 49,21 €, con los materiales')]))
        if n == 'amj_admin_uso_irregular': return route.fulfill(json=USO) if modo.get('uso') else route.fulfill(status=404, json=dict(message='no'))
        if n in ('amj_admin_alerta_decidir', 'amj_admin_ubicacion', 'amj_pagos_parar_trabajo', 'amj_order_resume'): G.append((n, a)); return route.fulfill(json=dict(ok=True))
        W = [{k: v for k, v in x.items() if k not in ('clase', 'conexion', 'prioridad')} for x in V] if modo.get('viejo') else V
        return route.fulfill(json={'amj_admin_orders': O if not a.get('p_before') else [], 'amj_admin_vigilancia': W, 'amj_admin_payouts': P, 'amj_admin_technicians': [dict(id=I(900), name='Técnico Uno', phone='600000000')], 'amj_admin_ficha_clientes': [], 'amj_admin_materials_pending': dict(receipts=[], orders=[]), 'amj_admin_ingresos': dict(fijos=[], extras=[], meses=[], cobros=[])}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+9e6,email:'a@b.c'}))")
    foto = lambda n: OUT and p.screenshot(path=str(OUT / f'vig-{cap}-{n}.png'), full_page=True); t = p.locator('#obody'); D = p.locator('#fcd'); go = D.locator('.go'); w = lambda ms=700: p.wait_for_timeout(ms)
    def abre(base, s): p.goto(BASE + base); w(1400); p.evaluate(f"document.querySelector('.nav[data-sec={s}]').click()"); w()
    ancho_ok = lambda: not p.evaluate("[...document.querySelectorAll('#obody *')].some(e=>e.getBoundingClientRect().right>innerWidth+1&&!e.closest('table'))")
    B = lambda n: t.get_by_role('button', name=n, exact=True)
    for base in ('beta/', ''):
        abre(base, 'alertas'); x = t.inner_text(); assert all(z in x for z in ('Primero · 2', 'AMJ-586', 'Dinero · 2', 'Clientes · 1', 'Órdenes · 2', 'Lo lleva Claude · 14', '14 cambios del servidor', 'Algo que nadie ha clasificado')) and 'undefined' not in x and 'null' not in x, x
        assert p.locator('#alertn').inner_text() == '7' if cap == 'pc' else True, p.locator('#alertn').inner_text(); assert 'AMJ-302' not in x and 'AMJ-602 ·' not in x, 'las terminadas ya no avisan'; assert ancho_ok(), 'desborda'
        assert x.index('Primero') < x.index('Dinero ·') < x.index('Clientes ·') < x.index('Lo lleva Claude'); assert t.get_by_role('button', name='Corregir las horas').count() == 1 and t.get_by_role('button', name='Son correctas').count() == 1, 'la que sigue contando no se corrige ni se da por buena'
    foto('alertas')
    B('Corregir las horas · AMJ-586 · Técnico Uno · ENSO').click(); D.wait_for(); w(); assert go.is_disabled() and '23 h 30' in D.inner_text(); H = D.get_by_label('Horas de trabajo'); H.fill('1,3'); w(); assert not G, 'solo cuartos de hora'
    H.fill('9'); w(); assert 'ya está pagada' in D.inner_text() and go.is_disabled(); H.fill('2'); w(); assert '49,21' in D.inner_text() and go.is_disabled(), 'falta el motivo'; D.get_by_label('Motivo').fill('Dos visitas'); assert go.is_enabled(); foto('horas'); go.click(); D.wait_for(state='detached'); w()
    assert G[-1][1] == dict(p_orden=I(586), p_horas=2, p_motivo='Dos visitas', p_guardar=True, p_revision='r2') and 'Primero · 1' in t.inner_text() and 'Guardado' in t.inner_text(), t.inner_text()[:600]
    V.append(al('horas:AMJ-586', 'AMJ-586 · Uno: larga. Ya está en la factura del técnico, sin pagar: las horas no se pueden cambiar.', 'dinero', 9, 1)); abre('', 'alertas'); assert t.get_by_role('button', name='Corregir las horas').count() == 0 and t.get_by_role('button', name='Son correctas').count() == 1; V.pop()
    V.append(al('horas:AMJ-586', 'AMJ-586 · Uno: larga', 'dinero', 9, 1)); abre('', 'alertas'); B('Son correctas · AMJ-586 · Técnico Uno · ENSO').click(); w(); assert G[-1] == ('amj_admin_alerta_decidir', dict(p_clave='horas:AMJ-586', p_accion='revisado', p_nota=None)) and 'larga' not in t.inner_text(); V[:] = [v for v in V if v['clave'] != 'horas:AMJ-586']
    V.append(dict(al('auto_gmail_repaso', 'El repaso no termina.', 'tecnico', 10), desde='2026-12-01T09:00:00Z')); abre('', 'alertas'); assert 'desde hace más de un día' in t.inner_text() and t.get_by_role('button', name='Copiar mensaje para Claude', exact=True).count() == 1; V.pop()
    # ubicación: terminada (corregir horas, corregir el punto, dar por buena) y abierta (llamar)
    N0 = len(G); V += [al('ubicacion:AMJ-602', 'AMJ-602 · Uno: inició a 1,8 km del piso y finalizó a 4,9 km del piso. Míralo antes de pagar.', 'ordenes', 10, 1), al('ubicacion:AMJ-701', 'AMJ-701 · Uno: inició sin dar su ubicación. La orden sigue abierta: llámale.', 'ordenes', 10, 1)]; abre('', 'alertas'); x = t.inner_text()
    assert 'Ubicación por revisar' in x and 'Inició a 1,8 km del piso' in x and ancho_ok(), x; assert t.get_by_role('button', name='Sí estaba: corregir el punto').count() == 1, 'el punto solo se corrige con posición'; foto('ubicacion')
    y = t.locator('.pdf', has_text='1,8 km'); z = t.locator('.pdf', has_text='sin dar su ubicación'); assert y.get_by_role('button', name='Corregir las horas').count() == 1 and z.get_by_role('button', name='Es correcto').count() == 0 and z.get_by_role('button', name='Llamar al técnico').count() == 1
    p.once('dialog', lambda d: d.dismiss()); y.get_by_role('button', name='Sí estaba').click(); w(); assert len(G) == N0, 'cancelar no guarda'
    p.once('dialog', lambda d: d.accept()); y.get_by_role('button', name='Sí estaba').click(); w(); assert G[-1] == ('amj_admin_ubicacion', dict(p_accion='punto_desde_orden', p_valor=dict(orden=602))) and '1,8 km' not in t.inner_text(), G[-1]
    abre('', 'alertas'); t.locator('.pdf', has_text='1,8 km').get_by_role('button', name='Es correcto').click(); w(); assert G[-1][1]['p_clave'] == 'ubicacion:AMJ-602' and G[-1][1]['p_accion'] == 'revisado' and '1,8 km' not in t.inner_text(); V[:] = [v for v in V if not v['clave'].startswith('ubicacion:')]
    # uso irregular (láminas 65 y 66): abierta, terminada, ya pagada, punto y lista por técnico
    assert 'Por técnico, este mes' not in t.inner_text() and 'Está pasando ahora' not in t.inner_text(), 'sin la función del servidor no sale nada nuevo'
    modo['uso'] = 1; V += [al('uso:AMJ-701', 'AMJ-701 · Uno: lleva 2 h 5 min y sigue sin cerrar. La orden sigue abierta: llámale.', 'ordenes', 10, 1), al('uso:AMJ-602', 'AMJ-602 · Uno: inició a 1,8 km del piso, 2 h 51 min de trabajo. Quedan por pagarle 58,08 €.', 'ordenes', 10, 1), al('uso:AMJ-658', 'AMJ-658 · Dos: sin ninguna foto suya. Quedan por pagarle 19,36 €. Ya está facturada o con un pago hecho: las horas no se pueden cambiar.', 'ordenes', 10, 1)]
    for base in ('beta/', ''): abre(base, 'alertas'); x = t.inner_text(); assert all(z in x for z in ('Está pasando ahora · 1', 'Para revisar antes de pagar · 2', 'Por técnico, este mes', 'Técnico Uno · 2 de 64 órdenes', '2 de más de 2 horas · 1 con otra abierta a la vez', '23 h 27 min de trabajo, con AMJ-602')) and 'Técnico Dos · 0' not in x and 'undefined' not in x and ancho_ok(), x
    assert x.index('Está pasando') < x.index('Para revisar') < x.index('Por técnico'); foto('uso'); F = lambda s: t.locator('.alb > .pdf', has_text=s).first; bt = lambda s: [z.inner_text() for z in F(s).get_by_role('button').all()]
    assert bt('sigue sin cerrar') == ['📞 Llamar al técnico', 'Parar el tiempo', 'Abrir la orden'], bt('sigue sin cerrar'); assert bt('1,8 km') == ['Corregir las horas', 'Es correcto', '📞 Llamar al técnico', 'Sí estaba: corregir el punto'], bt('1,8 km'); assert 'Corregir las horas' not in bt('sin ninguna foto') and 'Es correcto' in bt('sin ninguna foto')
    N0 = len(G); p.once('dialog', lambda d: d.dismiss()); F('sigue sin cerrar').get_by_role('button', name='Parar el tiempo').click(); w(); assert len(G) == N0, 'cancelar no para nada'
    p.once('dialog', lambda d: d.accept()); F('sigue sin cerrar').get_by_role('button', name='Parar el tiempo').click(); w(); assert G[-1] == ('amj_pagos_parar_trabajo', dict(p_order=I(701), p_motivo='techo')) and 'Que siga contando' in ' '.join(bt('sigue sin cerrar')), G[-1]
    p.once('dialog', lambda d: d.accept()); F('sigue sin cerrar').get_by_role('button', name='Que siga contando').click(); w(); assert G[-1] == ('amj_order_resume', dict(p_order=I(701))) and 'Parar el tiempo' in bt('sigue sin cerrar')
    p.once('dialog', lambda d: d.accept()); F('1,8 km').get_by_role('button', name='Sí estaba').click(); w(); assert G[-1][0] == 'amj_admin_ubicacion' and '1,8 km' in t.inner_text(), 'con más motivos, el aviso sigue'
    F('1,8 km').get_by_role('button', name='Es correcto').click(); w(); assert G[-1] == ('amj_admin_alerta_decidir', dict(p_clave='uso:AMJ-602', p_accion='revisado', p_nota=None)) and '1,8 km' not in t.inner_text()
    t.get_by_role('button', name='AMJ-586', exact=True).click(); w(); assert 'AMJ-586' in p.locator('#dr').inner_text(); modo.pop('uso'); V[:] = [v for v in V if not v['clave'].startswith('uso:')]
    # estado
    abre('', 'estado'); x = t.inner_text(); assert '2 por decidir' in x and '1 por decidir' in x and 'Aún sin comprobar' in x and 'No funciona' in x and 'Lo lleva Claude' in x and ancho_ok(), x; foto('estado'); t.locator('button.eal', has_text='9 · Conexión 9').click(); w(); assert 'Lo lleva Claude · 14' in t.inner_text()
    EST['vigilante_ok'] = False; abre('', 'estado'); assert 'La vigilancia no se ejecuta' in t.inner_text()
    # enlaces del correo y ficha
    p.goto(BASE + '?orden=586'); w(2500); dr = p.locator('#dr'); assert 'AMJ-586' in dr.inner_text() and 'ajustadas por AMJ' in dr.inner_text(), dr.inner_text()[:400]; dr.get_by_role('button', name='Volver a las de la app').click(); D.wait_for(); w(); D.get_by_label('Motivo').fill('Me equivoqué'); go.click(); D.wait_for(state='detached'); assert G[-1][1]['p_horas'] is None and G[-1][1]['p_guardar']
    p.goto(BASE + '?seccion=alertas'); w(2000); assert 'Dinero ·' in t.inner_text()
    abre('', 'pagos'); x = t.inner_text(); assert 'En espera' in x and '28/12' in x, x[900:2200]; foto('pagos')
    # a un técnico le falla la app: se le puede llamar desde el aviso; si no es técnico, no se ofrece
    V.extend([dict(clave='movil_aviso:clave:'+I(900)[:8], detalle='Técnico Uno: no consigue guardar su contraseña nueva en la app. Ha fallado 30 veces.', desde='2026-12-29T09:00:00Z', visto='2026-12-29T09:00:00Z', clase='ordenes', conexion=10, prioridad=3),
          dict(clave='movil_aviso:entrar:ffffffff', detalle='Cliente Ejemplo: no consigue entrar en la app. Ha fallado 6 veces.', desde='2026-12-29T09:00:00Z', visto='2026-12-29T09:00:00Z', clase='ordenes', conexion=10, prioridad=3)])
    for base in ('beta/', ''):
        abre(base, 'alertas'); x = t.inner_text(); assert 'o consigue guardar su contraseña' in x and 'Cliente Ejemplo' in x and 'undefined' not in x, x[:1500]
        assert t.get_by_role('button', name=re.compile('Llamar al técnico · Técnico Uno$')).count() == (1 if base else 0) and t.get_by_role('button', name=re.compile('WhatsApp al técnico · Técnico Uno$')).count() == (1 if base else 0) and t.get_by_role('button', name=re.compile('Llamar.*Cliente Ejemplo')).count() == 0, 'botones'
    foto('movil-falla'); del V[-2:]
    # con el servidor de antes no se rompe nada
    modo['viejo'] = 1; abre('', 'alertas'); x = t.inner_text(); assert 'Banco ····1340' in x and 'undefined' not in x and 'Algo que nadie ha clasificado' in x and 'Lo lleva Claude' not in x, 'sin clasificar por el servidor, todo a la vista'; assert p.locator('#navea').is_hidden(); assert not E, E; cx.close()
with sync_playwright() as q:
    b = q.chromium.launch()
    for a, c in ((1440, 'pc'), (390, 'movil')): prueba(b, a, c); print('PASS', c)

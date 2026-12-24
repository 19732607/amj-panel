"""Banco (AMJ-ARQ-012): subir extracto, confirmar, decidir cada tipo, deshacer, quitar, facturas por revisar, Stripe y alertas. Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/banco.py [carpeta para capturas]"""
import base64, mimetypes, pathlib, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; BASE = 'https://19732607.github.io/amj-panel/'
I = lambda n: f'00000000-0000-4000-8000-000000000{n}'
PDF = base64.b64encode(b'%PDF-1.4 ficticio').decode()
def prueba(b, ancho, cap):
    mv = lambda n, ct, con, p=None, **k: dict(dict(mov=f'm{n}', fin='1340', uso='operativa', fecha='2026-12-22', ct=ct, concepto=con, nota=None, propuesta=p), **k)
    pr = lambda por, **d: dict(seguro=False, por=por, datos=d)
    M = [mv(1, -44044, 'Transferencia a favor de Técnico Uno', pr('Importe exacto de la factura F-17', tipo='factura', bandeja=I(301))), mv(2, 36300, 'Transferencia de Acme', pr('Es la única factura con ese importe', tipo='cobro', cliente='ACME', documento='075/27/3', anotado='no')),
         mv(3, 12100, 'Transferencia de Acme', pr('Hay otro cobro igual anotado en esa factura: di si es ese o uno nuevo', tipo='cobro', cliente='ACME', documento='075/27/4', anotado='si')), mv(4, -85000, 'Transferencia propia', pr('Como la última vez', tipo='gasto', categoria='Otros', proveedor='Antonio', concepto='Gasto personal')),
         mv(5, -3272, 'Tienda de bricolaje', nota='Pendiente de confirmar destino'), mv(6, -37312, 'Hacienda', pr('El banco no dice qué impuesto es', tipo='tributo')), mv(7, 900, 'Ingreso', fin='4403', uso='stripe')]
    X = [dict(id=I(401), fin='1340', nombre='Mov 24.pdf', origen='correo', estado='leido', motivo=None, nuevos=8, recibido='2026-12-24T20:00:00Z'), dict(id=I(402), fin='1340', nombre='Mov 21.pdf', origen='panel', estado='leido', motivo=None, nuevos=3, recibido='2026-12-21T20:00:00Z'), dict(id=I(403), fin=None, nombre='Otro.pdf', origen='correo', estado='rechazado', motivo='HAY_HUECO', nuevos=0, recibido='2026-12-20T20:00:00Z')]
    F = [dict(id=I(501), motivo='mismo_numero', emisor='Programas SA', numero='N1', fecha='2026-12-11', total_ct=1512, pdf=True), dict(id=I(502), motivo='mismo_numero', emisor='Programas SA', numero='N1', fecha='2026-12-05', total_ct=1830, pdf=True), dict(id=I(503), motivo='sin_importe', emisor='Nube SL', numero='N9', fecha='2026-12-17', total_ct=None, pdf=True)]
    DEC = [dict(id=I(601), mov='m9', fin='1340', fecha='2026-12-20', ct=12100, concepto='Transferencia', resumen='Cobro de Acme · factura 075/27/1', automatico=True, en='2026-12-24T20:00:00Z', deshecho_en=None)]
    G, E, modo = [], [], {}
    cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block', accept_downloads=True); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if u.endswith('/amj-banco-extracto'):
            a = route.request.post_data_json; G.append(('subir', a)); assert base64.b64decode(a['pdf']).startswith(b'%PDF-')
            return route.fulfill(json=dict(estado='leido', nuevos=8, automaticos=2, por_decidir=5) if 'bien' in a['nombre'] else dict(estado='rechazado', motivo='NO_COINCIDE') if 'mal' in a['nombre'] else dict(estado='no_es_extracto'))
        if '/rpc/' not in u: return route.fulfill(json=[]) if '/rest/v1/' in u else route.abort()
        n = u.rsplit('/', 1)[1]; a = route.request.post_data_json or {}
        if n == 'amj_admin_banco':
            if modo.get('viejo'): return route.fulfill(status=404, json=dict(message='no'))
            return route.fulfill(json=dict(cuentas=[dict(fin='1340', nombre='Cuenta principal', uso='operativa', emitido_en='2026-12-24T20:56:00Z', desde='2026-11-01', hasta='2026-12-24', real_ct=572160, disponible_ct=545251, retenciones_ct=26909, numero=192, dias=0), dict(fin='4403', nombre='Cuenta de Stripe', uso='stripe', emitido_en=None, desde=None, hasta=None, real_ct=None, disponible_ct=None, retenciones_ct=None, numero=None, dias=None)],
                por_decidir=M, decididos=DEC, extractos=X, revisar=F, categorias=['Transporte', 'Otros'], stripe=[dict(importe_ct=6284, llegada='2026-12-23', estado='abono_bancario_identificado'), dict(importe_ct=100, llegada='2026-12-24', estado='pendiente_abono_bancario_verificable')],
                cobrables=[dict(cliente='ACME', documento='075/27/3', ct=36300, anotado=False), dict(cliente='ACME', documento='075/27/4', ct=12100, anotado=False), dict(cliente='ACME', documento='075/27/4', ct=12100, anotado=True)], facturas=[dict(id=I(302), emisor='Otra', numero='O-1', fecha='2026-12-01', total_ct=500), dict(id=I(301), emisor='Técnico Uno', numero='F-17', fecha='2026-12-22', total_ct=44044)]))
        if n in ('amj_admin_banco_decidir', 'amj_admin_banco_deshacer'):
            G.append((n, a)); g = a['p_guardar']; rev = 'r' + str(a.get('p_datos'))
            if g and (a['p_revision'] != rev or modo.pop('falla', None)): return route.fulfill(status=400, json=dict(message='VISTA_DESACTUALIZADA'))
            if modo.get('dup') and not g: return route.fulfill(status=400, json=dict(message='REVISAR_POSIBLE_DUPLICADO'))
            if g and n.endswith('decidir'): M[:] = [m for m in M if m['mov'] != a['p_mov']]
            if g and n.endswith('deshacer'): DEC[0]['deshecho_en'] = '2026-12-24T21:00:00Z'
            return route.fulfill(json=dict(guardado=g, antes='Por decidir', despues='Hecho', efecto=[dict(area='Banco', texto='Queda decidido')], revision=rev))
        if n == 'amj_admin_banco_extracto_quitar': G.append((n, a)); next(x for x in X if x['id'] == a['p_id'])['estado'] = 'quitado'; return route.fulfill(json=dict(ok=True))
        if n == 'amj_admin_factura_revisar':
            G.append((n, a))
            if a['p_accion'] == 'pdf': return route.fulfill(json=dict(pdf=PDF, nombre='N1.pdf'))
            F[:] = [f for f in F if f['id'] != a['p_id'] and not (a['p_accion'] == 'vale' and f['numero'] == 'N1')]; return route.fulfill(json=dict(ok=True))
        al = lambda k, t: dict(clave=k, detalle=t, desde='2026-12-24T09:00:00Z')
        return route.fulfill(json={'amj_admin_vigilancia': [al('banco_decidir:1340', 'Hay 6 movimientos por decidir en la cuenta ····1340.'), al('banco_decidir:9999', 'ya resuelta'), al(f'banco_rechazado:{I(403)}', 'El extracto «Otro.pdf» no ha entrado: faltan días.'), al('banco_extracto:4403', 'Cuenta de Stripe: todavía no ha entrado ningún extracto.'), al('factura_revisar', 'Hay 3 facturas recibidas por revisar'), al('banco_cobro:abc', 'El cobro de la factura 075/27/9 está anotado y no aparece en el banco.')],
            'amj_admin_ficha_clientes': [], 'amj_admin_cierre_banco': None}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+9e6,email:'a@b.c'}))")
    foto = lambda n: OUT and p.screenshot(path=str(OUT / f'ban-{cap}-{n}.png'), full_page=True)
    def abre(base, s): p.goto(BASE + base); p.wait_for_timeout(1300); p.evaluate(f"document.querySelector('.nav[data-sec={s}]').click()"); p.wait_for_timeout(500)
    D = p.locator('#fcd'); go = D.locator('.go'); t = p.locator('#obody'); w = lambda: p.wait_for_timeout(700)
    B = lambda n: t.get_by_role('button', name=n, exact=True)
    def guarda(): w(); assert go.is_enabled(), D.inner_text(); go.click(); D.wait_for(state='detached'); w()
    ult = lambda: G[-1][1]
    modo['viejo'] = 1; abre('', 'banco'); assert 'Igdrasil' in t.inner_text() and 'Meter un extracto' not in t.inner_text() and not E, E; modo.pop('viejo')
    for base in ('beta/', ''):
        abre(base, 'banco'); x = t.inner_text(); assert all(z in x for z in ('5721,60 €', 'saldo real', 'Propuestos · 4', 'Por decidir · 3', 'todavía sin extracto', 'Está en el banco', 'Todavía no aparece', 'Faltan días', 'Reconocido solo')) and 'undefined' not in x and 'null' not in x, x
        assert not p.evaluate("[...document.querySelectorAll('#obody *')].some(e=>e.getBoundingClientRect().right>innerWidth+1&&!e.closest('#bn-ant,table'))"), 'desborda'
    foto('lista')
    # subir
    t.get_by_label('Extracto en PDF').set_input_files([dict(name=f'{n}.pdf', mimeType='application/pdf', buffer=b'%PDF-1.4 x') for n in ('bien', 'mal', 'otro')]); p.wait_for_timeout(1500); x = t.inner_text(); assert '8 movimientos nuevos, 2 reconocidos y 5 por decidir' in x and 'no coinciden con el extracto anterior' in x and 'no es un extracto de Santander' in x, x[:900]
    # confirmar lo propuesto
    B('Confirmar · −440,44 € del 22/12/2026').click(); D.wait_for(); w(); assert ult()['p_datos'] == dict(tipo='factura', bandeja=I(301)) and ult()['p_guardar'] is False; foto('decidir'); guarda(); assert ult()['p_guardar'] and 'Propuestos · 3' in t.inner_text()
    B('Confirmar · 363,00 € del 22/12/2026').click(); D.wait_for(); w(); assert ult()['p_datos'] == dict(tipo='cobro', cliente='ACME', documento='075/27/3', anotado='no'), ult(); modo['falla'] = 1; go.click(); w(); assert D.count() == 1 and 'ha cambiado' in D.inner_text(); guarda()
    B('Confirmar · 121,00 € del 22/12/2026').click(); D.wait_for(); w(); assert go.is_disabled(), 'dos cobros posibles: hay que elegir'; D.locator('select:visible').nth(1).select_option(index=1); w(); assert ult()['p_datos']['anotado'] == 'no', ult(); guarda()
    B('Confirmar · −850,00 € del 22/12/2026').click(); D.wait_for(); modo['dup'] = 1; w(); w(); 
    D.get_by_label('Concepto').fill('Retirada de socio'); w(); assert 'Ya hay un gasto' in D.inner_text() and go.is_disabled(); modo.pop('dup'); D.get_by_label('Concepto').fill('Retirada'); w(); assert ult()['p_datos'] == dict(tipo='gasto', proveedor='Antonio', concepto='Retirada', categoria='Otros', naturaleza='personal'); guarda()
    # preguntar lo que no sabe
    B('Es de una orden · −32,72 € del 22/12/2026').click(); D.wait_for(); w(); assert go.is_disabled(); D.get_by_label('Número de la orden').fill('AMJ-703'); w(); assert ult()['p_datos'] == dict(tipo='orden', orden='703'); D.get_by_role('button', name='Cancelar').click()
    B('Decir qué es · −32,72 € del 22/12/2026').click(); D.wait_for(); w(); assert go.is_disabled(); D.locator('select:visible').first.select_option('gasto'); [D.get_by_label(k).fill('Z') for k in ('Proveedor', 'Concepto')]; D.get_by_label('Categoría').select_option('Otros'); w(); assert go.is_disabled(), 'hay que decir de quién es'; D.locator('select:visible').first.select_option('tributo'); D.get_by_label('Qué impuesto o pago es').fill('Tasa de residuos'); guarda(); assert ult()['p_datos'] == dict(tipo='tributo', texto='Tasa de residuos')
    B('Decir qué es · 9,00 € del 22/12/2026').click(); D.wait_for(); w(); assert D.locator('option', has_text='Dinero propio').count() == 1; D.locator('select:visible').first.select_option('cobro'); w(); assert 'varias facturas' in D.inner_text(); D.get_by_role('button', name='Cancelar').click()
    # deshacer y quitar
    B('Deshacer · 121,00 € del 20/12/2026').click(); D.wait_for(); D.get_by_label('Motivo').fill('Era otro'); guarda(); assert G[-1][0].endswith('deshacer') and ult()['p_motivo'] == 'Era otro' and 'Deshecho el' in t.inner_text()
    assert t.get_by_role('button', name='Quitar · ').count() == 1, 'solo el último'; B('Dar por visto · Otro.pdf').click(); D.wait_for(); D.get_by_label('Motivo').fill('Ya envié otro'); guarda(); assert ult() == dict(p_id=I(403), p_motivo='Ya envié otro'), ult()
    # facturas
    with p.expect_download(): B('Ver PDF · Programas SA · N1 · 15,12 €').click()
    B('Completar · Nube SL · N9').click(); D.wait_for(); w(); assert go.is_disabled(); D.get_by_label('Total con IVA').fill('1.234,50'); guarda(); assert ult() == dict(p_id=I(503), p_accion='importe', p_datos=dict(total_ct=123450)), ult()
    B('Vale esta · Programas SA · N1 · 15,12 €').click(); D.wait_for(); guarda(); assert ult()['p_accion'] == 'vale' and 'por revisar' not in t.inner_text()
    # alertas
    F.append(dict(id=I(504), motivo='sin_importe', emisor='Z', numero='Z1', fecha=None, total_ct=None, pdf=False)); X[2]['estado'] = 'rechazado'
    abre('beta/', 'alertas'); x = t.inner_text(); assert 'Banco ····1340' in x and '9999' not in x and 'Facturas recibidas' in x and 'Cobro anotado sin su ingreso' in x, x; foto('alertas')
    t.locator('.ali', has_text='Extracto de Santander').click(); t.locator('.alac button', has_text='Dar por visto').click(); D.wait_for(); D.get_by_label('Motivo').fill('Visto ya'); guarda(); assert t.locator('.ali', has_text='Extracto de Santander').count() == 0
    t.locator('.ali', has_text='Banco ····1340').click(); t.locator('.alac button', has_text='Abrir Banco').click(); w(); assert 'Meter un extracto' in t.inner_text(); assert not E, E; cx.close()
with sync_playwright() as q:
    b = q.chromium.launch()
    for a, c in ((1280, 'pc'), (390, 'movil')): prueba(b, a, c); print('PASS', c)

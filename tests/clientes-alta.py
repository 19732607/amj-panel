"""Añadir un cliente (AMJ-ARQ-004): formulario, vista previa por áreas, guardar, completar después y sin servidor nuevo. Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/clientes-alta.py [carpeta para capturas]"""
import copy, mimetypes, pathlib, re, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
ns = {'__file__': str(R / 'tests/ficha-cliente.py')}; exec((R / 'tests/ficha-cliente.py').read_text().split('def prueba(')[0], ns); BASE = ns['BASE']
def nuevo(a):
    d = a['p_datos']; f = copy.deepcopy(next(x for x in ns['FICHAS'] if x['prefijo'] == 'ENSO')); g = d.get
    f.update(codigo=a['p_codigo'], prefijo=a['p_codigo'], nombre=d['nombre'], ciudad=d['ciudad'], no_aplica=g('no_aplica', []), pisos=[], control=[dict(dato='nif', tipo='falta', detalle='Sin dato')], camino_conectado=False,
      historial=[dict(id=a['p_id'], dato='cliente', antes='No estaba', despues=d['nombre'], vale_desde='2026-12-23', soporte=a['p_soporte'], en='2026-12-23T17:00:00Z', por='Antonio', deshecho_en=None)])
    f['contrato'] = dict(inicio=g('inicio'), fin=g('fin'), cuota=g('cuota'), mes_natural=True, limite_compras=None, cuotas_finance=[]); f['facturacion'] = dict(razon_social=g('razon_social'), nif=g('nif'), domicilio=g('domicilio'), dia_cierre=None, dia_emision=None, pago=g('pago'), vence_fin_mes=g('fin_de_mes'), por_sociedad=False, sociedades=[])
    f['informes'] = dict(correos=g('correos', []), camino=g('camino'), calendario=[]); return f
def prueba(b, ancho, cap):
    F = copy.deepcopy(ns['FICHAS']); L, E, modo = [], [], {}
    for x in F: x.update(historial=[], camino_conectado=True, alta_clientes=True, pisos=[dict(codigo='CE10_21', direccion='Calle de Ensayo 10, 2-1, 46010, Valencia', localidad='Valencia', estado='activo')])
    cx = b.new_context(viewport=dict(width=ancho, height=900)); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if '/rpc/' not in u: return route.abort()
        n = u.rsplit('/', 1)[1]
        if n in ('amj_admin_cliente_crear', 'amj_admin_ficha_cambiar', 'amj_admin_ficha_deshacer'):
            a = route.request.post_data_json; L.append((n, a))
            if modo.get('error'): return route.fulfill(status=400, json=dict(message=modo['error']))
            if a['p_guardar'] and n.endswith('cliente_crear'): F.append(dict(nuevo(a), alta_clientes=True))
            if a['p_guardar'] and n.endswith('deshacer'): F.pop()
            ef = [dict(area='Órdenes', estado='Falta', texto='Su primer piso. Al añadirlo, el cliente se podrá elegir en «Nueva orden» del Panel y en la app'), dict(area='FINANCE', estado='Listo', texto='01/2027, 17 de 31 días: 548,39 € + IVA. Después, 1.000 € + IVA al mes'), dict(area='Revisar', estado='Revisar', texto='Ese NIF ya es el de ENSO')] if n.endswith('crear') else [dict(area='FINANCE', texto='Saldrá en las próximas facturas')]
            return route.fulfill(json=dict(guardado=a['p_guardar'], id=a.get('p_id'), antes='No estaba', despues='Cliente Ejemplo · DEMO', efecto=ef, revision='r1'))
        return route.fulfill(json={'amj_admin_ficha_clientes': F, 'amj_client_properties': []}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+36e5,email:'e@e.invalid'}))")
    foto = lambda n, q=None: OUT and (q or p).screenshot(path=OUT / f'{cap}-{n}.png')
    def abre(base):
        p.goto(BASE + base + '?seccion=clientes&cliente=HELPHOUSING'); p.evaluate("document.querySelector('.nav[data-sec=clientes]').click()"); p.wait_for_selector('.fccab')
    for x in F: x['alta_clientes'] = False
    abre(''); assert p.get_by_role('button', name='Añadir cliente').count() == 0, 'sin servidor nuevo no aparece'
    for x in F: x['alta_clientes'] = True
    for base in ('beta/', ''): abre(base); p.get_by_role('button', name='Añadir cliente').wait_for(); assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), 'la página desborda'
    foto('boton'); D = p.locator('#fcd'); go = D.locator('.go'); G = lambda n: D.get_by_label(n, exact=True); C = lambda n: D.get_by_label(re.compile('^' + re.escape(n))).first
    p.get_by_role('button', name='Añadir cliente').click(); D.wait_for(); p.wait_for_timeout(500); assert not L, 'vacío no pregunta al servidor'
    C('Nombre').fill('El Ñandú Residencias'); assert C('Código').input_value() == 'NANDU', C('Código').input_value(); C('Código').fill('demo'); C('Nombre').fill('Cliente Ejemplo'); assert C('Código').input_value() == 'demo', 'el código escrito a mano se respeta'
    p.wait_for_timeout(500); assert not L; G('Ciudad').fill('Valencia'); p.wait_for_timeout(700); a = L[-1][1]; assert a['p_codigo'] == 'DEMO' and a['p_datos'] == dict(nombre='Cliente Ejemplo', ciudad='Valencia', en_kpi=True, hora_inicio='09:00', hora_fin='18:00') and not a['p_guardar'], a
    t = D.inner_text(); assert 'Falta' in t and 'Listo' in t and '548,39' in t and 'los demás clientes' in t; assert go.is_disabled(), 'sin documento no guarda'
    n0 = len(L); G('Cuota mensual (€, sin IVA)').fill('mil'); p.wait_for_timeout(700); assert len(L) == n0 and 'Revisa la cuota' in D.inner_text(); G('Cuota mensual (€, sin IVA)').fill('1.000,00')
    for k, v in {'Empieza': '2027-01-15', 'Termina': '2028-01-14', 'Avisos al mes': '40', 'Razón social': 'Ejemplo SL', 'NIF': 'B12345678', 'Domicilio fiscal': 'Calle Uno 1', 'Forma de pago': 'Transferencia bancaria', 'Plazo de urgencia (horas)': '3', 'Hora de bloque (€, sin IVA)': '35', 'Hora fuera de horario (€, sin IVA)': '70', 'Correos de los informes, separados por comas': 'a@e.com, b@e.com', 'Correo para «técnico en camino»': 'c@e.com'}.items(): G(k).fill(v)
    C('Informe de trabajos').select_option('semanal'); G('Plazo de llegada (horas): no aplica').check(); assert G('Plazo de llegada (horas)').is_disabled(); p.wait_for_timeout(700); d = L[-1][1]['p_datos']
    assert d == dict(nombre='Cliente Ejemplo', ciudad='Valencia', en_kpi=True, hora_inicio='09:00', hora_fin='18:00', no_aplica=['plazo_llegada_horas'], inicio='2027-01-15', fin='2028-01-14', razon_social='Ejemplo SL', nif='B12345678', domicilio='Calle Uno 1', pago='Transferencia bancaria', informes='semanal', camino='c@e.com', fin_de_mes=True, correos=['a@e.com', 'b@e.com'], cuota=1000, cupo=40, urgencia=3, tarifa_bloque=35, tarifa_fuera=70), d
    assert D.evaluate('e=>e.scrollWidth<=e.clientWidth+1'), 'la ventana desborda'
    if OUT: D.evaluate("e=>{e.style.maxHeight='none'}"); p.set_viewport_size(dict(width=ancho, height=3600)); foto('alta', D); p.set_viewport_size(dict(width=ancho, height=900)); D.evaluate("e=>{e.style.maxHeight=''}")
    for err, txt in (('CODIGO_PALABRA', 'palabra corriente'), ('CLIENTE_REPETIDO', 'Ya hay un cliente'), ('FALTA_INICIO', 'fecha de inicio')):
        modo['error'] = err; G('Ciudad').fill('Valencia ' + err[:3]); p.wait_for_timeout(700); assert txt in D.inner_text() and go.is_disabled(), err
    modo.clear(); G('Ciudad').fill('Valencia'); G('Razón social').fill(''); G('NIF').fill(''); G('Forma de pago').fill(''); G('Cuota mensual (€, sin IVA)').fill(''); G('Correo para «técnico en camino»').fill(''); p.wait_for_timeout(700)
    D.get_by_label('Contrato o correo que lo respalda').fill('Contrato del 23/12'); go.click(); D.wait_for(state='detached'); assert L[-1][1]['p_guardar'] and L[-1][1]['p_revision'] == 'r1'; p.wait_for_timeout(500)
    t = p.locator('#obody').inner_text(); assert re.search(r'^Cliente Ejemplo$', p.locator('.fch h2').inner_text()), 'se abre la ficha nueva: ' + p.locator('.fch h2').inner_text(); assert 'Todavía no tiene pisos' in t and p.get_by_role('button', name='Añadir piso').count() == 1 and 'Cliente: No estaba → Cliente Ejemplo' in t, t[-900:]; assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'); foto('ficha')
    def cambia(boton, **campos):
        p.get_by_role('button', name='Cambiar ' + boton, exact=True).click(); [G(k).fill(v) for k, v in campos.items()]; p.wait_for_timeout(700); a = L[-1][1]; D.get_by_role('button', name='Cancelar').click(); return a
    a = cambia('NIF', **{'Texto nuevo': 'B12345678'}); assert (a['p_dato'], a['p_valor']) == ('nif', dict(texto='B12345678')), a
    a = cambia('Forma de pago', **{'Forma de pago': 'Transferencia'}); assert (a['p_dato'], a['p_valor']) == ('forma_pago', dict(texto='Transferencia', fin_de_mes=False)), a
    a = cambia('Cuota mensual', **{'Cuota (€ al mes, sin IVA)': '310,50'}); assert (a['p_dato'], a['p_valor']) == ('cuota_mensual', dict(nueva=310.5)), a
    a = cambia('Aviso «técnico en camino»', **{'Correo nuevo': 'v@y.com'}); assert (a['p_dato'], a['p_valor']) == ('aviso_camino', dict(correo='v@y.com')), a
    p.get_by_role('button', name='Deshacer Cliente').click(); D.locator('.fcdf').first.wait_for(); D.get_by_label('Motivo').fill('Era un ensayo'); D.locator('.go').click(); D.wait_for(state='detached'); p.wait_for_timeout(500); assert p.locator('.fch h2').count() == 1 and 'Cliente Ejemplo' not in p.locator('#obody').inner_text(), 'tras deshacer se enseña otro cliente'
    assert not E, E; cx.close()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); prueba(b, 1360, 'pc'); prueba(b, 390, 'movil'); b.close()
print('PASA: añadir cliente, vista previa, guardar, completar y deshacer; ordenador y móvil, Panel principal y beta.')

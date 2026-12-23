"""Ficha única de cliente (AMJ-ARQ-001). Navegador real con servidor simulado: ninguna petición sale a Internet.
Uso: python3 tests/ficha-cliente.py [carpeta para capturas]"""
import json, mimetypes, pathlib, sys, time
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
def ctl(*x): return [dict(zip(('dato', 'tipo', 'detalle'), i)) for i in x]
def ficha(cod, pre, nom, ciu, **k):
    b = dict(codigo=cod, prefijo=pre, nombre=nom, ciudad=ciu, no_aplica=[], control=[], pisos=[],
        contrato=dict(inicio='2026-10-19', fin='2027-12-17', cuota=2190, mes_natural=True, limite_compras=None, cuotas_finance=[]),
        facturacion=dict(razon_social='Sociedad de ensayo S.L.', nif='B00000000', domicilio='Calle de ensayo, 1', dia_cierre=27, dia_emision=None, pago='Transferencia', por_sociedad=False, sociedades=[]),
        servicio=dict(cupo=100, llegada_horas=3, urgencia_horas=3, hora_inicio='09:00', hora_fin='18:00', festivos='Valencia'),
        tarifas=dict(hora_bloque=35, hora_fuera_horario=70, adicionales=None),
        informes=dict(correos=['cliente@ensayo.invalid'], camino='camino@ensayo.invalid', calendario=[dict(tipo='servicio', cadencia='semanal'), dict(tipo='cierre_mensual', cadencia='cierre27')]))
    for a, v in k.items(): b[a] = {**b[a], **v} if isinstance(v, dict) else v
    return b
FICHAS = [
  ficha('ENSO', 'ENSO', 'ENSO Coliving', 'Madrid y Valencia', no_aplica=['cupo_mensual'], contrato=dict(inicio=None, fin=None, cuota=None, mes_natural=False, cuotas_finance=[dict(concepto='Contrato · Madrid', importe=2000), dict(concepto='Contrato · Valencia', importe=2000, desde='2026-11-01'), dict(concepto='Contrato · Madrid', importe=2100, desde='2099-03-01')]),
    servicio=dict(cupo=None, llegada_horas=None, urgencia_horas=None), tarifas=dict(hora_bloque=None, hora_fuera_horario=None), informes=dict(calendario=[], camino=None),
    control=ctl(*[(d, 'falta', 'Sin dato') for d in ('contrato_inicio', 'contrato_fin', 'plazo_llegada_horas', 'plazo_urgencia_horas', 'tarifa_hora_bloque', 'tarifa_hora_fuera_horario', 'calendario_informes', 'aviso_camino')], ('cuota_mensual', 'revisar', 'La cuota está en FINANCE, no en la ficha'))),
  ficha('HELPHOUSING', 'HELP', 'HELPHOUSING', 'Valencia'),
  ficha('HELPBCN', 'HELPBCN', 'HELPHOUSING Barcelona', 'Barcelona', no_aplica=['plazo_llegada_horas'], contrato=dict(inicio='2026-12-01', fin='2027-01-29', cuota=2390, limite_compras=150),
    facturacion=dict(razon_social='Sociedad A', nif='A1', dia_cierre=None, dia_emision=5, por_sociedad=True, sociedades=[dict(nif='A1', nombre='Sociedad A', pisos=19), dict(nif='B1', nombre='Sociedad B', pisos=13)]),
    servicio=dict(llegada_horas=None, festivos='Barcelona'), tarifas=dict(adicionales=dict(bloque=350, llaves=120, salida=120, hora_urgente=50, horas_bloque=10, avisos_bloque=10)), informes=dict(calendario=[]),
    control=ctl(('calendario_informes', 'falta', 'Sin dato'), ('contrato_fin', 'revisar', 'Quedan 37 días'), ('festivos', 'revisar', 'No hay festivos cargados de Barcelona a partir de hoy'), ('cuota_mensual', 'contradice', 'La ficha dice 2390 € y FINANCE 2500 €'), ('pisos', 'contradice', '2 pisos sin sociedad a la que facturar los materiales')))]
PISOS = [dict(client_code=c, code=p, address='Calle de ensayo ' + p, locality=l) for c, p, l in (('ENSO', 'M1', 'Madrid'), ('HELP', 'V1', 'Valencia'), ('HELPBCN', 'B1', 'Barcelona'), ('HELPBCN', 'B2', 'Barcelona'))]
VIG = [dict(clave='contrato_ficha:HELPBCN', detalle='HELPHOUSING Barcelona: dos áreas tienen datos distintos.', desde='2026-12-23T09:00:00Z', visto='2026-12-23T09:00:00Z')]
BASE = 'https://19732607.github.io/amj-panel/'
def prueba(b, con_ficha, ancho, ruta='beta/', cap=None):
    llamadas, errores = [], []; cx = b.new_context(viewport=dict(width=ancho, height=900)); p = cx.new_page(); p.on('pageerror', lambda e: errores.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if '/rpc/' in u:
            n = u.rsplit('/', 1)[1]; llamadas.append(n)
            if n == 'amj_admin_ficha_clientes': return route.fulfill(json=FICHAS) if con_ficha else route.fulfill(status=con_ficha is None and 503 or 404, json=dict(message='Could not find the function'))
            return route.fulfill(json={'amj_client_properties': PISOS, 'amj_admin_vigilancia': VIG}.get(n, []))
        return route.abort()
    p.route('**/*', r)
    p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+36e5,email:'ensayo@ensayo.invalid'}))")
    p.goto(BASE + ruta); p.evaluate("document.querySelector('.nav[data-sec=\"clientes\"]').click()"); p.wait_for_selector('#clientes-ficha-cliente'); p.wait_for_timeout(300); T = lambda: p.locator('#obody').inner_text()
    tab = lambda n: p.locator(f'[role=tab]', has=p.locator('.nombre-corto', has_text=__import__('re').compile(f'^{n}$'))).click()
    if con_ficha:
        tab('ENSO'); t = T(); assert 'Sin cupo' in t and 'Faltan 8 datos' in t and '2.000 € Madrid + 2.000 € Valencia' in t and '+ 2.100' not in t and 'Desde el 01/03/2099: 2.100 € Madrid' in t, t
        if cap and OUT: p.screenshot(path=OUT / f'{cap}-enso.png', full_page=True)
        tab('HELPHOUSING'); t = T(); assert 'Ficha completa' in t and '2.190 €' in t and 'Semanal · Cierre del día 27' in t and 'Sin dato' not in t, t
        if cap and OUT: p.screenshot(path=OUT / f'{cap}-help.png', full_page=True)
        tab('HELPBCN'); t = T()
        for x in ('Falta 1 dato', '2 datos no coinciden', 'Sin hora fija', '120 € por salida + 50 € la hora', 'Cuota y materiales de 19 pisos', 'La ficha dice 2390 € y FINANCE 2500 €', '2 pisos sin sociedad', 'HELPBCN-B1'): assert x in t, (x, t)
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth') or ancho > 700, 'desborda en móvil'
        if cap and OUT: p.screenshot(path=OUT / f'{cap}-bcn.png', full_page=True)
        p.locator('.fcu button', has_text='FINANCE').first.click(); assert p.locator('.nav.on').get_attribute('data-sec') == 'ingresos'
        if ruta == 'beta/':
            ir = lambda s: p.evaluate(f"document.querySelector('.nav[data-sec={s}]').click()"); ir('clientes'); tab('ENSO'); ir('alertas'); p.get_by_text('Datos de cliente que no coinciden').first.click()
            p.get_by_role('button', name='Abrir la ficha del cliente').click(); assert 'HELPHOUSING Barcelona' in T()
    else:
        t = T(); assert ('No se ha podido leer la ficha' if con_ficha is None else 'Este cliente aún no tiene ficha') in t and 'ENSO-M1' in t, t
        n = llamadas.count('amj_admin_ficha_clientes'); assert n <= 2, n
    assert not errores, errores
    malas = [x for x in llamadas if any(v in x for v in ('guardar', 'anular', 'decidir', 'record', 'crear', 'assign'))]; assert not malas, malas
    cx.close()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    prueba(b, True, 1360, cap='pc'); prueba(b, True, 390, cap='movil'); prueba(b, True, 1360, ruta=''); prueba(b, False, 1360); prueba(b, None, 1360); b.close()
print('PASA: ficha con y sin servidor, ordenador y móvil, Panel principal y beta; sin escrituras.')

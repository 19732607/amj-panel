"""Avisos de clientes (AMJ-ARQ-030). Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/avisos-clientes.py [carpeta para capturas]"""
import mimetypes, pathlib, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; BASE = 'https://19732607.github.io/amj-panel/'
I = lambda n: f'00000000-0000-4000-8000-000000000{n}'
def prueba(b, ancho, cap):
    G = []; E = []; modo = {}
    AV = dict(modo='activo', ahora='2027-01-08T10:00:00+00:00', caben=5, minutos=60, fin='18:00', max=5, aceptar=30, horas=[dict(hasta='13:00', caben=5), dict(hasta='14:00', caben=4)], riesgo=[], espera=[],
        confirmar=[dict(id=I(101), numero=9, cliente='HELP', piso='A1_1', direccion='Calle 1', ciudad='Valencia', quien='Laura Ejemplo', motivo='coordinar', detalle='Este piso se coordina antes con la propietaria.', descripcion='La cerradura no gira', acceso='Llaves', at='2027-01-08T09:00:00+00:00', referencia=None, previa=None, tecnico='sin técnico', fotos=['avisos/' + I(301)])],
        asignadas=[dict(id=I(102), numero=8, referencia=700, cliente='HELP', piso='A2_2', direccion='Calle 2', ciudad='Valencia', quien='<img src=x onerror=alert(1)>', descripcion='Gotea', acceso='Llaves', fotos=[], at='2027-01-08T08:30:00+00:00', estado='awaiting_technician', tecnico='Jorge Ejemplo', inicio=None, final=None, hoy=True, pasos=[dict(at='2027-01-08T08:30:00+00:00', accion='asignada', texto='Va primero en su ciudad.', tecnico='Jorge Ejemplo', solo=True)])],
        carga=[dict(ciudad='Barcelona', laborable=False, tecnicos=[dict(id=I(902), nombre='Luis Ejemplo', hoy=0, abiertas=0)]), dict(ciudad='Valencia', laborable=True, tecnicos=[dict(id=I(901), nombre='Jorge Ejemplo', hoy=1, abiertas=1, primero=True, no_contesto=False)])],
        personas=dict(clientes=[dict(cliente='HELP', ciudad='Valencia', dominio='@helphousing.com', enlace=None)], lista=[dict(id=I(401), cliente='HELP', nombre='Laura Ejemplo', correo='laura@example.org', manual=False, quitada=False, uso='2027-01-08T09:00:00+00:00', avisos=2)]))
    VIG = [dict(clave='aviso_cliente:9', detalle='Aviso 9 · HELP-A1_1', desde='2027-01-08T09:00:00Z', clase='operacion')]
    cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block'); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if '/storage/v1/object/authenticated/amj-service-media/avisos/' in u: return route.fulfill(body=(R / 'icono/panel-192.png').read_bytes(), content_type='image/png')
        if '/rpc/' not in u: return route.fulfill(json=[]) if '/rest/v1/' in u else route.abort()
        n = u.rsplit('/', 1)[1]; a = route.request.post_data_json or {}
        if n.startswith('amj_admin_aviso'):
            if modo.get('viejo'): return route.fulfill(status=404, json=dict(message='no'))
            if n != 'amj_admin_avisos':
                G.append((n, a))
                if modo.get('cae'): return route.fulfill(status=400, json=dict(message='YA_DECIDIDO'))
            if n == 'amj_admin_aviso_decidir': AV['confirmar'] = []; VIG.clear()
            if n == 'amj_admin_avisos_modo': AV['modo'] = a['p_modo']
            if n == 'amj_admin_avisos_enlace': AV['personas']['clientes'][0]['enlace'] = '2027-01-08T10:00:00+00:00'; return route.fulfill(json=dict(ok=True, llave='k' * 43))
            return route.fulfill(json=AV if n == 'amj_admin_avisos' else dict(ok=True))
        return route.fulfill(json={'amj_admin_vigilancia': VIG, 'amj_admin_materials_pending': dict(receipts=[], orders=[]), 'amj_admin_ingresos': dict(fijos=[], extras=[], meses=[], cobros=[])}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+9e6,email:'a@b.c'}))")
    w = lambda ms=900: p.wait_for_timeout(ms); t = p.locator('#obody'); foto = lambda n: OUT and p.screenshot(path=str(OUT / f'avisos-{cap}-{n}.png'), full_page=True)
    def abre(base, s): p.goto(BASE + base); w(1800); p.evaluate(f"document.querySelector('.nav[data-sec={s}]').click()"); w()
    def boton(x):
        q = t.get_by_role('button', name=x, exact=True)
        if q.count(): q.first.evaluate("e=>e.scrollIntoView({block:'center'})")
        return q
    for base in ('beta/', ''):
        abre(base, 'alertas'); assert 'Aviso de un cliente por decidir' in t.inner_text(), t.inner_text(); t.get_by_role('button', name='Abrir Avisos de clientes').first.click(); w()
        x = t.inner_text(); assert all(z in x for z in ('Por confirmar: 1', 'La cerradura no gira', 'Lo envía Laura Ejemplo', 'Hablar antes con la propietaria')), x; assert p.locator('#avn').text_content() == '1'; assert t.locator('.av-fo img').count() == 1, 'foto'
        boton('Asignadas solas').click(); w(200); x = t.inner_text(); assert 'Va primero' in x and 'Barcelona hoy no es laborable' in x and 'Caben 4 más' in x and '<img src=x' in x, x
    foto('asignadas'); boton('Quién avisa').click(); w(200); assert 'encendidos' in t.inner_text() and 'Todavía no hay enlace' in t.inner_text()
    boton('Crear enlace').click(); w(); assert t.get_by_label('Enlace nuevo').input_value() == 'https://amjmaintenance.es/avisos#' + 'k' * 43; assert G[-1] == ('amj_admin_avisos_enlace', dict(p_cliente='HELP', p_accion='crear')); foto('quien')
    p.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); w(1500); assert t.get_by_label('Enlace nuevo').count() == 1, 'el enlace nuevo no desaparece solo'
    boton('Autorizar a alguien sin correo de la empresa').click(); w(200); t.get_by_label('Nombre', exact=True).fill('Portero'); t.get_by_label('Correo', exact=True).fill('p@example.org')
    p.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); w(1500); assert t.get_by_label('Nombre', exact=True).input_value() == 'Portero', 'la recarga no borra lo que se escribe'
    boton('Autorizar').click(); w(); assert G[-1][0] == 'amj_admin_avisos_persona' and G[-1][1]['p_accion'] == 'anadir' and G[-1][1]['p_datos']['correo'] == 'p@example.org', G[-1]
    n = len(G); boton('Apagar los avisos').click(); w(200); assert len(G) == n, 'pregunta antes de apagar'; boton('Sí, apagarlos').click(); w(); assert G[-1] == ('amj_admin_avisos_modo', dict(p_modo='apagado')) and 'Avisos automáticos: apagados' in t.inner_text()
    boton('Encender los avisos').click(); w(); assert G[-1][1] == dict(p_modo='activo')
    t.get_by_role('button', name='Por confirmar: 1').click(); w(200); modo['cae'] = 1; boton('Ya está hablado: crear orden').click(); w(); assert 'ya está decidido' in t.inner_text(); modo.pop('cae')
    boton('Ya está hablado: crear orden').click(); w(1500); assert G[-1] == ('amj_admin_aviso_decidir', dict(p_aviso=I(101), p_accion='crear', p_datos={})) and 'No hay nada que decidir' in t.inner_text() and p.locator('#avn').text_content() == ''
    assert p.evaluate('document.documentElement.scrollWidth') <= ancho + 1, 'se sale de la pantalla'
    modo['viejo'] = 1; p.goto(BASE); w(1800); assert p.locator('#navav').is_hidden() and p.locator('#seccion-movil option[value=avisos]').evaluate('o=>o.disabled'), 'sin servidor no aparece'
    assert not E, E; cx.close()
with sync_playwright() as pw:
    try: b = pw.chromium.launch()
    except Exception: b = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    prueba(b, 1280, 'pc'); prueba(b, 390, 'movil'); b.close()
print('AVISOS_CLIENTES_OK')

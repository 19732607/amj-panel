"""Comercial (AMJ-ARQ-011): lista, buscar, traer de Airtable, siguiente paso, perdido, orden, hacerlo cliente, añadir, deshacer y alertas. Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/comercial.py [carpeta para capturas]"""
import mimetypes, pathlib, re, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; BASE = 'https://19732607.github.io/amj-panel/'
I = lambda n: f'00000000-0000-4000-8000-000000000{n}'
def prueba(b, ancho, cap):
    con = lambda n, **k: dict(dict(id=I(n), origen='web', entrada_at='2026-12-20T09:00:00Z', empresa=f'Empresa {n}', nombre='Ana', tipo='Coliving', email='ana@ejemplo.es', telefono='600 00 00 00', ciudad='Madrid', inmueble=None, servicio=None, mensaje='Necesitan mantenimiento', web='https://www.ejemplo.es/', linkedin=None, prioridad=None, notas=None, estado='nuevo', paso=None, paso_fecha=None, motivo=None, cliente=None, es_prueba=False, sin_respuesta=False, vencido=False, orden=None, orden_propuesta=None, historial=[]), **k)
    C = [con(101, sin_respuesta=True), con(102, estado='conversacion', paso='Llamar', paso_fecha='2027-01-10'), con(103, estado='propuesta', paso='Ver si contesta', paso_fecha='2026-12-20', vencido=True), con(104, estado='por_contactar', origen='captacion', prioridad='A · encaja', mensaje=None), con(105, es_prueba=True), con(106, orden_propuesta=628, empresa=None, nombre='Particular')]
    G, E, modo = [], [], dict(importado=False); ef = [dict(area='Comercial', texto='Queda abierto con su siguiente paso'), dict(area='Vigilancia', texto='Avisa ese día')]
    cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block'); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if u.endswith('amj-admin-commercial-requests'):
            G.append(('importar', route.request.post_data_json)); modo['importado'] = True; C.append(con(107, estado='por_contactar', origen='captacion', empresa='Traída')); return route.fulfill(json=dict(ok=True, nuevos=61))
        if '/rpc/' not in u: return route.fulfill(json=[]) if '/rest/v1/' in u else route.abort()
        n = u.rsplit('/', 1)[1]; a = route.request.post_data_json or {}
        if n == 'amj_admin_comercial': return route.fulfill(status=404, json=dict(message='no')) if modo.get('viejo') else route.fulfill(json=dict(hoy='2026-12-24', importado=modo['importado'], clientes=[dict(codigo='ACME', nombre='Acme')], contactos=C))
        if n.startswith('amj_admin_comercial_'):
            G.append((n, a)); g = a['p_guardar']
            if g and n.endswith('guardar'):
                if modo.pop('falla', None): return route.fulfill(status=400, json=dict(message='VISTA_DESACTUALIZADA'))
                c = next((c for c in C if c['id'] == a['p_contacto']), None)
                if not c: c = con(108, id=a['p_contacto'], origen=a['p_datos'].get('origen')); C.append(c)
                d = dict(a['p_datos']); o = d.pop('orden', None); c.update(d); c.update(vencido=False, sin_respuesta=False, orden=o and int(o)); [h.update(vigente=False) for h in c['historial']]; c['historial'].insert(0, dict(id=a['p_id'], resumen='Cambio ' + c['estado'], nota=a['p_nota'], en='2026-12-24T18:00:00Z', por='Antonio', deshecho_en=None, vigente=True))
            if g and n.endswith('deshacer'): next(h for c in C for h in c['historial'] if h['id'] == a['p_id']).update(deshecho_en='2026-12-24T19:00:00Z', vigente=False)
            rev = 'r' + str(sorted((a.get('p_datos') or {}).items()))
            if g and a['p_revision'] != rev: return route.fulfill(status=400, json=dict(message='VISTA_DESACTUALIZADA'))
            return route.fulfill(json=dict(guardado=g, antes='Nuevo', despues='En conversación', efecto=ef, revision=rev))
        if n == 'amj_admin_cliente_crear': G.append((n, a)); return route.fulfill(json=dict(guardado=a['p_guardar'], antes='No estaba', despues='x', efecto=ef, revision='c1'))
        return route.fulfill(json={'amj_admin_vigilancia': [dict(clave=f'comercial_nuevo:{I(101)}', detalle='Empresa 101: contacto sin respuesta', desde='2026-12-22T09:00:00Z'), dict(clave=f'comercial_paso:{I(103)}', detalle='Empresa 103: toca «Ver si contesta»', desde='2026-12-22T09:00:00Z'), dict(clave='comercial_correo', detalle='2 contactos sin correo', desde='2026-12-22T09:00:00Z')], 'amj_admin_ficha_clientes': [dict(codigo='ACME', nombre='Acme', prefijo='ACME', alta_clientes=True, historial=[], pisos=[], facturacion=dict(sociedades=[]), contrato=dict(cuotas_finance=[]), servicio={}, tarifas={}, informes={})]}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+9e6,email:'a@b.c'}))")
    foto = lambda n: OUT and p.screenshot(path=str(OUT / f'com-{cap}-{n}.png'), full_page=True)
    def abre(base, s): p.goto(BASE + base); p.wait_for_timeout(1300); p.evaluate(f"document.querySelector('.nav[data-sec={s}]').click()"); p.wait_for_timeout(500)
    D = p.locator('#fcd'); go = D.locator('.go'); t = p.locator('#obody'); dr = p.locator('#dr'); B = lambda n, w=t: w.get_by_role('button', name=n, exact=True); w = lambda: p.wait_for_timeout(700)
    modo['viejo'] = 1; abre('', 'ordenes'); assert p.locator('#navcm').is_hidden() and not E, E; modo.pop('viejo')
    for base in ('beta/', ''):
        abre(base, 'comercial'); x = t.inner_text(); assert all(z in x for z in ('Hay que hacer algo', 'Más de un día laborable sin respuesta', 'En conversación', 'Por contactar', 'Tu lista de Airtable')) and 'Empresa 105' not in x, x
        assert not p.evaluate("[...document.querySelectorAll('#obody *')].some(e=>e.getBoundingClientRect().right>innerWidth+1)"), 'desborda'; assert p.locator('#cmn').text_content() == '3', p.locator('#cmn').text_content()
    B('Traer la lista de Airtable').click(); w(); x = t.inner_text(); assert '61 contactos traídos' in x and 'Traída' in x and 'Tu lista de Airtable' not in x, x; foto('lista')
    t.get_by_label('Buscar contacto').click(); p.keyboard.type('empresa 102'); p.wait_for_timeout(300); assert 'Empresa 102' in t.inner_text() and 'Empresa 104' not in t.inner_text() and p.evaluate("document.activeElement.value") == 'empresa 102'; t.get_by_label('Buscar contacto').fill('')
    # siguiente paso
    B('Poner siguiente paso · Empresa 101').click(); D.wait_for(); assert go.is_disabled(); D.get_by_label('Qué toca').fill('Llamar el lunes'); D.get_by_label('Cuándo').fill('2026-12-28'); D.get_by_label('Nota, solo para AMJ').fill('No contesta'); w(); assert G[-1][1]['p_nota'] == 'No contesta', 'la nota se revisa'; assert G[-1][1]['p_datos'] == dict(estado='conversacion', paso='Llamar el lunes', paso_fecha='2026-12-28') and G[-1][1]['p_guardar'] is False; foto('paso'); go.click(); D.wait_for(state='detached'); w(); assert G[-1][1]['p_guardar'] and C[0]['estado'] == 'conversacion'
    # ficha, deshacer, perdido y orden
    B('Abrir · Empresa 101').click(); w(); x = dr.inner_text(); assert 'Llamar el lunes' in x and 'ana@ejemplo.es' in x and dr.locator('a[href="tel:600000000"]').count() == 1, x; foto('ficha'); B('Deshacer', dr).click(); D.wait_for(); w(); D.get_by_label('Motivo').fill('Me equivoqué'); go.click(); D.wait_for(state='detached'); w(); assert G[-1][0].endswith('deshacer') and 'Deshecho el' in dr.inner_text()
    B('No sale adelante', dr).click(); D.wait_for(); D.get_by_label('Por qué no sale adelante').fill('Ya tienen'); w(); go.click(); D.wait_for(state='detached'); w(); assert C[0]['estado'] == 'perdido' and B('Reabrir', dr).count() == 1; dr.get_by_role('button', name='Cerrar').click()
    B('Abrir · Particular').click(); w(); assert 'AMJ-628' in dr.inner_text(); B('Es una orden', dr).click(); D.wait_for(); w(); assert D.get_by_label('Número de su orden').input_value() == '628' and G[-1][1]['p_datos'] == dict(estado='ganado', cliente=None, orden='628'), G[-1]; D.get_by_role('button', name='Cancelar').click(); dr.get_by_role('button', name='Cerrar').click()
    # hacerlo cliente: sale relleno y queda enlazado; si el enlace falla, lo dice
    for falla in (True, False):
        abre('', 'comercial'); B('Abrir · Empresa 102').click(); w(); B('Hacerlo cliente', dr).click(); D.wait_for(); w(); assert D.get_by_label('Nombre', exact=True).input_value() == 'Empresa 102' and D.get_by_label('Ciudad', exact=True).input_value() == 'Madrid'; D.get_by_label('Contrato o correo').fill('Contrato 24/12'); 
        modo.update(falla=1) if falla else None; w(); go.click(); D.wait_for(state='detached'); p.wait_for_timeout(1500)
        if falla: assert 'su contacto no se ha enlazado' in t.inner_text(), t.inner_text()[:600]
    n, a = G[-1]; assert n.endswith('guardar') and a['p_guardar'] and a['p_datos'] == dict(estado='ganado', cliente='EMPRESA'), a
    # a mano
    abre('', 'comercial'); B('Añadir contacto').click(); D.wait_for(); assert go.is_disabled(); D.get_by_label('Empresa').fill('Nueva SL'); D.get_by_label('Teléfono').fill('611'); w(); assert G[-1][1]['p_datos'] == dict(origen='llamada', empresa='Nueva SL', telefono='611'), G[-1]; go.click(); D.wait_for(state='detached'); w(); assert 'Nueva SL' in t.inner_text()
    # alertas: se abren, se resuelven y desaparecen
    abre('beta/', 'alertas'); x = t.inner_text(); assert 'Empresa 103' in x and 'Empresa 101' not in x, x; t.locator('.ali', has_text='Empresa 103').click(); t.get_by_role('button', name=re.compile('Anotar qué toca')).click(); D.wait_for(); D.get_by_label('Cuándo').fill('2027-01-05'); w(); go.click(); D.wait_for(state='detached'); w(); assert t.locator('.ali', has_text='Empresa 103').count() == 0
    t.locator('.ali', has_text='sin correo').click(); t.get_by_role('button', name=re.compile('Ver los contactos')).click(); w(); assert 'Hay que hacer algo' in t.inner_text()
    assert not E, E; cx.close()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); prueba(b, 1360, 'pc'); prueba(b, 390, 'movil'); b.close()
print('PASA: Comercial: lista, buscar, traer de Airtable, siguiente paso, perdido, orden, hacerlo cliente, añadir, deshacer y alertas; ordenador y móvil, Panel principal y beta.')

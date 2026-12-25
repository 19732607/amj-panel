"""Lo que sabe el cliente (AMJ-ARQ-010): informes enviados, qué leyó, qué cambió, corregir, no hace falta, deshacer, PDF y recuperar. Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/informe-enviado.py [carpeta para capturas]"""
import base64, mimetypes, pathlib, re, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; BASE = 'https://19732607.github.io/amj-panel/'
I = lambda n: f'00000000-0000-4000-8000-000000000{n}'
orden = lambda ref, d, st='completed': dict(id=I(ref), reference=ref, revision=3, status=st, service='Mantenimiento general', description=d, address='Calle de Ensayo 1', locality='Barcelona', customer_kind='company', customer_name='Cliente', technician_name='Técnico', technician_id=I(900), created_at='2026-12-18T09:00:00Z', started_at='2026-12-18T09:00:00Z', finished_at='2026-12-18T11:00:00Z' if st == 'completed' else None)
PDF = b'%PDF-1.4\n%%EOF'
def prueba(b, ancho, cap):
    O = [orden(621, 'HELPBCN-TRA_1 | Caldera'), orden(600, 'HELPBCN-VA_1 | Persiana'), orden(491, 'HELPBCN-BL_4 | Termo'), orden(655, 'HELPBCN-CO_2 | Luz', 'in_progress')]
    ley = lambda t, p=None: dict(estado='completed', inicio='2026-12-18T09:00:00Z', cierre='2026-12-18T11:00:00Z', sin_ejecucion=False, texto=t, pendiente=p, pendiente_visto=p, falta=None)
    cam = lambda ref, c, **k: dict(dict(leido_id=I(ref + 200), order_id=I(ref), referencia=ref, cliente='HELPBCN', nombre='HELPHOUSING Barcelona', prefijo='HELPBCN', inmueble='TRA_1', clave='amj-informe-a', tipo='semanal', desde='2026-12-14', hasta='2026-12-20', enviado_en='2026-12-20T15:26:00Z', formato='cliente', estado='completed', cambios=c, como=None, motivo=None, decidido_en=None, leyo=ley('Se montó la válvula.', 'Revisar.'), hoy=ley('Se revisó la caldera.', 'Revisar.')), **k)
    C = [cam(621, ['trabajo']), cam(655, ['reabierta'], estado='in_progress'), cam(600, ['otro_cliente'])]; H = []; G, F, E, modo = [], [], [], {}
    env = lambda k, pdf, refs: dict(clave=k, cliente='HELPBCN', nombre='HELPHOUSING Barcelona', tipo='semanal', desde='2026-12-14', hasta='2026-12-20', enviado='2026-12-20T15:26:00Z', para=['cliente@ejemplo.es'], archivo='Informe.pdf', pdf=pdf, ordenes=[dict(id=I(r), ref=r, piso='X', corrige=False, formato='cliente', cambio=any(c['referencia'] == r for c in C)) for r in refs])
    todo = lambda: dict(cambiadas=C, envios=[env('amj-informe-a', True, [600, 621, 655]), env('amj-informe-b', False, [600])], sin_informar=[dict(id=I(491), ref=491, nombre='HELPHOUSING Barcelona', prefijo='HELPBCN', piso='BL_4', fin='2026-12-03T10:00:00Z', trabajo='Termo')])
    uno = lambda i: dict(cambio=next((c for c in C if c['order_id'] == i), None), informes=[] if i == I(491) else [dict(clave='amj-informe-a', tipo='semanal', desde='2026-12-14', hasta='2026-12-20', enviado='2026-12-20T15:26:00Z', para=['cliente@ejemplo.es'], formato='cliente', corrige=False, leyo=ley('Se cambió la persiana.'), pdf=True)], historial=H if i == I(621) else [])
    cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block'); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        u = route.request.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if u.endswith('/functions/v1/amj-informes-enviar'):
            a = route.request.post_data_json or {}; F.append(a)
            if a.get('accion') == 'ver_enviado': return route.fulfill(json=dict(ok=True, archivo='Informe.pdf', pdf_b64=base64.b64encode(PDF).decode()))
            if a.get('accion') == 'recuperar_enviado': return route.fulfill(json=dict(ok=True, archivos=['Informe.pdf'])) if base64.b64decode(a['pdf_b64']) == PDF else route.fulfill(status=422, json=dict(error='Este PDF no es ninguno de los informes enviados desde el Panel.'))
            return route.fulfill(json=dict(ok=True, envios=[]))
        if '/rpc/' not in u: return route.fulfill(json=[]) if '/rest/v1/' in u else route.abort()
        n = u.rsplit('/', 1)[1]; a = route.request.post_data_json or {}
        if n == 'amj_admin_informados': return route.fulfill(status=404, json=dict(message='no')) if modo.get('viejo') else route.fulfill(json=uno(a['p_orden']) if a.get('p_orden') else todo())
        if n.startswith('amj_admin_informe_corregir'):
            G.append((n, a)); g = a['p_guardar']
            if g and n.endswith('deshacer'): H[0].update(deshecho_en='2026-12-24T18:00:00Z', vigente=False); C[0].update(como=None)
            elif g:
                c = next(c for c in C if c['order_id'] == a['p_orden']); c.update(como=a['p_como'], motivo=a['p_motivo'], decidido_en='2026-12-24T17:00:00Z')
                if c is C[0]: H.insert(0, dict(id=a['p_id'], como=a['p_como'], motivo=a['p_motivo'], en='2026-12-24T17:00:00Z', por='Antonio', deshecho_en=None, enviada_en=None, vigente=True))
            return route.fulfill(json=dict(guardado=g, antes='Cambió después de enviarse', despues='Se corrige', efecto=[dict(area='Informes', texto='El próximo informe dice «Corrige lo informado el 20/12»')], revision='r1'))
        return route.fulfill(json={'amj_admin_orders': O if not a.get('p_before') else [], 'amj_admin_pendientes': dict(dias=3, pendientes=[]), 'amj_admin_vigilancia': [dict(clave=f'informe_cambiado:AMJ-{x}', detalle=f'AMJ-{x} · cambió después de enviar el informe', desde='2026-12-24T12:45:00Z') for x in (621, 655)] + [dict(clave='informe_sin_copia:amj-informe-z', detalle='HELPBCN: el informe salió sin su copia', desde='2026-12-24T12:45:00Z')], 'amj_admin_informe_ordenes': [dict(id=o['id'], mat_informe=dict(fuente='sin_materiales', total=0)) for o in O], 'amj_admin_ingresos': dict(fichas=[dict(codigo='HELPBCN', dia_cierre=27)])}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+9e6,email:'a@b.c'}))")
    foto = lambda n: OUT and p.screenshot(path=str(OUT / f'inf-{cap}-{n}.png'), full_page=True)
    def abre(base, sec): p.goto(BASE + base); p.wait_for_timeout(1300); p.evaluate(f"document.querySelector('.nav[data-sec={sec}]').click()"); p.wait_for_timeout(900)
    ficha = lambda ref: (abre('', 'ordenes'), p.locator('#sec-ordenes tr', has_text=f'AMJ-{ref}').first.click(), p.wait_for_timeout(500))
    D = p.locator('#fcd'); go = D.locator('.go'); t = p.locator('#obody'); dr = p.locator('#dr'); B = lambda n, w=t: w.get_by_role('button', name=n)
    modo['viejo'] = 1; abre('', 'informes'); assert 'Informes enviados' not in t.inner_text() and not E, E; modo.clear()
    for base in ('beta/', ''):
        abre(base, 'informes'); x = t.inner_text(); assert all(z in x for z in ('Cambiadas después de enviar', 'Se montó la válvula.', 'Se revisó la caldera.', 'Terminadas y sin informar', 'AMJ-491', 'Informes enviados', 'AMJ-621 · cambiada', 'Falta el PDF de 1 informe')), x
        assert not p.evaluate("[...document.querySelectorAll('#ie,#ie ~ *,#ie ~ * *')].some(e=>e.getBoundingClientRect().right>innerWidth+1)"), 'el bloque desborda'; foto('lista' + base[:4])
    assert B('Enviarla ahora · AMJ-655').count() == 0 and B('Corregir en el próximo · AMJ-655').count() == 1, 'una orden abierta no tiene informe propio'
    assert B('Ya se lo he dicho · AMJ-600').count() == 1 and B('Corregir en el próximo · AMJ-600').count() == 0 and B('Enviarla ahora · AMJ-600').count() == 0, 'de otro cliente no se corrige en su informe'; C.pop()
    # PDF y recuperar
    B(re.compile('Ver el PDF enviado')).click(); p.wait_for_timeout(700); assert F[-1] == dict(accion='ver_enviado', clave='amj-informe-a') and 'Descargar este PDF' in p.locator('#rpm').inner_text(); p.locator('#rpm').get_by_role('button', name='Cerrar').click()
    p.locator('input[type=file][accept="application/pdf"]').set_input_files([dict(name='bueno.pdf', mimeType='application/pdf', buffer=PDF), dict(name='otro.pdf', mimeType='application/pdf', buffer=b'%PDF otro')]); p.wait_for_timeout(1500); x = t.inner_text(); assert '✔ bueno.pdf' in x and '✕ otro.pdf: Este PDF no es ninguno' in x, x
    # alerta: no hace falta, con motivo
    abre('', 'alertas'); assert t.locator('.pdf', has_text='El cliente leyó otra cosa').count() == 2, 'los dos Paneles tienen los botones'
    abre('beta/', 'alertas'); assert 'El cliente leyó otra cosa' in t.inner_text() or 'cambió después' in t.inner_text(); f655 = t.locator('.pdf', has_text='AMJ-655').filter(has_text='El cliente leyó otra cosa'); assert f655.get_by_role('button', name=re.compile('Enviar la corrección ahora')).count() == 0; foto('alerta')
    f655.get_by_role('button', name=re.compile('No hace falta corregirlo')).click(); D.wait_for(); p.wait_for_timeout(600); assert go.is_disabled(), 'sin motivo no se guarda'; D.get_by_label('Por qué no hace falta').fill('Ya lo sabe'); go.click(); D.wait_for(state='detached'); p.wait_for_timeout(700); assert (G[-1][1]['p_como'], G[-1][1]['p_motivo'], G[-1][1]['p_guardar']) == ('no_hace_falta', 'Ya lo sabe', True); assert f655.count() == 0 and t.locator('.pdf', has_text='AMJ-621').filter(has_text='El cliente leyó otra cosa').count() == 1, 'la alerta resuelta desaparece'
    B(re.compile('Marcar como visto')).click(); p.wait_for_timeout(500); assert t.locator('.pdf', has_text='sin su copia').count() == 0, 'se puede cerrar'
    # ficha: qué leyó, corregir, deshacer
    ficha(600); x = dr.inner_text(); assert 'Se cambió la persiana.' in x and 'cliente@ejemplo.es' in x, x
    ficha(491); assert 'Todavía no ha salido en ningún informe' in dr.inner_text()
    ficha(621); x = dr.inner_text(); assert 'Ha cambiado después de enviar' in x and 'Se montó la válvula.' in x and 'Se revisó la caldera.' in x, x; foto('ficha')
    B('Corregir en el próximo', dr).click(); D.wait_for(); p.wait_for_timeout(600); assert 'Corrige lo informado el 20/12' in D.inner_text() and G[-1][1]['p_guardar'] is False; foto('decidir'); go.click(); D.wait_for(state='detached'); p.wait_for_timeout(700); assert G[-1][1]['p_como'] == 'proximo' and G[-1][1]['p_revision'] == 'r1'
    x = dr.inner_text(); assert 'Sale como corrección en el próximo informe' in x and B('No hace falta', dr).count() == 0, x
    B('Deshacer', dr).click(); D.wait_for(); p.wait_for_timeout(500); D.get_by_label('Motivo').fill('Me equivoqué'); go.click(); D.wait_for(state='detached'); p.wait_for_timeout(700); assert G[-1][0].endswith('deshacer') and 'Deshecho el' in dr.inner_text() and B('No hace falta', dr).count() == 1
    # enviar ahora: guarda y abre el informe de esa orden; no envía nada
    B('Enviarla ahora', dr).click(); D.wait_for(); p.wait_for_timeout(600); go.click(); D.wait_for(state='detached'); p.wait_for_timeout(1500); x = p.locator('body').inner_text(); assert 'Informe de la orden AMJ-621' in x and ('del día 18/12/2026' in x or '18/12/2026' in x) and 'No se puede enviar' not in x, (foto('ahora'), x[-1500:])[1]
    assert not any(a.get('accion') == 'enviar' for a in F), 'nada se envía solo'; assert not E, E; cx.close()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); prueba(b, 1360, 'pc'); prueba(b, 390, 'movil'); b.close()
print('PASA: informes enviados, qué leyó el cliente, qué cambió, corregir, enviar ahora, no hace falta, deshacer, PDF y recuperar; ordenador y móvil, Panel principal y beta.')

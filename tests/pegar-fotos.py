"""«Nueva orden»: pegar fotos y vídeos (29/12/2026). Navegador real, servidor simulado que exige el mismo permiso que el de verdad; nada sale a Internet.
Uso: python3 tests/pegar-fotos.py [carpeta para capturas]"""
import mimetypes, pathlib, re, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; REAL = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else None; BASE = 'https://19732607.github.io/amj-panel/'
CORS = {'Access-Control-Allow-Origin': 'https://19732607.github.io', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-amj-bytes, x-amj-sha256', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'}
PEGA = """async ([fotos, texto, donde, tipo]) => { const c = document.createElement('canvas'); c.width = 60; c.height = 40; const x = c.getContext('2d'); x.fillStyle = '#2a7'; x.fillRect(0, 0, 60, 40);
  const b = await new Promise(o => c.toBlob(o, 'image/png')), d = new DataTransfer(); for (let i = 0; i < fotos; i++) d.items.add(new File([b], tipo ? 'v.mp4' : 'image.png', { type: tipo || 'image/png' })); if (texto) d.setData('text/plain', texto);
  const e = new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }); (document.querySelector(donde) || document.body).dispatchEvent(e); return e.defaultPrevented }"""
def bloqueado(b):   # como el navegador de la app de Claude: leer lo copiado está prohibido
    cx = b.new_context(service_workers='block'); p = cx.new_page(); p.route('**/*', lambda r: r.fulfill(body=(R / (r.request.url.split('?')[0][len(BASE):] or 'beta/index.html')).read_bytes(), content_type='text/javascript' if '.js' in r.request.url else 'text/html') if r.request.url.startswith(BASE) and (R / r.request.url.split('?')[0][len(BASE):]).is_file() else r.abort())
    p.add_init_script("navigator.permissions.query=async()=>({state:'denied'})"); p.goto(BASE + 'beta/index.html'); p.wait_for_function('window.AMJGestion'); p.evaluate('AMJGestion.nuevaOrden()'); p.wait_for_timeout(500)
    assert not p.get_by_role('button', name='Pegar foto').is_visible() and p.locator('.pegar-zona').is_visible(), 'sin botón que no funciona'
    p.context.grant_permissions(['clipboard-read', 'clipboard-write'], origin='https://19732607.github.io'); p.evaluate("async()=>{const c=document.createElement('canvas');c.width=c.height=20;c.getContext('2d').fillRect(0,0,20,20);await navigator.clipboard.write([new ClipboardItem({'image/png':await new Promise(o=>c.toBlob(o,'image/png'))})])}")
    p.locator('.pegar-zona').click(); p.keyboard.press('Control+v'); p.wait_for_timeout(500); assert p.locator('#gx .adj').count() == 1; cx.close()
def prueba(b, ancho, cap):
    S, E = [], []; cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block'); cx.grant_permissions(['clipboard-read', 'clipboard-write'], origin='https://19732607.github.io'); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        q = route.request; u = q.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if u.endswith('/functions/v1/amj-service-media'):
            if q.method == 'POST': S.append((q.url, q.headers['content-type'], int(q.headers['x-amj-bytes']) == len(q.post_data_buffer)))
            return route.fulfill(status=200, headers=CORS, json=dict(state='verified'))
        if '/rpc/' not in u: return route.abort()
        n = u.rsplit('/', 1)[1]
        return route.fulfill(json={'amj_admin_pisos': [dict(codigo='PR18_OFI', direccion='Plaza Ejemplo 18', localidad='Barcelona', estado='activo')], 'amj_admin_crear_orden': dict(id='00000000-0000-4000-8000-000000000001', reference=950, status='pending_review', replayed=False)}.get(n, []))
    p.route('**/*', r); p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+36e5,email:'e@e.invalid'}))")
    g = p.locator('#gx'); C = lambda n: g.get_by_label(re.compile('^' + n)).first; mini = g.locator('.adj'); boton = lambda n: g.get_by_role('button', name=n, exact=True)
    def abre(base): p.goto(BASE + base); p.wait_for_function('window.AMJGestion'); p.wait_for_timeout(500); p.evaluate('AMJGestion.nuevaOrden()'); C('Piso o lugar').locator('option', has_text='PR18').wait_for(state='attached')
    abre(''); assert boton('Pegar foto').count() == 0 and not p.evaluate(PEGA, [1, '', '#gx textarea', None]) and mini.count() == 0, 'el principal sigue igual'
    abre('beta/')
    assert p.evaluate(PEGA, [1, '', '#gx textarea', None]) and mini.count() == 1, 'una captura pegada, aunque se esté escribiendo'
    assert not p.evaluate(PEGA, [1, 'texto de Word', '#gx textarea', None]) and mini.count() == 1, 'el texto se pega como texto'
    assert p.evaluate(PEGA, [2, '', '#gx', None]) and mini.count() == 3; p.evaluate(PEGA, [1, '', '#gx', 'video/mp4']); assert mini.count() == 4 and 'pegada-4.mp4' in g.inner_text()
    p.evaluate(PEGA, [1, '', '#gx', 'application/pdf']); assert mini.count() == 4 and 'no es una foto' in g.inner_text()
    C('Fotos').set_input_files([dict(name='cocina.png', mimeType='image/png', buffer=__import__('base64').b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='))]); assert mini.count() == 5, 'elegidas y pegadas se suman'
    boton('Quitar pegada-2.png').click(); assert mini.count() == 4
    p.evaluate("""async()=>{const c=document.createElement('canvas');c.width=c.height=20;c.getContext('2d').fillRect(0,0,20,20);await navigator.clipboard.write([new ClipboardItem({'image/png':await new Promise(o=>c.toBlob(o,'image/png'))})])}"""); boton('Pegar foto').click(); p.wait_for_timeout(300); assert mini.count() == 5, 'botón'
    if REAL:
        import base64; p.evaluate("async b=>{const r=await fetch('data:image/png;base64,'+b);await navigator.clipboard.write([new ClipboardItem({'image/png':await r.blob()})])}", base64.b64encode(REAL.read_bytes()).decode()) ; g.locator('.pegar-zona').click(); p.keyboard.press('Control+v'); p.wait_for_timeout(800); assert mini.count() == 6 and 'Haz clic aquí' in g.locator('.pegar-zona').inner_text(), 'Ctrl+V real'; boton('Pegar foto').scroll_into_view_if_needed(); OUT and p.screenshot(path=OUT / f'{cap}-real.png'); g.locator('.adj button').last.click()
    p.evaluate("navigator.clipboard.writeText('hola')"); boton('Pegar foto').click(); p.wait_for_timeout(300); assert mini.count() == 5 and 'No hay ninguna foto copiada' in g.inner_text()
    Z = g.locator('.pegar-zona'); Z.click(); p.keyboard.type('hola'); assert 'hola' not in Z.inner_text(), 'no se escribe'
    assert p.evaluate(PEGA, [1, 'con texto', '.pegar-zona', None]) and mini.count() == 6, 'en el recuadro manda la foto'; g.locator('.adj button').last.click()
    assert p.evaluate(PEGA, [0, 'solo texto', '.pegar-zona', None]) and mini.count() == 5 and 'no trae la foto' in g.inner_text()
    boton('Pegar foto').scroll_into_view_if_needed(); assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"); OUT and p.screenshot(path=OUT / f'{cap}-pegar.png')
    p.evaluate(PEGA, [18, '', '#gx', None]); assert mini.count() == 20 and 'Solo caben 20' in g.inner_text(); [g.locator('.adj button').last.click() for _ in range(15)]; assert mini.count() == 5
    C('Piso o lugar').select_option('PR18_OFI'); C('Servicio').select_option('Fontanería'); C('Incidencia').fill('Grifo roto'); boton('Crear orden').click(); g.get_by_text('Fotos: 5 de 5 subidas').wait_for()
    assert len(S) == 5 and all(x[2] for x in S) and [x[1] for x in S] == ['image/jpeg'] * 2 + ['video/mp4'] + ['image/jpeg'] * 2, S; assert mini.count() == 0
    p.evaluate(PEGA, [1, '', '#gx', None]); boton('Otra orden').click(); C('Incidencia').wait_for(); assert mini.count() == 0; p.evaluate(PEGA, [1, '', '#gx', None]); assert mini.count() == 1, 'orden nueva, lista nueva y sin repetir'
    assert not E, E; cx.close()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); bloqueado(b); prueba(b, 1360, 'pc'); prueba(b, 390, 'movil'); b.close()
print('PASA: pegar fotos y vídeos en «Nueva orden»: teclado, botón, quitar, límite y subida; ordenador y móvil. El principal, igual.')

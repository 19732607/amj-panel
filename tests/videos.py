"""Los vídeos de la orden se ven, se descargan y se reenvían desde la ficha (Antonio, 29/12/2026). Navegador real, servidor simulado, nada sale a Internet.
Uso: python3 tests/videos.py [carpeta para capturas]"""
import mimetypes, pathlib, subprocess, sys, tempfile
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; BASE = 'https://19732607.github.io/amj-panel/'; OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
T = pathlib.Path(tempfile.mkdtemp())
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=320x240:d=3:r=10', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', T/'v.mp4'], check=True); MP4 = (T/'v.mp4').read_bytes()
I = lambda n: f'00000000-0000-4000-8000-000000000{n}'; TEC = I(900)
ORD = dict(id=I(688), reference=688, revision=1, status='completed', service='Fontanería', description='HELPBCN-EN1_2 | Orden ficticia', address='Calle 1', locality='Barcelona', technician_id=TEC, technician_name='Técnico Uno', created_at='2026-12-29T09:00:00Z', started_at='2026-12-29T10:00:00Z', finished_at='2026-12-29T11:00:00Z')
vid = lambda n, tipo, quien: dict(id=I(n), object_path=f'{I(688)}/{I(n)}', content_type=tipo, created_at='2026-12-29T12:08:22Z', caption=None, uploader_id=quien, byte_count=len(MP4))
def prueba(b, base, ancho):
    beta = bool(base); pedidos = []; modo = {}; E = []; cx = b.new_context(viewport=dict(width=ancho, height=900), service_workers='block', accept_downloads=True); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        q = route.request; u = q.url.split('?')[0]
        if u.startswith('blob:'): return route.continue_()
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if u.endswith('/functions/v1/amj-service-media'): return route.fulfill(status=401, json=dict(error='AUTH_REQUIRED'))   # como el servidor real: sin permiso para navegadores
        if '/storage/v1/object/authenticated/amj-service-media/' in u:
            pedidos.append(q.url); return route.fulfill(status=503, body='') if modo.get('falla') else route.fulfill(body=MP4, content_type='video/mp4', headers={'Access-Control-Allow-Origin': '*'})
        if u.endswith('/rest/v1/amj_service_media'):
            if 'video' in q.url: return route.fulfill(status=500, json={}) if modo.get('lista') else route.fulfill(json=[vid(1, 'video/mp4', TEC), vid(2, 'video/quicktime', I(3))])
            return route.fulfill(json=[])
        if '/rpc/amj_admin_orders' in u: return route.fulfill(json=[] if (q.post_data_json or {}).get('p_before') else [ORD])
        return route.fulfill(json=[]) if '/rest/v1/' in u else route.abort()
    p.route('**/*', r)
    p.add_init_script("sessionStorage.setItem('amj.panel.session',JSON.stringify({access_token:'x.y.z',refresh_token:'r',expires_at:Date.now()+9e6,email:'a@b.c'}));window.env=[];navigator.canShare=()=>true;navigator.share=async d=>{env.push([d.files[0].name,d.files[0].type,d.files[0].size])}")
    abre = lambda: (p.keyboard.press('Escape'), p.wait_for_timeout(300), p.locator('#tb tr.r', has_text='AMJ-688').click(), p.wait_for_timeout(700)); D = p.locator('#dr')
    p.goto(BASE + base + '?seccion=ordenes'); p.wait_for_timeout(1300); abre()
    if not beta: assert 'Vídeos' not in D.inner_text(), 'en el principal todavía no'; assert not E, E; cx.close(); return
    t = D.inner_text(); assert 'Vídeo 1 del técnico' in t and 'Vídeo 2 del cliente o AMJ' in t and 'Esta orden no tiene fotos' in t, t; assert not pedidos, 'no descarga nada hasta pulsar'
    v = D.locator('.vid').first; v.get_by_role('button', name='Ver').click(); p.wait_for_function("document.querySelector('#dr video')&&document.querySelector('#dr video').currentTime>0.2"); assert v.locator('video').evaluate('v=>v.videoWidth') == 320
    if OUT: v.scroll_into_view_if_needed(); p.screenshot(path=str(OUT/f'videos-{ancho}.png'))
    with p.expect_download() as d: v.get_by_role('button', name='Descargar').click()
    assert d.value.suggested_filename == 'AMJ-688-00000000.mp4' and pathlib.Path(d.value.path()).read_bytes() == MP4
    v.get_by_role('button', name='Reenviar').click(); p.wait_for_function('env.length===1'); assert p.evaluate('env[0]') == ['AMJ-688-00000000.mp4', 'video/mp4', len(MP4)]; assert len(pedidos) == 1 and pedidos[0].endswith(f'/amj-service-media/{I(688)}/{I(1)}'), 'se descarga una sola vez, por el almacén'
    modo['falla'] = 1; w = D.locator('.vid').nth(1); w.get_by_role('button', name='Descargar').click(); p.wait_for_timeout(500); assert 'No se ha podido cargar' in w.inner_text(); modo.clear()
    with p.expect_download() as d: w.get_by_role('button', name='Descargar').click()
    assert d.value.suggested_filename.endswith('.mov'), 'reintento tras un fallo'
    modo['lista'] = 1; p.goto(BASE + base + '?seccion=ordenes'); p.wait_for_timeout(1300); abre(); assert 'No se han podido cargar los vídeos' in D.inner_text() and 'Esta orden no tiene fotos' in D.inner_text(), 'si fallan los vídeos, las fotos siguen'
    assert not E, E; cx.close()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    prueba(b, '', 1360); prueba(b, 'beta/', 1360); prueba(b, 'beta/', 390); b.close()
print('PASA: vídeos en la ficha (beta), ordenador y móvil; el principal no cambia.')

"""«Salir» cierra la sesión también en el servidor, en los dos Paneles. Servidor simulado, nada sale a Internet. Uso: python3 tests/salir.py"""
import mimetypes, pathlib
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent; BASE = 'https://19732607.github.io/amj-panel/'
def prueba(b, base, vence, cae, movil):
    L, E = [], []; cx = b.new_context(viewport=dict(width=390 if movil else 1440, height=900), service_workers='block'); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
    def r(route):
        q = route.request; u = q.url.split('?')[0]
        if u.startswith(BASE):
            f = R / (u[len(BASE):] or 'index.html'); f = f / 'index.html' if f.is_dir() else f
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'text/plain') if f.is_file() else route.fulfill(status=404, body='')
        if '/auth/v1/' in u:
            L.append((q.url.split('/auth/v1/')[1], q.headers.get('authorization')))
            if 'logout' in u: return route.abort() if cae else route.fulfill(status=204, body='')
            return route.fulfill(json=dict(access_token='nuevo', refresh_token='r2', expires_in=3600))
        return route.fulfill(json=[]) if '/rest/v1/' in u else route.abort()
    p.route('**/*', r); p.add_init_script("if(!sessionStorage.hecho){sessionStorage.hecho=1;localStorage.setItem('amj.panel.session',JSON.stringify({access_token:'viejo',refresh_token:'r',expires_at:Date.now()+9e6,email:'a@b.c'}))}")
    p.goto(BASE + base); p.wait_for_timeout(1500)
    assert not [x for x in L if 'logout' in x[0]], 'abrir el Panel no cierra nada'
    if vence: p.evaluate("Date.now=(n=>()=>n()+1e8)(Date.now)")
    p.locator('#logout:visible, #logout2:visible').first.click(); p.wait_for_timeout(700)
    assert ('logout?scope=local', 'Bearer nuevo' if vence else 'Bearer viejo') in L, L
    assert p.locator('#login').is_visible() and p.evaluate("!localStorage.getItem('amj.panel.session')&&!sessionStorage.getItem('amj.panel.session')") and not E, E
    p.reload(); p.wait_for_timeout(900); assert p.locator('#login').is_visible(); cx.close()
with sync_playwright() as q:
    b = q.chromium.launch()
    for base in ('', 'beta/'):
        for v, c, m in ((0, 0, 0), (1, 0, 0), (0, 1, 1)): prueba(b, base, v, c, m)
        print('PASS', base or 'principal')

"""El Panel se puede instalar como programa y lleva el icono de AMJ, en los dos Paneles. Nada sale a Internet. Uso: python3 tests/icono.py"""
import json, pathlib, threading, http.server, functools
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.webmanifest': 'application/manifest+json'}
    def translate_path(self, p): return super().translate_path(p.replace('/amj-panel', '', 1))
    def log_message(self, *a): pass
s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=str(R))); threading.Thread(target=s.serve_forever, daemon=True).start()
B = f'http://localhost:{s.server_port}/amj-panel/'
with sync_playwright() as q:
    b = q.chromium.launch()
    for base, nombre in (('', 'Panel AMJ'), ('beta/', 'Panel AMJ (beta)')):
        E = []; cx = b.new_context(); p = cx.new_page(); p.on('pageerror', lambda e: E.append(str(e)))
        p.route('**/*', lambda r: r.continue_() if r.request.url.startswith(B) else r.abort())
        p.goto(B + base); p.wait_for_timeout(800); c = cx.new_cdp_session(p)
        m = c.send('Page.getAppManifest'); d = json.loads(m['data'])
        assert not m['errors'] and d['name'] == nombre and d['display'] == 'standalone', m
        inicio = p.evaluate("([u,s])=>new URL(s,u).href", [m['url'], d['start_url']]); assert inicio == B + base, inicio
        fallos = [x['errorId'] for x in c.send('Page.getInstallabilityErrors')['installabilityErrors'] if x['errorId'] != 'in-incognito']; assert not fallos, fallos
        rotos = p.evaluate("Promise.all([...document.querySelectorAll('link[rel*=icon],link[rel=manifest]')].map(l=>fetch(l.href).then(r=>r.ok?0:l.href))).then(a=>a.filter(Boolean))"); assert not rotos, rotos
        assert p.locator('#login').is_visible() and not E, E; print('PASS', base or 'principal'); cx.close()

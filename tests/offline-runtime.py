"""Optional real-browser PWA checks. Run after installing Python Playwright.

Usage: python tests/offline-runtime.py
To use a separately provisioned Chromium:
CAPITAL_BROWSER_EXECUTABLE=/path/to/chromium python tests/offline-runtime.py

Serves only temporary copies on localhost. No writes to the checkout, no real
financial records. The upgrade test changes the fixture worker/client gate to
a synthetic version; it is independent of newly released production builds.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import functools
import http.server
import os
import re
import shutil
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WORKER = (ROOT / 'sw.js').read_text(encoding='utf-8')
CORE = re.findall(r"'([^']+)'", re.search(r'const CORE\s*=\s*\[([\s\S]*?)\];', WORKER).group(1))
VERSION = re.search(r"const VERSION = '([^']+)'", WORKER).group(1)
NEW_VERSION = 'fixture-next'
MARKER_KEY = 'capital-pwa-synthetic-test'
MARKER = 'synthetic-data-preserved'
FIXTURE_HTML = """<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>Offline test fixture</title></head>
<body><span id="ready">checking</span><script type="module">
import {initOffline} from "./src/services/offline.js";
window.recheck = initOffline(s => {
  document.querySelector("#ready").textContent = s.ready ? "ready" : s.message;
});
</script></body></html>"""


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def end_headers(self):
        # A fixture update must not reuse an old HTTP-cached response.
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


def copy_app(site):
    site.mkdir()
    # All files listed as runtime dependencies, plus actual worker.
    for file in CORE:
        if file == './':
            continue
        target = site / file
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / file, target)
    shutil.copy2(ROOT / 'sw.js', site / 'sw.js')


def worker_status(page):
    """Query the controller rather than using mere serviceWorker.ready."""
    return page.evaluate("""async () => {
      const c = navigator.serviceWorker.controller;
      if (!c) return null;
      return await new Promise(resolve => {
        const ch = new MessageChannel();
        const timer = setTimeout(() => {ch.port1.close(); resolve(null)}, 3000);
        ch.port1.onmessage = e => {clearTimeout(timer); ch.port1.close(); resolve(e.data)};
        c.postMessage({type:'CAPITAL_CACHE_STATUS'}, [ch.port2]);
      });
    }""")


def cache_keys(page):
    return page.evaluate('caches.keys()')


def wait_ready(page, selector):
    page.locator(selector).wait_for(timeout=15000)


def wait_worker_version(page, expected):
    page.wait_for_function("""async version => {
      const c = navigator.serviceWorker.controller;
      if (!c || c.state !== 'activated') return false;
      return await new Promise(resolve => {
        const ch = new MessageChannel();
        const t = setTimeout(() => {ch.port1.close(); resolve(false)}, 1000);
        ch.port1.onmessage = e => {
          clearTimeout(t); ch.port1.close();
          resolve(e.data.version === version && e.data.ready === true);
        };
        c.postMessage({type:'CAPITAL_CACHE_STATUS'}, [ch.port2]);
      });
    }""", arg=expected, timeout=30000)


def main():
    with TemporaryDirectory(prefix='capital-pwa-test-') as temp:
        root = Path(temp)
        app = root / 'Box'
        fixture = root / 'Fixture'
        copy_app(app)
        copy_app(fixture)
        (fixture / 'index.html').write_text(FIXTURE_HTML, encoding='utf-8')
        httpd = http.server.ThreadingHTTPServer(
            ('127.0.0.1', 0), functools.partial(Handler, directory=root))
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        base = f'http://127.0.0.1:{httpd.server_port}/'
        app_url, fixture_url = base + 'Box/', base + 'Fixture/'
        try:
            with sync_playwright() as playwright:
                options = {'headless': True}
                executable = os.getenv('CAPITAL_BROWSER_EXECUTABLE')
                if executable:
                    options.update(executable_path=executable, args=['--disable-gpu'])
                browser = playwright.chromium.launch(**options)
                ctx = browser.new_context(viewport={'width':393,'height':852}, device_scale_factor=3)
                page = ctx.new_page()
                errors = []
                page.on('pageerror', lambda e: errors.append(str(e)))
                page.goto(app_url)
                wait_ready(page, '#offline-status[data-ready="true"]')
                status = worker_status(page)
                assert status and status['ready'] and status['total'] == len(CORE), status
                app_key = 'capital-shell:' + app_url + ':' + VERSION
                assert app_key in cache_keys(page)
                page.evaluate('(x)=>localStorage.setItem(x[0],x[1])', [MARKER_KEY, MARKER])
                print(f'PASS actual application active and {len(CORE)} entries cached')
                ctx.set_offline(True)
                page.close()
                page = ctx.new_page()
                page.on('pageerror', lambda e: errors.append(str(e)))
                page.goto(app_url)
                wait_ready(page, '#offline-status[data-ready="true"]')
                assert page.evaluate('(k)=>localStorage.getItem(k)', MARKER_KEY) == MARKER
                assert not errors, errors
                print('PASS new tab offline, same local marker, no page errors')
                ctx.set_offline(False)

                page.goto(fixture_url)
                wait_ready(page, '#ready:text-is("ready")')
                fixture_key = 'capital-shell:' + fixture_url + ':' + VERSION
                assert fixture_key in cache_keys(page)
                # Simulate a browser cache eviction without changing user data.
                page.evaluate("""async key => {
                  const cache = await caches.open(key);
                  await cache.delete(new URL('assets/icons/icon-192.png',location.href));
                  await window.recheck();
                }""", fixture_key)
                assert page.locator('#ready').inner_text() != 'ready'
                print('PASS a missing cached asset makes readiness false')

                # Update only the isolated fixture, not the actual application.
                time.sleep(2)  # HTTP last-modified timestamps often have second precision.
                (fixture / 'sw.js').write_text(
                    WORKER.replace(f"'{VERSION}'", f"'{NEW_VERSION}'"), encoding='utf-8')
                client = fixture / 'src/services/offline.js'
                client.write_text(client.read_text(encoding='utf-8').replace(
                    f"'{VERSION}'", f"'{NEW_VERSION}'"), encoding='utf-8')
                page.evaluate('async()=>await (await navigator.serviceWorker.getRegistration()).update()')
                wait_worker_version(page, NEW_VERSION)
                new_key = 'capital-shell:' + fixture_url + ':' + NEW_VERSION
                page.wait_for_function("""async keys => {
                  const list = await caches.keys();
                  return list.includes(keys[0]) && !list.includes(keys[1]) && list.includes(keys[2]);
                }""", arg=[new_key, fixture_key, app_key], timeout=20000)
                page.reload()
                wait_ready(page, '#ready:text-is("ready")')
                assert page.evaluate('(k)=>localStorage.getItem(k)', MARKER_KEY) == MARKER
                assert worker_status(page)['version'] == NEW_VERSION
                print('PASS version update, old scoped cache removed, other app scope and local data retained')
                browser.close()
        finally:
            httpd.shutdown()


if __name__ == '__main__':
    main()

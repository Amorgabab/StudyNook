'use strict';
/* StudyNook is local only: the app never opens a connection to another computer by itself.
   The only network socket is the extension bridge, a server bound to 127.0.0.1. */
const fs = require('fs');
const path = require('path');
const Offline = require('../app/main/offline.js');

const ROOT = path.join(__dirname, '..');
function files(dir, out = []) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) files(p, out); else if (/\.(js|html|css|ps1)$/.test(f.name)) out.push(p);
  }
  return out;
}
const appFiles = files(path.join(ROOT, 'app'));
const read = (p) => fs.readFileSync(p, 'utf8');

suite('local only · no outbound network', () => {
  test('every network request from the app windows is cancelled', () => {
    let filter, handler;
    const fake = { webRequest: { onBeforeRequest: (f, h) => { filter = f; handler = h; } } };
    const logged = [];
    expect(Offline.install(fake, (k, v) => logged.push([k, v]))).toBe(true);
    for (const scheme of ['http', 'https', 'ws', 'wss', 'ftp']) expect(filter.urls.includes(scheme + '://*/*')).toBe(true);
    for (const url of ['https://example.org/favicon.ico', 'http://10.0.0.1/', 'wss://x.example/socket']) {
      let res; handler({ url }, (r) => { res = r; });
      expect(res).toEqual({ cancel: true });
    }
    expect(logged.length).toBe(3);
  });
  test("Chromium's background traffic is switched off and spellcheck never downloads dictionaries", () => {
    const added = []; let spell = null;
    Offline.switches({ commandLine: { appendSwitch: (s) => added.push(s) } });
    for (const s of ['disable-background-networking', 'disable-component-update']) expect(added.includes(s)).toBe(true);
    Offline.install({ webRequest: { onBeforeRequest: () => {} }, setSpellCheckerEnabled: (v) => { spell = v; } });
    expect(spell).toBe(false);
    const main = read(path.join(ROOT, 'app', 'main', 'main.js'));
    expect(main.indexOf('Offline.switches(app)') < main.indexOf('app.whenReady()')).toBe(true);
  });
  test('main.js installs the guard before any window exists', () => {
    const main = read(path.join(ROOT, 'app', 'main', 'main.js'));
    const at = main.indexOf('Offline.install(');
    expect(at > 0).toBe(true);
    expect(at < main.indexOf('new BrowserWindow(')).toBe(true);
    expect(/spellcheck: false/.test(main)).toBe(true);   // Chromium would download dictionaries
  });
  test('no Node network client modules and no fetch/XHR/WebSocket in app code', () => {
    const bad = [];
    for (const f of appFiles) {
      const s = read(f);
      if (/require\(\s*['"](?:node:)?(?:https|net|tls|dgram|dns)['"]\s*\)/.test(s)) bad.push(f + ': network module');
      if (/\bfetch\s*\(|XMLHttpRequest|new WebSocket|EventSource\(|sendBeacon/.test(s)) bad.push(f + ': web request');
      if (/Invoke-WebRequest|Invoke-RestMethod|Net\.WebClient|Start-BitsTransfer/i.test(s)) bad.push(f + ': PowerShell download');
    }
    expect(bad).toEqual([]);
  });
  test('the bridge is the only server and listens on 127.0.0.1 only', () => {
    const users = appFiles.filter((f) => /require\(\s*['"](?:node:)?http['"]\s*\)/.test(read(f))).map((f) => path.basename(f));
    expect(users).toEqual(['sync-server.js']);
    expect(/\.listen\([^)]*'127\.0\.0\.1'/.test(read(path.join(ROOT, 'app', 'main', 'sync-server.js')))).toBe(true);
  });
  test('the pages load nothing remote (CSP and markup)', () => {
    for (const f of appFiles.filter((p) => p.endsWith('.html'))) {
      const s = read(f);
      const csp = (s.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
      expect([path.basename(f), /https?:|\*/.test(csp)]).toEqual([path.basename(f), false]);
      expect([path.basename(f), /(?:src|href)=["']https?:/i.test(s)]).toEqual([path.basename(f), false]);
    }
    for (const f of appFiles.filter((p) => p.endsWith('.css'))) expect([path.basename(f), /url\(\s*['"]?https?:/i.test(read(f))]).toEqual([path.basename(f), false]);
  });
  test('scripts never point an image, audio or frame at a web address', () => {
    const bad = [];
    for (const f of appFiles.filter((p) => p.endsWith('.js'))) {
      if (/\.src\s*=\s*['"`]https?:|src:\s*['"`]https?:|favicon\.ico/.test(read(f))) bad.push(path.basename(f));
    }
    expect(bad).toEqual([]);
  });
  test('web links open only in the default browser after a click (shell.openExternal), never inside StudyNook', () => {
    const main = read(path.join(ROOT, 'app', 'main', 'main.js'));
    expect(/setWindowOpenHandler\([^)]*\)\s*=>\s*\{\s*safeExternal\(url\);\s*return \{ action: 'deny' \}/.test(main)).toBe(true);
  });
});

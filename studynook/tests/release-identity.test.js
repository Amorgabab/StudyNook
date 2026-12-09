'use strict';
/* The production identity: existing installs keep their data folder, taskbar identity and extension link.
   A side-by-side build must come from configuration (NOOK_DATA_DIR), never from edited code. */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const pkg = JSON.parse(read('package.json'));

suite('release · StudyNook identity', () => {
  test('package name, product name, app id, installer and shortcut names', () => {
    expect([pkg.name, pkg.productName, pkg.build.appId, pkg.build.productName, pkg.build.artifactName, pkg.build.nsis.shortcutName])
      .toEqual(['studynook', 'StudyNook', 'app.studynook.desktop', 'StudyNook', 'StudyNook-Setup-${version}.exe', 'StudyNook']);
    expect(JSON.parse(read('package-lock.json')).name).toBe('studynook');
  });
  test('main.js uses the same app id, the userData folder, the old-install migration and the login item at boot', () => {
    const m = read('app/main/main.js');
    expect(m.includes("const APP_ID = '" + pkg.build.appId + "';")).toBe(true);
    expect(/app\.isPackaged \? app\.getPath\('userData'\)/.test(m)).toBe(true);
    expect(/^\s*migrateOldData\(\);/m.test(m)).toBe(true);
    expect(/^\s*applyLoginItem\(\);/m.test(m)).toBe(true);
  });
  test('the extension bridge is on 47470 in the app, the extension and every Help language', () => {
    expect(/const PORT = 47470;/.test(read('app/main/sync-server.js'))).toBe(true);
    expect(/const DESK = 'http:\/\/127\.0\.0\.1:47470';/.test(read('extension/background.js'))).toBe(true);
    for (const l of ['en', 'ar', 'fr', 'es']) expect([l, /4747\d/.test(read('app/ui/help/help-' + l + '.js')) && !/474(?!70)\d\d/.test(read('app/ui/help/help-' + l + '.js'))]).toEqual([l, true]);
  });
  test('no preview branding anywhere in the shipped files', () => {
    const files = ['app/ui/index.html', 'app/ui/js/app.js', 'app/main/main.js', 'extension/manifest.json', 'package.json'];
    for (const f of files) expect([f, /Tasks Preview|taskspreview|47489|NOOK_PREVIEW/i.test(read(f))]).toEqual([f, false]);
    expect(JSON.parse(read('extension/manifest.json')).name).toBe('StudyNook Tab Guardian');
  });
  test('developer profiles and preview runtimes cannot be committed or packaged', () => {
    const ignore = fs.readFileSync(path.join(ROOT, '..', '.gitignore'), 'utf8');
    for (const p of ['data/', 'Preview-Data/', 'Windows-Preview/', 'dist-installer/']) expect([p, ignore.includes(p)]).toEqual([p, true]);
    // the installer takes only the app code, the shared rules and the icons: never data/ or a profile
    expect(pkg.build.files).toEqual(['app/**/*', 'extension/rules.js', 'assets/icon.ico', 'assets/icon-256.png', 'assets/icon-32.png', 'package.json']);
  });
});

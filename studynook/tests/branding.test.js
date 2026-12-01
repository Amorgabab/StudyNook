'use strict';
/* The app icon: one id for Windows to match shortcuts by, an .ico every part of Windows can read,
   and the icon image (not a glyph) next to the StudyNook name. */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

suite('branding · app icon', () => {
  const pkg = JSON.parse(read('package.json'));
  test('the app user model id equals build.appId, so Windows finds the shortcut and its icon', () => {
    const m = /const APP_ID = '([^']+)'/.exec(read('app/main/main.js'));
    expect(!!m).toBe(true);
    expect(m[1]).toBe(pkg.build.appId);
    expect(/app\.setAppUserModelId\(APP_ID\)/.test(read('app/main/main.js'))).toBe(true);
  });
  test('the installer makes its own shortcuts (they carry the app id); no custom NSIS shortcuts', () => {
    expect(pkg.build.nsis.createDesktopShortcut).toBe(true);
    expect(pkg.build.nsis.createStartMenuShortcut).toBe(true);
    expect(pkg.build.nsis.include === undefined).toBe(true);
  });
  test('icon.ico has bitmap images from 16 to 64 px and a 256 px one', () => {
    for (const f of ['assets/icon.ico', 'build/icon.ico']) {
      const b = fs.readFileSync(path.join(ROOT, f));
      const n = b.readUInt16LE(4);
      const seen = {};
      for (let i = 0; i < n; i++) {
        const e = 6 + 16 * i;
        const size = b[e] || 256, off = b.readUInt32LE(e + 12);
        seen[size] = b.slice(off, off + 4).toString('latin1') === '\x89PNG' ? 'png' : 'bmp';
      }
      for (const s of [16, 20, 24, 32, 40, 48, 64]) expect(seen[s]).toBe('bmp');
      expect(!!seen[256]).toBe(true);
    }
  });
  test('the title bar and the extension popup show the icon image, not the book glyph', () => {
    expect(/<img class="brand-mark" src="img\/app-icon\.png"/.test(read('app/ui/index.html'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'app', 'ui', 'img', 'app-icon.png'))).toBe(true);
    expect(/<img class="mark" src="\.\.\/icons\/icon48\.png"/.test(read('extension/popup/popup.html'))).toBe(true);
    expect(/book-open/.test(read('extension/popup/popup.js'))).toBe(false);
    expect(/'book-open', 14/.test(read('app/ui/js/app.js'))).toBe(false);
  });
});

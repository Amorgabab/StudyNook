'use strict';
/* Windows only (CI runs it on windows-latest): the real PowerShell catalog against a fake Squirrel app whose
   Start-menu shortcut points at Update.exe --processStart, the way Discord and Slack install. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

suite('catalog · Windows Start menu (real PowerShell)', () => {
  test('a Squirrel shortcut is listed as the program it starts, in the newest version folder', async () => {
    if (process.platform !== 'win32') return;   // the provider only runs on Windows
    const { ApplicationCatalog } = require('../app/main/application-catalog.js');
    const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'NookSquirrel-')));
    const exe = process.execPath;   // any real .exe will do
    fs.copyFileSync(exe, path.join(root, 'Update.exe'));
    for (const v of ['app-1.0.9', 'app-1.0.10']) { fs.mkdirSync(path.join(root, v)); fs.copyFileSync(exe, path.join(root, v, 'NookFakeChat.exe')); }
    const programs = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    fs.mkdirSync(programs, { recursive: true });
    const lnk = path.join(programs, 'Nook Fake Chat.lnk');
    const ps = (cmd) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { encoding: 'utf8' });
    ps(`$s=(New-Object -ComObject WScript.Shell).CreateShortcut('${lnk}'); $s.TargetPath='${path.join(root, 'Update.exe')}'; $s.Arguments='--processStart "NookFakeChat.exe"'; $s.Save()`);
    try {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nook-cat-'));
      const store = { data: { apps: { block: [], allow: [], manualCatalog: [] } }, mutate(fn) { return fn(this.data); } };
      const cat = new ApplicationCatalog({ DATA_DIR: dir, store, app: {} });
      const snap = await cat.refresh();
      const rows = (snap.rows || cat.items()).filter((r) => r.label === 'Nook Fake Chat');
      expect(rows.length).toBe(1);
      expect(rows[0].exe.toLowerCase()).toBe(path.join(root, 'app-1.0.10', 'NookFakeChat.exe').toLowerCase());
      cat.dispose();
    } finally {
      fs.rmSync(lnk, { force: true });
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

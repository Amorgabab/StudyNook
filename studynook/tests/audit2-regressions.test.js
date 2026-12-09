'use strict';
/* Second audit (before 1.7.0): security, timer and blocking findings, each pinned by a test. */
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { rig } = require('./ipc-fixture.js');
const { Store, sanitizeData, withDefaults } = require('../app/main/store.js');
const { SyncServer } = require('../app/main/sync-server.js');
const planner = require('../app/main/planner.js');
const { Guardian } = require('../app/main/guardian.js');
const Catalog = require('../app/shared/catalog.js');
const Offline = require('../app/main/offline.js');

const DAY = 24 * 3600 * 1000;

suite('Second audit: Import and Reset respect the Iron lock', () => {
  test('with the self-lock running, Reset and Import are refused and change nothing', async () => {
    const { call, store, sent } = rig();
    store.data.settings.timer.iron = true;
    store.data.settings.timer.ironLockedUntil = Date.now() + 3 * DAY;
    store.data.apps.block = [{ id: 'b1', label: 'Steam', procs: ['steam'], enabled: true }];
    const exported = await call('data:export', {});
    assert.equal(await call('data:reset', {}), false);
    const crafted = JSON.parse(exported);
    crafted.settings.timer.ironLockedUntil = 0; crafted.settings.timer.iron = false; crafted.apps.block = [];
    assert.equal(await call('data:import', { json: JSON.stringify(crafted) }), false);
    assert.ok(store.data.settings.timer.ironLockedUntil > Date.now());
    assert.equal(store.data.apps.block.length, 1);
    assert.deepEqual(sent.filter((x) => x[0] === 'data-blocked').map((x) => x[1]), [{ iron: true }, { iron: true }]);
  });
  test('without a lock, Import still works', async () => {
    const { call, store } = rig();
    const exported = JSON.parse(await call('data:export', {}));
    exported.profile = Object.assign({}, exported.profile, { name: 'Imported' });
    assert.equal(await call('data:import', { json: JSON.stringify(exported) }), true);
    assert.equal(store.data.profile.name, 'Imported');
  });
  test('a top-level array is not a data file', async () => {
    const { call } = rig();
    assert.equal(await call('data:import', { json: '[]' }), false);
  });
});

suite('Second audit: settings:set stores only known fields', () => {
  test('the renderer cannot clear ironLockedUntil, and unknown keys are dropped', async () => {
    const { call, store } = rig();
    const until = Date.now() + 2 * DAY;
    store.data.settings.timer.iron = true;
    store.data.settings.timer.ironLockedUntil = until;
    await call('settings:set', { section: 'timer', values: { ironLockedUntil: 0, junk: 'x'.repeat(1000) } });
    assert.equal(store.data.settings.timer.ironLockedUntil, until);
    assert.equal('junk' in store.data.settings.timer, false);
    await call('settings:set', { section: 'guardian', values: { evil: 1, scanSec: 5 } });
    assert.equal('evil' in store.data.settings.guardian, false);
    assert.equal(store.data.settings.guardian.scanSec, 5);
    await call('settings:set', { section: 'sound', values: { other: 1 } });
    assert.equal('other' in store.data.settings.sound, false);
  });
});

suite('Second audit: the extension pairing survives an import', () => {
  test('importing your own export keeps the token and code, and pairing still works', async () => {
    const { call, store } = rig();
    const token = store.data.ext.token, code = store.data.ext.code;
    assert.equal(await call('data:import', { json: await call('data:export', {}) }), true);
    assert.equal(store.data.ext.token, token);
    assert.equal(store.data.ext.code, code);
    const server = new SyncServer({ port: 0, store, session: { publicState: () => ({}) }, onExtStatus: () => {} });
    server.start();
    await new Promise((r) => server.server.once('listening', r));
    try {
      const base = 'http://127.0.0.1:' + server.server.address().port;
      const ok = await fetch(base + '/pair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
      assert.equal(ok.status, 200);
      /* text/plain needs no CORS preflight, so a web page could send it: refused without using up the throttle */
      for (let i = 0; i < 12; i++) {
        const r = await fetch(base + '/pair', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ code: 'AAAAAA' }) });
        assert.equal(r.status, 415);
      }
      const again = await fetch(base + '/pair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
      assert.equal(again.status, 200);
    } finally { server.server.close(); }
  });
  test('an imported file cannot set the bridge token, the code or cross-origin access', async () => {
    const { call, store } = rig();
    const token = store.data.ext.token;
    const file = JSON.parse(await call('data:export', {}));
    file.ext.token = 'known-token-0123456789abcdef'; file.ext.code = 'AAAAAA';
    file.settings.bridgeAllowOrigins = true;
    assert.equal(await call('data:import', { json: JSON.stringify(file) }), true);
    assert.equal(store.data.ext.token, token);
    assert.notEqual(store.data.ext.code, 'AAAAAA');
    assert.equal(!!store.data.settings.bridgeAllowOrigins, false);
  });
  test('a blank token or code is made again on load', () => {
    const d = sanitizeData(withDefaults({ ext: { token: '', code: '' } }));
    assert.ok(d.ext.token.length >= 16);
    assert.match(d.ext.code, /^[A-Z0-9]{6}$/);
  });
  test('a data.json saved with a blank token gets a new one at boot', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nook-a2-'));
    const file = path.join(dir, 'data.json');
    const s1 = new Store(file);
    s1.data.ext.token = ''; s1.data.ext.code = ''; s1.saveNow();
    const s2 = new Store(file);
    assert.ok(s2.data.ext.token.length >= 16);
  });
});

suite('Second audit: imported app rows and IPC values', () => {
  test('an imported manual catalog row keeps only its exe', () => {
    const d = sanitizeData(withDefaults({ apps: { manualCatalog: [{ exe: 'C:\\Apps\\a.exe', shortcut: 'C:\\x\\evil.lnk', distinctShortcut: true, aumid: 'A.B_x!App', logo: 'C:\\x\\l.png' }] } }));
    const row = d.apps.manualCatalog[0];
    assert.equal(row.exe, 'C:\\Apps\\a.exe');
    assert.equal(row.shortcut, '');
    assert.equal(row.distinctShortcut, false);
    assert.equal(row.aumid, '');
    assert.equal(row.logo, '');
  });
  test('session:start checks the mode and caps the label', async () => {
    const { call, session } = rig();
    const st = await call('session:start', { mode: 'weird', label: 'x'.repeat(100000) });
    assert.equal(st.mode, 'pomodoro');
    assert.ok(session.s.label.length <= 200);
    session.stop({ abandon: true });
  });
  test('apps:add stores a short emoji string only', async () => {
    const { call, store } = rig();
    await call('apps:add', { label: 'Thing', procs: ['thing'], emoji: { evil: 1 } });
    const e = store.data.apps.block.find((x) => x.label === 'Thing');
    assert.equal(typeof e.emoji, 'string');
  });
});

suite('Second audit: network paths and pages', () => {
  test('file:// URLs with a server are treated as network', () => {
    assert.equal(Offline.isNetwork('file://server/share/a.pdf'), true);
    assert.equal(Offline.isNetwork('file:///C:/StudyNook/app/ui/index.html'), false);
    assert.equal(Offline.isRemoteFile('file://localhost/C:/a'), false);
  });
  test('the catalog script skips \\\\server paths before touching them', () => {
    const ps = fs.readFileSync(path.join(__dirname, '..', 'app', 'main', 'windows-catalog.ps1'), 'utf8');
    assert.match(ps, /function IsRemote/);
    const emit = ps.slice(ps.indexOf('function Emit'), ps.indexOf('switch ($Provider)'));
    assert.ok(emit.indexOf('IsRemote') < emit.indexOf('Exists'));
    assert.match(ps, /if \(IsRemote \$target\) \{ continue \}/);
    assert.match(ps, /!\(IsRemote \$exe\) -and \[IO\.File\]::Exists\(\$exe\)/);
  });
  test('every window refuses navigation and popups', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', 'app', 'main', 'main.js'), 'utf8');
    assert.match(main, /app\.on\('web-contents-created'/);
  });
});

suite('Second audit: blocking', () => {
  const steam = { pid: 7, name: 'steam.exe', norm: 'steam', hasWindow: true };
  const block = [{ label: 'Steam', procs: ['steam'], enabled: true }];
  test('an Iron focus in allow mode with an empty allowlist still closes blocked apps', () => {
    const t = planner.chooseTargets([steam], { mode: 'allow', block, allow: [], platform: 'win32', selfPid: 1, requireWindow: true, alsoBlock: true });
    assert.deepEqual(t.map((x) => x.pid), [7]);
    /* outside Iron an empty allowlist still closes nothing (the mode is the student's choice) */
    assert.deepEqual(planner.chooseTargets([steam], { mode: 'allow', block, allow: [], platform: 'win32', selfPid: 1 }), []);
  });
  test('the guardian asks for alsoBlock only during Iron in allow mode', () => {
    const store = { data: { settings: { guardian: { enabled: true, mode: 'allow', action: 'instant' }, timer: {} }, apps: { block, allow: [] } } };
    const iron = new Guardian({ store, session: { isIronFocus: () => true }, platform: 'win32' });
    const normal = new Guardian({ store, session: { isIronFocus: () => false, ironActive: () => false }, platform: 'win32' });
    assert.equal(iron._alsoBlock(), true);
    assert.equal(normal._alsoBlock(), false);
    assert.equal(iron._hasWork(iron.effCfg()), true);
    assert.equal(normal._hasWork(normal.effCfg()), false);
  });
  test('the Minecraft preset no longer closes Java programs, and saved presets lose javaw', () => {
    const mc = Catalog.DISTRACTION_CATALOG.find((x) => x.id === 'minecraft');
    assert.equal(mc.procs.win.includes('javaw'), false);
    assert.equal(mc.procs.linux.includes('java'), false);
    const d = sanitizeData(withDefaults({ apps: { block: [{ id: 'm', label: 'Minecraft', catalogId: 'minecraft', procs: ['minecraft.windows', 'javaw'], enabled: true }] } }));
    assert.deepEqual(d.apps.block[0].procs, ['minecraft.windows']);
  });
  test('PowerShell listing runs only when a path-picked program is open', async () => {
    const store = { data: { settings: { guardian: { enabled: true, mode: 'block' }, timer: {} }, apps: { block: [{ label: 'Game', procs: ['game'], paths: ['C:\\Games\\game.exe'], enabled: true }], allow: [] } } };
    const g = new Guardian({ store, session: { isIronFocus: () => false }, platform: 'win32' });
    let identified = 0;
    const rows = [{ pid: 3, name: 'notepad.exe', norm: 'notepad' }];
    assert.equal(await g._withPaths(rows, () => { identified++; return []; }), rows);
    assert.equal(identified, 0);
    await g._withPaths(rows.concat([{ pid: 4, name: 'game.exe', norm: 'game' }]), () => { identified++; return []; });
    assert.equal(identified, 1);
  });
  test('Close now on an allowlist card closes only the processes the card named', async () => {
    const store = { data: { settings: { guardian: { enabled: true, mode: 'allow', action: 'gentle' }, timer: {} }, apps: { block: [], allow: [{ label: 'Code', procs: ['code'], enabled: true }], allowOnce: {} }, counters: {} }, mutate: (fn) => fn(store.data) };
    const killed = [];
    const g = new Guardian({ store, session: { isIronFocus: () => false, recordKill: () => {} }, platform: 'win32',
      listProcesses: () => [{ pid: 7, name: 'steam.exe', norm: 'steam', hasWindow: true }, { pid: 9, name: 'steam.exe', norm: 'steam', hasWindow: false }],
      killProcess: (pid) => { killed.push(pid); return true; }, hideReminder: () => {}, settleMs: 0 });
    g.pendingReminder = { label: 'steam.exe', norm: 'steam', norms: ['steam'], pids: [7], scoped: false };
    await g.killNow('steam');
    assert.deepEqual(killed, [7]);
  });
});

suite('Second audit: persistence', () => {
  const TaskProgress = require('../app/shared/task-progress.js');
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nook-a2p-'));
  test('a locked data.json (read error) is not replaced by a backup or saved over', () => {
    const dir = tmp(), file = path.join(dir, 'data.json');
    const s1 = new Store(file); s1.data.xp = 999; s1.saveNow();
    fs.mkdirSync(path.join(dir, 'backups'));
    fs.writeFileSync(path.join(dir, 'backups', 'backup-2026-01-01_0000.json'), JSON.stringify(Object.assign({}, s1.data, { xp: 100 })));
    const real = fs.readFileSync;
    fs.readFileSync = function (f, ...rest) { if (f === file) { const e = new Error('busy'); e.code = 'EBUSY'; throw e; } return real.call(fs, f, ...rest); };
    let s2;
    try { s2 = new Store(file); } finally { fs.readFileSync = real; }
    assert.equal(s2.unreadable, 'EBUSY');
    assert.equal(s2.restoredFrom, undefined);
    assert.equal(s2.saveNow(), false);
    assert.equal(JSON.parse(real.call(fs, file, 'utf8')).xp, 999);
  });
  test('a BOM is not damage, and a top-level array is', () => {
    const dir = tmp(), file = path.join(dir, 'data.json');
    fs.writeFileSync(file, '﻿' + JSON.stringify({ xp: 42 }));
    const s = new Store(file);
    assert.equal(s.data.xp, 42);
    assert.equal(s.restoredFrom, undefined);
    fs.writeFileSync(file, '[]');
    const s2 = new Store(file);
    assert.equal(s2.data.xp, 0);
    assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('data.json.corrupt-')));
  });
  test('a 1.6.2 task made after a downgrade keeps its round goal (8 stays 8, not 32)', () => {
    const d = sanitizeData(withDefaults({ taskSourceVersion: 3, settings: { timer: { rounds: 4 } }, tasks: [{ id: 'a', text: 'x', kind: 'pomodoro', est: 8 }, { id: 'b', text: 'y', kind: 'pomodoro', est: 2, roundsPerSet: 4 }] }));
    assert.equal(TaskProgress.measure(d.tasks[0], null, 4).goal, 8);
    assert.equal(TaskProgress.measure(d.tasks[1], null, 4).goal, 8);
    const again = sanitizeData(withDefaults(JSON.parse(JSON.stringify(d))));
    assert.equal(TaskProgress.measure(again.tasks[0], null, 4).goal, 8);
  });
  test('1.6.2 history: an early-end row holding the whole session is not counted twice', () => {
    const rows = [25, 25, 25].map((min) => ({ taskId: 'T', start: 1000, min, completed: true })).concat([{ taskId: 'T', start: 1000, min: 85, completed: false }]);
    assert.equal(TaskProgress.historyMinutes(rows).get('T'), 85);
  });
  test('sanitizer: daily numbers, session rows, task ids and subjects', () => {
    const d = sanitizeData(withDefaults({ daily: { '2026-01-01': { min: 'abc', sessions: 2 }, bad: 5 }, sessions: [null, 'x', { start: 1, min: 5 }],
      tasks: [{ id: 'same', text: 'a', kind: 'free', min: 10 }, { id: 'same', text: 'b', kind: 'free', min: 10 }], subjects: ['Math', 'Math', 'Art'] }));
    assert.equal(d.daily['2026-01-01'].min, 0);
    assert.equal('bad' in d.daily, false);
    assert.equal(d.sessions.length, 1);
    assert.notEqual(d.tasks[0].id, d.tasks[1].id);
    assert.deepEqual(d.subjects, ['Math', 'Art']);
  });
  test('the extension copy is judged by ended sessions, not by finished-round rows', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', 'app', 'main', 'main.js'), 'utf8');
    assert.match(main, /store\.data\.endedStarts/);
    assert.doesNotMatch(main, /const endedStarts = \(store\.data\.sessions/);
    assert.deepEqual(sanitizeData(withDefaults({ endedStarts: [5, 'x', -1, 7] })).endedStarts, [5, 7]);
  });
  test('website sources saved by 1.6.2 survive the stricter link rules', () => {
    const d = sanitizeData(withDefaults({ tasks: [{ id: 'a', text: 'x', kind: 'free', min: 30, sources: ['https://my_site.example.com/notes', 'https://example.com./x', 'https://user@example.com/doc'] }] }));
    assert.deepEqual(d.tasks[0].sources.map((x) => x.url), ['https://my_site.example.com/notes', 'https://example.com/x', 'https://example.com/doc']);
  });
  test('a profile that only blocks websites is not blank (it still gets daily backups)', () => {
    const { isBlank, defaultData } = require('../app/main/store.js');
    const d = defaultData();
    assert.equal(isBlank(d), true);
    d.sites.block = d.sites.block.concat(['example.com']);
    assert.equal(isBlank(d), false);
  });
});

suite('Second audit: 8.3 short paths', () => {
  const row = { pid: 5, name: 'a.exe', norm: 'a', hasWindow: true, exe: 'C:\\X\\RUNNER~1\\app-1.0.1\\a.exe', exeLong: 'C:\\X\\runneradmin\\app-1.0.1\\a.exe' };
  test('a rule saved in the short form still matches, and so does one saved in the long form', () => {
    for (const p of ['C:\\X\\RUNNER~1\\app-1.0.0\\a.exe', 'C:\\X\\runneradmin\\app-1.0.0\\a.exe']) {
      const block = [{ label: 'A', procs: ['a'], paths: [p], enabled: true }];
      assert.equal(planner.chooseTargets([row], { mode: 'block', block, allow: [], platform: 'win32', selfPid: 1 }).length, 1, p);
      const allow = [{ label: 'A', procs: ['a'], paths: [p], enabled: true }];
      assert.equal(planner.chooseTargets([row], { mode: 'allow', block: [], allow, platform: 'win32', selfPid: 1, requireWindow: true }).length, 0, p);
    }
  });
});

suite('Second audit: no dictionary download', () => {
  test('Offline.install empties the spell-check languages and points the dictionary download at nothing', () => {
    const calls = {};
    const fake = { webRequest: { onBeforeRequest: () => {} }, setSpellCheckerEnabled: (v) => { calls.enabled = v; },
      setSpellCheckerLanguages: (l) => { calls.langs = l; }, setSpellCheckerDictionaryDownloadURL: (u) => { calls.url = u; } };
    Offline.install(fake);
    assert.equal(calls.enabled, false);
    assert.deepEqual(calls.langs, []);
    assert.match(calls.url, /^http:\/\/127\.0\.0\.1:/);
  });
});

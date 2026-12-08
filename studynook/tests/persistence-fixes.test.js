'use strict';
/* Persistence fixes from the integration audit: damaged data.json, old task plans, Store-app rescans. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store, sanitizeData, withDefaults, defaultData } = require('../app/main/store.js');
const TP = require('../app/shared/task-progress.js');
const { rig } = require('./ipc-fixture');
const { ApplicationCatalog } = require('../app/main/application-catalog');
const { application } = require('../app/main/source-data');

function profile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nook-persist-'));
  fs.mkdirSync(path.join(dir, 'backups'));
  return dir;
}
const good = (xp) => JSON.stringify(Object.assign(defaultData(), { xp, tasks: [{ id: 'k', text: 'kept', kind: 'free', min: 30 }] }));

suite('persistence · a damaged data.json falls back to the newest good backup', () => {
  for (const [what, body] of [['empty', ''], ['truncated', '{"xp": 12, "tasks": ['], ['NUL-filled', '\u0000\u0000\u0000']]) {
    test(what + ' file → newest parsable backup, and a .corrupt copy is kept', () => {
      const dir = profile();
      fs.writeFileSync(path.join(dir, 'backups', 'backup-2026-12-01_0900.json'), good(5));
      fs.writeFileSync(path.join(dir, 'backups', 'backup-2026-12-02_0900.json'), good(7));
      fs.writeFileSync(path.join(dir, 'backups', 'backup-2026-12-03_0900.json'), '{broken');
      fs.writeFileSync(path.join(dir, 'data.json'), body);
      const s = new Store(path.join(dir, 'data.json'));
      expect(s.data.xp).toBe(7);
      expect(s.data.tasks[0].text).toBe('kept');
      expect(s.restoredFrom).toBe('backup-2026-12-02_0900.json');
      expect(fs.readdirSync(dir).some((f) => f.startsWith('data.json.corrupt-'))).toBe(true);
    });
  }
  test('no data.json at all is a fresh install, not a restore', () => {
    const dir = profile();
    fs.writeFileSync(path.join(dir, 'backups', 'backup-2026-12-02_0900.json'), good(7));
    const s = new Store(path.join(dir, 'data.json'));
    expect(s.data.xp).toBe(0);
    expect(s.restoredFrom).toBe(undefined);
  });
  test('only the three newest .corrupt copies are kept', () => {
    const dir = profile();
    for (let i = 0; i < 5; i++) fs.writeFileSync(path.join(dir, 'data.json.corrupt-' + (1000 + i)), 'x');
    fs.writeFileSync(path.join(dir, 'data.json'), '{');
    new Store(path.join(dir, 'data.json'));
    expect(fs.readdirSync(dir).filter((f) => f.startsWith('data.json.corrupt-')).length).toBe(3);
  });
  test('saveNow writes a complete file (and no .tmp is left behind)', () => {
    const dir = profile();
    const s = new Store(path.join(dir, 'data.json'));
    s.data.xp = 42; s.saveNow();
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8')).xp).toBe(42);
    expect(fs.existsSync(path.join(dir, 'data.json.tmp'))).toBe(false);
  });
});

suite('persistence · Pomodoro plans saved before sets existed', () => {
  test('1.6.2 data (est = rounds) is converted once to sets of the configured rounds', () => {
    const raw = { settings: { timer: { rounds: 4 } }, tasks: [
      { id: 'a', text: 'a', kind: 'pomodoro', est: 4, pomosDone: 3 },
      { id: 'b', text: 'b', kind: 'pomodoro', est: 6, pomosDone: 0 },
      { id: 'c', text: 'c', kind: 'free', min: 45, est: 1 }] };
    const d = sanitizeData(withDefaults(raw));
    expect(d.tasks.map((t) => t.est)).toEqual([1, 2, 1]);
    expect(TP.measure(d.tasks[0], null, 4)).toEqual({ free: false, goal: 4, actual: 3, percent: 75 });
    expect(d.taskSourceVersion).toBe(2);
    const again = sanitizeData(withDefaults(JSON.parse(JSON.stringify(d))));
    expect(again.tasks.map((t) => t.est)).toEqual([1, 2, 1]);       // never converted twice
  });
  test('data already at version 2, a fresh profile and an import of new data are left alone', () => {
    const d = sanitizeData(withDefaults({ taskSourceVersion: 2, tasks: [{ id: 'a', text: 'a', kind: 'pomodoro', est: 3 }] }));
    expect(d.tasks[0].est).toBe(3);
    const fresh = defaultData();
    fresh.tasks = [{ id: 'n', text: 'n', kind: 'pomodoro', est: 2 }];
    expect(sanitizeData(withDefaults(JSON.parse(JSON.stringify(fresh)))).tasks[0].est).toBe(2);
  });
  test('importing a 1.6.2 export converts it too', async () => {
    const r = rig();
    const ok = await r.call('data:import', { json: JSON.stringify({ settings: { timer: { rounds: 2 } }, tasks: [{ id: 'i', text: 'i', kind: 'pomodoro', est: 5 }] }) });
    expect(ok).toBe(true);
    expect(r.store.data.tasks[0].est).toBe(3);
  });
});

suite('persistence · a missing Store-app source does not rescan on every redraw', () => {
  test('ten sourceInfo calls for a missing app cost at most one scan', async () => {
    let scans = 0, catalog;
    const r = rig((ctx) => { catalog = new ApplicationCatalog(ctx, async () => []); ctx.applicationCatalog = catalog; });
    catalog.scan = async () => { scans++; return []; };
    await catalog.refresh();
    const before = scans;
    const app = application({ label: 'Gone', aumid: 'School.Gone_abc123!App' });
    const task = await r.call('tasks:add', { text: 'x', kind: 'free', min: 30 });
    r.store.mutate((d) => { d.tasks[0].sources = [{ type: 'app', app, id: 'app-x', addedAt: 1 }]; });
    for (let i = 0; i < 10; i++) await r.call('tasks:sourceInfo', { id: task.id, sourceId: 'app-x' });
    expect(scans - before).toBe(0);
  });
});

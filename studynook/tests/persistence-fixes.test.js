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
  const v162 = () => ({ settings: { timer: { rounds: 4 } }, tasks: [
    { id: 'a', text: 'a', kind: 'pomodoro', est: 4, pomosDone: 3 },
    { id: 'b', text: 'b', kind: 'pomodoro', est: 6, pomosDone: 0 },
    { id: 'c', text: 'c', kind: 'free', min: 45, est: 1 }] });
  test('1.6.2 data (est = rounds) keeps its exact round goals and progress', () => {
    const d = sanitizeData(withDefaults(v162()));
    expect(d.taskSourceVersion).toBe(3);
    expect(d.tasks.map((t) => [t.est, t.goalRounds, t.roundsPerSet])).toEqual([[1, 4, 4], [2, 6, 4], [1, undefined, undefined]]);
    expect(TP.measure(d.tasks[0], null, 4)).toEqual({ free: false, goal: 4, actual: 3, percent: 75 });
    expect(TP.measure(d.tasks[1], null, 4).goal).toBe(6);              // not rounded up to 8
  });
  test('the migration runs once: loading again changes nothing', () => {
    const d = sanitizeData(withDefaults(v162()));
    const again = sanitizeData(withDefaults(JSON.parse(JSON.stringify(d))));
    expect(again.tasks).toEqual(d.tasks);
  });
  test('preview data (version 2: est in sets) keeps its goal and stores the set size it was planned with', () => {
    const d = sanitizeData(withDefaults({ taskSourceVersion: 2, settings: { timer: { rounds: 5 } }, tasks: [{ id: 'a', text: 'a', kind: 'pomodoro', est: 3 }] }));
    expect([d.tasks[0].est, d.tasks[0].roundsPerSet, d.tasks[0].goalRounds]).toEqual([3, 5, undefined]);
    expect(TP.measure(d.tasks[0], null, 5).goal).toBe(15);
  });
  test('changing Settings → Rounds keeps the sets: the goal follows the new set size, and survives a reload', async () => {
    const r = rig();
    const t = await r.call('tasks:add', { text: 'x', kind: 'pomodoro', est: 2 });
    expect(t.roundsPerSet).toBe(4);
    await r.call('settings:set', { section: 'timer', values: { rounds: 6 } });
    expect(TP.measure(r.store.data.tasks[0], null, 6).goal).toBe(12);
    const d = sanitizeData(withDefaults(JSON.parse(JSON.stringify(r.store.data))));
    expect(TP.measure(d.tasks[0], null, 6).goal).toBe(12);
  });
  test('a fresh profile is not treated as old data', () => {
    const fresh = defaultData();
    fresh.tasks = [{ id: 'n', text: 'n', kind: 'pomodoro', est: 2, roundsPerSet: 4 }];
    const d = sanitizeData(withDefaults(JSON.parse(JSON.stringify(fresh))));
    expect([d.tasks[0].est, d.tasks[0].goalRounds]).toEqual([2, undefined]);
  });
  test('importing a 1.6.2 export converts it too', async () => {
    const r = rig();
    const ok = await r.call('data:import', { json: JSON.stringify({ settings: { timer: { rounds: 2 } }, tasks: [{ id: 'i', text: 'i', kind: 'pomodoro', est: 5 }] }) });
    expect(ok).toBe(true);
    expect([r.store.data.tasks[0].est, r.store.data.tasks[0].goalRounds]).toEqual([3, 5]);
  });
  test('Use task time on a migrated task plans exactly the rounds left', async () => {
    const r = rig();
    r.store.data = sanitizeData(withDefaults(v162()));
    const st = await r.call('session:start', { mode: 'pomodoro', useTaskTime: true, taskId: 'b' });
    expect(st.rounds).toBe(6);
    r.session.stop({});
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

suite('persistence · subject colours and backups', () => {
  const Prefs = require('../app/shared/uiprefs.js');
  const { isBlank } = require('../app/main/store.js');
  test('a chosen colour is stored by name and survives a palette change', async () => {
    const r = rig();
    await r.call('subjects:set', { action: 'add', name: 'Latin', color: Prefs.SUBJECT_COLORS[3] });
    expect(r.store.data.subjectColors.Latin).toBe('purple');
    expect(Prefs.subjectColor('Latin', r.store.data.subjectColors)).toBe(Prefs.SUBJECT_COLORS[3]);
    const old = sanitizeData(withDefaults({ subjects: ['Art'], subjectColors: { Art: Prefs.SUBJECT_COLORS[0], Gone: Prefs.SUBJECT_COLORS[1], Art2: '#123456' } }));
    expect(old.subjectColors).toEqual({ Art: 'blue' });     // hex from older data → name; removed subjects and unknown colours dropped
  });
  test('a blank profile is recognised (its daily backup is skipped so good backups are not rotated out)', () => {
    expect(isBlank(defaultData())).toBe(true);
    const d = defaultData(); d.tasks = [{ id: 'x' }];
    expect(isBlank(d)).toBe(false);
    const main = fs.readFileSync(path.join(__dirname, '..', 'app', 'main', 'main.js'), 'utf8');
    expect(/const skip = all\.length > 0 && isBlank\(store\.data\);/.test(main)).toBe(true);
  });
});

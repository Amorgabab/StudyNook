'use strict';
/* The installed app opens no DevTools (devtools-lock.js), and Settings → Rounds keeps open Pomodoro tasks
   in step with the sets the sessions run (TaskProgress.resizeSets). */
const fs = require('fs');
const path = require('path');
const Lock = require('../app/main/devtools-lock.js');
const TaskProgress = require('../app/shared/task-progress.js');
const { rig } = require('./ipc-fixture');

suite('devtools lock', () => {
  const roles = (tpl) => JSON.stringify(tpl).toLowerCase();
  test('the installed menu has no DevTools and no reload', () => {
    const s = roles(Lock.menuTemplate());
    for (const bad of ['toggledevtools', 'reload', 'forcereload', 'viewmenu', 'appmenu']) expect(s.includes(bad)).toBe(false);
    expect(s.includes('editmenu')).toBe(true);
    expect(s.includes('zoomin')).toBe(true);
  });
  test('windows get devTools:false only when packaged', () => {
    expect(Lock.webPreferences(true)).toEqual({ devTools: false });
    expect(Lock.webPreferences(false)).toEqual({});
  });
  test('debugging switches are recognised from the command line or argv', () => {
    const cl = (on) => ({ hasSwitch: (s) => s === on });
    expect(Lock.debugSwitch(cl('remote-debugging-port'), [])).toBe('remote-debugging-port');
    expect(Lock.debugSwitch(cl(''), ['StudyNook.exe', '--inspect=9229'])).toBe('inspect');
    expect(Lock.debugSwitch(cl(''), ['StudyNook.exe', '--hidden', '--restarted-by-watchdog'])).toBe('');
  });
  test('main.js wires all three in, for the packaged app only', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'app', 'main', 'main.js'), 'utf8');
    expect(/if \(app\.isPackaged\) Menu\.setApplicationMenu\(Menu\.buildFromTemplate\(DevtoolsLock\.menuTemplate\(\)\)\)/.test(src)).toBe(true);
    expect(src.includes('DevtoolsLock.webPreferences(app.isPackaged)')).toBe(true);
    expect(/app\.isPackaged \? DevtoolsLock\.debugSwitch/.test(src)).toBe(true);
    expect(src.includes('openDevTools')).toBe(false);
  });
});

suite('Rounds setting keeps task sets in sync', () => {
  test('open Pomodoro tasks keep their sets and take the new set size', () => {
    const tasks = [
      { id: 'a', kind: 'pomodoro', est: 2, roundsPerSet: 4, pomosDone: 3 },
      { id: 'b', kind: 'pomodoro', est: 2, roundsPerSet: 4, goalRounds: 6 },
      { id: 'c', kind: 'pomodoro', est: 1, roundsPerSet: 4, done: true, pomosDone: 4 },
      { id: 'd', kind: 'free', min: 50 }
    ];
    expect(TaskProgress.resizeSets(tasks, 6)).toBe(2);
    expect(TaskProgress.measure(tasks[0], null, 6).goal).toBe(12);
    expect(TaskProgress.measure(tasks[1], null, 6).goal).toBe(12);
    expect(tasks[1].goalRounds).toBe(undefined);
    expect(TaskProgress.measure(tasks[2], null, 6).goal).toBe(4);   // finished: keeps the goal it was done with
    expect(tasks[3].roundsPerSet).toBe(undefined);
    expect(TaskProgress.resizeSets(tasks, 6)).toBe(0);
  });
  test('settings:set rounds updates open tasks, other timer edits leave them alone', async () => {
    const r = rig();
    const t = await r.call('tasks:add', { text: 'Bio', kind: 'pomodoro', est: 2 });
    expect(r.store.data.tasks[0].roundsPerSet).toBe(r.store.data.settings.timer.rounds);
    await r.call('settings:set', { section: 'timer', values: { workMin: 30 } });
    expect(r.store.data.tasks[0].roundsPerSet).toBe(t.roundsPerSet);
    await r.call('settings:set', { section: 'timer', values: { rounds: 6 } });
    expect(r.store.data.tasks[0].roundsPerSet).toBe(6);
    expect(TaskProgress.measure(r.store.data.tasks[0], null, 6).goal).toBe(12);
  });
});

suite('readability: faint text and the goal bar', () => {
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => p - q); return (y + 0.05) / (x + 0.05); };
  const tokens = (css, block) => Object.fromEntries([...block.exec(css)[1].matchAll(/--([a-z0-9-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));
  for (const file of ['app/ui/styles.css', 'extension/ui.css']) {
    test(file + ': faint text is at least 4.5:1 on every surface, light and dark', () => {
      const css = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
      const light = tokens(css, /:root\s*\{([\s\S]*?)\}/);
      const dark = tokens(css, /(?::root\[data-theme="dark"\]|prefers-color-scheme:\s*dark\)\s*\{\s*:root)\s*\{([\s\S]*?)\}/);
      for (const set of [light, dark]) for (const bg of ['bg', 'surface', 'surface-2']) {
        expect(ratio(set['text-faint'], set[bg]) >= 4.5).toBe(true);
      }
    });
  }
  test('the Today goal bar has a name and a spoken value', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'app', 'ui', 'js', 'views-home.js'), 'utf8');
    expect(src.includes("'aria-labelledby': 'home-goal-label', 'aria-valuetext': goalText")).toBe(true);
    expect(src.includes("id: 'home-goal-label'")).toBe(true);
  });
});

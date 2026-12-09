'use strict';
/* Integration audit: regression tests for bugs found in the Tasks preview (each failed on the preview as shipped). */
const ROOT = require('path').join(__dirname, '..');
const { SessionEngine } = require(ROOT + '/app/main/session.js');
const TP = require(ROOT + '/app/shared/task-progress.js');
const planner = require(ROOT + '/app/main/planner.js');
const { sanitizeData } = require(ROOT + '/app/main/store.js');
const { rig } = require(ROOT + '/tests/ipc-fixture.js');

const S = { workMin: 25, shortMin: 5, longMin: 15, rounds: 4, autoStartBreaks: true, autoStartFocus: true };
const back = (eng, min) => { eng.s.phaseStartAt -= min * 60000; eng.s.endsAt -= min * 60000; };

suite('audit · ending a Pomodoro session after completed rounds', () => {
  test('stop credits only the open round, not the whole session again', () => {
    const task = { id: 't1', kind: 'pomodoro', est: 1, pomosDone: 0, studiedMin: 0 };
    let daily = 0;
    const eng = new SessionEngine({ getSettings: () => S, onPhaseEnd: (i) => {
      if (i.phase === 'session-stop') i = { ...i, phase: 'focus', completed: false };   // what main.js does
      if (i.phase === 'focus') { daily += i.minutes; TP.credit(task, i); }
    } });
    eng.start({ mode: 'pomodoro', taskId: 't1' });
    back(eng, 25); eng._endPhase(true);   // round 1 complete (25)
    eng._endPhase(true);                  // short break over, round 2 runs
    back(eng, 10); eng.stop({ abandon: true });
    expect(task.studiedMin).toBe(35);
    expect(daily).toBe(35);
  });
  test('stop during a break adds no focus minutes', () => {
    let stopMin = -1;
    const eng = new SessionEngine({ getSettings: () => S, onPhaseEnd: (i) => { if (i.phase === 'session-stop') stopMin = i.minutes;  } });
    eng.start({ mode: 'pomodoro' });
    back(eng, 25); eng._endPhase(true);   // now in a short break
    eng.stop({ abandon: false });
    expect(stopMin).toBe(0);
  });
});

suite('audit · path-based app rules', () => {
  const block = [{ label: 'Discord', procs: ['discord'], paths: ['C:\\Users\\u\\AppData\\Local\\Discord\\app-1.0\\Discord.exe'], enabled: true }];
  test('a blocked app whose path cannot be read (run as administrator) is still matched by name', () => {
    const procs = [{ pid: 10, name: 'Discord.exe', norm: 'discord', exe: null }];
    const t = planner.chooseTargets(procs, { mode: 'block', block, allow: [], allowOnce: {}, platform: 'win32', selfPid: 1 });
    expect(t.length).toBe(1);
  });
});

suite('audit · task plan migration', () => {
  test('a task saved before sets ("4 Pomodoros" = 4 rounds, all done) is still complete after load', () => {
    const d = sanitizeData({ tasks: [{ id: 'old', text: 'x', kind: 'pomodoro', est: 4, pomosDone: 4 }], settings: { timer: { rounds: 4 } } });
    const p = TP.measure(d.tasks[0], null, d.settings.timer.rounds);
    expect(p.percent).toBe(100);
  });
});

suite('audit · Use task time (Free)', () => {
  test('starts only the minutes still left on the task', async () => {
    const r = rig();
    r.store.mutate((d) => { d.tasks.unshift({ id: 'f1', text: 'Read', kind: 'free', min: 60, est: 1, studiedMin: 40, pomosDone: 0, done: false, sources: [] }); });
    await r.call('session:start', { mode: 'free', freeMin: 60, useTaskTime: true, taskId: 'f1' });
    const total = r.session.publicState().totalSec;
    r.session.stop(); r.session._stopLoop && r.session._stopLoop();
    expect(total).toBe(20 * 60);
  });
});

suite('audit · session state the UI needs for round dots', () => {
  test('publicState carries roundsPerSet and roundOffset', () => {
    const eng = new SessionEngine({ getSettings: () => S });
    eng.start({ mode: 'pomodoro', plannedRounds: 6, roundOffset: 2 });
    const p = eng.publicState();
    eng._stopLoop && eng._stopLoop();
    expect(p.roundsPerSet).toBe(4);
    expect(p.roundOffset).toBe(2);
  });
});

suite('audit · network (UNC) paths are refused', () => {
  const SourceData2 = require(ROOT + '/app/main/source-data.js');
  test('a UNC path is not accepted as a file, folder or app source', () => {
    expect(SourceData2.source({ type: 'file', path: '\\\\attacker.example\\share\\notes.pdf' })).toBe(null);
    expect(SourceData2.source({ type: 'folder', path: '\\\\attacker.example\\share' })).toBe(null);
    expect(SourceData2.source({ type: 'app', app: { exe: '\\\\attacker.example\\share\\x.exe' } })).toBe(null);
    expect(SourceData2.localPath('C:\\Study\\notes.pdf')).toBe('C:\\Study\\notes.pdf');
  });
  test('an imported data.json loses UNC sources, app paths and catalog rows', () => {
    const d = sanitizeData({ tasks: [{ id: 'a', text: 'x', kind: 'free', min: 30, sources: [{ type: 'file', path: '\\\\evil\\s\\a.pdf' }, { type: 'file', path: 'D:\\ok.pdf' }] }],
      apps: { block: [{ label: 'X', procs: ['x'], paths: ['\\\\evil\\s\\x.exe'] }], allow: [], manualCatalog: [{ exe: '\\\\evil\\s\\x.exe', logo: '\\\\evil\\s\\x.png' }] } });
    expect(d.tasks[0].sources.map((s) => s.path)).toEqual(['D:\\ok.pdf']);
    expect(d.apps.block[0].paths).toBe(undefined);
    expect(d.apps.manualCatalog.length).toBe(0);
  });
});

suite('audit · subject colours', () => {
  test('removing a subject forgets its colour', () => {
    const r = rig();
    r.call('subjects:set', { action: 'add', name: 'Latin', color: '#9663ae' });
    r.call('subjects:set', { action: 'remove', name: 'Latin' });
    expect(Object.prototype.hasOwnProperty.call(r.store.data.subjectColors, 'Latin')).toBe(false);
  });
});

suite('audit · StudyNook never fetches the network by itself', () => {
  const fs = require('fs');
  test('the main window CSP does not allow remote images (favicons)', () => {
    const html = fs.readFileSync(ROOT + '/app/ui/index.html', 'utf8');
    expect(/img-src[^;"]*https:/.test(html)).toBe(false);
  });
  test('the Tasks page does not load https://<site>/favicon.ico', () => {
    const js = fs.readFileSync(ROOT + '/app/ui/js/views-tasks.js', 'utf8');
    expect(/favicon\.ico/.test(js)).toBe(false);
  });
});

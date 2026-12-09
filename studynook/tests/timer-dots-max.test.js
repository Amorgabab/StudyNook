'use strict';
/* The three timer changes: Pomodoro round dots (derived from the session, never a separate counter),
   no duration text under the countdown, and a 9 h 59 min (599 min) maximum on every entry point. */
const fs = require('fs');
const path = require('path');
const { SessionEngine } = require('../app/main/session.js');
const TP = require('../app/shared/task-progress.js');
const { defaultData, sanitizeData } = require('../app/main/store.js');
const { rig } = require('./ipc-fixture');

const SETTINGS = (over) => Object.assign({ workMin: 25, shortMin: 5, longMin: 15, rounds: 4, autoStartBreaks: true, autoStartFocus: true }, over);
function engine(settings) {
  const eng = new SessionEngine({ getSettings: () => settings, onPhaseEnd: () => {}, onState: () => {} });
  return eng;
}
const dots = (eng, rounds) => TP.roundDots(eng.publicState(), rounds);
/* Finish the current phase as if its countdown ran out. */
const finish = (eng) => eng._endPhase(true);

suite('timer · Pomodoro round dots', () => {
  test('one set of the configured rounds: each finished focus fills a dot, short breaks keep them, the long break shows the full set, the next set starts empty', () => {
    const s = SETTINGS({ rounds: 4 });
    const eng = engine(s);
    eng.start({ mode: 'pomodoro', plannedRounds: 8 });
    const seen = [];
    for (let i = 0; i < 16; i++) { const st = eng.publicState(); seen.push(st.phase[0] + TP.roundDots(st, 4).filled); finish(eng); }
    expect(seen.join(' ')).toBe('f0 s1 f1 s2 f2 s3 f3 l4 f0 s1 f1 s2 f2 s3 f3 l4');
    expect(eng.publicState().active).toBe(false);
  });
  test('the number of dots is the Rounds-before-a-long-break setting, never a fixed four', () => {
    for (const n of [1, 2, 4, 6, 12]) {
      const eng = engine(SETTINGS({ rounds: n }));
      eng.start({ mode: 'pomodoro', plannedRounds: n * 2 });
      expect(dots(eng, n).total).toBe(n);
      for (let i = 0; i < n - 1; i++) { finish(eng); finish(eng); }
      expect(dots(eng, n)).toEqual({ total: n, filled: n - 1 });
      finish(eng);   // last focus of the set → long break, full set
      expect(eng.publicState().phase).toBe('long');
      expect(dots(eng, n)).toEqual({ total: n, filled: n });
      finish(eng);   // next set
      expect(dots(eng, n)).toEqual({ total: n, filled: 0 });
      eng.stop({});
    }
  });
  test('six rounds and two planned Pomodoros = twelve focus rounds shown as two passes of six dots', () => {
    const eng = engine(SETTINGS({ rounds: 6 }));
    eng.start({ mode: 'pomodoro', plannedRounds: 12 });
    let focus = 0, maxFilled = 0;
    while (eng.publicState().active) {
      const st = eng.publicState();
      if (st.phase === 'focus') focus++;
      maxFilled = Math.max(maxFilled, TP.roundDots(st, 6).filled);
      expect(TP.roundDots(st, 6).total).toBe(6);
      finish(eng);
    }
    expect(focus).toBe(12);
    expect(maxFilled).toBe(6);
  });
  test('the set size is frozen at Start: changing Settings mid-session moves neither the dots nor the long break', () => {
    const s = SETTINGS({ rounds: 4 });
    const eng = engine(s);
    eng.start({ mode: 'pomodoro', plannedRounds: 4 });
    finish(eng); finish(eng);
    s.rounds = 6;
    expect(dots(eng, 6)).toEqual({ total: 4, filled: 1 });
    finish(eng); finish(eng); finish(eng); finish(eng); finish(eng);
    expect(eng.publicState().phase).toBe('long');
  });
  test('pause, resume and an abandoned focus never fill a dot', () => {
    const eng = engine(SETTINGS());
    eng.start({ mode: 'pomodoro' });
    finish(eng); finish(eng);               // 1 done, back in focus
    eng.pause(); eng.resume();
    expect(dots(eng, 4).filled).toBe(1);
    eng.stop({ abandon: true });
    expect(eng.publicState().active).toBe(false);
    eng.start({ mode: 'pomodoro' });       // a new session starts its own count
    expect(dots(eng, 4).filled).toBe(0);
    eng.stop({});
  });
  test('a restart (persist → restore) brings back the same dots, in focus, in a short break and in a long break', () => {
    const s = SETTINGS({ rounds: 3 });
    const eng = engine(s);
    eng.start({ mode: 'pomodoro', plannedRounds: 6, roundOffset: 0 });
    const check = () => {
      const before = dots(eng, 3);
      const again = engine(s);
      again.restore(JSON.parse(JSON.stringify(eng.persistState())));
      expect(dots(again, 3)).toEqual(before);
      again.stop({});
    };
    check();                         // focus, 0
    finish(eng); check();            // short, 1
    finish(eng); eng.pause(); check(); eng.resume();   // paused focus, 1
    finish(eng); finish(eng); finish(eng); check();     // long, 3
    eng.stop({});
  });
  test('a session saved by an older build (no roundsPerSet / roundOffset) still shows sensible dots', () => {
    const eng = engine(SETTINGS());
    eng.start({ mode: 'pomodoro' });
    finish(eng);
    const st = eng.persistState();
    delete st.roundsPerSet; delete st.roundOffset;
    const again = engine(SETTINGS());
    again.restore(st);
    expect(dots(again, 4)).toEqual({ total: 4, filled: 1 });
    eng.stop({}); again.stop({});
  });
  test('Free focus shows no dots, running or not', () => {
    const eng = engine(SETTINGS());
    eng.start({ mode: 'free', freeMin: 30 });
    expect(dots(eng, 4)).toBe(null);
    eng.stop({});
  });
  test('before Start: an applied Pomodoro task shows its progress through the current set', () => {
    expect(TP.roundDots({ active: false }, 4, null)).toEqual({ total: 4, filled: 0 });
    expect(TP.roundDots({ active: false }, 4, { kind: 'pomodoro', pomosDone: 5 })).toEqual({ total: 4, filled: 1 });
    expect(TP.roundDots({ active: false }, 4, { kind: 'pomodoro', pomosDone: 4 })).toEqual({ total: 4, filled: 0 });
    expect(TP.roundDots({ active: false }, 6, { kind: 'free', pomosDone: 3 })).toEqual({ total: 6, filled: 0 });
  });
  test('task time applied through IPC carries the rounds already done into the session dots and long-break timing', async () => {
    const r = rig();
    r.store.data.settings.timer.rounds = 4;
    const task = await r.call('tasks:add', { text: 'Chapter 3', kind: 'pomodoro', est: 2 });
    r.store.mutate((d) => { d.tasks[0].pomosDone = 5; });
    const st = await r.call('session:start', { mode: 'pomodoro', useTaskTime: true, taskId: task.id });
    expect(st.rounds).toBe(3);                     // 8 planned - 5 done
    expect(TP.roundDots(st, 4)).toEqual({ total: 4, filled: 1 });
    r.session._endPhase(true); r.session._endPhase(true); r.session._endPhase(true);   // 2 done in set 2
    expect(TP.roundDots(r.session.publicState(), 4)).toEqual({ total: 4, filled: 3 });
    r.session._endPhase(true); r.session._endPhase(true);
    expect(r.session.publicState().phase).toBe('long');   // round 8 of the task ends the set
    expect(TP.roundDots(r.session.publicState(), 4)).toEqual({ total: 4, filled: 4 });
    r.session.stop({});
  });
});

suite('timer · no duration text under the countdown', () => {
  const home = fs.readFileSync(path.join(__dirname, '..', 'app', 'ui', 'js', 'views-home.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'app', 'ui', 'styles.css'), 'utf8');
  test('the ring has the digits and the dots only', () => {
    expect(home.includes('ring-sub')).toBe(false);
    expect(home.includes("unit: 'minute'")).toBe(false);
    expect(css.includes('.ring-sub')).toBe(false);
    expect(home.includes('roundDotsEl')).toBe(true);
  });
  test('the digits keep the middle grid row, so they stay centred in the circle with or without dots', () => {
    expect(/\.ring-center \{[^}]*grid-template-rows: 1fr auto 1fr/.test(css)).toBe(true);
    expect(/\.ring-time \{[^}]*grid-row: 2/.test(css)).toBe(true);
    expect(/\.round-dots \{[^}]*grid-row: 3/.test(css)).toBe(true);
  });
});

suite('timer · 599-minute maximum', () => {
  test('clampMin: 598, 599, 600, negatives, decimals, empty and huge values', () => {
    const cases = [[598, 598], [599, 599], [600, 599], [-5, 0], [0, 0], [1.4, 1], [24.6, 25], ['', 0], [null, 0], ['abc', 0], [1e12, 599], [Infinity, 0], ['45', 45]];
    for (const [v, want] of cases) expect([v, TP.clampMin(v, 0)]).toEqual([v, want]);
    expect(TP.MAX_MIN).toBe(599);
  });
  test('session:start clamps Free focus to 9:59:00 and falls back for garbage', async () => {
    const r = rig();
    for (const [v, want] of [[598, 598 * 60], [599, 599 * 60], [600, 599 * 60], [1e9, 599 * 60], [-30, 25 * 60], ['', 25 * 60], [12.7, 13 * 60]]) {
      const st = await r.call('session:start', { mode: 'free', freeMin: v });
      expect([v, st.totalSec]).toEqual([v, want]);
      r.session.stop({});
    }
  });
  test('the engine itself clamps a caller that skips IPC', () => {
    const eng = engine(SETTINGS({ workMin: 5000 }));
    expect(eng.start({ mode: 'free', freeMin: 100000 }).totalSec).toBe(599 * 60);
    eng.stop({});
    expect(eng.start({ mode: 'pomodoro' }).totalSec).toBe(599 * 60);
    eng.stop({});
  });
  test('a free task planned for 599 minutes runs 9:59:00 when its time is applied; tasks:add clamps above it', async () => {
    const r = rig();
    const big = await r.call('tasks:add', { text: 'Long read', kind: 'free', min: 100000 });
    expect(big.min).toBe(599);
    expect((await r.call('tasks:add', { text: 'a', kind: 'free', min: 598 })).min).toBe(598);
    expect((await r.call('tasks:add', { text: 'b', kind: 'free', min: -3 })).min).toBe(25);
    expect((await r.call('tasks:add', { text: 'c', kind: 'free', min: 2 })).min).toBe(5);    // minimum kept
    const st = await r.call('session:start', { mode: 'free', useTaskTime: true, taskId: big.id });
    expect(st.totalSec).toBe(599 * 60);
    r.session.stop({});
  });
  test('settings:set and sanitizeData clamp the work length; saved values above 599 load as 599', async () => {
    const r = rig();
    await r.call('settings:set', { section: 'timer', values: { workMin: 600 } });
    expect(r.store.data.settings.timer.workMin).toBe(599);
    await r.call('settings:set', { section: 'timer', values: { workMin: 45.6 } });
    expect(r.store.data.settings.timer.workMin).toBe(46);
    const d = defaultData();
    d.settings.timer.workMin = 900;
    d.tasks = [{ id: 'x', text: 'old', kind: 'free', min: 6000 }, { id: 'y', text: 'ok', kind: 'free', min: 90 }];
    sanitizeData(d);
    expect(d.settings.timer.workMin).toBe(599);
    expect(d.tasks.map((t) => t.min)).toEqual([599, 90]);
  });
  test('a session that already runs longer than 599 minutes is recovered as it was, not cut short', () => {
    const eng = engine(SETTINGS());
    eng.start({ mode: 'free', freeMin: 60 });
    const st = eng.persistState();
    st.phaseSec = 700 * 60; st.endsAt = Date.now() + 650 * 60000; st.savedAt = Date.now();
    const again = engine(SETTINGS());
    again.restore(st);
    expect(again.publicState().totalSec).toBe(700 * 60);
    expect(again.publicState().remainingSec > 640 * 60).toBe(true);
    eng.stop({}); again.stop({});
  });
  test('the countdown formats 9 h 59 min as 9:59:00', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'app', 'ui', 'js', 'util.js'), 'utf8');
    const body = src.slice(src.indexOf('function fmt(sec)'), src.indexOf('const fmtMin'));
    const fmt = new Function(body + '; return fmt;')();
    expect(fmt(599 * 60)).toBe('9:59:00');
    expect(fmt(25 * 60)).toBe('25:00');
  });
});

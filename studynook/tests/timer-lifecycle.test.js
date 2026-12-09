'use strict';
const assert = require('node:assert/strict');
const { rig } = require('./ipc-fixture.js');
const { SessionEngine } = require('../app/main/session.js');
const TaskProgress = require('../app/shared/task-progress.js');

/* A SessionEngine on a hand-driven clock: no setInterval, ticks only when the test advances time. */
function clocked(settings) {
  const realNow = Date.now;
  let now = Date.UTC(2026, 0, 5, 9, 0, 0);
  Date.now = () => now;
  const t = Object.assign({ workMin: 25, shortMin: 5, longMin: 15, rounds: 4, autoStartBreaks: true, autoStartFocus: true, iron: false, ironLockedUntil: 0 }, settings);
  const ends = [];
  const task = { id: 'T', kind: 'pomodoro', est: 1, pomosDone: 0, studiedMin: 0 };
  const eng = new SessionEngine({ getSettings: () => t, onPhaseEnd: (i) => { ends.push(i); TaskProgress.credit(task, i.phase === 'session-stop' ? Object.assign({}, i, { phase: 'focus', completed: false }) : i); } });
  eng._loop = function () { this._lastTickAt = Date.now(); this.timer = 1; };
  eng._stopLoop = function () { this.timer = null; };
  const adv = (sec) => { for (let i = 0; i < sec * 2; i++) { now += 500; if (eng.timer) eng._tick(); } };
  const jump = (ms) => { now += ms; };
  const done = () => { Date.now = realNow; };
  return { eng, t, ends, task, adv, jump, done };
}

suite('Timer lifecycle: credit, clock changes, recovery', () => {
  test('ending during a break credits no minutes twice', () => {
    const c = clocked();
    try {
      c.eng.start({ taskId: 'T' });
      c.adv(25 * 60 + 5 * 60 + 25 * 60 + 60);         // two rounds done, inside the second short break
      assert.equal(c.task.studiedMin, 50);
      c.eng.stop({ abandon: false });
      assert.equal(c.ends.at(-1).minutes, 0);
      assert.equal(c.task.studiedMin, 50);
    } finally { c.done(); }
  });

  test('ending mid-round reports only that round', () => {
    const c = clocked();
    try {
      c.eng.start({ taskId: 'T' });
      c.adv(25 * 60 + 5 * 60 + 10 * 60 + 1);
      c.eng.stop({ abandon: true });
      assert.equal(c.ends.at(-1).minutes, 10);
      assert.equal(c.task.studiedMin, 35);
      assert.equal(c.task.pomosDone, 1);                // the abandoned round is not a finished round
    } finally { c.done(); }
  });

  test('moving the wall clock back does not add focus time', () => {
    const c = clocked();
    try {
      c.eng.start({});
      c.adv(600);
      c.jump(-5 * 60000);
      c.adv(1);
      assert.ok(Math.abs(c.eng.remainingSec() - 899) <= 1, String(c.eng.remainingSec()));
    } finally { c.done(); }
  });

  test('a focus paused at 0:00 is not restored as a full round', () => {
    const c = clocked();
    try {
      c.eng.start({});
      c.adv(25 * 60 - 1);
      c.eng.s.endsAt = Date.now();
      c.eng.pause();
      const st = c.eng.persistState();
      const again = new SessionEngine(c.eng.hooks);
      again.restore(st);
      assert.equal(again.remainingSec(), 0);
      again._stopLoop();
    } finally { c.done(); }
  });

  test('round dots can be derived from the public state, across a restart', () => {
    const c = clocked({ rounds: 6 });
    try {
      c.eng.start({ plannedRounds: 9, roundOffset: 3 });   // a task with 3 of 12 rounds done
      const dots = (p) => (p.phase === 'long' ? p.roundsPerSet : (p.roundOffset + p.roundIdx) % p.roundsPerSet);
      assert.equal(c.eng.publicState().roundsPerSet, 6);
      assert.equal(dots(c.eng.publicState()), 3);
      c.adv(25 * 60 + 1);                                  // round 4 of the set done
      c.t.rounds = 2;                                       // a Settings change applies to the next session
      const again = new SessionEngine(c.eng.hooks);
      again.restore(c.eng.persistState());
      assert.equal(again.publicState().roundsPerSet, 6);
      assert.equal(dots(again.publicState()), 4);
      again._stopLoop();
    } finally { c.done(); }
  });

  test('Start while a session runs changes nothing, and odd durations are clamped', () => {
    const c = clocked();
    try {
      const first = c.eng.start({});
      c.adv(60);
      assert.equal(c.eng.start({ mode: 'free', freeMin: 0.02 }).startedAt, first.startedAt);
      assert.equal(c.eng.publicState().mode, 'pomodoro');
      c.eng.stop({});
      assert.equal(c.eng.start({ mode: 'free', freeMin: -5 }).totalSec, 25 * 60);
      c.eng.stop({});
      assert.equal(c.eng.start({ mode: 'free', freeMin: 99999 }).totalSec, 599 * 60);
      c.eng.stop({});
    } finally { c.done(); }
  });

  test('free task time starts with the minutes still left', async () => {
    const { call, session } = rig();
    const task = await call('tasks:add', { text: 'Essay', kind: 'free', min: 60 });
    task.studiedMin = 40;
    const st = await call('session:start', { taskId: task.id, useTaskTime: true });
    assert.equal(st.totalSec, 20 * 60);
    session.stop({ abandon: true });
    /* A used-up plan starts a normal session for the task (it used to do nothing, so Start looked broken). */
    task.studiedMin = 60;
    const after = await call('session:start', { taskId: task.id, useTaskTime: true, mode: 'free', freeMin: 30 });
    assert.equal(after.active, true);
    assert.equal(after.totalSec, 30 * 60);
    assert.equal(after.taskId, task.id);
    session.stop({ abandon: true });
  });
});

suite('Timer lifecycle: a round credited just before a kill', () => {
  test('finishCreditedRound moves to the break without reporting the round again', () => {
    const ends = [];
    const t = { workMin: 25, shortMin: 5, longMin: 15, rounds: 4, autoStartBreaks: true, autoStartFocus: true, iron: false, ironLockedUntil: 0 };
    const eng = new SessionEngine({ getSettings: () => t, onPhaseEnd: (i) => ends.push(i) });
    eng.start({});
    const st = eng.finishCreditedRound();
    assert.equal(st.phase, 'short');
    assert.equal(st.roundIdx, 1);
    assert.equal(ends.length, 0);
    eng.finishCreditedRound();                       // not in a focus round: nothing happens
    assert.equal(eng.publicState().phase, 'short');
    eng.stop({});
  });
});

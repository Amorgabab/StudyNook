'use strict';
/* Away from the PC: after a stretch with no input during a running focus the timer pauses by itself (the away
   minutes are handed back, blocking stays on) and the first input resumes it. Nothing asks, nothing ends. */
const fs = require('fs');
const path = require('path');
const { IdleWatch, decide, normCfg, BACK_SEC } = require('../app/main/idle.js');
const { SessionEngine } = require('../app/main/session.js');

const CFG = { enabled: true, afterMin: 15 };
const T0 = 1e12;

suite('idle check · rules', () => {
  test('pauses only after afterMin minutes without input, only while a focus round runs', () => {
    expect(decide({ idleSec: 14 * 60, focusing: true, cfg: CFG })).toBe('none');
    expect(decide({ idleSec: 15 * 60, focusing: true, cfg: CFG })).toBe('pause');
    expect(decide({ idleSec: 99 * 60, focusing: false, cfg: CFG })).toBe('none');
    expect(decide({ idleSec: 99 * 60, focusing: true, cfg: { enabled: false, afterMin: 15 } })).toBe('none');
  });
  test('an away pause resumes on the first input, and not before', () => {
    expect(decide({ idleSec: 20 * 60, focusing: false, awayPaused: true, cfg: CFG })).toBe('none');
    expect(decide({ idleSec: BACK_SEC + 1, focusing: false, awayPaused: true, cfg: CFG })).toBe('none');
    expect(decide({ idleSec: 0, focusing: false, awayPaused: true, cfg: CFG })).toBe('resume');
  });
  test('switching the check off while away resumes the timer', () => {
    expect(decide({ idleSec: 20 * 60, focusing: false, awayPaused: true, cfg: { enabled: false } })).toBe('resume');
  });
  test('settings are clamped to 2-60 minutes, default 15, on unless switched off', () => {
    expect(normCfg({ afterMin: 1 }).afterMin).toBe(2);
    expect(normCfg({ afterMin: 999 }).afterMin).toBe(60);
    expect(normCfg(null)).toEqual({ enabled: true, afterMin: 15 });
    expect(normCfg({ enabled: false }).enabled).toBe(false);
  });
});

suite('idle check · with the real engine', () => {
  function setup(iron) {
    const eng = new SessionEngine({ getSettings: () => ({ workMin: 25, shortMin: 5, longMin: 15, rounds: 4, iron: !!iron }), onTick: () => {}, onState: () => {}, onPhaseEnd: () => {} });
    eng.start({ mode: 'pomodoro' });
    let idleSec = 0; const seen = [];
    const w = new IdleWatch({ session: eng, getIdleSec: () => idleSec, getCfg: () => CFG, log: (e) => seen.push(e), onPaused: () => seen.push('paused'), onResumed: () => seen.push('resumed') });
    return { eng, w, seen, setIdle: (s) => { idleSec = s; } };
  }
  test('away: pauses at once, hands back the away minutes, and keeps blocking', () => {
    const { eng, w, seen, setIdle } = setup();
    // 20 minutes into the round, the last 15 of them with nobody at the PC
    eng.s.phaseStartAt -= 20 * 60 * 1000; eng.s.endsAt -= 20 * 60 * 1000;
    setIdle(15 * 60); w.check(T0);
    expect(eng.isTicking()).toBe(false);
    expect(eng.pausedBy()).toBe('idle');
    expect(eng.isFocusPhase()).toBe(true);              // paused focus still blocks
    expect(eng.publicState().blockActive).toBe(true);
    expect(eng.publicState().pausedBy).toBe('idle');
    expect(Math.abs(eng.remainingSec() - 20 * 60) <= 2).toBeTruthy();   // 5 were left; the 15 away come back
    expect(Math.round(eng.s.sessionFocusSec / 60)).toBe(5);
    expect(seen).toEqual(['idle-paused', 'paused']);
    eng.stop({});
  });
  test('the pause says where the timer now stands (0:39 left, 2 away minutes → 2:39)', () => {
    const eng = new SessionEngine({ getSettings: () => ({ workMin: 25, shortMin: 5, longMin: 15, rounds: 4 }), onTick: () => {}, onState: () => {}, onPhaseEnd: () => {} });
    eng.start({ mode: 'pomodoro' });
    eng.s.phaseStartAt -= (25 * 60 - 39) * 1000; eng.s.endsAt = Date.now() + 39 * 1000;
    let got = null;
    const w = new IdleWatch({ session: eng, getIdleSec: () => 120, getCfg: () => ({ enabled: true, afterMin: 2 }), onPaused: (idle, back, rem) => { got = { idle, back, rem }; } });
    w.check(T0);
    expect(got.idle).toBe(120);
    expect(got.back).toBe(120);
    expect(Math.abs(got.rem - 159) <= 1).toBeTruthy();
    eng.stop({});
  });
  test('sleep is not handed back twice (the OS idle time keeps counting while the PC sleeps)', () => {
    const eng = new SessionEngine({ getSettings: () => ({ workMin: 25, shortMin: 5, longMin: 15, rounds: 4 }), onTick: () => {}, onState: () => {}, onPhaseEnd: () => {} });
    eng.start({ mode: 'pomodoro' });
    // 10 awake minutes of focus, then the PC slept 30 minutes; the last input was 2 minutes before the sleep
    const M = 60 * 1000;
    eng.s.phaseStartAt = Date.now() - 40 * M; eng.s.endsAt = eng.s.phaseStartAt + 25 * M;
    eng._lastTickAt = Date.now() - 30 * M;
    const w = new IdleWatch({ session: eng, getIdleSec: () => 32 * 60, getCfg: () => CFG });
    expect(w.check(T0)).toBe('pause');
    expect(eng.lastRewindSec).toBe(120);                               // only the 2 awake away minutes
    expect(Math.abs(eng.remainingSec() - 17 * 60) <= 2).toBeTruthy();  // 25 - 10 focused + 2 handed back
    eng.stop({});
  });
  test('back: the first input resumes where it paused; the session never ends', () => {
    const { eng, w, seen, setIdle } = setup(true);
    setIdle(15 * 60); w.check(T0);
    const left = eng.remainingSec();
    setIdle(16 * 60); w.check(T0 + 60000);
    expect(eng.isTicking()).toBe(false);
    setIdle(1); w.check(T0 + 62000);
    expect(eng.isTicking()).toBe(true);
    expect(eng.pausedBy()).toBe(null);
    expect(Math.abs(eng.remainingSec() - left) <= 1).toBeTruthy();
    expect(eng.isActive()).toBe(true);
    expect(seen).toEqual(['idle-paused', 'paused', 'idle-resumed', 'resumed']);
    eng.stop({});
  });
  test('a pause by hand is never resumed by input', () => {
    const { eng, w, setIdle } = setup();
    eng.pause();
    setIdle(0); w.check(T0);
    expect(eng.isTicking()).toBe(false);
    expect(eng.pausedBy()).toBe('user');
    eng.stop({});
  });
  test('an away pause survives a kill and still resumes on return', () => {
    const { eng, setIdle, w } = setup();
    setIdle(15 * 60); w.check(T0);
    const snap = eng.persistState();
    eng._stopLoop();
    const eng2 = new SessionEngine({ getSettings: () => ({ workMin: 25, shortMin: 5, longMin: 15, rounds: 4 }), onTick: () => {}, onState: () => {}, onPhaseEnd: () => {} });
    eng2.restore(snap);
    expect(eng2.pausedBy()).toBe('idle');
    const w2 = new IdleWatch({ session: eng2, getIdleSec: () => 0, getCfg: () => CFG });
    expect(w2.check(T0)).toBe('resume');
    expect(eng2.isTicking()).toBe(true);
    eng2.stop({});
  });
});

suite('idle check · wiring', () => {
  const main = fs.readFileSync(path.join(__dirname, '../app/main/main.js'), 'utf8');
  test('uses the OS idle time and no longer opens an "Are you still here?" card', () => {
    expect(/powerMonitor\.getSystemIdleTime\(\)/.test(main)).toBe(true);
    expect(/here\.html|hereWin/.test(main)).toBe(false);
    expect(fs.existsSync(path.join(__dirname, '../app/ui/here.html'))).toBe(false);
  });
});

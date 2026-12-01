'use strict';
/* The session is kept in three places: session.json, the protected seal (encrypted, checksummed) and the
   browser extension. The seal wins over session.json; the extension's copy is used only when both are gone. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const Seal = require('../app/main/seal.js');
const { SessionEngine } = require('../app/main/session.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nook-seal-'));
const S = { workMin: 25, shortMin: 5, longMin: 15, rounds: 4 };
const mkEngine = (persist) => new SessionEngine({ getSettings: () => S, onTick: () => {}, onState: () => {}, onPhaseEnd: () => {}, persist });
function liveState() {
  const eng = mkEngine();
  eng.start({ mode: 'pomodoro' });
  eng.s.phaseStartAt -= 21 * 60 * 1000; eng.s.endsAt -= 21 * 60 * 1000;   // 4 minutes left
  const st = eng.persistState();
  eng._stopLoop();
  return st;
}

suite('seal · the protected copy', () => {
  test('round-trips, and its body is not readable JSON', () => {
    const dir = tmp();
    const seal = Seal.createSeal({ dir });
    const st = liveState();
    seal.save(st);
    const raw = fs.readFileSync(seal.file, 'utf8');
    expect(raw.includes('"phaseSec"')).toBe(false);
    expect(raw.startsWith('NKS1 1 0 ')).toBe(true);
    const back = seal.load();
    expect(back.ok).toBe(true);
    expect(back.st).toEqual(st);
  });
  test('an edited seal does not open (and is reported as tampered)', () => {
    const dir = tmp();
    const seal = Seal.createSeal({ dir });
    seal.save(liveState());
    const raw = fs.readFileSync(seal.file, 'utf8');
    const lines = raw.split('\n');
    const b = Buffer.from(lines[1], 'base64'); b[b.length - 3] ^= 0xff;
    fs.writeFileSync(seal.file, lines[0] + '\n' + b.toString('base64'));
    expect(Seal.createSeal({ dir }).load()).toEqual({ ok: false, why: 'tampered' });
    expect(Seal.createSeal({ dir: tmp() }).load()).toEqual({ ok: false, why: 'missing' });
  });
  test('ending a session leaves an "ended" record instead of deleting the seal', () => {
    const dir = tmp();
    const seal = Seal.createSeal({ dir });
    const st = liveState();
    seal.save(st);
    seal.save(null, st.startedAt);
    const r = seal.load();
    expect(r.ok).toBe(true);
    expect(r.st.active).toBe(false);
    expect(r.st.endedStartedAt).toBe(st.startedAt);
    expect(fs.readFileSync(seal.file, 'utf8').startsWith('NKS1 0 0 ')).toBe(true);
  });
});

suite('seal · which copy wins', () => {
  test('session.json edited to show less time: the seal wins and the conflict is reported', () => {
    const st = liveState();
    const edited = Object.assign({}, st, { endsAt: st.savedAt + 30 * 1000, accumSec: 24 * 60 });
    const pick = Seal.choose({ ok: true, st }, edited);
    expect(pick.source).toBe('seal');
    expect(pick.conflict).toBe(true);
    const eng = mkEngine();
    const out = eng.restore(pick.st);
    expect(Math.abs(out.remainingSec - 4 * 60) <= 2).toBeTruthy();
    eng.stop({});
  });
  test('matching copies are not a conflict; session.json deleted: the seal alone restores it', () => {
    const st = liveState();
    expect(Seal.choose({ ok: true, st }, Object.assign({}, st, { savedAt: st.savedAt + 3000, endsAt: st.endsAt + 3000 })).conflict).toBe(false);
    const pick = Seal.choose({ ok: true, st }, null);
    expect(pick.source).toBe('seal');
    expect(pick.st).toEqual(st);
  });
  test('the seal missing or broken: session.json is used', () => {
    const st = liveState();
    expect(Seal.choose({ ok: false, why: 'missing' }, st).source).toBe('file');
    const t = Seal.choose({ ok: false, why: 'tampered' }, st);
    expect(t.source).toBe('file');
    expect(t.sealWhy).toBe('tampered');
  });
  test('an old session.json copied back after the session ended cannot revive it', () => {
    const st = liveState();
    const pick = Seal.choose({ ok: true, st: { active: false, endedStartedAt: st.startedAt } }, st);
    expect(pick.st).toBe(null);
    expect(pick.conflict).toBe(true);
    // a newer session the seal never saw (its write failed) still restores from session.json
    const newer = Object.assign({}, st, { startedAt: st.startedAt + 1000 });
    expect(Seal.choose({ ok: true, st: { active: false, endedStartedAt: st.startedAt } }, newer).source).toBe('file');
  });
});

suite('seal · the extension copy', () => {
  const now = Date.now();
  const STALE = 12 * 3600 * 1000;
  test('used only when the seal is gone or broken', () => {
    const st = liveState();
    expect(Seal.acceptExtensionCopy(st, { ok: false, why: 'missing' }, [], now, STALE)).toBe(true);
    expect(Seal.acceptExtensionCopy(st, { ok: false, why: 'tampered' }, [], now, STALE)).toBe(true);
    expect(Seal.acceptExtensionCopy(st, { ok: true, st }, [], now, STALE)).toBe(false);
    expect(Seal.acceptExtensionCopy(st, { ok: true, st: { active: false, endedStartedAt: st.startedAt } }, [], now, STALE)).toBe(false);
  });
  test('refuses a session already in the history, a stale one, or nonsense', () => {
    const st = liveState();
    const gone = { ok: false, why: 'missing' };
    expect(Seal.acceptExtensionCopy(st, gone, [st.startedAt], now, STALE)).toBe(false);
    expect(Seal.acceptExtensionCopy(Object.assign({}, st, { savedAt: now - STALE - 1 }), gone, [], now, STALE)).toBe(false);
    expect(Seal.acceptExtensionCopy(Object.assign({}, st, { phaseSec: 99 * 3600 }), gone, [], now, STALE)).toBe(false);
    expect(Seal.acceptExtensionCopy(Object.assign({}, st, { phase: 'party' }), gone, [], now, STALE)).toBe(false);
    expect(Seal.acceptExtensionCopy(null, gone, [], now, STALE)).toBe(false);
  });
});

suite('seal · the watchdog view', () => {
  test('an Iron session is still seen when session.json was deleted', () => {
    const dir = tmp();
    const seal = Seal.createSeal({ dir });
    const st = Object.assign(liveState(), { iron: true });
    seal.save(st);
    fs.writeFileSync(path.join(dir, 'session.json'), JSON.stringify(st));
    expect(Seal.watchView(dir).iron).toBe(true);
    fs.unlinkSync(path.join(dir, 'session.json'));
    const v = Seal.watchView(dir);
    expect(v && v.active && v.iron).toBe(true);
    seal.save(null, st.startedAt);
    expect(Seal.watchView(dir)).toBe(null);
  });
});

suite('seal · wiring', () => {
  const main = fs.readFileSync(path.join(__dirname, '../app/main/main.js'), 'utf8');
  const wd = fs.readFileSync(path.join(__dirname, '../app/main/watchdog.js'), 'utf8');
  const sync = fs.readFileSync(path.join(__dirname, '../app/main/sync-server.js'), 'utf8');
  test('every save goes to the seal and session.json; boot picks with Seal.choose', () => {
    expect(/persist: \(st\) => writeSessionCopies\(st\)/.test(main)).toBe(true);
    expect(/Seal\.choose\(sealRes, file\)/.test(main)).toBe(true);
    expect(/electronCipher\(safeStorage/.test(main)).toBe(true);
  });
  test('the watchdog and the early start read the seal header too', () => {
    expect(/seal\.js'\)\.watchView\(dataDir\)/.test(wd)).toBe(true);
    expect(/Seal\.watchView\(DATA_DIR\)/.test(main)).toBe(true);
  });
  test('the bridge sends the copy to the extension and takes it back through /keep (token required)', () => {
    expect(/keep: this\.hooks\.session\.persistState/.test(sync)).toBe(true);
    expect(sync.indexOf("url === '/keep'") > sync.indexOf('token-protected from here')).toBe(true);
  });
});

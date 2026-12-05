'use strict';
/* Closing a blocked app: "Close now" must tell the truth (an app running as administrator
   cannot be closed, and the card must say so instead of a "Closed" toast), must not spawn a
   process list per process (it was 2N+1 lists, one after another), and must not retry an
   app it already failed to close on every scan. */
const { Guardian } = require('../app/main/guardian.js');
const planner = require('../app/main/planner.js');

function guard(opts) {
  opts = opts || {};
  const state = { procs: opts.procs || [], lists: 0, kills: [], events: [], shown: [], hidden: 0 };
  const deny = new Set(opts.deny || []);
  const store = {
    data: {
      settings: { guardian: Object.assign({ enabled: true, mode: 'block', action: 'gentle', graceSec: 15, scanSec: 3, onlyDuringSessions: false }, opts.cfg || {}) },
      apps: { block: [{ id: 'e', label: opts.label || 'BCU', procs: opts.block || ['bcuninstaller'], enabled: true }], allow: [], allowOnce: {} },
      counters: { kills: 0 }
    },
    mutate(fn) { return fn(this.data); }
  };
  const g = new Guardian({
    store,
    session: { isFocusing: () => true, isIronFocus: () => false, ironActive: () => false, recordKill: () => {} },
    onEvent: (ev) => state.events.push(ev),
    showReminder: (p) => state.shown.push(p),
    hideReminder: () => { state.hidden++; },
    settleMs: 0,
    listProcesses: async () => { state.lists++; return state.procs.slice(); },
    killProcess: async (pid) => {
      state.kills.push(pid);
      if (deny.has(pid)) return false;   // "Access is denied" (elevated program)
      state.procs = state.procs.filter((p) => p.pid !== pid);
      return true;
    }
  });
  return { g, state };
}
const P = (pid, norm) => ({ pid, name: norm + '.exe', norm });

suite('guard · Close now tells the truth', () => {
  test('a program that cannot be closed is reported as failed, not as closed', async () => {
    const { g, state } = guard({ procs: [P(10, 'bcuninstaller')], deny: [10] });
    await g.scan();                                   // first sighting: gentle warning card
    expect(state.shown.length).toBe(1);
    const n = await g.killNow('bcuninstaller');
    expect(n).toBe(0);
    expect(state.events.some((e) => e.type === 'kill')).toBe(false);
    expect(state.events.some((e) => e.type === 'kill-failed' && e.label === 'BCU')).toBe(true);
    const last = state.shown[state.shown.length - 1];
    expect(last.stuck).toBe(true);                    // the card comes back saying "close it yourself"
    expect(g.hooks.store.data.counters.kills).toBe(0);
  });
  test('a program that closes is counted once, and the card hides before the kill', async () => {
    const { g, state } = guard({ procs: [P(10, 'bcuninstaller')] });
    await g.scan();
    const n = await g.killNow('bcuninstaller');
    expect(n).toBe(1);
    expect(state.hidden > 0).toBe(true);
    expect(state.events.filter((e) => e.type === 'kill').length).toBe(1);
    expect(state.events.some((e) => e.type === 'kill-failed')).toBe(false);
  });
  test('closing many processes lists once and kills them all, not one list per process', async () => {
    const procs = []; for (let i = 1; i <= 12; i++) procs.push(P(100 + i, 'code'));
    const { g, state } = guard({ procs, block: ['code'], label: 'VS Code' });
    state.lists = 0;
    const n = await g.killNow('code');
    expect(n).toBe(12);
    expect(state.lists).toBe(1);
    expect(state.kills.length).toBe(12);
  });
  test('a child that went away with its parent (taskkill /t) is not a failure', async () => {
    const { g, state } = guard({ procs: [P(1, 'code'), P(2, 'code')], block: ['code'] });
    g.hooks.killProcess = async (pid) => {
      state.kills.push(pid);
      if (pid === 2 && !state.procs.some((p) => p.pid === 2)) return false;   // already gone
      state.procs = state.procs.filter((p) => p.pid !== pid && !(pid === 1 && p.pid === 2));
      return true;
    };
    const n = await g.killNow('code');
    expect(n).toBe(2);
    expect(state.events.some((e) => e.type === 'kill-failed')).toBe(false);
  });
  test('an app still shutting down when the kill returns is closed, not "runs as administrator" (ChatGPT)', async () => {
    const { g, state } = guard({ procs: [P(1, 'chatgpt'), P(2, 'chatgpt'), P(3, 'chatgpt')], block: ['chatgpt'], label: 'ChatGPT', cfg: { action: 'instant' } });
    // taskkill /t reports failure for every part of the tree and the processes leave the list a moment later
    g.hooks.killProcess = async (pid) => { state.kills.push(pid); setTimeout(() => { state.procs = state.procs.filter((p) => p.pid !== pid); }, 5); return false; };
    g.hooks.settleMs = 30;
    await g.scan();
    expect(state.events.some((e) => e.type === 'kill-failed')).toBe(false);
    expect(state.shown.some((p) => p.stuck)).toBe(false);
    expect(state.events.filter((e) => e.type === 'kill').length).toBe(1);
    expect(g.hooks.store.data.counters.kills).toBe(3);
  });
  test('a kill that only works the second time is a close, not a failure', async () => {
    const { g, state } = guard({ procs: [P(1, 'chatgpt')], block: ['chatgpt'], label: 'ChatGPT' });
    let tries = 0;
    g.hooks.killProcess = async (pid) => { state.kills.push(pid); if (++tries === 1) return false; state.procs = []; return true; };
    const n = await g.killNow('chatgpt');
    expect(n).toBe(1);
    expect(state.events.some((e) => e.type === 'kill-failed')).toBe(false);
  });
});

suite('guard · an app that cannot be closed is not retried every scan', () => {
  test('instant mode tries once, then only reminds', async () => {
    const { g, state } = guard({ procs: [P(10, 'bcuninstaller')], deny: [10], cfg: { action: 'instant' } });
    await g.scan();
    await g.scan();
    await g.scan();
    expect(state.kills).toEqual([10, 10]);   // one close: the kill and one retry after the settle wait
    expect(state.events.filter((e) => e.type === 'kill-failed').length).toBe(1);
  });
  test('once it is closed by hand and opened again, it is closed again', async () => {
    const { g, state } = guard({ procs: [P(10, 'bcuninstaller')], deny: [10], cfg: { action: 'instant' } });
    await g.scan();
    state.procs = [];
    await g.scan();                                    // pid 10 gone: forgotten
    state.procs = [P(11, 'bcuninstaller')];
    await g.scan();
    expect(state.kills).toEqual([10, 10, 11]);
  });
  test('after a real close, reopening the app warns again at once (no 90 s silence)', async () => {
    const { g, state } = guard({ procs: [P(10, 'bcuninstaller')] });
    await g.scan();
    await g.killNow('bcuninstaller');
    state.procs = [P(11, 'bcuninstaller')];
    const before = state.shown.length;
    await g.scan();
    expect(state.shown.length).toBe(before + 1);
  });
});

suite('planner · VS Code is not a system process', () => {
  test('blocking VS Code closes it', () => {
    const t = planner.chooseTargets([P(5, 'code')], { mode: 'block', block: [{ label: 'VS Code', procs: ['code'], enabled: true }], allow: [], allowOnce: {}, platform: 'win32', selfPid: 1 });
    expect(t.map((x) => x.pid)).toEqual([5]);
  });
});

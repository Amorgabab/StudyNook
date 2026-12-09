/* ============================================================
   StudyNook · guardian.js — the app blocker engine
   ------------------------------------------------------------
   While the guard is armed it scans running processes every
   `scanSec` seconds and deals with distractions:
     • gentle  → show a cozy warning, give a grace period, then close
     • instant → close immediately (still logged & toastable)
     • remind  → warn only, never close
   Safety rails (in this order):
     1. NEVER_KILL system list (catalog.js)
     2. our own PID
     3. temporary "leave it alone for 5 min" grants
     4. in allow mode: your allowlist apps are untouched
   The *decision* logic lives in planner.js (pure, unit-tested).
   ============================================================ */
'use strict';

const processes = require('./processes.js');
const planner = require('./planner.js');
const catalog = require('../shared/catalog.js');
const fs = require('fs');
const longPaths = new Map();
/** The long form of an 8.3 short path (cached; the path itself if it cannot be resolved). */
function longPath(p) {
  if (!longPaths.has(p)) {
    let v = p;
    try { v = fs.realpathSync.native(p); } catch (e) { /* gone or unreadable: compare as given */ }
    if (longPaths.size > 500) longPaths.clear();
    longPaths.set(p, v);
  }
  return longPaths.get(p);
}

class Guardian {
  /**
   * @param hooks
   *   store: Store
   *   session: SessionEngine
   *   onEvent({type:'warn'|'kill'|'warn-expired', label, count, norm})
   *   showReminder({label, norm, deadline}) / hideReminder()
   */
  constructor(hooks) {
    this.platform = hooks.platform || process.platform;
    this.hooks = hooks;
    this.timer = null;
    this.pausedUntil = 0;
    this.warned = new Map();     // pid → {norm, at}
    this.remindThrottle = new Map(); // norm → last reminder ts
    this.pendingReminder = null; // {label, norm, deadline}
    this.busy = false;
    this.stuck = new Map();      // pid → label: a close that failed (runs as admin); not retried, the card says so
  }

  cfg() { return this.hooks.store.data.settings.guardian; }

  /** Iron strictness (shared/iron.js → effectiveGuard): while Iron is in
      effect the guard is ALWAYS on and closes apps instantly — no gentle
      warning you can sit on, no remind-only mode. The UI renders from the
      same helper, so what you see is exactly what runs. */
  effCfg() {
    const g = this.cfg();
    if (!this._ironActive()) return g;
    const Iron = require('../shared/iron.js');
    return Iron.effectiveGuard(g, true);
  }

  /** Iron in effect for the GUARD = an iron focus phase exists right now
      (running OR paused) or the self-lock is running. Falls back to the raw
      stored flag when no session hook is wired (plain unit tests).
      NOTE: we use isIronFocus(), not isFocusing() — pausing an iron timer
      stops the CLOCK but must never stop the blocking. */
  _ironActive() {
    const s = this.hooks.session;
    if (s && typeof s.isIronFocus === 'function') {
      if (s.isIronFocus()) return true;
      // paused-iron sessions still honour a live self-lock
      if (s.ironActive && typeof s.ironActive === 'function') return !!s.ironActive();
      return false;
    }
    const t = (this.hooks.store.data.settings || {}).timer || {};
    return !!t.iron;
  }

  /* list/kill go through hooks when provided (tests), real OS otherwise */
  /** Allow mode during an Iron focus: the blocklist still closes its apps (planner `alsoBlock`). */
  _alsoBlock(g) { return (g || this.effCfg()).mode === 'allow' && this._ironActive(); }
  /** The lists a scan reads: the one for the mode, plus the blocklist in allow mode during Iron. */
  _activeLists(g) {
    const apps = this.hooks.store.data.apps;
    g = g || this.effCfg();
    return g.mode === 'allow' ? [apps.allow].concat(this._alsoBlock(g) ? [apps.block] : []) : [apps.block];
  }
  /** Program names of enabled path-picked entries in the lists in use (Windows only). */
  _pathNames() {
    const names = new Set();
    if (this.platform !== 'win32') return names;
    for (const list of this._activeLists()) for (const e of (list || [])) {
      if (e.enabled === false || !Array.isArray(e.paths)) continue;
      for (const p of e.paths) { const n = catalog.normalizeProcName(p); if (n) names.add(n); }
    }
    return names;
  }
  _usesPaths() { return this._pathNames().size > 0; }
  /* The quick list (tasklist) comes first. PowerShell's slower list with each program's path is read only when a
     running program has the name of a path-picked entry: a path rule cannot match anything else. */
  async _withPaths(rows, identified) {
    const names = this._pathNames();
    if (!(names.size && rows.some((r) => names.has(r.norm)))) return rows;
    /* Get-Process can report an 8.3 short path (C:\Users\RUNNER~1\...) while the picked path is the long form. */
    return (await identified()).map((r) => r && typeof r.exe === 'string' && /~\d/.test(r.exe) ? { ...r, exeLong: longPath(r.exe) } : r);   // both forms: a rule may be saved short (registry) or long (catalog)
  }
  async _list(windows) {   // decide: may reuse a ≤1.5 s old list; `windows` also marks which programs have a visible window
    if (this.hooks.listProcesses) return this.hooks.listProcesses();
    const rows = await (windows ? processes.listProcessesWindowedShared() : processes.listProcessesShared());
    return this._withPaths(rows, () => processes.listIdentifiedShared());
  }
  async _listFresh() {   // about to kill: always fresh
    if (this.hooks.listProcesses) return this.hooks.listProcesses();
    return this._withPaths(await processes.listProcesses(), () => processes.listIdentifiedProcesses());
  }
  _kill(pid) { return this.hooks.killProcess ? this.hooks.killProcess(pid) : processes.killProcess(pid); }

  isArmed() {
    const g = this.effCfg();
    if (!g.enabled) return false;
    /* Iron promise: the guard NEVER disarms while an iron focus runs — not
       for a breathing-room request, not for "only during focus", and NOT
       even when you pause the timer (pause only stops the clock). Outside
       iron, your own saved choices apply exactly as stored. */
    if (this._ironActive()) return true;
    if (Date.now() < this.pausedUntil) return false;
    /* A paused focus round still counts: pausing the timer must not stop the blocking. */
    const ses = this.hooks.session;
    if (g.onlyDuringSessions) return typeof ses.isFocusPhase === 'function' ? ses.isFocusPhase() : ses.isFocusing();
    return true;
  }

  start() { this._loop(); this._armWatch = setInterval(() => this._checkArmTransition(), 1000); }
  stop() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this._armWatch) { clearInterval(this._armWatch); this._armWatch = null; }
    this.hooks.hideReminder && this.hooks.hideReminder();
    this.pendingReminder = null;
  }
  _loop() {
    if (this.timer) clearInterval(this.timer);
    const sec = Math.max(1, this.cfg().scanSec || 3);
    this.timer = setInterval(() => this.scan(), sec * 1000);
  }
  /* Apps already open before a session don't "refresh" — but we re-read the
     whole process list each scan, so they're caught on the first one. This
     makes the first scan instant when the guard arms (session start). */
  _checkArmTransition() {
    const armed = this.isArmed();
    if (armed && !this._wasArmed) {
      this._wasArmed = true;
      this.scan();
      setTimeout(() => this.scan(), 2500);
    } else if (!armed) {
      this._wasArmed = false;
    }
  }

  /** Breathe-room pause of the GUARD itself (the "let me breathe" button).
      Refused while an iron focus is running — that would switch blocking
      off, and in iron mode nothing stops the blocking. Pausing the TIMER
      is a different thing and IS allowed: it only stops the clock. */
  pauseFor(min) {
    if (this._ironActive()) return false;
    this.pausedUntil = Date.now() + min * 60000;
    this.warned.clear();
    this.hooks.hideReminder && this.hooks.hideReminder();
    this.pendingReminder = null;
    return true;
  }
  pausedMinLeft() { return Math.max(0, Math.ceil((this.pausedUntil - Date.now()) / 60000)); }

  allowOnce(norm, min = 5) {
    /* Iron: "leave it open 5 min" grants are not granted — instant close wins. */
    if (this._ironActive()) return false;
    this.hooks.store.mutate((d) => { d.apps.allowOnce[norm] = Date.now() + min * 60000; });
    this.warned.clear();
    this.hooks.hideReminder && this.hooks.hideReminder();
    this.pendingReminder = null;
    return true;
  }

  /** The reminder card's "Close now" button (and the Apps page). The card goes away at once,
      then everything matching the app is closed in one go. If the app is still running
      afterwards (usually because it runs as administrator, which a normal program cannot
      close), the card comes back saying so instead of claiming it closed. */
  async killNow(norm) {
    const pend = this.pendingReminder && this.pendingReminder.norm === norm ? this.pendingReminder : null;
    const norms = pend && pend.norms && pend.norms.length ? pend.norms : [norm];
    const label = pend ? pend.label : norm;
    this.hooks.hideReminder && this.hooks.hideReminder();
    this.pendingReminder = null;
    /* Only the processes the card named: in allow mode a background copy without a window must stay open. */
    const { closed, failed } = await this._close(norms, pend && Array.isArray(pend.pids) && pend.pids.length ? pend.pids : null, !!pend?.scoped);
    this._report(label, norms, closed, failed);
    if (closed && !failed.length) this.warned.delete(label);
    return closed;
  }

  /** Close every running process whose name is in `norms` (only `pids` when given): one fresh
      list, all kills at once, and a second list only when a kill reported failure. Returns
      {closed, failed:[pid]}. A kill that "fails" because the process was already gone (a child
      closed with its parent, taskkill /t) is not a failure: only a pid still running counts. */
  async _close(norms, pids, scoped = false) {
    let fresh = [];
    try { fresh = await this._listFresh(); } catch (e) { fresh = []; }
    const block = [{ label: 'x', procs: norms, enabled: true }];
    const applyRules = rows => {
      if (!scoped) return rows;
      if (!this.isArmed()) return [];
      const mode = this.effCfg().mode;
      return planner.chooseTargets(rows,{ ...this.hooks.store.data.apps, mode, platform: this.platform, selfPid: process.pid, requireWindow: mode === 'allow', alsoBlock: this._alsoBlock() });
    };
    const targets = planner.chooseTargets(applyRules(fresh).filter((p) => norms.includes(p.norm) && (!pids || pids.includes(p.pid))), {
      mode: 'block', block, allow: [], allowOnce: {}, platform: this.platform, selfPid: process.pid
    });
    if (!targets.length) return { closed: 0, failed: [] };
    const results = await Promise.all(targets.map((t) => Promise.resolve(this._kill(t.pid)).catch(() => false)));
    let failed = [];
    if (results.some((r) => r === false)) failed = await this._settle(norms, targets.filter((t, i) => results[i] === false).map((t) => t.pid), applyRules);
    return { closed: targets.length - failed.length, failed };
  }

  /** A kill that reported failure is only a real failure if the program is STILL running a moment
      later. `taskkill /f /t` exits non-zero when any process of the tree was already gone or was
      still shutting down (Electron and Store apps like ChatGPT close a tree of helpers), and the
      program can take a second to leave the list. Checking at once called such an app "runs as
      administrator" while it was closing anyway, so the card and the "closed" toast showed together.
      Wait for it, try once more, and report only what survived both. */
  async _settle(norms, pids, applyRules) {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const alive = async () => {
      let after = [];
      try { after = await this._listFresh(); } catch (e) { return pids; }
      const still = new Set(applyRules(after).filter((p) => norms.includes(p.norm)).map((p) => p.pid));
      return pids.filter((pid) => still.has(pid));
    };
    const wait = this.hooks.settleMs !== undefined ? this.hooks.settleMs : 700;
    await sleep(wait);
    let left = await alive();
    if (!left.length) return [];
    await Promise.all(left.map((pid) => Promise.resolve(this._kill(pid)).catch(() => false)));
    await sleep(wait * 2);
    left = await alive();
    return left;
  }

  /** Count what was really closed, and say plainly when something could not be. */
  _report(label, norms, closed, failed) {
    if (closed) {
      this.hooks.store.mutate((d) => { d.counters.kills = (d.counters.kills || 0) + closed; });
      this.hooks.session.recordKill(label);
      this.hooks.onEvent && this.hooks.onEvent({ type: 'kill', label, count: closed });
      this.remindThrottle.delete(label);   // closed for real: if it is opened again, warn again right away
    }
    if (failed.length) {
      for (const pid of failed) this.stuck.set(pid, label);
      this.hooks.onEvent && this.hooks.onEvent({ type: 'kill-failed', label, count: failed.length });
      this.remindThrottle.delete(label);
      this._maybeRemind({ label, norms, count: failed.length, pids: failed }, true);
    }
  }

  /** Preview what allow-mode would close right now (for the safety modal). */
  async previewAllowlist() {
    const win = this.platform === 'win32';   // allow mode only closes programs with a visible window
    const procs = await this._list(win);
    const d = this.hooks.store.data;
    const targets = planner.chooseTargets(procs, {
      mode: 'allow', block: [], allow: d.apps.allow, allowOnce: d.apps.allowOnce,
      platform: this.platform, selfPid: process.pid, requireWindow: win
    });
    return planner.groupTargets(targets);
  }

  /** Can a scan match anything at all? Blocklist mode needs an enabled blocked app; allowlist
      mode needs an enabled allowed app (an empty allowlist closes nothing, see planner.js).
      With nothing to match, listing every running program every few seconds is pure waste. */
  _hasWork(g) {
    return this._activeLists(g).some((list) => (list || []).some((e) => e.enabled !== false && (e.procs || []).some((p) => String(p || '').trim())));
  }

  async scan() {
    if (this.busy) return;
    if (!this.isArmed()) {
      if (this.pendingReminder) { this.hooks.hideReminder && this.hooks.hideReminder(); this.pendingReminder = null; }
      return;
    }
    this.busy = true;
    try {
      const g = this.effCfg();   // iron-hardened view — UI shows the same thing
      if (!this._hasWork(g)) { this.warned.clear(); if (this.pendingReminder) { this.hooks.hideReminder && this.hooks.hideReminder(); this.pendingReminder = null; } return; }
      const d = this.hooks.store.data;
      const win = g.mode === 'allow' && this.platform === 'win32';   // allow mode only closes programs with a visible window
      const procs = await this._list(win);
      const targets = planner.chooseTargets(procs, {
        mode: g.mode,
        block: d.apps.block,
        allow: d.apps.allow,
        allowOnce: d.apps.allowOnce,
        platform: this.platform,
        selfPid: process.pid,
        requireWindow: win,
        alsoBlock: this._alsoBlock(g)
      });
      /* A program we already failed to close (it runs as administrator) is not retried every
         scan: the card says to close it by hand, at most every 90 s. Forget pids that ended. */
      const running = new Set(procs.map((p) => p.pid));
      for (const pid of [...this.stuck.keys()]) if (!running.has(pid)) this.stuck.delete(pid);
      for (const grp of planner.groupTargets(targets.filter((t) => this.stuck.has(t.pid)))) {
        if (g.action !== 'remind') this._maybeRemind(grp, true);
      }
      const groups = planner.groupTargets(targets.filter((t) => !this.stuck.has(t.pid)));
      // Drop warnings for apps that are no longer running
      const activeLabels = new Set(groups.map((g) => g.label));
      for (const label of [...this.warned.keys()]) if (!activeLabels.has(label)) this.warned.delete(label);

      for (const grp of groups) {
        if (g.action === 'instant') {
          await this._killGroup(grp);
        } else {
          // gentle / remind
          const w = this.warned.get(grp.label);
          if (!w) {
            this.warned.set(grp.label, { at: Date.now() });
            this._maybeRemind(grp);
          } else if (g.action === 'gentle' && Date.now() - w.at >= (g.graceSec || 15) * 1000) {
            await this._killGroup(grp);
            this.warned.delete(grp.label);
          } else if (g.action === 'remind') {
            this._maybeRemind(grp);
          }
        }
      }
    } catch (e) {
      console.error('[guardian] scan error:', e.message);
    } finally {
      this.busy = false;
    }
  }

  _maybeRemind(grp, stuck) {
    const now = Date.now();
    const last = this.remindThrottle.get(grp.label) || 0;
    if (now - last < 90000) return;          // don't nag more than every 90s per app
    this.remindThrottle.set(grp.label, now);
    const g = this.effCfg();
    const gentle = !stuck && g.action === 'gentle';
    const graceMs = (g.graceSec || 15) * 1000;
    const deadline = now + (gentle ? graceMs : 30000);
    const norms = grp.norms && grp.norms.length ? grp.norms : [grp.label];
    this.pendingReminder = { label: grp.label, norm: norms[0], norms, pids: grp.pids, scoped: this._usesPaths(), count: grp.count, deadline, gentle, stuck: !!stuck };
    if (!stuck) this.hooks.onEvent && this.hooks.onEvent({ type: 'warn', label: grp.label, count: grp.count });
    this.hooks.showReminder && this.hooks.showReminder(this.pendingReminder);
    /* Close it when the countdown reaches zero, not up to one scan interval later. */
    if (gentle) { const t = setTimeout(() => this.scan(), graceMs + 50); if (t.unref) t.unref(); }
  }

  async _killGroup(grp) {
    const { closed, failed } = await this._close(grp.norms, grp.pids, this._usesPaths());
    this._report(grp.label, grp.norms, closed, failed);
  }
}

module.exports = { Guardian };

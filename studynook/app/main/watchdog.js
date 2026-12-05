/* ============================================================
   StudyNook · watchdog.js — relaunch the app if it dies mid-session
   ------------------------------------------------------------
   session.js already persists the live session to data/session.json
   and main.js resumes it on boot ("dead time is free"). What was
   missing is something to START the app again after an "End task" or
   a crash. This is that something.

   How it works
   • While an IRON session exists, main.js calls ensure(), which launches a
     tiny background copy of THIS file (the app's own runtime in plain
     Node mode via ELECTRON_RUN_AS_NODE — nothing extra to install).
   • It launches in two hops (--stage1 spawns the real watchdog and
     exits) so the watchdog is an orphan, not a child of the app: an
     "End task" on the app's process tree does not take it along.
   • Every 2 s the watchdog checks the app's PID:
       – app alive, session active   → keep watching
       – app alive, session over     → exit (next session starts a new one)
       – app gone, NO active session → normal quit, exit quietly
       – app gone, session active    → relaunch the app (through a
         short launcher hop, so the new app is an orphan too and not
         grouped with the watchdog in Task Manager), log it, and keep
         watching the new PID. The relaunched app resumes the
         session from session.json.
   • Crash-loop guard: at most 10 relaunches per 10 minutes (the history
     lives in a file so it survives watchdog restarts), then it gives
     up and logs why — a broken install must not respawn forever. When
     a person starts the app themselves, main.js clears that history
     (resetHistory): giving up once must never leave later kills with
     no relaunch at all.
   • Ending a session properly (finish / End early / Iron gate) deletes
     session.json, which is exactly the "don't restart me" signal.

   Honest limits: it is a speed bump, not a lock. Killing every
   StudyNook.exe at once (Details tab / taskkill /IM) kills the
   watchdog too; PID reuse right after a crash could delay a restart.
   Everything it does is appended to data/lifecycle.log.
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { makeLogger } = require('./lifecycle.js');

const POLL_MS = 2000;
const STALE_MS = 12 * 60 * 60 * 1000;     // same cut-off main.js uses to ignore an old session.json
const MAX_RESTARTS = 10;
const WINDOW_MS = 10 * 60 * 1000;
const IDLE_POLLS = 3;                      // ~6 s of "alive but no session" before the watchdog retires

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/* ---------- the decision logic (pure: every effect is injected) ---------- */
class Watchdog {
  /**
   * @param o
   *   mainPid                       PID of the app being watched
   *   now()                         ms clock
   *   isAlive(pid)                  → bool
   *   readSession()                 → parsed session.json or null
   *   readHistory() / writeHistory(arr)   relaunch timestamps (crash-loop guard)
   *   relaunch()                    → new PID or null
   *   log(event, extra)
   */
  constructor(o) { this.o = o; this.pid = o.mainPid; this.idle = 0; }

  /** An active IRON session: only Iron relaunches the app. A normal session may be closed freely,
      so a watchdog left over from an earlier Iron session retires when it sees one. */
  sessionActive() {
    const s = this.o.readSession();
    return !!(s && s.active && s.iron && Number(s.savedAt) > 0 && this.o.now() - Number(s.savedAt) <= STALE_MS);
  }

  /** One poll. Returns: alive | idle-exit | clean-exit | relaunched | relaunch-failed | gave-up */
  tick() {
    const o = this.o;
    if (o.isAlive(this.pid)) {
      if (this.sessionActive()) { this.idle = 0; return 'alive'; }
      return ++this.idle >= IDLE_POLLS ? 'idle-exit' : 'alive';
    }
    if (!this.sessionActive()) { o.log('app closed, no active session — watchdog done', { pid: this.pid }); return 'clean-exit'; }

    const now = o.now();
    const history = (o.readHistory() || []).filter((t) => now - t < WINDOW_MS);
    if (history.length >= MAX_RESTARTS) {
      o.log('giving up: app keeps closing (' + MAX_RESTARTS + ' relaunches in 10 min)', { pid: this.pid });
      return 'gave-up';
    }
    history.push(now);
    o.writeHistory(history);
    o.log('app closed mid-session — relaunching', { attempt: history.length, deadPid: this.pid });
    const np = o.relaunch();
    if (np) { this.pid = np; this.idle = 0; o.log('relaunched', { pid: np }); return 'relaunched'; }
    o.log('relaunch failed — will retry');
    return 'relaunch-failed';
  }
}

/* ---------- starting it from the app ---------- */
const pidFile = (dataDir) => path.join(dataDir, 'watchdog.pid');

function isRunning(dataDir) {
  try { return pidAlive(parseInt(fs.readFileSync(pidFile(dataDir), 'utf8'), 10)); } catch (e) { return false; }
}

/** Launch the watchdog unless one is already running. Returns true if started. */
function ensure(opts) {
  if (isRunning(opts.dataDir)) return false;
  const env = Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' });
  const child = spawn(opts.execPath, [opts.scriptPath, '--stage1', String(opts.mainPid), opts.dataDir, JSON.stringify(opts.launch)], {
    detached: true, stdio: 'ignore', windowsHide: true, env
  });
  child.on('error', () => {});
  child.unref();
  return true;
}

/* ---------- relaunching (two hops, like the watchdog itself) ----------
   The relaunched app must NOT be a child of the watchdog. Task Manager's Processes tab groups a
   program with its child processes, and "End task" on that group ends all of them: an app the
   watchdog had spawned directly was grouped with the watchdog, so the second End task killed both
   and nothing came back (the first one worked because the person had started that app). So the
   watchdog runs a short-lived launcher (--launch), the launcher starts the app detached, prints its
   PID and exits, and the app is left with no living parent, exactly like the watchdog. */
function relaunchOrphan(launch, log) {
  try {
    const { spawnSync } = require('child_process');
    const env = Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' });
    const r = spawnSync(process.execPath, [__filename, '--launch', JSON.stringify(launch)], {
      env, windowsHide: true, timeout: 15000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']
    });
    const pid = parseInt(String(r.stdout || '').trim(), 10);
    if (Number.isInteger(pid) && pid > 0) return pid;
    log('relaunch launcher gave no pid', { status: r.status, error: r.error ? r.error.message : null });
    return null;
  } catch (e) { log('relaunch threw', e.message); return null; }
}

/** The launcher hop: start the app detached (without ELECTRON_RUN_AS_NODE, or it would start as plain
    Node), print its PID for the watchdog, and exit so the app has no living parent. */
function launchApp(launchJson) {
  let launch;
  try { launch = JSON.parse(launchJson); } catch (e) { launch = null; }
  if (!Array.isArray(launch) || !launch.length) return process.exit(2);
  const env = Object.assign({}, process.env);
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(launch[0], launch.slice(1).concat('--restarted-by-watchdog'), { detached: true, stdio: 'ignore', env });
  child.on('error', () => process.exit(3));
  child.unref();
  if (!child.pid) return process.exit(3);
  process.stdout.write(String(child.pid) + '\n', () => process.exit(0));
}

/* ---------- running as the watchdog process ---------- */
function run(argv) {
  const a = argv.slice();
  if (a[0] === '--launch') return launchApp(a[1]);
  const stage1 = a[0] === '--stage1';
  if (stage1) a.shift();
  const mainPid = parseInt(a[0], 10);
  const dataDir = a[1];
  let launch;
  try { launch = JSON.parse(a[2]); } catch (e) { launch = null; }
  if (!mainPid || !dataDir || !Array.isArray(launch) || !launch.length) process.exit(2);

  if (stage1) {
    // Hop 1: start the real watchdog detached, then vanish so it is orphaned.
    const c = spawn(process.execPath, [__filename, String(mainPid), dataDir, a[2]], {
      detached: true, stdio: 'ignore', windowsHide: true, env: process.env
    });
    c.on('error', () => {});
    c.unref();
    return process.exit(0);
  }

  const log = makeLogger(path.join(dataDir, 'lifecycle.log'), 'watchdog');
  const histFile = path.join(dataDir, 'watchdog-history.json');
  const pf = pidFile(dataDir);

  // One watchdog per data folder. Exclusive create makes a double start race-safe.
  try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(pf, String(process.pid), { flag: 'wx' }); }
  catch (e) {
    if (isRunning(dataDir)) return process.exit(0);
    try { fs.writeFileSync(pf, String(process.pid)); } catch (e2) {}
  }
  const release = () => { try { if (parseInt(fs.readFileSync(pf, 'utf8'), 10) === process.pid) fs.unlinkSync(pf); } catch (e) {} };
  process.on('exit', release);

  const wd = new Watchdog({
    mainPid,
    now: Date.now,
    isAlive: pidAlive,
    // session.json, or the protected copy's header when session.json was deleted (seal.js)
    readSession: () => require('./seal.js').watchView(dataDir),
    readHistory: () => { try { const h = JSON.parse(fs.readFileSync(histFile, 'utf8')); return Array.isArray(h) ? h.filter(Number.isFinite) : []; } catch (e) { return []; } },
    writeHistory: (h) => { try { fs.writeFileSync(histFile, JSON.stringify(h)); } catch (e) {} },
    relaunch: () => relaunchOrphan(launch, log),
    log
  });

  log('watchdog started', { watching: mainPid });
  const timer = setInterval(() => {
    let r;
    try { r = wd.tick(); } catch (e) { log('watchdog error', e.message); return; }
    if (r === 'idle-exit' || r === 'clean-exit' || r === 'gave-up') { clearInterval(timer); log('watchdog exit', r); process.exit(0); }
  }, POLL_MS);
}

if (require.main === module) run(process.argv.slice(2));

/** Forget earlier relaunches. Called when a person starts the app (not the watchdog), so a budget
    used up by an earlier burst of kills does not stop the next relaunch from happening. */
function resetHistory(dataDir) {
  try { fs.unlinkSync(path.join(dataDir, 'watchdog-history.json')); } catch (e) { /* none yet */ }
}

module.exports = { Watchdog, ensure, relaunchOrphan, isRunning, pidAlive, resetHistory, POLL_MS, STALE_MS, MAX_RESTARTS, WINDOW_MS, IDLE_POLLS };

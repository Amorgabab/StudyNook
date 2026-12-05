/* ============================================================
   StudyNook · idle.js — pause while you are away
   ------------------------------------------------------------
   During a RUNNING focus round, if the PC has had no mouse or
   keyboard input for `afterMin` minutes, the timer pauses by
   itself and hands back those minutes (nobody was focusing).
   The first input afterwards resumes it by itself. Nothing is
   asked and the session never ends: pausing only stops the
   clock, blocking stays on (SessionEngine rule). A pause made
   by hand is never resumed here. Pausing shows a notification
   that says where the timer now stands, because handing the
   away minutes back moves it (paused at 0:39 after 2 away
   minutes shows 2:39).
   The input source is the OS idle time (Electron powerMonitor),
   so typing in another program counts as being here.
   decide() is pure so the rules are unit-tested without Electron.
   ============================================================ */
'use strict';

const CHECK_MS = 2000;
const BACK_SEC = 5;            // input within the last few seconds = they are back
const DEFAULTS = { enabled: true, afterMin: 15 };

function normCfg(c) {
  const o = c && typeof c === 'object' && !Array.isArray(c) ? c : {};
  const n = Math.round(Number(o.afterMin));
  return { enabled: o.enabled !== false, afterMin: Number.isFinite(n) ? Math.max(2, Math.min(60, n)) : DEFAULTS.afterMin };
}

/**
 * One step of the watcher.
 * @param input  {idleSec, focusing, awayPaused, cfg}
 *   focusing    a focus round is ticking
 *   awayPaused  the focus is paused because of an earlier 'pause' from here
 * @returns 'none' | 'pause' | 'resume'
 */
function decide(input) {
  const cfg = normCfg(input.cfg);
  const idleSec = Math.max(0, Number(input.idleSec) || 0);
  // Back (or the check was switched off meanwhile): pick up where they left.
  if (input.awayPaused) return (idleSec < BACK_SEC || !cfg.enabled) ? 'resume' : 'none';
  if (!cfg.enabled || !input.focusing) return 'none';
  return idleSec >= cfg.afterMin * 60 ? 'pause' : 'none';
}

class IdleWatch {
  /**
   * hooks: getIdleSec() → seconds, getCfg() → settings.idle, session (SessionEngine),
   *        onPaused(awaySec, backSec, remainingSec), onResumed(), log(event, data)
   */
  constructor(hooks) { this.hooks = hooks; this.timer = null; this.awaySince = 0; }
  start() { this.stop(); this.timer = setInterval(() => this.check(), CHECK_MS); }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  check(now) {
    const h = this.hooks;
    const s = h.session;
    let idleSec = 0;
    try { idleSec = Number(h.getIdleSec()) || 0; } catch (e) { idleSec = 0; }
    const awayPaused = !!(s && s.isFocusPhase() && s.pausedBy() === 'idle');
    const action = decide({ idleSec, focusing: !!(s && s.isFocusing()), awayPaused, cfg: h.getCfg() });
    if (action === 'pause') {
      // hand back the minutes nobody was here; blocking stays on (a paused focus keeps blocking)
      s.pause({ by: 'idle', rewindSec: idleSec });
      this.awaySince = (now || Date.now()) - idleSec * 1000;
      const backSec = Number(s.lastRewindSec) || 0;
      if (h.log) h.log('idle-paused', { idleSec, backSec, remainingSec: s.remainingSec() });
      if (h.onPaused) h.onPaused(idleSec, backSec, s.remainingSec());
    } else if (action === 'resume') {
      s.resume();
      if (h.log) h.log('idle-resumed', { awaySec: this.awaySince ? Math.round(((now || Date.now()) - this.awaySince) / 1000) : null });
      this.awaySince = 0;
      if (h.onResumed) h.onResumed();
    }
    return action;
  }
}

module.exports = { IdleWatch, decide, normCfg, DEFAULTS, BACK_SEC };

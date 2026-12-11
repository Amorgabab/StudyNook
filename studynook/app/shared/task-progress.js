(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.NookTaskProgress = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /* Minutes per task from the session history, for data saved before tasks kept `studiedMin` (1.6.2).
     1.6.2 wrote one row per finished round and, when a session ended early, one more row with the WHOLE
     session's minutes and the same start; that row counts only what the finished rows do not already hold. */
  function historyMinutes(rows) {
    const totals = new Map(), doneByStart = new Map();
    const list = (Array.isArray(rows) ? rows : []).filter((r) => r && r.taskId && Number.isFinite(Number(r.min)));
    for (const r of list) if (r.completed) { const k = r.taskId + '|' + r.start; doneByStart.set(k, (doneByStart.get(k) || 0) + Math.max(0, Number(r.min))); }
    for (const r of list) {
      const m = Math.max(0, Number(r.min));
      const add = r.completed ? m : Math.max(0, m - (doneByStart.get(r.taskId + '|' + r.start) || 0));
      totals.set(r.taskId, (totals.get(r.taskId) || 0) + add);
    }
    return totals;
  }
  function measure(task, session, roundsPerSet = 1) {
    const free = task.kind ? task.kind === 'free' : task.min > 0;
    /* A Pomodoro plan is counted in rounds: the exact goal kept from 1.6.2 (goalRounds), or its sets times the
       set size stored on the task (roundsPerSet), which follows Settings → Rounds (resizeSets below). */
    const rounds = Number(task.goalRounds) > 0 ? Number(task.goalRounds) : task.est * (Number(task.roundsPerSet) || roundsPerSet);
    const goal = Math.max(1, Number(free ? task.min : rounds) || 1);
    let actual = Math.max(0, Number(free ? task.studiedMin : task.pomosDone) || 0);
    if (free && session?.active && session.phase === 'focus' && session.taskId === task.id) {
      actual += Math.max(0, Math.floor((session.totalSec - session.remainingSec) / 60)) || 0;
    }
    return { free, goal, actual, percent: Math.min(100,Math.round(actual / goal * 100)) };
  }
  function credit(task, info) {
    if (!task || info.phase !== 'focus') return;
    task.studiedMin = (task.studiedMin || 0) + Math.max(0, Number(info.minutes) || 0);
    if (info.completed && info.mode === 'pomodoro') task.pomosDone = (task.pomosDone || 0) + 1;
  }
  /* The longest focus round anyone can set: 9 h 59 min. Free focus, a task's planned time, the work-length
     setting and session:start all clamp to it. A session that is already running (or being recovered) keeps
     the length it started with. */
  const MAX_MIN = 599;
  function clampMin(v, fallback, min = 1) {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n > 0 ? Math.max(min, Math.min(MAX_MIN, n)) : fallback;
  }
  /* The Pomodoro round dots under the countdown, derived only from the session (or, before Start, the task
     whose time is applied). No counter of its own: the engine's roundIdx (completed focus rounds this session)
     plus roundOffset (the task's rounds already done when it started) is the truth, and both are persisted.
     Returns null in Free focus. During a long break the finished set stays full; the next focus resets it. */
  function roundDots(session, settingsRounds, appliedTask) {
    const per = (n) => Math.max(1, Math.min(24, Math.round(Number(n)) || 4));
    if (session && session.active) {
      if (session.mode === 'free') return null;
      const total = per(session.roundsPerSet || settingsRounds);
      const done = Math.max(0, Math.round(Number(session.roundIdx) || 0) + Math.round(Number(session.roundOffset) || 0));
      let filled = done % total;
      if (session.phase === 'long' && filled === 0 && done > 0) filled = total;
      return { total, filled };
    }
    const total = per(settingsRounds);
    const prior = appliedTask && appliedTask.kind !== 'free' ? Math.max(0, Math.round(Number(appliedTask.pomosDone) || 0)) : 0;
    return { total, filled: prior % total };
  }
  /* Settings → Rounds is the size of one Pomodoro set everywhere: the round dots, the long break and the sets a
     task plans. When it changes, every open Pomodoro task keeps its number of sets and takes the new set size,
     so its goal stays in step with the sets the sessions run (2 sets at 4 rounds = 8 rounds; at 6 rounds = 12).
     An exact goal kept from 1.6.2 (goalRounds) follows too from then on. Finished tasks keep the goal they were
     done with. Returns how many tasks changed. */
  function resizeSets(tasks, rounds) {
    const size = Math.max(1, Math.min(24, Math.round(Number(rounds)) || 4));
    let changed = 0;
    for (const t of Array.isArray(tasks) ? tasks : []) {
      if (!t || t.done || t.kind !== 'pomodoro') continue;
      if (t.roundsPerSet === size && t.goalRounds === undefined) continue;
      t.roundsPerSet = size;
      delete t.goalRounds;
      changed++;
    }
    return changed;
  }
  return { MAX_MIN, clampMin, historyMinutes, measure, credit, roundDots, resizeSets };
});

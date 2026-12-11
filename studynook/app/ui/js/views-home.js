/* ============================================================
   StudyNook · views-home.js — Focus page: timer, today, companion,
   ambience, activity
   ============================================================ */
'use strict';
window.Views = window.Views || {};

const RING_R = 108, RING_C = 2 * Math.PI * RING_R;

Views.home = function (c) {
  const S = App.state, d = S.data, ses = S.session, tm = d.settings.timer;

  const h = N.hour(), name = d.profile.name;
  const greetKey = h < 5 ? 'home.greet.night' : h < 12 ? 'home.greet.morning' : h < 18 ? 'home.greet.afternoon' : h < 22 ? 'home.greet.evening' : 'home.greet.night';
  c.appendChild(N.pageHead(t('home.title'), name ? t(greetKey + 'Name', { name }) : t(greetKey)));

  /* ---------- timer card ---------- */
  const timer = N.el('section', { class: 'card timer-card', 'aria-label': t('home.timer') });
  if (!ses.active) {
    timer.appendChild(N.seg([['pomodoro', t('home.mode.pomodoro'), 'timer'], ['free', t('home.mode.free'), 'hourglass']], App.freeMode ? 'free' : 'pomodoro',
      (v) => { App.freeMode = v === 'free'; App.taskTimeId = null; App.render(); }, { full: true, label: t('home.mode.label') }));
  }
  const status = N.el('div', { class: 'timer-status', id: 'timer-status' });
  if (ses.active) status.appendChild(phaseBadge(ses));
  if (tm.iron || (ses.active && ses.iron)) {
    const locked = NookIron.isLocked(tm.ironLockedUntil, Date.now());
    const b = N.el('span', { class: 'badge', title: t('home.iron.tip') }, N.icon('lock', 12), N.el('span', { text: locked ? t('home.iron.locked', { time: NookIron.remainingHms(tm.ironLockedUntil, Date.now()).replace(/^0d\s+/, '') }) : t('home.iron.on') }));
    status.appendChild(b);
  }
  timer.appendChild(status);

  const frac = ses.active && ses.totalSec ? ses.remainingSec / ses.totalSec : 1;
  const svg = N.svgEl('svg', { width: 240, height: 240, viewBox: '0 0 240 240', 'aria-hidden': 'true' });
  svg.appendChild(N.svgEl('circle', { class: 'ring-bg', cx: 120, cy: 120, r: RING_R, fill: 'none', 'stroke-width': 10 }));
  svg.appendChild(N.svgEl('circle', { class: 'ring-fg' + (ses.active && ses.phase !== 'focus' ? ' break' : ''), id: 'ring-fg', cx: 120, cy: 120, r: RING_R, fill: 'none', 'stroke-width': 10, 'stroke-dasharray': RING_C, 'stroke-dashoffset': RING_C * (1 - frac) }));
  const idleMin = App.freeMode ? App.freeMin : tm.workMin;
  const center = N.el('div', { class: 'ring-center' }, timeEl(ses.active ? ses.remainingSec : idleMin * 60));
  /* Pomodoro round dots (no duration text any more): derived from the session, or before Start from the task
     whose time is applied, so they survive a pause, a page switch and a restart. None in Free focus. */
  const applied = !ses.active && !App.freeMode && App.taskTimeId ? d.tasks.find((x) => x.id === App.taskTimeId && !x.done) : null;
  const dots = ses.active || !App.freeMode ? window.NookTaskProgress.roundDots(ses, tm.rounds, applied) : null;
  if (dots) center.appendChild(roundDotsEl(dots));
  timer.appendChild(N.el('div', { class: 'ring-wrap' }, svg, center));
  // which task this session is for (the picker is hidden while it runs)
  if (ses.active && ses.label) timer.appendChild(N.el('div', { class: 'timer-task', dir: 'auto', title: ses.label, text: ses.label }));

  const actions = N.el('div', { class: 'timer-actions' });
  let useTaskTime = false;
  if (!ses.active) {
    if (App.freeMode) {
      const row = N.el('div', { class: 'dur-row', role: 'group', 'aria-label': t('home.duration') });
      row.appendChild(N.stepper(App.freeMin, 1, window.NookTaskProgress.MAX_MIN, (v) => { App.freeMin = v; App.taskTimeId = null; App.render(); }, 5, t('home.duration')));
      actions.appendChild(row);
    }
    const startBtn = N.btn(t('home.start'), { cls: 'btn-primary btn-lg btn-block', icon: 'play', iconSize: 18, onclick: startSession });
    startBtn.id = 'home-start';   // the welcome tour rings this button
    actions.appendChild(startBtn);
    // custom select: the button keeps id home-task and a native-like .value (startSession reads it)
    const taskOpts = [['', t('home.task.none')], ...d.tasks.filter((x) => !x.done).map((tk) => [tk.id, tk.text + (tk.subject ? ' · ' + tk.subject : '')])];   // the name first: a long subject must not hide it
    const sel = N.select(taskOpts, App.lastTaskId || '', (v) => {
      App.lastTaskId = v || null;
      App.taskTimeId = null;
      App.render();
    }, { id: 'home-task', label: t('home.task') });
    sel.setAttribute('aria-labelledby', 'timer-task-label');
    sel.setAttribute('aria-describedby', 'timer-task-optional');
    actions.appendChild(N.el('div', { class: 'task-pick' },
      N.el('div', { class: 'task-pick-heading' },
        N.el('label', { for: 'home-task', id: 'timer-task-label', class: 'field-label', text: t('nav.tasks') }),
        N.el('span', { id: 'timer-task-optional', class: 'caption', text: t('home.task.optional') })), sel));
    const selTask = d.tasks.find(x => x.id === sel.value && !x.done);
    if (selTask) {
      const plan = window.NookTaskProgress.measure(selTask, null, tm.rounds);
      const remaining = Math.max(0, plan.goal - plan.actual);
      if (!remaining && App.taskTimeId === selTask.id) App.taskTimeId = null;   // the plan is used up: Start runs a normal session
      const using = remaining > 0 && App.taskTimeId === selTask.id && (plan.free ? App.freeMode && App.freeMin === remaining : !App.freeMode);
      useTaskTime = using;
      const control = using
        ? N.el('span', { class: 'badge success' }, N.icon('check', 12), t('home.planned.using'))
        : N.btn(t('home.planned.use'), { cls: 'btn-sm task-time-button', disabled: !remaining, onclick: () => {
          App.freeMode = plan.free;
          if (plan.free) App.freeMin = window.NookTaskProgress.clampMin(remaining, 25);
          App.taskTimeId = selTask.id; App.render();
        } });
      const planned = N.el('div', { class: 'task-time-action' }, control);
      if (!plan.free) planned.append(N.el('small', { class: 'caption', text: t(remaining === 1 ? 'home.task.oneRound' : 'home.task.roundCount', { n: NookI18n.num(remaining) }) }));
      actions.appendChild(planned);
    }
  } else {
    const iron = App.ironFocusOn();
    // An Iron break cannot be paused (nothing is blocked in a break, so it would never have to end).
    const ironBreak = ses.running && ses.phase !== 'focus' && (!!ses.iron || NookIron.isLocked(d.settings.timer.ironLockedUntil, Date.now()));
    const breakNow = ses.running && ses.phase !== 'focus';   // no break can be paused, Iron or not
    const row = N.el('div', { class: 'row' });
    row.appendChild(N.btn(ses.running ? t('home.pause') : t('home.resume'), {
      cls: 'btn-primary btn-lg', icon: ses.running ? 'pause' : 'play', iconSize: 18,
      title: ironBreak ? t('home.iron.breakPause') : breakNow ? t('home.breakPause') : iron ? t('home.iron.pauseTip') : null,
      disabled: breakNow,
      onclick: () => nook.invoke(ses.running ? 'session:pause' : 'session:resume')
    }));
    // Ending an Iron session from a break needs the gate too, not just ending during focus.
    const ironEnd = iron || ironBreak;
    row.appendChild(ironEnd
      ? N.btn(t('home.endEarly'), { cls: 'btn-lg', icon: 'lock', iconSize: 18, onclick: () => App.ironGate(() => nook.invoke('session:stop', { abandon: true })) })
      : N.btn(t('home.end'), { cls: 'btn-lg', icon: 'square', iconSize: 16, onclick: () => App.confirm(t('home.end.confirm.t'), ses.phase === 'focus' ? t('home.end.confirm.focus') : t('home.end.confirm.break'), () => nook.invoke('session:stop', { abandon: ses.phase === 'focus' }), t('home.end')) }));
    actions.appendChild(row);
    if (ses.phase !== 'focus' && !ses.iron) actions.appendChild(N.btn(t('home.skipBreak'), { cls: 'btn-ghost', icon: 'skip-forward', onclick: () => nook.invoke('session:skip') }));
  }
  timer.appendChild(actions);

  /* ---------- today ---------- */
  const today = d.daily[N.todayKey()] || { min: 0, sessions: 0, kills: 0, tasks: 0 };
  const todayCard = N.card(t('home.today'), 'sun');
  const goal = d.settings.dailyGoalMin || 0;
  if (goal > 0) {
    const pct = Math.min(1, today.min / goal);
    const goalText = t('home.goal.of', { done: NookI18n.minutes(today.min), goal: NookI18n.minutes(goal) });
    // Screen readers name the bar from its label and read "40 min of 2 h", not a bare number of minutes.
    todayCard.appendChild(N.el('div', { class: 'goal' },
      N.el('div', { class: 'row' }, N.el('span', { class: 'set-label', id: 'home-goal-label', text: t('home.goal') }), N.el('span', { class: 'small tnum', text: goalText })),
      N.el('div', { class: 'progress' + (pct >= 1 ? ' success' : ''), id: 'home-goal-bar', role: 'progressbar', 'aria-labelledby': 'home-goal-label', 'aria-valuetext': goalText, 'aria-valuemin': 0, 'aria-valuemax': goal, 'aria-valuenow': Math.min(today.min, goal) }, N.el('span', { style: 'width:' + Math.round(pct * 100) + '%' })),
      pct >= 1 ? N.el('span', { class: 'caption', text: t('home.goal.reached') }) : null));
  }
  const stats = N.el('div', { class: 'stats-4' });
  for (const [v, k] of [[NookI18n.minutesShort(today.min), 'home.stat.focused'], [NookI18n.num(today.sessions), 'home.stat.sessions'], [NookI18n.num(today.kills), 'home.stat.closed'], [NookI18n.num(d.streak.current), 'home.stat.streak']]) {
    stats.appendChild(N.el('div', { class: 'stat' }, N.el('div', { class: 'v', text: v }), N.el('div', { class: 'k overline', text: t(k) })));
  }
  todayCard.appendChild(stats);

  /* ---------- companion ---------- */
  const comp = N.card(t('home.companion'), 'cat');
  const stage = NookProgress.PET_STAGES[d.pet.stage] || NookProgress.PET_STAGES[0];
  const next = NookProgress.PET_STAGES[d.pet.stage + 1];
  const box = N.el('button', { class: 'mochi-box', type: 'button', title: t('home.companion.pet', { name: d.pet.name }), 'aria-label': t('home.companion.pet', { name: d.pet.name }), html: Mochi.build(d.pet.stage, App.mood()) });
  box.addEventListener('click', (e) => {
    // no sound: a few hearts float up from where Mochi was touched (keyboard: from the middle)
    const r = box.getBoundingClientRect();
    const fromPointer = e.detail > 0 && e.clientX > 0;
    Mochi.hearts(fromPointer ? e.clientX : r.left + r.width / 2, fromPointer ? e.clientY : r.top + r.height * 0.4);
    nook.invoke('pet:pet');
  });
  const pct = next ? Math.min(1, (d.pet.totalFocusMin - stage.min) / (next.min - stage.min)) : 1;
  comp.appendChild(N.el('div', { class: 'companion' }, box,
    N.el('div', { class: 'grow' },
      N.el('div', { class: 'companion-name', text: d.pet.name }),
      N.el('div', { class: 'row small' }, N.icon(App.STAGE_ICONS[stage.id], 14), N.el('span', { text: App.stageName(stage.id) })),
      N.el('div', { class: 'progress success' }, N.el('span', { style: 'width:' + Math.round(pct * 100) + '%' })),
      N.el('div', { class: 'caption', style: 'margin-top:6px', text: next ? t('home.companion.next', { time: NookI18n.minutes(next.min - d.pet.totalFocusMin), stage: App.stageName(next.id) }) : t('home.companion.max') }))));

  c.appendChild(N.el('div', { class: 'focus-grid' }, timer, N.el('div', { class: 'focus-side' }, todayCard, comp)));

  /* ---------- ambience ---------- */
  const playing = !!App.ambience;
  const amb = N.card(t('home.ambience'), 'volume-2', N.toggle(playing, (v) => App.toggleAmbience(v), { label: t('home.ambience.toggle') }));
  const AMB = [['rain', 'cloud-rain'], ['fire', 'flame'], ['waves', 'waves-horizontal'], ['cafe', 'coffee']];
  const ambRow = N.el('div', { class: 'amb-row', role: 'group', 'aria-label': t('home.ambience') });
  for (const [id, ico] of AMB) {
    ambRow.appendChild(N.el('button', { class: 'amb-btn', type: 'button', 'aria-pressed': App.ambience === id ? 'true' : 'false', onclick: () => App.setAmbience(id) }, N.icon(ico, 16), N.el('span', { text: t('amb.' + id) })));
  }
  amb.appendChild(ambRow);
  const vol = N.el('input', { type: 'range', min: 0, max: 100, value: Math.round(d.settings.sound.volume * 100), 'aria-label': t('home.volume'), tabindex: playing ? null : '-1' });
  vol.addEventListener('input', () => Audio2.setVolume(vol.value / 100));
  vol.addEventListener('change', () => nook.invoke('settings:set', { section: 'sound', values: { volume: vol.value / 100 } }));
  // The volume row is always in the page and only grows open while a sound plays, so nothing jumps.
  const reveal = N.el('div', { class: 'vol-reveal' }, N.el('div', { class: 'vol-reveal-in' },
    N.el('div', { class: 'vol-row' }, N.icon('volume-2', 16), N.el('span', { class: 'small', text: t('home.volume') }), vol)));
  const animate = App._ambAnim; App._ambAnim = false;
  if (animate) {   // start from the previous state, then open/close on the next frames
    if (!playing) reveal.classList.add('open');
    requestAnimationFrame(() => requestAnimationFrame(() => reveal.classList.toggle('open', playing)));
  } else if (playing) reveal.classList.add('open');
  amb.appendChild(reveal);
  N.collapsible(amb, 'ambience');

  /* ---------- activity ---------- */
  const act = N.card(t('home.activity'), 'clock');
  const rows = (d.feed || []).slice(0, 8);
  if (!rows.length) act.appendChild(N.empty('clock', t('home.activity.empty.t'), t('home.activity.empty.d')));
  else {
    const feed = N.el('div', { class: 'feed' });
    for (const r of rows) {
      const kind = r.kind === 'good' ? 'good' : r.kind === 'warn' ? 'warn' : 'info';
      feed.appendChild(N.el('div', { class: 'feed-item ' + kind },
        N.icon(kind === 'good' ? 'circle-check' : kind === 'warn' ? 'circle-alert' : 'circle-dot', 16),
        N.el('div', { class: 'grow' }, N.el('div', { class: 'feed-text', text: r.text }), r.xp > 0 ? N.el('div', { class: 'feed-xp', text: t('home.activity.xp', { n: r.xp }) }) : null),
        N.el('span', { class: 'feed-time', text: N.timeAgo(r.t) })));
    }
    act.appendChild(feed);
  }
  N.collapsible(act, 'activity');
  c.appendChild(N.el('div', { class: 'stack gap-6', style: 'margin-top:var(--s-6)' }, amb, act));

  function startSession() {
    const selEl = document.getElementById('home-task');
    App.lastTaskId = selEl && selEl.value ? selEl.value : App.lastTaskId;
    nook.invoke('session:start', { mode: App.freeMode ? 'free' : 'pomodoro', freeMin: App.freeMin || 25, useTaskTime, taskId: selEl?.value || null });
  }
};

function phaseBadge(st) {
  const lbl = st.phase === 'focus' ? t('phase.focus') : st.phase === 'short' ? t('phase.short') : t('phase.long');
  return N.el('span', { class: 'badge ' + (!st.running ? 'warning' : st.phase === 'focus' ? 'accent' : 'success'), id: 'phase-badge', text: st.running ? lbl : t(st.pausedBy === 'idle' ? 'phase.away' : 'phase.paused', { phase: lbl }) });
}

/* The countdown digits; 9:59:00 is wider than 25:00, so h:mm:ss gets a smaller size that still fits the ring. */
function timeEl(sec) {
  const txt = N.fmt(sec);
  return N.el('div', { class: 'ring-time' + (txt.length > 5 ? ' hours' : ''), id: 'ring-time', role: 'timer', text: txt });
}
function roundDotsEl(dots) {
  const row = N.el('div', { class: 'round-dots', id: 'round-dots', role: 'img', 'aria-label': t('home.rounds.aria', { done: NookI18n.num(dots.filled), total: NookI18n.num(dots.total) }) });
  for (let i = 0; i < dots.total; i++) row.appendChild(N.el('span', { class: 'round-dot' + (i < dots.filled ? ' done' : '') }));
  return row;
}

/* Called every second — updates the timer in place (no full re-render) */
Views.homeTick = function (st) {
  const time = document.getElementById('ring-time');
  if (!time) return;
  const txt = N.fmt(st.remainingSec);
  time.textContent = txt;
  time.classList.toggle('hours', txt.length > 5);
  const fg = document.getElementById('ring-fg');
  if (fg && st.totalSec) {
    fg.setAttribute('stroke-dashoffset', RING_C * (1 - st.remainingSec / st.totalSec));
    fg.setAttribute('class', 'ring-fg' + (st.phase !== 'focus' ? ' break' : ''));
  }
  const old = document.getElementById('phase-badge');
  if (old && st.active) old.replaceWith(phaseBadge(st));
};

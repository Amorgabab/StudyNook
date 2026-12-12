/* ============================================================
   StudyNook · app.js — UI bootstrap: navigation, theme + language,
   router, toasts, modals, Iron gate, welcome tour
   ============================================================ */
'use strict';
window.App = (function () {
  const App = {
    state: { data: null, session: null, guardian: null, ext: null },
    view: 'home',
    viewOpts: {},
    freeMode: false,
    freeMin: 25,
    lastTaskId: null,
    taskFilter: 'open',
    appsTab: 'block',
    ambience: null,
    moodOverride: null      // {mood, until}
  };

  const NAV = [
    ['home', 'house', 'nav.focus'],
    ['tasks', 'list-checks', 'nav.tasks'],
    ['notes', 'notebook-pen', 'nav.notes'],
    ['apps', 'app-window', 'nav.apps'],
    ['sites', 'globe', 'nav.sites'],
    ['garden', 'chart-column', 'nav.progress'],
    ['settings', 'settings', 'nav.settings'],
    ['help', 'circle-question-mark', 'nav.help']
  ];
  let langApplied = null;

  /* ---------------- boot ---------------- */
  document.addEventListener('DOMContentLoaded', async () => {
    nook.on('snapshot', (s) => { App.state = s; applyPrefs(); renderView(); });
    nook.on('tick', (st) => { App.state.session = st; Views.homeTick && Views.homeTick(st); if (App.view === 'tasks') Views.tasksTick(st); });
    nook.on('session-event', onSessionEvent);
    nook.on('reward', onReward);
    nook.on('guard', onGuard);
    nook.on('iron-gate', () => App.ironGate(() => nook.invoke('win:close')));
    nook.on('close-blocked', () => App.toast(t('toast.closeBlocked.t'), t('toast.closeBlocked.d'), { kind: 'warning' }));
    nook.on('data-blocked', (p) => p && p.iron ? App.toast(t('toast.dataIron.t'), t('toast.dataIron.d'), { kind: 'warning' }) : App.toast(t('toast.dataBlocked.t'), t('toast.dataBlocked.d'), { kind: 'warning' }));
    nook.on('list-frozen', () => App.toast(t('toast.listFrozen.t'), t('toast.listFrozen.d'), { kind: 'warning' }));
    nook.on('toast', (p) => { if (p && p.title) App.toast(String(p.title), p.msg ? String(p.msg) : '', { ms: 12000, kind: 'warning' }); });
    const snap = await nook.invoke('get-snapshot');
    App.state = snap;
    Audio2.setEnabled({ chimes: snap.data.settings.sound.chimes });
    Audio2.setVolume(snap.data.settings.sound.volume);
    applyPrefs();
    bindChrome();
    renderView();
    setInterval(applyPrefs, 60000);                                                // "auto" theme follows the clock
    setInterval(() => { if (App.view === 'home') renderView(); }, 60000);          // keep relative times fresh
    setInterval(() => { if (App.ambience) nook.invoke('ambient:minute'); }, 60000);
    if (!snap.data.onboarded) setTimeout(() => App.startTour(), 600);
  });

  /* ---------------- theme + language (one place, every render) ---------------- */
  function applyPrefs() {
    const s = App.state.data && App.state.data.settings;
    if (!s) return;
    NookI18n.setLang(NookPrefs.normLang(s.language));
    NookPrefs.applyToDocument(document, s, !!App.state.systemDark);
    if (langApplied !== NookI18n.getLang()) { langApplied = NookI18n.getLang(); buildChrome(); }
  }

  /* ---------------- chrome: titlebar + sidebar ---------------- */
  function buildChrome() {
    document.title = 'StudyNook';
    const bmin = document.getElementById('btn-min'), bclose = document.getElementById('btn-close');
    bmin.innerHTML = ''; bmin.appendChild(N.icon('minus', 16)); bmin.title = t('win.minimize'); bmin.setAttribute('aria-label', t('win.minimize'));
    bclose.innerHTML = ''; bclose.appendChild(N.icon('x', 16)); bclose.title = t('win.hide'); bclose.setAttribute('aria-label', t('win.hide'));
    const side = document.getElementById('sidebar');
    side.innerHTML = '';
    side.setAttribute('aria-label', t('nav.label'));
    for (const [view, ico, key] of NAV) {
      side.appendChild(N.el('button', {
        class: 'navbtn' + (App.view === view ? ' active' : ''), type: 'button', 'data-view': view, title: t(key),
        'aria-current': App.view === view ? 'page' : null, onclick: () => App.go(view)
      }, N.icon(ico, 20), N.el('span', { class: 'nav-lbl', text: t(key) })));
    }
    side.appendChild(N.el('div', { class: 'side-status' },
      N.el('div', { class: 'status-line', id: 'st-guard' }),
      N.el('div', { class: 'status-line', id: 'st-ext' })));
  }
  function bindChrome() {
    document.getElementById('btn-min').addEventListener('click', () => nook.invoke('win:min'));
    document.getElementById('btn-close').addEventListener('click', () => {
      nook.invoke('win:close').then((ok) => { if (ok) App.toast(t('toast.hidden.t'), t('toast.hidden.d')); });
    });
  }
  App.go = function (view, opts) {
    App.view = view;
    App.viewOpts = opts || {};
    document.querySelectorAll('.navbtn').forEach((b) => {
      const on = b.dataset.view === view;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    renderView();
    document.getElementById('view').scrollTop = 0;
    // One-shot page fade+rise on navigation only (renderView rebuilds on every snapshot and must not replay it).
    const pg = document.querySelector('#view .page');
    // (a timer, not animationend: the cards' own staggered rise inside it ends later and bubbles up)
    if (pg) { pg.classList.add('page-enter'); setTimeout(() => pg.classList.remove('page-enter'), 700); }
  };
  App.render = function () { renderView(); };
  // Closing the window (X, Alt+F4, tray Quit) must not lose the last few hundred ms of note typing.
  window.addEventListener('beforeunload', () => {
    if (App.notePending) { nook.sendSync('notes:saveNow', App.notePending); App.notePending = null; }
  });
  // A file dropped outside a drop target would load into the window and replace the whole UI.
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  function paintStatus() {
    const S = App.state, d = S.data;
    const lp = NookProgress.levelProgress(d.xp);
    const lvl = document.getElementById('chip-level');
    lvl.innerHTML = '';
    lvl.title = t('chip.levelTitle', { title: App.levelTitle(lp.level), into: NookI18n.num(lp.into), need: NookI18n.num(lp.need) });
    lvl.append(N.icon('award', 14), N.el('span', { text: t('chip.level', { n: NookI18n.num(lp.level) }) }), N.el('span', { class: 'bar' }, N.el('span', { style: 'width:' + Math.round(lp.pct * 100) + '%' })));
    const st = document.getElementById('chip-streak');
    st.innerHTML = '';
    st.title = t('chip.streakTitle');
    st.append(N.icon('flame', 14), N.el('span', { class: 'tnum', text: NookI18n.num(d.streak.current) }));

    const g = d.settings.guardian;
    const gEl = document.getElementById('st-guard');
    if (gEl) {
      const armed = S.guardian.armed, paused = S.guardian.pausedMinLeft > 0;
      const txt = armed ? t('status.guard.armed') : paused ? t('status.guard.paused', { n: S.guardian.pausedMinLeft }) : g.enabled ? t('status.guard.idle') : t('status.guard.off');
      gEl.innerHTML = '';
      gEl.title = t('status.guard') + ': ' + txt;
      gEl.append(N.el('i', { class: 'dot' + (armed ? ' on' : paused ? ' warn' : '') }), N.el('span', {}, t('status.guard') + ' · ', N.el('b', { text: txt })));
    }
    const eEl = document.getElementById('st-ext');
    if (eEl) {
      const err = !!S.ext.bridgeError, on = S.ext.connected;
      const txt = err ? t('status.ext.error') : on ? t('status.ext.on') : t('status.ext.off');
      eEl.innerHTML = '';
      eEl.title = t('status.ext') + ': ' + txt;
      eEl.append(N.el('i', { class: 'dot' + (err ? ' bad' : on ? ' on' : '') }), N.el('span', {}, t('status.ext') + ' · ', N.el('b', { text: txt })));
    }
  }

  /* ---------------- router ---------------- */
  function renderView() {
    if (!App.state.data) return;
    const active = document.activeElement;
    const focusSel = active && active.dataset && active.dataset.draft ? '[data-draft="' + CSS.escape(active.dataset.draft) + '"]' : active && active.id ? '#' + CSS.escape(active.id) : null;
    const caret = active && typeof active.selectionStart === 'number' ? active.selectionStart : null;
    const v = document.getElementById('view');
    if (!document.querySelector('#modal-root.open, #tour-root.open')) N.closeSelects();
    const scroll = v.scrollTop;
    keepInputs(v);   // anything typed or picked but not saved survives the rebuild, a page switch and a restart
    Motion.before(v);   // remember where the list rows were, so the rebuild can animate rows that left, came or moved
    v.innerHTML = '';
    const page = N.el('div', { class: 'page' });
    const fn = { home: Views.home, tasks: Views.tasks, notes: Views.notes, apps: Views.apps, sites: Views.sites, garden: Views.garden, settings: Views.settings, help: Views.help }[App.view] || Views.home;
    fn(page);
    v.appendChild(page);
    v.scrollTop = scroll;
    restoreDrafts(v);
    Motion.after(v);
    paintStatus();
    if (focusSel && !document.querySelector('#modal-root.open, #tour-root.open')) {
      const el2 = document.querySelector(focusSel);
      if (el2) { el2.focus(); try { if (caret !== null) el2.setSelectionRange(caret, caret); } catch (e) {} }
    }
  }

  /* ---------------- remembered input ----------------
     A field with data-draft keeps its unsaved value, stored with the value it was drawn with; it comes
     back (after a redraw, a page switch or a restart) only while that base is unchanged, so data saved
     elsewhere (an edited note, an import) wins. Page picks (timer mode, chosen task, tabs, searches)
     are the App fields in KEEP. Both live in this window's localStorage. */
  const KEEP = ['freeMode', 'freeMin', 'lastTaskId', 'taskTimeId', 'taskKind', 'taskFilter', 'appsTab', 'noteId', 'noteQuery', 'settingsSection', 'helpQuery', 'helpTopic'];
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } };
  const drafts = load('nook.drafts'), ui = load('nook.ui');
  KEEP.forEach((k) => { if (k in ui) App[k] = ui[k]; });
  App.freeMin = window.NookTaskProgress.clampMin(App.freeMin, 25);   // a value kept by an older build may be over 9 h 59 min
  function keepInputs(root) {
    root.querySelectorAll('[data-draft]').forEach((f) => {
      if (!('draftBase' in f)) return;
      if (f.value === f.draftBase) delete drafts[f.dataset.draft]; else drafts[f.dataset.draft] = { v: f.value, b: f.draftBase };
    });
    const keep = {};
    KEEP.forEach((k) => { if (App[k] !== undefined) keep[k] = App[k]; });
    try { localStorage.setItem('nook.drafts', JSON.stringify(drafts)); localStorage.setItem('nook.ui', JSON.stringify(keep)); } catch (e) { /* convenience only */ }
  }
  let keepT = 0;
  const keepSoon = () => { clearTimeout(keepT); keepT = setTimeout(() => keepInputs(document), 300); };
  document.addEventListener('input', keepSoon);
  document.addEventListener('change', keepSoon);
  window.addEventListener('beforeunload', () => keepInputs(document));
  /** Put remembered values back into the rebuilt page. A source-link box that was open
      (it is hidden until you click "Add source") is reopened if it holds text. */
  function restoreDrafts(root) {
    root.querySelectorAll('[data-draft]').forEach((f) => {
      const d = drafts[f.dataset.draft];
      f.draftBase = f.value;
      if (!d || d.b !== f.value || d.v === f.value) return;
      f.value = d.v;
      if (f.hasAttribute('data-draft-sync')) f.dispatchEvent(new Event('change'));   // steppers keep their value in a closure
      const hidden = f.closest('.hidden');
      if (hidden && f.value) hidden.classList.remove('hidden');
    });
  }

  /* ---------------- shared session helpers (one source of truth) ---------------- */
  const Iron = window.NookIron;
  App.ironFocusOn = function () {
    const ses = App.state.session || {}, tm = App.state.data.settings.timer;
    if (!(ses.active && ses.phase === 'focus')) return false;
    return Iron.isLocked(tm.ironLockedUntil, Date.now()) || !!ses.iron;
  };
  /** Only Iron guards the block lists (an Iron focus, or the self-lock outside its removal window):
      loosening one then goes through App.loosen. A normal session leaves them free. Same rule as
      ipc.js listsFrozenNow. */
  App.listsFrozen = function () {
    const tm = App.state.data.settings.timer;
    return Iron.listsFrozenState(App.ironFocusOn(), Iron.isLocked(tm.ironLockedUntil, Date.now()), App.state.data.listsUnlockUntil || 0, Date.now());
  };
  /** Iron is in force (the switch is on, its self-lock runs, or an Iron focus exists): the app guard stays
      on and closes blocked apps at once, and website blocking stays on. The controls for those are shown
      locked instead of letting a switch move and spring back. */
  App.ironOn = function () {
    const tm = App.state.data.settings.timer;
    return App.ironFocusOn() || Iron.resolveIron(tm.iron, tm.ironLockedUntil, Date.now());
  };
  App.levelTitle = function (level) {
    const idx = Math.min(NookProgress.TITLES.length - 1, Math.floor((level - 1) / 3));
    return t('level.title.' + idx);
  };
  App.stageName = function (i) { return t('stage.' + i + '.name'); };
  App.STAGE_ICONS = ['egg', 'baby', 'cat', 'book-open', 'graduation-cap', 'crown'];

  /* ---------------- companion mood ---------------- */
  App.mood = function () {
    if (App.moodOverride && App.moodOverride.until > Date.now()) return App.moodOverride.mood;
    const s = App.state.session;
    if (!s || !s.active || !s.running) return 'idle';
    return s.phase === 'focus' ? 'focus' : 'break';
  };

  /* ---------------- Iron removal window (blocked apps and sites) ---------------- */
  /** The self-lock runs but a finished 2-hour session opened it for a while. */
  function unlockOpen() {
    const tm = App.state.data.settings.timer;
    return Iron.isLocked(tm.ironLockedUntil, Date.now()) && !App.ironFocusOn() && Iron.canRemove(App.state.data.listsUnlockUntil || 0, Date.now(), false);
  }
  /** True while the Iron promise or an Iron focus is on: the 5-minute pause must not be offered. */
  App.pauseHidden = function () {
    const tm = App.state.data.settings.timer;
    return App.ironFocusOn() || Iron.isLocked(tm.ironLockedUntil, Date.now());
  };
  function unlockText() {
    const left = Math.max(0, Math.ceil(((App.state.data.listsUnlockUntil || 0) - Date.now()) / 1000));
    return t('lists.unlocked', { time: Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') });
  }
  /** Small info callout while removal is unlocked (null otherwise). Its text is refreshed every second. */
  App.unlockCallout = function () {
    if (!unlockOpen()) return null;
    const c = N.callout('info', 'info', unlockText());
    c.id = 'unlock-callout';
    return c;
  };
  setInterval(() => {
    const el = document.getElementById('unlock-callout');
    if (!el || !App.state.data) return;
    if ((App.state.data.listsUnlockUntil || 0) <= Date.now()) { renderView(); return; }
    const span = el.querySelector('span');
    if (span) span.textContent = unlockText();
  }, 1000);

  /* ---------------- ambience ---------------- */
  App.ambienceLast = 'rain';
  App.setAmbience = function (id) {
    App._ambAnim = true;   // one-shot: let the volume row animate instead of appearing
    if (id === 'off') { App.ambience = null; Audio2.stopAmbience(); }
    else { App.ambience = id; App.ambienceLast = id; Audio2.startAmbience(id); }
    renderView();
  };
  App.toggleAmbience = function (on) { App.setAmbience(on ? App.ambienceLast : 'off'); };

  /* ---------------- events from the engine ---------------- */
  function onSessionEvent(ev) {
    if (ev.kind === 'focus-complete') {
      Audio2.notify();
      App.moodOverride = { mood: 'celebrate', until: Date.now() + 12000 };
      App.spinMochiNext = true;   // one spin for the finished session, not for every redraw
      App.toast(t('toast.focusDone.t', { xp: ev.xp }), t('toast.focusDone.d', { min: NookI18n.minutes(ev.minutes) }), { kind: 'success' });
    } else if (ev.kind === 'break-end') {
      Audio2.notify();
      App.toast(t('toast.breakDone.t'), t('toast.breakDone.d'));
    } else if (ev.kind === 'abandon') {
      App.moodOverride = { mood: 'sad', until: Date.now() + 45000 };
      App.toast(t('toast.ended.t'), ev.minutes > 0 ? t('toast.ended.d', { min: NookI18n.minutes(ev.minutes) }) : t('toast.ended.none'));
    }
    renderView();
    if (App.spinMochiNext) { App.spinMochiNext = false; Mochi.spin(); Motion.burstAt(document.querySelector('.mochi-box'), 26); }
  }
  function onReward(ev) {
    if (ev.kind === 'achievement') { App.toast(t('toast.achievement', { name: t('ach.' + ev.id + '.name') }), t('ach.' + ev.id + '.desc'), { kind: 'success', icon: 'trophy' }); }
    else if (ev.kind === 'levelup') { App.toast(t('toast.levelup', { n: ev.level }), App.levelTitle(ev.level), { kind: 'success', icon: 'award' }); }
    else if (ev.kind === 'stageup') { App.moodOverride = { mood: 'celebrate', until: Date.now() + 12000 }; App.toast(App.stageName(ev.stage.id), t('stage.' + ev.stage.id + '.blurb'), { kind: 'success', icon: App.STAGE_ICONS[ev.stage.id] }); }
    renderView();
  }
  function onGuard(ev) {
    if (ev.type === 'kill') App.toast(t('toast.closedApp.t', { app: ev.label }), t('toast.closedApp.d', { n: ev.count }));
    else if (ev.type === 'kill-failed') App.toast(t('toast.closeFailed.t', { app: ev.label }), t('toast.closeFailed.d'), { kind: 'warning' });
    else if (ev.type === 'warn') App.toast(t('toast.warnApp.t', { app: ev.label }), t('toast.warnApp.d'), { kind: 'warning' });
    renderView();
  }

  /* ---------------- toasts ---------------- */
  App.toast = function (title, desc, opts) {
    opts = opts || {};
    const kind = opts.kind || 'info';
    const ico = opts.icon || (kind === 'success' ? 'circle-check' : kind === 'warning' ? 'triangle-alert' : 'info');
    const el = N.el('div', { class: 'toast ' + kind }, N.icon(ico, 18),
      N.el('div', { class: 'grow' }, N.el('div', { class: 'toast-title', text: title }), desc ? N.el('div', { class: 'toast-body', text: desc }) : null));
    document.getElementById('toasts').appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 200); }, opts.ms || 5000);
  };

  /* ---------------- modal & confirm ---------------- */
  let restoreFocus = null, restoreId = '', afterModal = null;
  const backgroundInert = value => { document.querySelector('.shell').inert = value; document.querySelector('.titlebar').inert = value; };
  App.modal = function (title, bodyNode, buttons, options = {}) {
    const root = document.getElementById('modal-root');
    if (document.getElementById('tour-root').classList.contains('open')) App.endTour?.();
    if (!root.classList.contains('open')) {
      restoreFocus = options.trigger || document.activeElement; restoreId = restoreFocus?.id || '';
    } else if (afterModal) afterModal();
    afterModal = options.onClose || null;
    N.closeSelects(); root.replaceChildren();
    root.setAttribute('aria-labelledby','dialog-heading');
    const heading = N.el('h3',{ id: 'dialog-heading' },options.icon ? N.icon(options.icon,18) : null,title);
    const header = options.close ? N.el('div',{ class: 'dialog-header' },heading,
      N.iconBtn('x',t('source.close'), () => App.closeModal(),'btn-ghost')) : heading;
    const m = N.el('div',{ class: 'modal ' + (options.cls || '') },header,bodyNode);
    const row = N.el('div', { class: 'modal-actions' });
    for (const b of buttons || []) row.appendChild(N.btn(b.label, { cls: b.cls || '', onclick: b.fn }));
    if (row.childElementCount) m.appendChild(row);
    root.appendChild(m);
    root.classList.add('open'); backgroundInert(true);
    root.onclick = (e) => { if (e.target === root) App.closeModal(); };
    const first = m.querySelector('input, textarea, .modal-actions .btn:last-child');
    if (first) first.focus();
    return m;
  };
  App.closeModal = function () {
    const root = document.getElementById('modal-root');
    if (!root.classList.contains('open')) return;
    if (afterModal) afterModal();
    Motion.modalOut(root);
    afterModal = null; N.closeSelects(); root.classList.remove('open'); root.replaceChildren(); backgroundInert(false);
    const target = restoreFocus?.isConnected ? restoreFocus : document.getElementById(restoreId);
    target?.focus({ preventScroll: true }); restoreFocus = null; restoreId = '';
  };
  App.restoreDrafts = restoreDrafts;
  App.keepInputs = keepInputs;
  App.clearDrafts = root => {
    root.querySelectorAll('[data-draft]').forEach(f => { delete drafts[f.dataset.draft]; f.draftBase = f.value; });
    keepInputs(root);
  };
  document.addEventListener('keydown', e => {
    const root = document.querySelector('#modal-root.open, #tour-root.open');
    if (e.key !== 'Tab' || !root) return;
    const nodes = [...root.querySelectorAll('button:not(:disabled),input:not(:disabled),select,textarea,[tabindex="0"]')].filter(el => el.getClientRects().length);
    const first = nodes[0], last = nodes[nodes.length - 1];
    if (first && (e.shiftKey ? document.activeElement === first : document.activeElement === last)) {
      e.preventDefault(); (e.shiftKey ? last : first).focus();
    }
  });
  App.confirm = function (title, text, onYes, yesLabel) {
    App.modal(title, N.el('p', { class: 'small', text }), [
      { label: t('common.cancel'), cls: 'btn-ghost', fn: () => App.closeModal() },
      { label: yesLabel || t('common.confirm'), cls: 'btn-danger-solid', fn: () => { App.closeModal(); onYes(); } }
    ]);
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.getElementById('modal-root').classList.contains('open')) App.closeModal(); });

  /* ---------------- Iron gate (cool-down + typed sentence) ---------------- */
  App.ironGate = function (onPass) {
    const S = t('iron.sentence');
    let left = Iron.COOLDOWN_SEC || 60;
    const cd = N.el('div', { class: 'gate-count', text: String(left) });
    const inp = N.el('input', { class: 'input', style: 'width:100%', placeholder: t('iron.gate.placeholder'), 'aria-label': t('iron.gate.placeholder') });
    const body = N.el('div', {},
      N.el('p', { class: 'small', text: t('iron.gate.intro') }), cd,
      N.el('p', { class: 'small', text: t('iron.gate.type') }),
      N.el('code', { class: 'gate-sentence', text: S }), inp);
    let iv = null;
    const done = () => { if (iv) clearInterval(iv); App.closeModal(); };
    const m = App.modal(t('iron.gate.title'), body, [
      { label: t('iron.gate.stay'), cls: 'btn-primary', fn: done },
      { label: t('iron.gate.end'), cls: 'btn-danger', fn: () => { done(); nook.invoke('iron:passed'); onPass(); } }
    ]);
    const endBtn = m.querySelector('.modal-actions .btn:last-child');
    endBtn.disabled = true;
    const check = () => { endBtn.disabled = !(left <= 0 && Iron.matches(inp.value, S)); };
    iv = setInterval(() => { left = Math.max(0, left - 1); cd.textContent = String(left); check(); }, 1000);
    inp.addEventListener('input', check);
    inp.focus();
  };

  /* ---------------- Iron list guard: confirm, then the 60-second wait ---------------- */
  /** Run a change that LOOSENS a list (remove or turn off a blocked app or site, add or turn on an
      allowed one). Outside Iron it runs at once. While Iron guards the lists it first asks "Are you
      sure?" (unless the person ticked "Don't ask again"), then counts down Iron.LOOSEN_SEC seconds,
      the same wait as ending an Iron session, and only then calls go(grant). The main process checks
      the grant, so the wait cannot be skipped. Tightening never comes through here. */
  App.loosen = function (what, go) {
    if (!App.listsFrozen()) return go(undefined);
    if (App.state.data.settings.confirmIronLoosen === false) return countdown();
    const never = N.el('input', { type: 'checkbox', id: 'loosen-never' });
    const body = N.el('div', {}, N.el('p', { class: 'small', text: what + ' ' + t('loosen.ask.d') }),
      N.el('label', { class: 'row small', style: 'margin-top:var(--s-4);gap:var(--s-2)' }, never, N.el('span', { text: t('tasks.confirm.never') })));
    App.modal(t('loosen.ask.t'), body, [
      { label: t('common.cancel'), cls: 'btn-ghost', fn: () => { App.closeModal(); App.render(); } },
      { label: t('loosen.ask.yes'), cls: 'btn-primary', fn: () => {
        if (never.checked) nook.invoke('settings:set', { section: 'confirmIronLoosen', values: false });
        countdown();
      } }
    ]);
    function countdown() {
      nook.invoke('lists:loosenStart').then((g) => {
        let left = (g && g.sec) || Iron.LOOSEN_SEC || 60;
        const cd = N.el('div', { class: 'gate-count', role: 'timer', text: String(left) });
        const body2 = N.el('div', {}, N.el('p', { class: 'small', text: what + ' ' + t('loosen.wait.d') }), cd);
        let iv = null;
        const stop = () => { if (iv) clearInterval(iv); iv = null; };
        const m = App.modal(t('loosen.wait.t'), body2, [
          { label: t('loosen.wait.keep'), cls: 'btn-primary', fn: () => { stop(); App.closeModal(); App.render(); } },
          { label: t('loosen.wait.go'), cls: 'btn-danger', fn: () => { stop(); App.closeModal(); go(g && g.token); } }
        ]);
        const goBtn = m.querySelector('.modal-actions .btn:last-child');
        goBtn.disabled = true;
        iv = setInterval(() => {
          if (!document.body.contains(cd)) { stop(); App.render(); return; }   // closed with Escape or a click outside
          left = Math.max(0, left - 1);
          cd.textContent = String(left);
          if (left <= 0) { stop(); goBtn.disabled = false; goBtn.focus(); }
        }, 1000);
      });
    }
  };

  /* ---------------- welcome tour ---------------- */
  /* Four phases, ten steps. A step names the page to show and the element to ring; if that element is
     not on screen (for example Start while a session runs) the next selector is tried, then the card is
     centred with no ring. Only the accent token colours the ring, so it fits every theme. */
  const TOUR_PHASES = ['tour.ph1', 'tour.ph2', 'tour.ph3', 'tour.ph4'];
  const TOUR = [
    { ph: 0, key: 'tour.1', appIcon: true, view: 'home', target: null },
    { ph: 0, key: 'tour.2', icon: 'timer', view: 'home', target: ['#home-start', '#ring-time'] },
    { ph: 1, key: 'tour.3', icon: 'app-window', view: 'apps', target: ['.navbtn[data-view="apps"]'] },
    { ph: 1, key: 'tour.4', icon: 'globe', view: 'sites', target: ['.pair-code', '.navbtn[data-view="sites"]'] },
    { ph: 2, key: 'tour.5', icon: 'cat', view: 'home', target: ['.mochi-box'] },
    { ph: 2, key: 'tour.6', icon: 'flame', streak: true, view: 'home', target: ['#chip-streak'] },
    { ph: 2, key: 'tour.7', icon: 'chart-column', view: 'garden', target: ['.navbtn[data-view="garden"]'] },
    { ph: 3, key: 'tour.8', icon: 'list-checks', view: 'tasks', target: ['.navbtn[data-view="tasks"]'] },
    { ph: 3, key: 'tour.9', icon: 'settings', view: 'settings', target: ['.navbtn[data-view="settings"]'] },
    { ph: 3, key: 'tour.10', icon: 'circle-question-mark', view: 'home', target: null }
  ];
  App.startTour = function () {
    const root = document.getElementById('tour-root');
    if (root.classList.contains('open')) return;
    if (document.getElementById('modal-root').classList.contains('open')) App.closeModal();
    backgroundInert(true);
    let i = 0, ring = null, card = null, timer = null;
    root.classList.add('open');
    const find = (s) => {
      for (const sel of s.target || []) {
        const e = document.querySelector(sel);
        if (e && e.getClientRects().length) return e;
      }
      return null;
    };
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    // Put the ring on the target and the card beside it. Called after every draw and twice a second,
    // because a snapshot rebuilds the page under the ring.
    const place = () => {
      if (!ring || !card) return;
      const target = find(TOUR[i]);
      root.classList.toggle('spot', !!target);
      card.classList.toggle('at', !!target);
      if (!target) { ring.style.display = 'none'; card.style.left = card.style.top = ''; return; }
      const r = target.getBoundingClientRect(), pad = 6, gap = 14, m = 12;
      ring.style.display = 'block';
      ring.style.left = (r.left - pad) + 'px'; ring.style.top = (r.top - pad) + 'px';
      ring.style.width = (r.width + pad * 2) + 'px'; ring.style.height = (r.height + pad * 2) + 'px';
      const cw = card.offsetWidth, ch = card.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
      let left = clamp(r.left + r.width / 2 - cw / 2, m, vw - cw - m);
      let top = r.bottom + pad + gap;
      if (top + ch > vh - m) top = r.top - pad - gap - ch;
      if (top < m) {   // no room above or below: put it beside the target
        top = clamp(r.top + r.height / 2 - ch / 2, m, vh - ch - m);
        left = r.right + pad + gap + cw <= vw - m ? r.right + pad + gap : Math.max(m, r.left - pad - gap - cw);
      }
      card.style.left = Math.round(left) + 'px'; card.style.top = Math.round(top) + 'px';
    };
    const end = () => {
      clearInterval(timer);
      window.removeEventListener('resize', place);
      document.removeEventListener('keydown', onKey, true);
      root.classList.remove('open', 'spot'); root.innerHTML = '';
      backgroundInert(false); App.endTour = null;
      nook.invoke('onboarding:done');
    };
    App.endTour = end;
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); end(); } };
    const draw = () => {
      const s = TOUR[i], last = i === TOUR.length - 1;
      if (App.view !== s.view) App.go(s.view);
      const inPhase = TOUR.filter((x) => x.ph === s.ph);
      const next = N.btn(last ? t('tour.finish') : t('common.next'), { cls: 'btn-primary', onclick: () => { if (last) end(); else { i++; draw(); } } });
      root.innerHTML = '';
      ring = N.el('div', { class: 'tour-ring', 'aria-hidden': 'true' });
      card = N.el('div', { class: 'tour' },
        N.el('div', { class: 'overline', text: t('tour.phase', { n: NookI18n.num(s.ph + 1), total: NookI18n.num(TOUR_PHASES.length), name: t(TOUR_PHASES[s.ph]) }) }),
        s.appIcon ? N.el('img', { class: 'tour-app-icon', src: 'img/app-icon.png', alt: '', width: 48, height: 48 })
          : N.el('div', { class: 'item-icon' + (s.streak ? ' streak-icon' : '') }, N.icon(s.icon, 24)),
        N.el('h3', { text: t(s.key + '.t') }),
        N.el('p', { text: t(s.key + '.d') }),
        N.el('div', { class: 'tour-dots' }, ...inPhase.map((x) => N.el('i', { class: x === s ? 'on' : '' }))),
        N.el('div', { class: 'row', style: 'justify-content:center' },
          last ? null : N.btn(t('tour.skip'), { cls: 'btn-ghost', onclick: end }),
          i > 0 ? N.btn(t('common.back'), { onclick: () => { i--; draw(); } }) : null,
          next));
      root.append(ring, card);
      const target = find(s);
      if (target) target.scrollIntoView({ block: 'nearest' });
      place();
      requestAnimationFrame(place);
      next.focus();
    };
    window.addEventListener('resize', place);
    document.addEventListener('keydown', onKey, true);
    timer = setInterval(place, 500);
    draw();
  };

  return App;
})();

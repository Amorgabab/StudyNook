/* ============================================================
   StudyNook · views-misc.js — Settings & Help
   ============================================================ */
'use strict';
window.Views = window.Views || {};

/* ============================= SETTINGS ============================= */
const SETTINGS_SECTIONS = [
  ['general', 'sliders-horizontal'], ['appearance', 'palette'], ['timer', 'timer'], ['blocking', 'shield'],
  ['notifications', 'bell'], ['sound', 'volume-2'], ['data', 'database'], ['about', 'info']
];

Views.settings = function (c) {
  const S = App.state, d = S.data, s = d.settings;
  if (App.viewOpts && App.viewOpts.section) { App.settingsSection = App.viewOpts.section; App.viewOpts = {}; }
  const cur = App.settingsSection || 'general';
  c.appendChild(N.pageHead(t('set.title'), t('set.sub')));

  const nav = N.el('nav', { class: 'subnav', 'aria-label': t('set.title') });
  for (const [id, ico] of SETTINGS_SECTIONS) {
    nav.appendChild(N.el('button', { type: 'button', 'aria-current': cur === id ? 'true' : 'false', onclick: () => { App.settingsSection = id; App.render(); } }, N.icon(ico, 16), N.el('span', { text: t('set.sec.' + id) })));
  }
  const panel = N.el('div', { class: 'stack gap-6' });
  const ico = (SETTINGS_SECTIONS.find((x) => x[0] === cur) || [])[1];
  const card = N.card(t('set.sec.' + cur), ico);
  panel.appendChild(card);
  c.appendChild(N.el('div', { class: 'with-subnav' }, nav, panel));

  const set = (section, values) => nook.invoke('settings:set', { section, values });
  const setT = (v) => set('timer', v), setG = (v) => set('guardian', v);
  const row = (label, desc, control) => N.el('div', { class: 'set-row' },
    N.el('div', { class: 'grow' }, N.el('div', { class: 'set-label', text: label }), desc ? N.el('div', { class: 'set-desc', text: desc }) : null),
    N.el('div', { class: 'set-control' }, control));
  const num = (val, min, max, onSet, unit, step, label) => N.el('span', { class: 'row' }, N.stepper(val, min, max, onSet, step, label), unit ? N.el('span', { class: 'stepper-unit', text: unit }) : unit === false ? N.el('span', { class: 'stepper-unit', 'aria-hidden': 'true', style: 'visibility:hidden', text: t('unit.min') }) : null);   // false: keep the unit column so the stepper lines up with its neighbours
  const text = (val, max, onSet, label) => { const i = N.el('input', { class: 'input', value: val || '', maxlength: String(max), style: 'width:220px', 'aria-label': label, 'data-draft': 'set:text:' + label }); i.addEventListener('change', () => onSet(i.value.trim())); return i; };

  if (cur === 'general') {
    const lang = N.select([['en', 'English'], ['ar', 'العربية'], ['fr', 'Français'], ['es', 'Español']], NookPrefs.normLang(s.language), (v) => set('language', v), { label: t('set.lang') });
    card.appendChild(row(t('set.lang'), t('set.lang.desc'), lang));
    card.appendChild(row(t('set.startup'), S.packaged ? t('set.startup.desc') : t('set.startup.dev'),
      N.toggle(!!s.startWithWindows, (v) => set('startWithWindows', v), { label: t('set.startup'), disabled: !S.packaged })));
    card.appendChild(row(t('set.tray'), t('set.tray.desc'), N.toggle(!!s.closeToTray, (v) => set('closeToTray', v), { label: t('set.tray') })));
    card.appendChild(row(t('set.confirmTask'), t('set.confirmTask.desc'), N.toggle(s.confirmTaskDone !== false, (v) => nook.invoke('settings:set', { section: 'confirmTaskDone', values: v }), { label: t('set.confirmTask') })));
    card.appendChild(row(t('set.name'), t('set.name.desc'), text(d.profile.name, 40, (v) => nook.invoke('profile:set', { name: v }), t('set.name'))));
    card.appendChild(row(t('set.pet'), t('set.pet.desc'), text(d.pet.name, 20, (v) => nook.invoke('pet:rename', { name: v }), t('set.pet'))));
    card.appendChild(row(t('set.goal'), t('set.goal.desc'), num(s.dailyGoalMin || 0, 0, 720, (v) => set('dailyGoalMin', v), t('unit.min'), 15, t('set.goal'))));
    // subjects
    const block = N.el('div', { class: 'set-block' }, N.el('div', { class: 'set-label', text: t('set.subjects') }), N.el('div', { class: 'set-desc', style: 'margin-bottom:var(--s-3)', text: t('set.subjects.desc') }));
    const chips = N.el('div', { class: 'chips' });
    function colorPicker(name, value, choose) {
      const group = N.el('span',{ class:'subject-color-picker' });
      const pop = N.el('div',{ popover:'auto', class:'subject-palette', role:'group', 'aria-label':t('set.subjectColor') });
      const button = N.el('button',{ type:'button', class:'subject-swatch', style:'--swatch:'+value,
        'aria-label':t('set.subjectColor') + (name ? ' · '+name : ''), 'aria-expanded':'false' });
      for (const [i,color] of NookPrefs.SUBJECT_COLORS.entries()) {
        pop.append(N.el('button',{ type:'button', class:'subject-swatch', style:'--swatch:'+color,
          'aria-label':t('set.subjectPalette').split('|')[i], 'aria-pressed':String(color === value), onclick:() => {
            value=color; button.style.setProperty('--swatch',color);
            [...pop.children].forEach((swatch,j)=>swatch.setAttribute('aria-pressed',String(i===j)));
            pop.hidePopover(); button.focus(); choose(color);
          } }));
      }
      button.onclick=()=>{
        if(pop.matches(':popover-open')) { pop.hidePopover(); return; }
        pop.showPopover();
        const rect=button.getBoundingClientRect();
        pop.style.left=Math.max(6,Math.min(rect.left,innerWidth-pop.offsetWidth-6))+'px';
        pop.style.top=(rect.bottom+pop.offsetHeight+6<innerHeight ? rect.bottom+4 : Math.max(6,rect.top-pop.offsetHeight-4))+'px';
        (pop.querySelector('[aria-pressed="true"]') || pop.firstElementChild).focus();
      };
      pop.addEventListener('toggle',()=>button.setAttribute('aria-expanded',String(pop.matches(':popover-open'))));
      group.append(button,pop);return group;
    }
    for (const name of d.subjects || []) {
      const color = NookPrefs.subjectColor(name,d.subjectColors);
      chips.append(N.el('span',{ class:'chip subject-chip', style:'--subject-color:'+color },N.el('span',{text:name}),
        colorPicker(name,color,color=>nook.invoke('subjects:set',{action:'color',name,color})),
        N.iconBtn('x',t('set.subjects.remove',{s:name}),()=>nook.invoke('subjects:set',{action:'remove',name}),'btn-ghost')));
    }
    block.appendChild(chips);
    const sinp=N.el('input',{class:'input',placeholder:t('set.subjects.add'),maxlength:'40','aria-label':t('set.subjects.add'),'data-draft':'set:subject'});
    const chosen=colorPicker('',App.subjectDraftColor || NookPrefs.subjectColor('',null),color=>{App.subjectDraftColor=color;});
    function syncColor() {
      if (App.subjectDraftColor) return;
      const value=NookPrefs.subjectColor(sinp.value,null);
      chosen.firstElementChild.style.setProperty('--swatch',value);
      [...chosen.lastElementChild.children].forEach((swatch,i)=>swatch.setAttribute('aria-pressed',String(NookPrefs.SUBJECT_COLORS[i]===value)));
    }
    sinp.addEventListener('input',syncColor);queueMicrotask(syncColor);
    const addS=()=>{const name=sinp.value.trim();if(!name||d.subjects.includes(name)||d.subjects.length>=40)return;
      const color=App.subjectDraftColor || NookPrefs.subjectColor(name,null);App.subjectDraftColor=null;sinp.value='';
      nook.invoke('subjects:set',{action:'add',name,color});};
    sinp.addEventListener('keydown',e=>{if(e.key==='Enter')addS();});
    block.append(N.el('div',{class:'row subject-form'},N.el('div',{class:'subject-name-input'},sinp,chosen),N.btn(t('common.add'),{icon:'plus',onclick:addS})));
    card.appendChild(block);
  }

  if (cur === 'appearance') {
    const STYLE_ICONS = { default: 'palette', glass: 'sparkles', wood: 'leaf', metal: 'wrench', clay: 'hand' };
    card.appendChild(row(t('set.style'), t('set.style.desc'),
      N.seg(Fx.STYLES.map((k) => [k, t('set.style.' + k), STYLE_ICONS[k]]), Fx.getStyle(), (v) => { Fx.setStyle(v); App.render(); }, { label: t('set.style') })));
    const theme = NookPrefs.THEMES.includes(s.theme) ? s.theme : 'system';
    card.appendChild(row(t('set.theme'), t('set.theme.desc.' + theme),
      N.seg([['system', t('set.theme.system'), 'monitor'], ['light', t('set.theme.light'), 'sun'], ['dark', t('set.theme.dark'), 'moon'], ['auto', t('set.theme.auto'), 'sun-moon']], theme, (v) => set('theme', v), { label: t('set.theme') })));
    card.appendChild(row(t('set.mini'), t('set.mini.desc'), N.toggle(!!s.miniWindow, (v) => set('miniWindow', v), { label: t('set.mini') })));
  }

  if (cur === 'timer') {
    const tm = s.timer;
    card.appendChild(row(t('set.t.work'), t('set.t.work.desc'), num(tm.workMin, 1, window.NookTaskProgress.MAX_MIN, (v) => setT({ workMin: v }), t('unit.min'), 5, t('set.t.work'))));
    card.appendChild(row(t('set.t.short'), null, num(tm.shortMin, 1, 60, (v) => setT({ shortMin: v }), t('unit.min'), 1, t('set.t.short'))));
    card.appendChild(row(t('set.t.long'), null, num(tm.longMin, 5, 90, (v) => setT({ longMin: v }), t('unit.min'), 5, t('set.t.long'))));
    card.appendChild(row(t('set.t.rounds'), t('set.t.rounds.desc'), num(tm.rounds, 2, 12, (v) => setT({ rounds: v }), false, 1, t('set.t.rounds'))));
    card.appendChild(row(t('set.t.autoBreak'), null, N.toggle(!!tm.autoStartBreaks, (v) => setT({ autoStartBreaks: v }), { label: t('set.t.autoBreak') })));
    card.appendChild(row(t('set.t.autoFocus'), null, N.toggle(!!tm.autoStartFocus, (v) => setT({ autoStartFocus: v }), { label: t('set.t.autoFocus') })));
    card.appendChild(row(t('set.t.strict'), t('set.t.strict.desc'), N.toggle(!!tm.strict, (v) => setT({ strict: v }), { label: t('set.t.strict') })));
    const locked = NookIron.isLocked(tm.ironLockedUntil, Date.now());
    card.appendChild(row(t('set.t.iron'), locked ? t('set.t.iron.locked', { time: NookIron.remainingHms(tm.ironLockedUntil, Date.now()) }) : t('set.t.iron.desc'),
      locked ? N.el('span', { class: 'badge warning' }, N.icon('lock', 12), N.el('span', { text: t('set.t.iron.lockedBadge') }))
        : N.toggle(!!tm.iron, (v) => {
          if (!v) return setT({ iron: false });
          App.confirm(t('set.t.iron.confirm.t'), t('set.t.iron.confirm.d', { n: tm.ironLockDays || 4 }), () => setT({ iron: true }), t('set.t.iron.confirm.yes'));
        }, { label: t('set.t.iron') })));
    card.appendChild(row(t('set.t.ironDays'), t('set.t.ironDays.desc'), num(tm.ironLockDays || 4, 1, 30, (v) => setT({ ironLockDays: v }), t('unit.days'), 1, t('set.t.ironDays'))));
    card.appendChild(row(t('set.t.ironAsk'), t('set.t.ironAsk.desc'), N.toggle(s.confirmIronLoosen !== false, (v) => nook.invoke('settings:set', { section: 'confirmIronLoosen', values: v }), { label: t('set.t.ironAsk') })));
    /* Pause while away (idle.js) */
    const idle = d.settings.idle || { enabled: true, afterMin: 15 };
    const setIdle = (values) => nook.invoke('settings:set', { section: 'idle', values });
    card.appendChild(row(t('set.idle'), t('set.idle.desc'), N.toggle(idle.enabled !== false, (v) => setIdle({ enabled: v }), { label: t('set.idle') })));
    if (idle.enabled !== false) card.appendChild(row(t('set.idle.after'), t('set.idle.after.desc'), num(idle.afterMin || 15, 2, 60, (v) => setIdle({ afterMin: v }), t('unit.min'), 1, t('set.idle.after'))));
  }

  if (cur === 'blocking') {
    const g = s.guardian;
    const ironOn = App.ironOn();
    if (ironOn) card.appendChild(N.callout('warning', 'lock', t(App.ironFocusOn() ? 'set.b.ironNote' : 'set.b.ironNote.lock')));
    card.appendChild(row(t('set.b.when'), t('set.b.when.desc'), N.seg([['session', t('set.b.during'), 'timer'], ['always', t('set.b.always'), 'infinity']], g.onlyDuringSessions ? 'session' : 'always', (v) => setG({ onlyDuringSessions: v === 'session' }), { label: t('set.b.when') })));
    card.appendChild(row(t('set.b.mode'), t('set.b.mode.desc'), N.seg([['block', t('set.b.blocklist'), 'ban'], ['allow', t('set.b.allowlist'), 'circle-check']], g.mode, (v) => {
      /* Free in every mode, Iron too. The preview only opens once allowlist mode is really saved, and
         switching back to blocklist closes it. */
      App.guardModeWanted = v;
      if (v !== 'allow') Views.closeAllowPreview();
      setG({ mode: v }).then(() => { if (v === 'allow') setTimeout(() => { if (App.guardModeWanted === 'allow') Views.showAllowPreview(); }, 150); });
    }, { label: t('set.b.mode') })));
    // Iron always closes blocked apps at once: show that choice locked instead of a switch that springs back.
    card.appendChild(row(t('set.b.action'), ironOn ? t('set.b.action.iron') : t('set.b.action.desc'), N.seg([['gentle', t('set.b.gentle'), 'bell-ring'], ['instant', t('set.b.instant'), 'zap'], ['remind', t('set.b.remind'), 'bell']], ironOn ? 'instant' : g.action, (v) => setG({ action: v }), { label: t('set.b.action'), disabled: ironOn, title: t('set.b.ironLocked') })));
    card.appendChild(row(t('set.b.grace'), t('set.b.grace.desc'), num(g.graceSec, 5, 300, (v) => setG({ graceSec: v }), t('unit.sec'), 5, t('set.b.grace'))));
    card.appendChild(row(t('set.b.scan'), t('set.b.scan.desc'), num(g.scanSec, 1, 30, (v) => setG({ scanSec: v }), t('unit.sec'), 1, t('set.b.scan'))));
    card.appendChild(row(t('set.b.sites'), t('set.b.sites.desc'), N.seg([['session', t('set.b.during'), 'timer'], ['always', t('set.b.always'), 'infinity']], d.sites.when, (v) => nook.invoke('sites:set', { patch: { when: v } }), { label: t('set.b.sites') })));
    if (!App.pauseHidden()) card.appendChild(row(t('set.b.pause'), S.guardian.pausedMinLeft > 0 ? t('set.b.pause.active', { n: S.guardian.pausedMinLeft }) : t('set.b.pause.desc'),
      N.el('span', { class: 'row' }, ...[5, 15, 60].map((m) => N.btn(t('set.b.pause.min', { n: m }), { cls: 'btn-sm', onclick: () => nook.invoke('guardian:pause', { min: m }) })))));
  }

  if (cur === 'notifications') {
    const nt = s.notify || {};
    for (const k of ['focusEnd', 'breakEnd', 'blocker']) {
      card.appendChild(row(t('set.n.' + k), t('set.n.' + k + '.desc'), N.toggle(nt[k] !== false, (v) => set('notify', { [k]: v }), { label: t('set.n.' + k) })));
    }
  }

  if (cur === 'sound') {
    const snd = s.sound;
    card.appendChild(row(t('set.s.chimes'), t('set.s.chimes.desc'), N.toggle(!!snd.chimes, (v) => { set('sound', { chimes: v }); Audio2.setEnabled({ chimes: v }); }, { label: t('set.s.chimes') })));
    card.appendChild(row(t('set.s.files'), t('set.s.files.desc'), N.btn(t('set.s.files.open'), { icon: 'folder-open', title: S.soundsPath, onclick: () => nook.invoke('data:openSounds') })));
  }

  if (cur === 'data') {
    card.appendChild(row(t('set.d.backup'), t('set.d.backup.desc'), N.el('span', { class: 'row' },
      N.btn(t('set.d.backup.now'), { icon: 'download', onclick: () => nook.invoke('data:backupNow').then((r) => App.toast(t('set.d.backup.done'), r.name, { kind: 'success' })) }),
      N.btn(t('set.d.backup.folder'), { cls: 'btn-ghost', icon: 'folder-open', onclick: () => nook.invoke('data:openBackups') }))));
    const ironData = NookIron.isLocked(d.settings.timer.ironLockedUntil, Date.now()) || App.listsFrozen();   // same rule as ipc.js ironHoldsData
    card.appendChild(row(t('set.d.export'), t('set.d.export.desc'), N.btn(t('set.d.export.btn'), { icon: 'download', onclick: exportData })));
    card.appendChild(row(t('set.d.import'), t('set.d.import.desc'), N.btn(t('set.d.import.btn'), { icon: 'upload', onclick: importData, disabled: ironData, title: ironData ? t('toast.dataIron.d') : null })));
    card.appendChild(row(t('set.d.folder'), t('set.d.folder.desc'), N.btn(t('set.d.folder.btn'), { cls: 'btn-ghost', icon: 'folder-open', onclick: () => nook.invoke('data:openFolder') })));
    card.appendChild(row(t('set.d.reset'), t('set.d.reset.desc'), N.btn(t('set.d.reset.btn'), { cls: 'btn-danger', icon: 'rotate-ccw', disabled: ironData, title: ironData ? t('toast.dataIron.d') : null, onclick: () => App.confirm(t('set.d.reset.confirm.t'), t('set.d.reset.confirm.d'), () => nook.invoke('data:reset'), t('set.d.reset.btn')) })));
  }

  if (cur === 'about') {
    card.appendChild(row(t('set.a.version'), t('set.a.local'), N.el('span', { class: 'badge', text: 'v' + (S.appVersion || '') })));
    card.appendChild(row(t('set.a.license'), t('set.a.license.desc'), N.el('span', { class: 'badge', text: 'MIT' })));
    card.appendChild(row(t('set.a.release'), t('set.a.release.desc'),
      N.el('button', { class: 'link-quiet', type: 'button', onclick: () => nook.invoke('app:openReleases') },
        N.el('span', { text: t('set.a.release.link') }), N.icon('external-link', 14, 'icon-flip'))));
    card.appendChild(row(t('set.a.tour'), t('set.a.tour.desc'), N.btn(t('set.a.tour.btn'), { icon: 'play', onclick: () => App.startTour() })));
    card.appendChild(row(t('set.a.help'), t('set.a.help.desc'), N.btn(t('set.a.help.btn'), { icon: 'circle-question-mark', onclick: () => App.go('help') })));
  }

  function exportData() {
    // One .zip with the data and the notes' PDFs; main shows the Save dialog and writes it.
    nook.invoke('data:exportFile').then((r) => {
      if (r && r.ok) App.toast(t('set.d.export.done'), r.name, { kind: 'success' });
      else if (r && !r.canceled) App.toast(t('set.d.export.fail'), r.error || '', { kind: 'warning' });
    });
  }
  function importData() {
    // A .zip backup (PDFs come back with their notes) or a .json file from an older version.
    App.confirm(t('set.d.import'), t('set.d.import.confirm.d'), () => nook.invoke('data:importFile').then((r) => {
      if (!r || r.canceled || r.blocked) return;   // a refusal already showed its own toast
      App.toast(r.ok ? t('set.d.import.ok') : t('set.d.import.fail'), r.ok ? '' : t('set.d.import.fail.d'), { kind: r.ok ? 'success' : 'warning' });
    }), t('set.d.import.btn'));
  }
};

/* ============================= HELP ============================= */
Views.help = function (c) {
  const lang = NookI18n.getLang();
  const all = (window.NookHelp && (NookHelp[lang] || NookHelp.en)) || [];
  c.appendChild(N.pageHead(t('help.title'), t('help.sub')));
  const q = (App.helpQuery || '').trim().toLowerCase();
  const textOf = (a) => [a.title, a.lead].concat(a.blocks.map((b) => [b.h, b.p, b.note].concat(b.ol || [], b.ul || [], b.table ? [].concat(...b.table.rows) : []).filter(Boolean).join(' '))).join(' ').toLowerCase();
  const shown = q ? all.filter((a) => textOf(a).includes(q)) : all;
  if (!App.helpTopic || !all.some((a) => a.id === App.helpTopic)) App.helpTopic = all.length ? all[0].id : null;
  if (q && shown.length && !shown.some((a) => a.id === App.helpTopic)) App.helpTopic = shown[0].id;

  const side = N.el('div');
  const search = N.el('input', { class: 'input', id: 'help-search', type: 'search', placeholder: t('help.search'), value: App.helpQuery || '', 'aria-label': t('help.search') });
  search.addEventListener('input', () => { App.helpQuery = search.value; App.render(); });
  side.appendChild(N.el('div', { class: 'help-search' }, N.icon('search', 16), search));
  const nav = N.el('nav', { class: 'subnav', 'aria-label': t('help.title') });
  for (const a of shown) nav.appendChild(N.el('button', { type: 'button', 'aria-current': a.id === App.helpTopic ? 'true' : 'false', onclick: () => { App.helpTopic = a.id; App.render(); } }, N.icon(a.icon, 16), N.el('span', { text: a.title })));
  if (!shown.length) nav.appendChild(N.el('p', { class: 'small', style: 'padding:var(--s-2) var(--s-3)', text: t('help.noResults') }));
  side.appendChild(nav);

  const art = all.find((a) => a.id === App.helpTopic);
  const panel = N.card();
  if (art) panel.appendChild(renderArticle(art));
  c.appendChild(N.el('div', { class: 'with-subnav' }, side, panel));
};

/** Inline markup for help text: **bold**, `code`, [[kbd]]. Input is escaped first. */
function helpInline(s) {
  return N.esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>').replace(/\[\[(.+?)\]\]/g, '<kbd>$1</kbd>');
}
function renderArticle(a) {
  const el = N.el('article', { class: 'article' }, N.el('h2', { text: a.title }), N.el('p', { class: 'lead', html: helpInline(a.lead) }));
  for (const b of a.blocks) {
    if (b.h) el.appendChild(N.el('h3', { text: b.h }));
    if (b.p) el.appendChild(N.el('p', { html: helpInline(b.p) }));
    if (b.ol) el.appendChild(N.el('ol', {}, ...b.ol.map((x) => N.el('li', { html: helpInline(x) }))));
    if (b.ul) el.appendChild(N.el('ul', {}, ...b.ul.map((x) => N.el('li', { html: helpInline(x) }))));
    if (b.note) {
      const k = b.kind === 'warning' ? 'warning' : 'info';
      el.appendChild(N.el('div', { class: 'callout ' + k }, N.icon(k === 'warning' ? 'triangle-alert' : 'info', 18), N.el('div', { class: 'grow', html: helpInline(b.note) })));
    }
    if (b.table) {
      el.appendChild(N.el('table', {},
        N.el('thead', {}, N.el('tr', {}, ...b.table.head.map((x) => N.el('th', { text: x })))),
        N.el('tbody', {}, ...b.table.rows.map((r) => N.el('tr', {}, ...r.map((x) => N.el('td', { html: helpInline(x) })))))));
    }
  }
  return el;
}

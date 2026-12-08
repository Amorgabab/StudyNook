/* ============================================================
   StudyNook · views-manage.js — Tasks, Notes, Apps, Websites
   ============================================================ */
'use strict';
window.Views = window.Views || {};

/* ============================= NOTES ============================= */
/* Two panes, like a notes app: the list on the start side (search, newest first) and the open note on
   the other. Each note has its own text direction (auto / LTR / RTL) and can carry PDF attachments. */
Views.notes = function (c) {
  c.classList.add('page-flush');
  const d = App.state.data;
  const notes = (d.notes || []).slice().sort((a, b) => b.updatedAt - a.updatedAt);
  const REASONS = ['not-pdf', 'too-big', 'limit', 'unreadable'];
  const fmtSize = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
  const words = (s) => (String(s).trim() ? String(s).trim().split(/\s+/).length : 0);
  const snippet = (n) => (String(n.body || '').split('\n').map((l) => l.trim()).find(Boolean) || '').slice(0, 90);
  const sel = notes.find((n) => n.id === App.noteId) || notes[0] || null;
  if (sel) App.noteId = sel.id;

  if (App.notesSideHidden === undefined) { try { App.notesSideHidden = localStorage.getItem('nook.notesSide') === 'hidden'; } catch (e) { App.notesSideHidden = false; } }
  const hidden = !!App.notesSideHidden;
  const app = N.el('div', { class: 'notes-app' + (hidden ? ' side-hidden' : '') });
  const side = N.el('aside', { class: 'notes-side', 'aria-label': t('notes.title') });
  const main = N.el('section', { class: 'notes-main' });
  app.append(side, main);
  c.appendChild(app);

  const select = (id, focusTitle) => { App.noteId = id; App.noteFocusTitle = !!focusTitle; App.render(); };
  const create = () => nook.invoke('notes:add').then((n) => { if (n) select(n.id, true); });
  /* the panel icon at the top start hides the list; while hidden, a slim rail keeps the same icon in the same spot */
  const toggle = N.iconBtn('panel-left', t('notes.side.hide'), () => {
    App.notesSideHidden = !App.notesSideHidden;
    try { localStorage.setItem('nook.notesSide', App.notesSideHidden ? 'hidden' : 'shown'); } catch (e) { /* per-window convenience */ }
    syncSidebar();
  }, 'notes-toggle');
  toggle.querySelector('svg').classList.add('icon-flip');
  toggle.setAttribute('aria-controls','note-browser');
  function syncSidebar() {
    const collapsed = App.notesSideHidden;
    app.classList.toggle('side-hidden', collapsed);
    side.classList.toggle('notes-rail', collapsed);
    toggle.setAttribute('aria-expanded', String(!collapsed));
    const label = t(collapsed ? 'notes.side.show' : 'notes.side.hide');
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    browser.inert = collapsed;
    browser.setAttribute('aria-hidden', String(collapsed));
  }

  /* ---------- list pane ---------- */
  const search = N.el('input', { class: 'input notes-search', type: 'search', placeholder: t('notes.search'), 'aria-label': t('notes.search'), 'data-draft': 'notes:search', value: App.noteQuery || '' });
  const list = N.el('div', { class: 'notes-list', role: 'list' });
  function paintList() {
    list.innerHTML = '';
    const q = (App.noteQuery || '').trim().toLowerCase();
    const shown = q ? notes.filter((n) => (n.title + '\n' + n.body).toLowerCase().includes(q)) : notes;
    if (!shown.length) list.appendChild(N.el('p', { class: 'notes-none small', text: notes.length ? t('notes.none') : t('notes.empty.d') }));
    for (const n of shown) {
      const att = (n.attachments || []).length;
      list.appendChild(N.el('button', { type: 'button', class: 'note-item', role: 'listitem', 'data-id': n.id, 'aria-current': sel && n.id === sel.id ? 'true' : null, onclick: () => select(n.id) },
        N.el('span', { class: 'nt-title ellipsis', dir: 'auto', text: n.title || t('notes.untitled') }),
        N.el('span', { class: 'nt-snip ellipsis', dir: 'auto', text: snippet(n) || t('notes.noText') }),
        N.el('span', { class: 'nt-meta' }, N.el('span', { text: N.timeAgo(n.updatedAt) }), att ? N.el('span', { class: 'nt-att' }, N.icon('paperclip', 12), String(att)) : null)));
    }
  }
  search.addEventListener('input', () => { App.noteQuery = search.value; paintList(); });
  search.addEventListener('keydown', (e) => { if (e.key === 'Escape' && search.value) { search.value = ''; App.noteQuery = ''; paintList(); } });
  const add = N.btn(t('notes.new'), { cls: 'btn-primary btn-sm notes-new', icon: 'file-plus', label: t('notes.new'), title: t('notes.new'), onclick: create });
  const browser = N.el('div', { class: 'note-browser', id: 'note-browser' },
    N.el('div', { class: 'notes-search-wrap' }, N.icon('search', 16), search), list);
  side.append(N.el('div', { class: 'notes-side-head' }, toggle, N.el('h1', { class: 'notes-h grow', text: t('notes.title') }), add), browser);
  paintList();
  syncSidebar();

  /* ---------- editor pane ---------- */
  if (!sel) {
    main.appendChild(N.el('div', { class: 'notes-blank' }, N.empty('notebook-pen', t('notes.empty.t'), t('notes.empty.d')),
      N.btn(t('notes.new'), { cls: 'btn-primary', icon: 'file-plus', onclick: create })));
    return;
  }
  const n = sel;
  const MAX_BODY = 50000;   // must match notes:save in ipc.js and sanitizeData in store.js
  const title = N.el('input', { class: 'note-title', maxlength: '120', placeholder: t('notes.untitled'), value: n.title || '', dir: n.dir || 'auto', 'aria-label': t('notes.field.title'), 'data-draft': 'notes:title:' + n.id });
  const body = N.el('textarea', { class: 'note-body', maxlength: String(MAX_BODY), placeholder: t('notes.placeholder'), dir: n.dir || 'auto', 'aria-label': t('notes.field.body'), 'data-draft': 'notes:body:' + n.id });
  body.value = n.body || '';
  const count = N.el('span', { class: 'caption' });
  // Word count; near the limit it turns into a character count so a long paste never gets cut silently.
  const paintCount = () => {
    const len = body.value.length;
    count.textContent = len >= MAX_BODY * 0.9 ? t('notes.chars', { n: len.toLocaleString(), max: MAX_BODY.toLocaleString() }) : t('notes.words', { n: words(body.value) });
    count.classList.toggle('note-full', len >= MAX_BODY);
    if (len >= MAX_BODY) count.title = t('notes.full');
    else count.removeAttribute('title');
  };
  const saved = N.el('span', { class: 'caption', text: t('notes.saved', { when: N.timeAgo(n.updatedAt) }) });
  const activeItem = () => list.querySelector('.note-item[aria-current="true"]');
  let timer = null;
  const save = () => {
    clearTimeout(timer);
    saved.textContent = t('notes.saving');
    n.title = title.value; n.body = body.value; n.updatedAt = Date.now();   // keep the in-memory copy current across redraws
    paintCount();
    const it = activeItem();
    if (it) {
      it.querySelector('.nt-title').textContent = title.value || t('notes.untitled');
      it.querySelector('.nt-snip').textContent = snippet(n) || t('notes.noText');
    }
    App.notePending = { id: n.id, title: n.title, body: n.body, dir: n.dir };   // flushed on window close
    timer = setTimeout(() => {
      nook.invoke('notes:save', App.notePending);
      App.notePending = null;
      saved.textContent = t('notes.saved', { when: t('fmt.justNow') });
    }, 450);
  };
  paintCount();
  // Text pasted past the limit is dropped by the browser: say so instead of losing it quietly.
  body.addEventListener('paste', (e) => {
    const room = MAX_BODY - (body.value.length - (body.selectionEnd - body.selectionStart));
    const text = (e.clipboardData && e.clipboardData.getData('text')) || '';
    if (text.length > room) App.toast(t('notes.full'), t('notes.full.d', { n: (text.length - room).toLocaleString() }), { kind: 'warning' });
  });
  title.addEventListener('input', save);
  body.addEventListener('input', save);
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); body.focus(); } });

  const dirSeg = N.seg([['auto', t('notes.dir.auto'), 'languages'], ['ltr', 'LTR', 'pilcrow-right'], ['rtl', 'RTL', 'pilcrow-left']], n.dir || 'auto', (v) => {
    n.dir = v; title.dir = v; body.dir = v;
    nook.invoke('notes:save', { id: n.id, dir: v });
    for (const b of dirSeg.querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.v === v ? 'true' : 'false');
  }, { label: t('notes.dir'), titles: { auto: t('notes.dir.auto.tip'), ltr: t('notes.dir.ltr.tip'), rtl: t('notes.dir.rtl.tip') } });
  const DIRS = 'auto ltr rtl'.split(' ');
  [...dirSeg.querySelectorAll('button')].forEach((b, i) => { b.dataset.v = DIRS[i]; });

  /* attachments */
  const reportRejected = (r) => {
    if (r && r.rejected && r.rejected.length) {
      const why = REASONS.includes(r.rejected[0].reason) ? r.rejected[0].reason : 'unreadable';
      App.toast(t('notes.att.skipped'), r.rejected.map((x) => x.name).slice(0, 3).join(', ') + ' · ' + t('notes.att.err.' + why), { kind: 'warning' });
    }
  };
  const attach = () => nook.invoke('notes:attach', { id: n.id }).then(reportRejected);
  const chips = N.el('div', { class: 'att-list' });
  for (const a of (n.attachments || [])) {
    chips.appendChild(N.el('span', { class: 'att-chip' },
      N.el('button', { type: 'button', class: 'att-open', title: t('notes.att.open', { name: a.name }), onclick: () => nook.invoke('notes:openAttachment', { id: n.id, att: a.id }).then((r) => { if (r && !r.ok) App.toast(t('notes.att.missing'), a.name, { kind: 'warning' }); }) },
        N.icon('file-text', 16), N.el('span', { class: 'att-name ellipsis', dir: 'auto', text: a.name }), N.el('span', { class: 'caption', dir: 'ltr', text: fmtSize(a.size) })),
      N.iconBtn('x', t('notes.att.remove', { name: a.name }), () => App.confirm(t('notes.att.remove.confirm'), a.name, () => nook.invoke('notes:removeAttachment', { id: n.id, att: a.id }), t('common.delete')), 'danger')));
  }

  const del = N.iconBtn('trash', t('notes.delete'), () => App.confirm(t('notes.delete.confirm'), n.title || t('notes.untitled'), () => {
    const i = notes.findIndex((x) => x.id === n.id), next = notes[i + 1] || notes[i - 1];
    App.noteId = next ? next.id : null;
    nook.invoke('notes:remove', { id: n.id });
  }, t('common.delete')), 'danger');

  main.append(
    N.el('div', { class: 'note-editor' },
      title,
      N.el('div', { class: 'note-bar' }, dirSeg,
        N.btn(t('notes.att.add'), { cls: 'btn-sm btn-ghost', icon: 'paperclip', onclick: attach }),
        N.el('span', { class: 'grow' }), N.el('span', { class: 'note-meta' }, count, N.el('span', { class: 'faint' }, '·'), saved, del)),
      chips,
      body,
      N.el('div', { class: 'note-drop-hint', 'aria-hidden': 'true' }, N.icon('paperclip', 20), t('notes.att.drop'))));

  // drop PDFs anywhere on the note to attach them
  const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  main.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); main.classList.add('dropping'); } });
  main.addEventListener('dragleave', (e) => { if (!main.contains(e.relatedTarget)) main.classList.remove('dropping'); });
  main.addEventListener('drop', (e) => {
    main.classList.remove('dropping');
    if (!hasFiles(e)) return;
    e.preventDefault();
    const paths = Array.from(e.dataTransfer.files).map((f) => nook.pathForFile(f)).filter(Boolean);
    if (paths.length) nook.invoke('notes:attachPaths', { id: n.id, paths }).then(reportRejected);
  });
  if (App.noteFocusTitle) { App.noteFocusTitle = false; setTimeout(() => title.focus(), 0); }
};

/* ============================= APPS ============================= */
const APP_ICON = {
  discord: 'message-circle', whatsapp: 'message-circle', telegram: 'message-circle', skype: 'message-circle',
  spotify: 'music', netflix: 'tv', obsidian_n: 'notebook-pen', wallpaper: 'app-window',
  steam: 'gamepad-2', epic: 'gamepad-2', minecraft: 'gamepad-2', roblox: 'gamepad-2', lol: 'gamepad-2', valorant: 'gamepad-2',
  cs2: 'gamepad-2', battlenet: 'gamepad-2', ea: 'gamepad-2', genshin: 'gamepad-2', amongus: 'gamepad-2', terraria: 'gamepad-2', xbox: 'gamepad-2'
};
Views.apps = function (c) {
  const S = App.state, d = S.data, g = d.settings.guardian;
  c.appendChild(N.pageHead(t('apps.title'), t('apps.sub')));

  /* --- status --- */
  const st = N.card();
  const armed = S.guardian.armed, paused = S.guardian.pausedMinLeft > 0;
  const sub = !g.enabled ? t('apps.state.offSub') : armed ? t('apps.state.armed') : paused ? t('apps.state.paused', { n: S.guardian.pausedMinLeft }) : g.onlyDuringSessions ? t('apps.state.waiting') : t('apps.state.armed');
  st.appendChild(N.el('div', { class: 'status-card' },
    N.el('span', { class: 'item-icon' }, N.icon(g.enabled ? 'shield-check' : 'shield-off', 20)),
    N.el('div', { class: 'grow' }, N.el('b', { text: g.enabled ? t('apps.state.on') : t('apps.state.off') }), N.el('span', { class: 'small', text: sub + ' · ' + t('apps.mode.' + g.mode) + ' · ' + t('apps.action.' + g.action) })),
    paused ? N.btn(t('apps.resume'), { cls: 'btn-sm', icon: 'play', onclick: () => nook.invoke('guardian:pause', { min: 0 }) })
      : g.enabled && !App.pauseHidden() ? N.btn(t('apps.pause5'), { cls: 'btn-sm btn-ghost', icon: 'pause', onclick: () => nook.invoke('guardian:pause', { min: 5 }) }) : null,
    N.btn(t('apps.fineTune'), { cls: 'btn-sm btn-ghost', icon: 'sliders-horizontal', onclick: () => App.go('settings', { section: 'blocking' }) }),
    N.toggle(g.enabled, (v) => nook.invoke('settings:set', { section: 'guardian', values: { enabled: v } }), { label: t('apps.toggle'), disabled: App.ironOn(), title: App.ironOn() ? t('set.b.ironLocked') : null })));
  if (g.mode === 'allow') {
    const cw = N.callout('warning', 'triangle-alert', t('apps.allowWarn'), t('apps.allowWarn.t'));
    cw.appendChild(N.btn(t('apps.preview'), { cls: 'btn-sm', onclick: () => Views.showAllowPreview() }));
    cw.style.marginTop = 'var(--s-5)';
    st.appendChild(cw);
  }
  c.appendChild(st);

  /* --- lists --- */
  const lists = N.card();
  lists.style.marginTop = 'var(--s-6)';
  const tab = App.appsTab || 'block';
  const tabs = N.el('div', { class: 'tabs', role: 'tablist' });
  for (const [id, ico, lbl, count] of [['block', 'ban', t('apps.tab.blocked'), d.apps.block.length], ['allow', 'circle-check', t('apps.tab.allowed'), d.apps.allow.length], ['lib', 'library', t('apps.tab.library')], ['run', 'scan-search', t('apps.tab.running')]]) {
    tabs.appendChild(N.el('button', { class: 'tab', role: 'tab', type: 'button', 'aria-selected': tab === id ? 'true' : 'false', onclick: () => { App.appsTab = id; App.render(); } },
      N.icon(ico, 16), N.el('span', { text: lbl }), count !== undefined ? N.el('span', { class: 'count', text: String(count) }) : null));
  }
  lists.appendChild(tabs);
  const frozen = App.listsFrozen();   // Iron only: loosening a list then asks and waits 60 seconds
  const L = (p, grant) => (grant ? Object.assign({ grant }, p) : p);
  // Removing a blocked app loosens the guard; removing an allowed one only tightens it.
  function trashBtn(e, list) {
    return N.iconBtn('trash', t('apps.entry.remove', { app: e.label }), () => {
      const rm = (grant) => nook.invoke('apps:remove', L({ list, id: e.id }, grant));
      if (list === 'allow') rm(); else App.loosen(t('loosen.app.remove', { name: e.label }), rm);
    }, 'danger');
  }
  /** Turning a blocked app off, or an allowed app on, loosens the guard; the other way round is free. */
  function toggleEntry(e, list) {
    const on = e.enabled !== false;
    const flip = (grant) => nook.invoke('apps:toggle', L({ list, id: e.id }, grant));
    if ((list === 'block') === on) App.loosen(t(list === 'block' ? 'loosen.app.off' : 'loosen.app.on', { name: e.label }), flip); else flip();
  }
  /** Add an app: to the blocked list at once, to the allowed list after the Iron wait. */
  function addApp(list, label, procs, after) {
    const add = async (grant) => { const entry = await nook.invoke('apps:add', L({ list, label, procs }, grant)); if (entry && after) after(); };
    if (list === 'allow') App.loosen(t('loosen.app.allow', { name: label }), add); else add();
  }

  if (tab === 'block' || tab === 'allow') {
    if (frozen) lists.appendChild(N.callout('warning', 'lock', t('apps.frozen')));
    const uc = tab === 'block' ? App.unlockCallout() : null;
    if (uc) { uc.style.marginBottom = 'var(--s-4)'; lists.appendChild(uc); }
    const choose = N.el('details',{ class: 'library-picker', open: !!App['pickerOpen_' + tab] }, N.el('summary',{ text: t('catalog.pick') }));
    const drawPicker = () => {
      if (choose.open && !choose.querySelector('.app-picker')) choose.append(window.AppPicker.picker(App['picker_' + tab] ||= {}, [window.AppPicker.listAction(tab)]));
    };
    choose.addEventListener('toggle', () => { if (choose.isConnected) { App['pickerOpen_' + tab] = choose.open; drawPicker(); } });
    lists.append(choose); drawPicker();
    const entries = d.apps[tab];
    if (!entries.length) lists.appendChild(N.empty(tab === 'block' ? 'ban' : 'circle-check', t('apps.empty.' + tab + '.t'), t('apps.empty.d')));
    const list = N.el('div', { class: 'list' });
    function appIcon(procs, id) {
      const preset = NookCatalog.presetForProcesses(procs);
      const box = N.el('span', { class: 'item-icon' }, N.icon(APP_ICON[id] || APP_ICON[preset?.id] || 'app-window', 18));
      if (id && !APP_ICON[id]) window.AppPicker.paintIcon(box, id);
      else if (procs.length) window.AppPicker.installedMatches(procs[0]).then(matches => {
        if (matches.length === 1) window.AppPicker.paintIcon(box, matches[0].id);
      });
      return box;
    }
    for (const e of entries) {
      list.appendChild(N.el('div', { class: 'item' },
        appIcon(e.procs, e.catalogId),
        N.el('div', { class: 'grow' }, N.el('div', { class: 'item-title', text: e.label }), N.el('div', { class: 'row wrap', style: 'margin-top:4px;gap:4px' }, ...e.procs.map((p) => N.el('span', { class: 'mono', text: p })))),
        N.toggle(e.enabled !== false, () => toggleEntry(e, tab), { label: t('apps.entry.toggle', { app: e.label }) }),
        trashBtn(e, tab)));
    }
    lists.appendChild(list);
    const lbl = N.el('input', { class: 'input', placeholder: t('apps.add.name'), 'aria-label': t('apps.add.name'), 'data-draft': 'apps:name:' + tab });
    const procs = N.el('input', { class: 'input', placeholder: t('apps.add.procs'), title: t('apps.add.procs.tip'), 'aria-label': t('apps.add.procs'), 'data-draft': 'apps:procs:' + tab });
    const icon = N.el('span', { class: 'manual-app-icon', 'aria-hidden': 'true' });
    const installations = N.el('select', { class: 'input', id: 'apps-install-pick', 'aria-label': t('catalog.pickCopy'), hidden: true });
    const pickNote = N.el('label', { class: 'caption', for: 'apps-install-pick', text: t('catalog.pickCopy'), hidden: true });
    function values() {
      const raw = procs.value.trim() || (/\.exe$/i.test(lbl.value.trim()) ? lbl.value.trim() : '');
      return raw.split(',').map(s => s.trim()).filter(Boolean);
    }
    let version = 0;
    async function identify() {
      const rev = ++version, names = values();
      icon.replaceChildren(appIcon(names));
      const matches = names.length === 1 ? await window.AppPicker.installedMatches(names[0]) : [];
      if (rev !== version) return null;
      const previous = installations.value;
      installations.replaceChildren(N.el('option', { value: '', text: t('catalog.pick') }),
        ...matches.map(a => N.el('option', { value: a.id, text: a.exe })));
      installations.hidden = pickNote.hidden = matches.length < 2;
      if (matches.some(a => a.id === previous)) installations.value = previous;
      const selected = matches.length === 1 ? matches[0] : matches.find(a => a.id === installations.value);
      if (selected) window.AppPicker.paintIcon(icon.firstChild, selected.id);
      return { names, selected, ambiguous: matches.length > 1 };
    }
    [lbl, procs, installations].forEach(field => field.addEventListener('input', identify));
    const submit = async () => {
      const match = await identify();
      if (!match || !match.names.length) return;
      if (match.ambiguous && !match.selected) { App.toast(t('catalog.pickCopy'), '', { kind: 'warning' }); installations.focus(); return; }
      const clear = () => { lbl.value = ''; procs.value = ''; identify(); };
      const preset = NookCatalog.presetForProcesses(match.names);
      if (match.selected && (!preset || match.ambiguous || /[\\/]/.test(match.names[0]))) {
        const result = await window.AppPicker.listAction(tab).run([match.selected]);
        window.AppPicker.report(result);
        if (result?.ok) clear();
      } else addApp(tab, lbl.value.trim() || preset?.label || match.names[0], match.names, clear);
    };
    lists.appendChild(N.el('div', { class: 'add-row' }, N.el('div', { class: 'manual-app-name' }, icon, lbl), procs,
      N.btn(t('common.add'), { cls: 'btn-primary', icon: 'plus', onclick: submit })));
    lists.appendChild(N.el('div', { class: 'install-pick' }, pickNote, installations));
    queueMicrotask(identify);
  }

  if (tab === 'lib') {
    lists.append(N.el('h3',{ class: 'picker-heading', text: t('catalog.installed') }),
      window.AppPicker.picker(App.libraryPicker ||= {},[window.AppPicker.listAction('block'),window.AppPicker.listAction('allow')]));
    const presets = N.el('details',{ class: 'library-picker' },N.el('summary',{ text: t('catalog.presets') }));
    lists.append(presets);
    const grid = N.el('div', { class: 'catalog' });
    for (const item of NookCatalog.DISTRACTION_CATALOG) {
      const inBlock = d.apps.block.some((e) => e.catalogId === item.id);
      const inAllow = d.apps.allow.some((e) => e.catalogId === item.id);
      grid.appendChild(N.el('div', { class: 'cat-item' },
        N.el('span', { class: 'item-icon' }, N.icon(APP_ICON[item.id] || 'app-window', 18)),
        N.el('div', { class: 'grow cat-name', text: item.label }),
        inBlock ? N.el('span', { class: 'badge danger', text: t('apps.lib.blocked') })
          : inAllow ? N.el('span', { class: 'badge success', text: t('apps.lib.allowed') })
            : N.el('span', { class: 'row cat-actions', style: 'gap:4px' },
              N.btn(t('apps.lib.block'), { cls: 'btn-sm', onclick: () => nook.invoke('apps:addCatalog', { id: item.id, list: 'block' }) }),
              N.btn(t('apps.lib.allow'), { cls: 'btn-sm btn-ghost', onclick: () => App.loosen(t('loosen.app.allow', { name: item.label }), (grant) => nook.invoke('apps:addCatalog', L({ id: item.id, list: 'allow' }, grant))) }))));
    }
    presets.appendChild(grid);
  }

  if (tab === 'run') {
    const search = N.el('input', { class: 'input grow', placeholder: t('apps.run.filter'), 'aria-label': t('apps.run.filter'), 'data-draft': 'apps:filter' });
    const table = N.el('div', { class: 'list scan-list' });
    lists.appendChild(N.el('div', { class: 'row', style: 'margin-bottom:var(--s-4)' }, search, N.btn(t('apps.run.rescan'), { icon: 'refresh-cw', onclick: () => scan() })));
    lists.appendChild(table);
    let rowsCache = null;
    search.addEventListener('input', () => paintScan());
    const scan = () => { table.innerHTML = ''; table.appendChild(N.el('div', { class: 'small', text: t('apps.run.scanning') })); nook.invoke('apps:scan').then((r) => { rowsCache = r; paintScan(); }); };
    const paintScan = () => {
      if (!rowsCache) return;
      table.innerHTML = '';
      const q = search.value.toLowerCase();
      const shown = rowsCache.filter((r) => !q || r.norm.includes(q)).slice(0, 300);
      if (!shown.length) table.appendChild(N.empty('search', t('apps.run.none')));
      for (const r of shown) {
        table.appendChild(N.el('div', { class: 'item' },
          N.el('div', { class: 'grow' }, N.el('div', { class: 'item-title', text: r.name }), N.el('div', { class: 'item-sub', text: t('apps.run.pid', { pid: r.pid }) })),
          r.listed ? N.el('span', { class: 'badge', text: t('apps.run.listed') }) : N.el('span', { class: 'row', style: 'gap:4px' },
            N.btn(t('apps.lib.block'), { cls: 'btn-sm', onclick: () => addApp('block', r.name, [r.norm]) }),
            N.btn(t('apps.lib.allow'), { cls: 'btn-sm btn-ghost', onclick: () => addApp('allow', r.name, [r.norm]) }))));
      }
    };
    scan();
  }
  c.appendChild(lists);
};

/** Preview of what allowlist mode would close right now (also used from Settings). */
Views.showAllowPreview = function () {
  nook.invoke('apps:previewAllow').then((groups) => {
    // The mode may have been switched back to blocklist while the preview was loading.
    if ((App.guardModeWanted || App.state.data.settings.guardian.mode) !== 'allow') return;
    const body = N.el('div', { class: 'list' });
    if (!groups.length) body.appendChild(N.empty('circle-check', t('apps.preview.none')));
    for (const gr of groups) body.appendChild(N.el('div', { class: 'item' }, N.el('span', { class: 'item-icon' }, N.icon('app-window', 18)), N.el('div', { class: 'grow item-title', text: gr.label }), N.el('span', { class: 'badge', text: t('apps.preview.procs', { n: gr.count }) })));
    App.modal(t('apps.preview.title'), body, [{ label: t('common.done'), cls: 'btn-primary', fn: () => App.closeModal() }]);
    const m = document.querySelector('#modal-root .modal');
    if (m) m.classList.add('allow-preview');
  });
};
/** Allowlist mode was switched off: an open allowlist preview no longer applies, so close it. */
Views.closeAllowPreview = function () {
  if (document.querySelector('#modal-root .modal.allow-preview')) App.closeModal();
};

/* ============================= WEBSITES ============================= */
Views.sites = function (c) {
  const S = App.state, d = S.data, s = d.sites, ext = S.ext;
  const setS = (patch, grant) => nook.invoke('sites:set', grant ? { patch, grant } : { patch });
  c.appendChild(N.pageHead(t('sites.title'), t('sites.sub')));

  /* --- status --- */
  const ses = S.session || {};
  const focusing = ses.active && ses.phase === 'focus' && (ses.running || ses.blockActive);
  // Iron holds website blocking on (the self-lock, or an Iron focus round): show the switch locked.
  const sitesLocked = (s.enabled && App.ironFocusOn()) || NookIron.isLocked(d.settings.timer.ironLockedUntil, Date.now());
  const armedTxt = !s.enabled ? t('sites.state.offSub') : s.when === 'always' ? t('sites.state.always') : focusing ? t('sites.state.active') : t('sites.state.waiting');
  const st = N.card();
  st.appendChild(N.el('div', { class: 'status-card' },
    N.el('span', { class: 'item-icon' }, N.icon(s.enabled ? 'shield-check' : 'shield-off', 20)),
    N.el('div', { class: 'grow' }, N.el('b', { text: s.enabled ? t('sites.state.on') : t('sites.state.off') }), N.el('span', { class: 'small', text: armedTxt })),
    N.seg([['block', t('sites.mode.block'), 'ban'], ['allow', t('sites.mode.allow'), 'circle-check']], s.mode, (v) => setS({ mode: v }), { label: t('sites.mode'), titles: { block: t('sites.mode.block.tip'), allow: t('sites.mode.allow.tip') } }),
    N.toggle(s.enabled, (v) => setS({ enabled: v }), { label: t('sites.toggle'), disabled: sitesLocked, title: sitesLocked ? t('set.b.ironLocked') : null })));
  c.appendChild(st);

  /* --- lists --- */
  const frozen = App.listsFrozen();   // Iron only: removing a blocked site or allowing one asks and waits 60 seconds
  if (frozen) { const fc = N.callout('warning', 'lock', t('sites.frozen')); fc.style.marginTop = 'var(--s-6)'; c.appendChild(fc); }
  const uc = App.unlockCallout();
  if (uc) { uc.style.marginTop = 'var(--s-6)'; c.appendChild(uc); }
  const grid = N.el('div', { class: 'grid-2', style: 'margin-top:var(--s-6)' });
  grid.appendChild(domainList('block', t('sites.blocked'), t('sites.blocked.sub'), 'ban', s.block, 'youtube.com/shorts'));
  grid.appendChild(domainList('allow', t('sites.allowed'), t('sites.allowed.sub'), 'circle-check', s.allow, 'wikipedia.org'));
  c.appendChild(grid);

  /* --- extension --- */
  const ec = N.card(t('sites.ext.title'), 'plug');
  ec.style.marginTop = 'var(--s-6)';
  ec.appendChild(N.el('div', { class: 'status-card' },
    N.el('span', { class: 'item-icon' }, N.icon(ext.connected ? 'plug' : 'unplug', 20)),
    N.el('div', { class: 'grow' },
      N.el('b', { text: ext.bridgeError ? t('sites.ext.error') : ext.connected ? t('sites.ext.connected') : t('sites.ext.notConnected') }),
      N.el('span', { class: 'small', text: ext.bridgeError ? ext.bridgeError : ext.connected ? t('sites.ext.lastSeen', { when: N.timeAgo(ext.lastSeen) }) + (ext.version ? ' · v' + ext.version : '') : t('sites.ext.notConnected.sub') })),
    N.el('span', { class: 'small', text: t('sites.ext.code') }),
    N.el('span', { class: 'pair-code', text: ext.code }),
    N.iconBtn('copy', t('sites.ext.copy'), () => { if (navigator.clipboard) navigator.clipboard.writeText(ext.code); App.toast(t('sites.ext.copied'), ext.code, { kind: 'success' }); })));
  ec.appendChild(N.el('div', { class: 'divider' }));
  ec.appendChild(N.el('div', { class: 'overline', style: 'margin-bottom:var(--s-3)', text: t('sites.ext.setup') }));
  const steps = N.el('div', { class: 'steps' });
  const extPath = S.extPath || 'extension';
  for (const k of ['sites.ext.step1', 'sites.ext.step2', 'sites.ext.step3', 'sites.ext.step4']) {
    steps.appendChild(N.el('div', { class: 'step' }, N.el('span', { text: t(k) })));
    if (k === 'sites.ext.step3') {   // the folder sits under its step with a Copy button, since Load unpacked asks for it
      steps.appendChild(N.el('div', { class: 'ext-path' }, N.el('code', { text: extPath }),
        N.btn(t('sites.ext.copyPath'), { cls: 'btn-sm', icon: 'copy', iconSize: 14, onclick: () => { if (navigator.clipboard) navigator.clipboard.writeText(extPath); App.toast(t('sites.ext.pathCopied'), extPath, { kind: 'success' }); } })));
    }
  }
  ec.appendChild(steps);
  ec.appendChild(N.el('div', { class: 'row', style: 'margin-top:var(--s-5)' },
    N.btn(t('sites.ext.check'), { icon: 'search-check', onclick: async () => { const r = await nook.invoke('ext:detect'); App.toast(r.title, r.detail, { ms: 10000 }); } })));
  /* Connected, but an older copy than this app ships (loaded from another folder, or never reloaded): say so above
     the setup steps and keep the card open, because new features such as study sources need the new copy. */
  const outdated = ext.connected && ext.version && ext.bundledVersion && olderVersion(ext.version, ext.bundledVersion);
  if (outdated) { const oc = N.callout('warning', 'triangle-alert', t('sites.ext.outdated', { old: ext.version, new: ext.bundledVersion })); oc.style.margin = 'var(--s-4) 0 var(--s-5)'; ec.insertBefore(oc, ec.querySelector('.divider')); }
  if (!ext.connected) { const cl = N.callout('info', 'info', t('sites.ext.standalone')); cl.style.marginTop = 'var(--s-5)'; ec.appendChild(cl); }
  // Setup is only needed until the extension connects (and is up to date), so only then can the card fold away.
  else if (!outdated) N.collapsible(ec, 'extension', { badge: N.el('span', { class: 'badge success' }, N.icon('plug', 12), N.el('span', { text: t('sites.ext.badge') })) });
  c.appendChild(ec);

  /** "1.4.5" is older than "1.4.6" (numeric, part by part; same rule as extfinder.cmpVersion). */
  function olderVersion(a, b) {
    const x = String(a).split('.').map((n) => parseInt(n, 10) || 0), y = String(b).split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0);
    return false;
  }

  function domainList(key, title, sub, ico, arr, ph) {
    const card = N.card(title, ico);
    card.appendChild(N.el('p', { class: 'card-sub', text: sub }));
    const chips = N.el('div', { class: 'chips' });
    for (const dom of arr) {
      chips.appendChild(N.el('span', { class: 'chip', title: dom }, N.el('span', { text: dom }),
        N.el('button', { type: 'button', 'aria-label': t('sites.remove', { site: dom }), onclick: () => {
          // Removing a blocked site loosens the guard; removing an allowed one only tightens it.
          const rm = (grant) => setS({ [key]: App.state.data.sites[key].filter((x) => x !== dom) }, grant);
          if (key === 'block') App.loosen(t('loosen.site.remove', { name: dom }), rm); else rm();
        } }, N.icon('x', 14))));
    }
    if (!arr.length) chips.appendChild(N.el('span', { class: 'small', text: t('sites.empty') }));
    card.appendChild(chips);
    const inp = N.el('input', { class: 'input grow', placeholder: ph, 'aria-label': t('sites.add.label', { list: title }), title: key === 'block' ? t('sites.add.tip') : null, 'data-draft': 'sites:add:' + key });
    /* Adding to the blocked list is instant; adding to the allowed list loosens the guard. The list is
       read fresh when the write goes out, since a redraw during the wait may have changed it. */
    const addSite = (v) => {
      const add = (grant) => setS({ [key]: [...App.state.data.sites[key].filter((x) => x !== v), v] }, grant);
      if (key === 'allow') App.loosen(t('loosen.site.allow', { name: v }), add); else add();
    };
    const addIt = () => { const v = NookRules.normalizeEntry(inp.value); if (!v) return; inp.value = ''; addSite(v); };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') addIt(); });
    card.appendChild(N.el('div', { class: 'row', style: 'margin-top:var(--s-5)' }, inp, N.btn(t('common.add'), { cls: 'btn-primary', icon: 'plus', onclick: addIt })));
    const seeds = (key === 'block' ? NookCatalog.SEED_BLOCK_SITES : NookCatalog.SEED_ALLOW_SITES).filter((x) => !arr.includes(x)).slice(0, 6);
    if (seeds.length) {
      card.appendChild(N.el('div', { class: 'overline', style: 'margin:var(--s-4) 0 var(--s-2)', text: t('sites.suggestions') }));
      card.appendChild(N.el('div', { class: 'chips' }, ...seeds.map((sd) => N.btn(sd, { cls: 'btn-sm btn-ghost', icon: 'plus', iconSize: 14, onclick: () => addSite(sd) }))));
    }
    return card;
  }
};

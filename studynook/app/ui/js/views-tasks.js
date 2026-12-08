'use strict';

(function () {
  const states = new Map();
  const field = (label,control) => N.el('div',{ class: 'field' },N.el('span',{ class: 'field-label', text: label }),control);
  const warn = error => window.AppPicker.report({ error });
  const button = (key,icon,fn,cls = 'btn-sm') => N.btn(t(key),{ icon, cls, onclick: fn });

  function newTask(trigger) {
    if (document.getElementById('modal-root').classList.contains('open')) return;
    const name = N.el('input',{ class: 'input', id: 'task-text', required: true, maxlength: 200, dir: 'auto',
      placeholder: t('tasks.placeholder'), 'aria-label': t('tasks.field.task'), 'data-draft': 'tasks:text' });
    const subject = N.select([['',t('tasks.subject.none')],...App.state.data.subjects.map(s => [s,s])],'',null,{ label: t('tasks.field.subject'), draft: 'tasks:subject' });
    let busy = false, saved = false;
    const steps = (value,min,max,step,key,draft,unit) => N.el('div',{ class: 'task-step' },
      N.stepper(value,min,max,() => {},step,t(key),draft),N.el('span',{ class: 'caption', text: unit }));
    const minutes = steps(30,5,window.NookTaskProgress.MAX_MIN,5,'tasks.field.planned','tasks:planned',t('unit.min'));
    // one Pomodoro = one set of Settings -> Timer -> Rounds focus rounds (the round dots show the same set)
    const count = steps(1,1,8,1,'tasks.field.estimate','tasks:estimate',t('tasks.estimate.unit',{ n: NookI18n.num(App.state.data.settings.timer.rounds) }));
    const time = field(t('tasks.field.planned'),N.el('div',{},minutes,count));
    time.classList.add('task-time-field');
    const kind = N.select([['free',t('tasks.kind.free')],['pomodoro',t('tasks.kind.pomodoro')]],App.taskKind || 'free',changeKind,{ label: t('tasks.kind') });
    function changeKind(value) {
      App.taskKind = value;
      minutes.hidden = value !== 'free'; count.hidden = value === 'free';
      minutes.querySelector('input').disabled = minutes.hidden;
      count.querySelector('input').disabled = count.hidden;
      time.querySelector('.field-label').textContent = t(value === 'free' ? 'tasks.field.planned' : 'tasks.field.estimate');
    }
    const submit = N.btn(t('tasks.add'),{ icon: 'plus', cls: 'btn-primary btn-block' }); submit.type = 'submit';
    const form = N.el('form',{ class: 'task-create-form' },field(t('tasks.field.task'),name),field(t('tasks.field.subject'),subject),
      N.el('div',{ class: 'task-timing' },field(t('tasks.kind'),kind),time),N.el('div',{ class: 'task-modal-footer' },submit));
    name.addEventListener('input',() => name.setCustomValidity(''));
    form.addEventListener('submit',async e => {
      e.preventDefault();
      if (busy) return;
      if (!name.value.trim()) { name.setCustomValidity(t('source.taskRequired')); name.reportValidity(); return; }
      busy = true; submit.disabled = true;
      try {
        const task = await nook.invoke('tasks:add',{ text: name.value.trim(), subject: subject.value, kind: kind.value,
          min: kind.value === 'free' ? Number(minutes.querySelector('input').value) : 0, est: kind.value === 'pomodoro' ? Number(count.querySelector('input').value) : 1 });
        if (!task) throw new Error();
        saved = true; App.clearDrafts(form); App.taskFilter = 'open';
        if (form.isConnected) App.closeModal(); App.render();
      } catch { App.toast(t('tasks.addFailed.t'),t('tasks.addFailed.d'),{ kind: 'warning' }); }
      finally { busy = false; submit.disabled = false; }
    });
    App.modal(t('tasks.new'),form,[],{ cls: 'task-modal', icon: 'plus', close: true, trigger, onClose: () => { if (!saved) App.keepInputs(form); } });
    App.restoreDrafts(form); changeKind(kind.value); name.focus();
  }

  function complete(task) {
    const send = () => nook.invoke('tasks:complete',{ id: task.id });
    if (App.state.data.settings.confirmTaskDone === false) return send();
    const never = N.el('input',{ type: 'checkbox' });
    App.modal(t('tasks.confirm.t'),N.el('div',{},N.el('p',{ class: 'small', text: t('tasks.confirm.d') }),
      N.el('label',{ class: 'row small task-confirm' },never,t('tasks.confirm.never'))),[
      { label: t('common.cancel'), cls: 'btn-ghost', fn: App.closeModal },
      { label: t('tasks.confirm.yes'), cls: 'btn-primary', fn: () => {
        if (never.checked) nook.invoke('settings:set',{ section: 'confirmTaskDone', values: false }); App.closeModal(); send();
      } }
    ]);
  }
  function progress(box,task,session) {
    const p = window.NookTaskProgress.measure(task,session,App.state.data.settings.timer.rounds);
    const actual = NookI18n.num(p.actual), goal = NookI18n.num(p.goal);
    const text = t(p.free ? 'source.minutes' : 'tasks.meta.roundProgress',{ done: actual, est: goal });
    box.querySelector('.progress-percent').textContent = NookI18n.num(p.percent) + '%';
    const bar = box.querySelector('progress'); bar.value = p.percent; bar.setAttribute('aria-valuetext',text);
    box.querySelector('.progress-amount').textContent = text;
  }

  function sourceRow(task,s) {
    const type = s.type || 'website';
    const location = type === 'app' ? s.app.exe || s.app.aumid : s.url || s.path;
    const name = type === 'app' ? s.app.label : type === 'website' ? new URL(s.url).hostname.replace(/^www\./,'')
      : s.path.split(/[\\/]/).filter(Boolean).pop() || s.path;
    const req = { id: task.id, sourceId: s.id };
    const box = window.AppPicker.iconBox({ website: 'globe', file: 'file-text', folder: 'folder-open', app: 'app-window' }[type]);
    const label = N.el('span',{ class: 'caption', text: t('source.' + type) });
    const row = N.el('div',{ class: 'source-row' },box,N.el('div',{ class: 'source-name' },
      N.el('strong',{ class: 'ellipsis', dir: 'auto', text: name, title: name }),
      N.el('div',{ class: 'source-detail' },label,N.el('span',{ class: 'ellipsis', dir: 'auto', text: location, title: location }))));
    const locate = button('source.locate','folder-open',async () => {
      locate.disabled = true;
      try { window.AppPicker.report(await nook.invoke('tasks:locateSource',req)); } catch { warn('open'); } finally { locate.disabled = false; }
    });
    locate.hidden = true;
    function missing() { label.textContent = t('source.missing'); locate.hidden = false; row.classList.add('source-missing'); }
    const open = button('source.open','external-link',async () => {
      open.disabled = true;
      try { const r = await nook.invoke('tasks:openSource',req); if (r?.error === 'missing') missing(); window.AppPicker.report(r); }
      catch { warn('open'); } finally { open.disabled = false; }
    },'btn-ghost btn-sm');
    row.append(N.el('div',{ class: 'source-actions' },locate,open,N.iconBtn('x',t('source.remove'),() => nook.invoke('tasks:removeSource',req),'btn-ghost')));
    /* Websites keep the globe icon: StudyNook never contacts the network by itself, so no favicon is fetched. */
    if (type !== 'website') {
      nook.invoke('tasks:sourceInfo',req).then(info => {
        if (!row.isConnected) return;
        if (info.missing) missing(); else if (info.icon) box.replaceChildren(N.el('img',{ src: info.icon, alt: '' }));
      }).catch(() => { if (row.isConnected) missing(); });
    }
    return row;
  }

  function sourceEditor(task,state,refresh) {
    const panel = N.el('div',{ class: 'source-editor' });
    function finish(r) {
      if (r?.ok && r.added) { state.selecting = false; state.editor = ''; state.url = ''; refresh(); }
      return r;
    }
    const add = button('tasks.source.add','plus',() => { state.selecting = !state.selecting; state.editor = ''; refresh(); });
    add.setAttribute('aria-expanded',String(!!state.selecting)); panel.append(add);
    if (!state.selecting) return panel;
    const types = N.el('div',{ class: 'source-types' });
    for (const [key,icon] of [['website','globe'],['app','app-window'],['paths','folder-open']]) {
      const tab = button('source.' + key,icon,() => { state.editor = key; refresh(); });
      tab.setAttribute('aria-pressed',String(state.editor === key)); types.append(tab);
    }
    panel.append(types);
    if (state.editor === 'website') {
      const input = N.el('input',{ class: 'input', inputmode: 'url', value: state.url || '', dir: 'auto', placeholder: t('tasks.source.placeholder'),
        'aria-label': t('source.website'), 'data-draft': 'tasks:src:' + task.id });
      input.addEventListener('input',() => { state.url = input.value; });
      const form = N.el('form',{ class: 'website-form' },input);
      const submit = N.btn(t('common.add'),{ cls: 'btn-sm btn-primary' }); submit.type = 'submit'; form.append(submit);
      form.addEventListener('submit',e => {
        e.preventDefault();
        const url = NookLinks.normalize(input.value);
        if (!url) { App.toast(t('tasks.source.bad'),'',{ kind: 'warning' }); input.focus(); return; }
        if ((task.sources || []).some(s => s.url === url)) { warn('duplicate'); return; }
        const send = async grant => {
          if (state.sending) return; state.sending = true; submit.disabled = true;
          try {
            if (await nook.invoke('tasks:addSource',{ id: task.id, url, grant })) {
              input.value = ''; App.clearDrafts(form); finish({ ok: true, added: 1 });
            }
          } catch { warn('open'); } finally { state.sending = false; submit.disabled = false; }
        };
        if (App.listsFrozen() && NookLinks.needsGrant(App.state.data,url,NookRules)) App.loosen(t('loosen.site.allow',{ name: new URL(url).hostname }),send);
        else send();
      });
      panel.append(form);
    } else if (state.editor === 'app') {
      panel.append(window.AppPicker.picker(state.picker ||= {},[{ label: n => t('catalog.add',{ n }),
        run: async apps => finish(await nook.invoke('tasks:addApplications',{ id: task.id, appIds: apps.map(a => a.id) })) }]));
    } else if (state.editor === 'paths') {
      const report = r => window.AppPicker.report(finish(r));
      const pick = folder => nook.invoke('tasks:pickPaths',{ id: task.id, folder }).then(report).catch(() => warn('open'));
      const drop = N.el('div',{ class: 'source-drop' },N.el('span',{ class: 'small', text: t('source.drop') }),N.el('div',{ class: 'source-types' },
        button('source.chooseFiles','file-plus',() => pick(false)),button('source.chooseFolder','folder-open',() => pick(true))));
      drop.addEventListener('dragover',e => { e.preventDefault(); drop.classList.add('dragging'); });
      drop.addEventListener('dragleave',() => drop.classList.remove('dragging'));
      drop.addEventListener('drop',e => {
        e.preventDefault(); e.stopPropagation(); drop.classList.remove('dragging');
        const paths = [...e.dataTransfer.files].map(f => nook.pathForFile(f)).filter(Boolean);
        if (paths.length) nook.invoke('tasks:dropPaths',{ id: task.id, paths }).then(report).catch(() => warn('open'));
      });
      panel.append(drop);
    }
    return panel;
  }

  function card(task) {
    const state = states.get(task.id) || {}; states.set(task.id,state);
    const row = N.el('article',{ class: 'task-row task-card' + (task.done ? ' done' : ''), 'data-id': task.id });
    const check = N.el('button',{ type: 'button', class: 'check', role: 'checkbox', 'aria-checked': String(!!task.done),
      'aria-label': t(task.done ? 'tasks.reopen' : 'tasks.complete') + ': ' + task.text, onclick: () => {
        if (!task.done) return complete(task);
        const send = grant => nook.invoke('tasks:toggle',{ id: task.id, grant });
        if (App.listsFrozen() && task.sources?.some(s => s.url && NookLinks.needsGrant(App.state.data,s.url,NookRules))) App.loosen(t('loosen.site.allow',{ name: task.text }),send);
        else send();
      } },N.icon('check',14));
    const title = N.el('div',{ class: 'task-name' },N.el('h2',{ class: 'task-title', dir: 'auto', text: task.text }),
      task.subject ? N.el('span',{ class: 'badge task-subject', style: '--subject-color:'+NookPrefs.subjectColor(task.subject,App.state.data.subjectColors), dir: 'auto', text: task.subject }) : null);
    const meter = N.el('div',{ class: 'task-progress' },N.el('div',{ class: 'progress-label' },t('source.progress'),N.el('b',{ class: 'progress-percent tnum' })),
      N.el('progress',{ max: 100, 'aria-label': t('source.progress') }),N.el('span',{ class: 'caption progress-amount' }));
    progress(meter,task,App.state.session);
    const remove = N.iconBtn('trash',t('tasks.delete'),() => App.confirm(t('tasks.delete.confirm'),task.text,
      () => nook.invoke('tasks:remove',{ id: task.id }),t('common.delete')),'danger btn-ghost task-delete');
    remove.setAttribute('aria-label',t('tasks.delete') + ': ' + task.text);   // screen readers can tell the cards apart
    row.append(N.el('div',{ class: 'task-summary' },check,title,meter,remove));
    const sources = task.sources || [], body = N.el('div',{ class: 'sources-panel', id: 'panel-' + task.id });
    const toggle = N.el('button',{ type: 'button', class: 'sources-toggle', id: 'sources-' + task.id, 'aria-controls': body.id });
    function refresh() {
      body.hidden = !state.expanded; body.replaceChildren();
      if (state.expanded) body.append(N.el('h3',{ text: t('source.heading') }),...sources.map(s => sourceRow(task,s)),
        sourceEditor(task,state,() => { if (row.isConnected) refresh(); else if (App.view === 'tasks') App.render(); }));
      toggle.setAttribute('aria-expanded',String(!!state.expanded));
      // with no sources yet the toggle invites adding one instead of showing "Show sources 0"
      if (!sources.length && !state.expanded) toggle.replaceChildren(N.icon('plus',14),N.el('span',{ text: t('source.addFirst') }));
      else toggle.replaceChildren(N.el('span',{ text: t(state.expanded ? 'source.hide' : 'source.show') }),N.el('span',{ class: 'source-count tnum', text: NookI18n.num(sources.length) }),N.icon('chevron-down',16));
    }
    toggle.addEventListener('click',() => { state.expanded = !state.expanded; refresh(); });
    refresh(); row.append(N.el('div',{ class: 'task-sources' },toggle,body)); return row;
  }
  Views.tasks = function (page) {
    const tasks = App.state.data.tasks, valid = new Set(tasks.map(t => t.id));
    for (const id of states.keys()) if (!valid.has(id)) states.delete(id);
    page.classList.add('tasks-page');
    const trigger = button('tasks.new','plus',e => newTask(e.currentTarget),'btn-primary btn-sm'); trigger.id = 'new-task';
    page.append(N.pageHead(t('tasks.title'),t('tasks.sub'),trigger));
    const open = tasks.filter(t => !t.done), done = tasks.filter(t => t.done);
    const showDone = done.length && (!open.length || App.taskFilter === 'done');
    if (done.length && open.length) page.append(N.seg([['open',t('tasks.filter.open',{ n: open.length })],['done',t('tasks.filter.done',{ n: done.length })]],
      showDone ? 'done' : 'open', v => { App.taskFilter = v; App.render(); },{ label: t('tasks.filter') }));
    if (!done.length) App.taskFilter = 'open';
    if (!tasks.length) { page.append(N.el('div',{ class: 'card' },N.empty('list-checks',t('tasks.empty.open.t'),t('tasks.empty.open.d')))); return; }
    const rows = showDone ? done : open;
    page.append(N.el('div',{ class: 'task-list', 'aria-label': t(showDone ? 'tasks.filter.done' : 'tasks.filter.open',{ n: rows.length }) },...rows.map(card)));
  };
  Views.tasksTick = st => {
    if (!st?.taskId) return;
    const task = App.state.data.tasks.find(t => t.id === st.taskId);
    const box = document.querySelector('.task-card[data-id="' + CSS.escape(st.taskId) + '"] .task-progress');
    if (task && box) progress(box,task,st);
  };
})();

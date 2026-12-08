'use strict';

window.AppPicker = (function () {
  let rows = [], received = false, pending = null, checked = 0, failed = false;
  const watchers = new Map(), icons = new Map();
  function notify() {
    for (const [host,paint] of watchers) {
      if (host.isConnected) paint(); else watchers.delete(host);
    }
  }
  function update(data) { rows = data.rows || []; received = true; failed = !!data.failed?.length; notify(); }
  function load(force) {
    if (pending) return pending;
    if (!force && received && Date.now() - checked < 60000) return Promise.resolve();
    pending = (async () => {
      const cached = await nook.invoke('catalog:list'); update(cached);
      if (force || cached.stale || cached.scanning) { icons.clear(); update(await nook.invoke('catalog:refresh')); }
      checked = Date.now();
    })().catch(() => { failed = true; }).finally(() => { pending = null; notify(); });
    return pending;
  }
  const iconBox = key => N.el('span',{ class: 'source-icon' },N.icon(key,18));
  async function installedMatches(raw) {
    if (!raw) return [];
    await load(false);
    const exact = /[\\/]/.test(raw);
    const matches = rows.filter(a => a.available && a.exe && (exact
      ? a.exe.toLowerCase() === raw.toLowerCase()
      : NookCatalog.normalizeProcName(a.exe) === NookCatalog.normalizeProcName(raw)));
    return [...new Map(matches.map(a => [a.exe.toLowerCase(), a])).values()];
  }
  async function paintIcon(box, id) {
    if (!id) return;
    if (!icons.has(id)) icons.set(id, nook.invoke('catalog:icon', { appId: id }).catch(() => ''));
    const src = await icons.get(id);
    if (src) box.replaceChildren(N.el('img', { src, alt: '' }));
  }
  function report(r) {
    if (!r || r.canceled) return;
    const error = r.error || (r.unavailable ? 'someMissing' : r.duplicates && !r.added ? 'duplicate' : '');
    if (error) App.toast(t('source.error.' + error),'',{ kind: 'warning' });
  }
  function picker(state,actions) {
    state.selected ||= new Set();
    let limit = 32;
    const host = N.el('div',{ class: 'app-picker' });
    const search = N.el('input',{ class: 'input', type: 'search', value: state.query || '', placeholder: t('catalog.search'), 'aria-label': t('catalog.search') });
    const status = N.el('div',{ class: 'caption picker-status', role: 'status' });
    const list = N.el('div',{ class: 'picker-list', role: 'group', 'aria-label': t('catalog.installed') });
    const footer = N.el('div',{ class: 'picker-actions' });
    const refresh = N.iconBtn('refresh-cw',t('catalog.refresh'),() => { load(true); paint(); });
    const browse = N.btn(t('catalog.browse'),{ cls: 'btn-sm', icon: 'folder-open', onclick: async () => {
      browse.disabled = true;
      try {
        const picks = await nook.invoke('catalog:browse');
        if (!picks?.length) return;
        picks.forEach(a => state.selected.add(a.id)); state.query = ''; search.value = '';
        update(await nook.invoke('catalog:list'));
      } catch { report({ error: 'open' }); } finally { browse.disabled = false; }
    } });
    function buttons() {
      footer.replaceChildren(browse);
      const selected = rows.filter(a => a.available && state.selected.has(a.id));
      for (const action of actions) {
        footer.append(N.btn(action.label(selected.length),{ cls: 'btn-sm btn-primary', disabled: !selected.length || !!state.sending, onclick: async () => {
          if (state.sending) return;
          state.sending = true; buttons();
          try { const r = await action.run(selected); if (r?.ok) state.selected.clear(); report(r); }
          catch { report({ error: 'open' }); }
          finally { state.sending = false; notify(); }
        } }));
      }
    }
    function paint() {
      const scroll = list.scrollTop;
      list.replaceChildren();
      const q = (state.query || '').trim().toLowerCase();
      const found = rows.filter(a => (!q || [a.label,a.publisher,a.exe,a.aumid].join(' ').toLowerCase().includes(q)));
      refresh.disabled = !!pending;
      status.textContent = pending ? t('catalog.scanning') : failed ? t('catalog.partial') : '';
      if (!found.length && (!pending || received)) list.append(N.el('p',{ class: 'small picker-empty', text: t(q ? 'catalog.noMatch' : 'catalog.empty') }));
      for (const a of found.slice(0,limit)) {
        const box = iconBox('app-window');
        const check = N.el('input',{ type: 'checkbox', checked: state.selected.has(a.id), disabled: !a.available });
        check.addEventListener('change',() => { if (check.checked) state.selected.add(a.id); else state.selected.delete(a.id); buttons(); });
        const detail = a.available ? [a.publisher,a.exe || a.aumid].filter(Boolean).join(' · ') : t('source.missing');
        list.append(N.el('label',{ class: 'picker-entry', title: detail },check,box,N.el('span',{ class: 'source-name' },
          N.el('strong',{ class: 'ellipsis', dir: 'auto', text: a.label }),N.el('small',{ class: 'ellipsis caption', dir: 'auto', text: detail }))));
        if (a.available) paintIcon(box, a.id);
      }
      if (found.length > limit) list.append(N.btn(t('catalog.more'),{ cls: 'btn-ghost btn-sm', onclick: () => { limit += 32; paint(); } }));
      list.scrollTop = scroll; buttons();
    }
    search.addEventListener('input',() => { state.query = search.value; limit = 32; list.scrollTop = 0; paint(); });
    host.append(N.el('div',{ class: 'picker-search' },search,refresh),status,list,footer);
    queueMicrotask(() => { if (host.isConnected) { watchers.set(host,paint); load(); notify(); } });
    return host;
  }
  function listAction(list) {
    return { label: n => t(list === 'allow' ? 'catalog.allow' : 'catalog.block',{ n }), run: async apps => {
      const send = grant => nook.invoke('apps:addDiscovered',{ list, grant, appIds: apps.map(a => a.id) });
      if (list === 'allow' && App.listsFrozen()) {
        App.loosen(t('loosen.app.allow',{ name: apps.map(a => a.label).join(', ') }), async grant => report(await send(grant))); return null;
      }
      return send();
    } };
  }
  return { picker, listAction, iconBox, installedMatches, paintIcon, report };
})();

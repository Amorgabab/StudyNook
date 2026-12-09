'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { ApplicationCatalog, associatedExe, openPackage } = require('./application-catalog');
const { localPath, isRemote, source, addSources } = require('./source-data');
const { chooseTargets } = require('./planner');
const { normalizeProcName } = require('../shared/catalog');
const Rules = require('../../extension/rules');
const stat = p => fs.promises.stat(p).catch(() => null);
const result = (error, extra = {}) => ({ ok: !error, ...(error && { error }), ...extra });
const indirect = /\.(?:lnk|url|website|appref-ms|application|bat|cmd|ps1|vbs|vbe|jse?|ws[fhc]|hta|msc|msi|msp|cpl|reg|scr|com)$/i;

function hasRules(ctx) {
  if (!ctx.guardian.isArmed()) return false;
  const mode = ctx.guardian.effCfg?.().mode || ctx.store.data.settings.guardian.mode;
  return ctx.store.data.apps[mode].some(e => e.enabled !== false && e.procs?.length);
}
function appAllowed(ctx, exe) {
  if (!hasRules(ctx)) return true;
  if (!exe) return false;
  const d = ctx.store.data, mode = ctx.guardian.effCfg?.().mode || d.settings.guardian.mode;
  const name = path.win32.basename(exe);
  return !chooseTargets([{ pid: -1, name, norm: normalizeProcName(name), exe, hasWindow: true }],
    { ...d.apps, mode, platform: process.platform }).length;
}
function chooseAssociation(file) {
  return new Promise((resolve,reject) => execFile(path.join(process.env.SystemRoot,'System32','rundll32.exe'),
    ['shell32.dll,OpenAs_RunDLL',file], { windowsHide: true }, err => err ? reject(err) : resolve()));
}
function registerSources(H,ctx,{ mayLoosen, refused }) {
  const catalog = ctx.applicationCatalog || new ApplicationCatalog(ctx);
  ctx.app.once?.('will-quit', () => catalog.dispose());
  const task = id => ctx.store.data.tasks.find(t => t.id === id);
  const byId = p => task(p.id)?.sources?.find(s => s.id === p.sourceId);
  const associate = ctx.associatedExe || associatedExe;
  const save = (id,rows) => {
    if (!task(id)) return result('gone');
    const added = ctx.store.mutate(() => addSources(task(id),rows));
    ctx.pushSnapshot();
    return result(null,{ added, duplicates: rows.length - added });
  };
  const chosenApps = p => Promise.all([...new Set(Array.isArray(p.appIds) ? p.appIds : [])].map(id => catalog.find(id)));
  H('catalog:list', () => catalog.snapshot());
  H('catalog:refresh', () => catalog.refresh());
  H('catalog:browse', () => catalog.browse());
  H('catalog:icon', async p => {
    const app = await catalog.find(p.appId);
    return app?.available ? catalog.image(app.shortcut || app.exe, app.logo) : '';
  });
  H('apps:addDiscovered', async p => {
    const list = p.list === 'allow' ? 'allow' : 'block';
    const apps = await chosenApps(p);
    if (!apps.length || apps.some(a => !a?.exe)) return result('identity');
    if (list === 'allow' && !mayLoosen(p)) { refused(); return result('restricted'); }
    const added = ctx.store.mutate(d => {
      let n = 0;
      for (const a of apps) {
        const old = d.apps[list].find(e => e.catalogId === a.id);
        if (old) { if (old.enabled === false) { old.enabled = true; n++; } continue; }   // picked again: switched back on (allow passed mayLoosen above)
        d.apps[list].push({ id: randomUUID(), label: a.label, catalogId: a.id, procs: [normalizeProcName(a.exe)], paths: [a.exe], enabled: true }); n++;
      }
      return n;
    });
    ctx.pushSnapshot(); return result(null,{ added });
  });
  H('tasks:addApplications', async p => {
    const rows = await chosenApps(p);
    if (!rows.length || rows.some(a => !a?.available)) return result('missing');
    return save(p.id,rows.map(app => ({ type: 'app', app, addedAt: Date.now() })));
  });
  async function addPaths(id, paths) {
    const rows = [];
    let unavailable = 0;
    for (const raw of paths) {
      const file = localPath(raw);
      const info = file && await stat(file);
      if (!info || !(info.isFile() || info.isDirectory())) { unavailable++; continue; }
      rows.push({ type: info.isDirectory() ? 'folder' : 'file', path: file, addedAt: Date.now() });
    }
    if (!rows.length && unavailable) return result('missing');
    return { ...save(id,rows), unavailable };
  }
  H('tasks:pickPaths', async p => {
    if (!task(p.id)) return result('gone');
    const r = await ctx.dialog.showOpenDialog(ctx.win(),{ properties: p.folder ? ['openDirectory'] : ['openFile','multiSelections'] });
    return r.canceled ? result(null,{ canceled: true }) : addPaths(p.id,r.filePaths);
  });
  H('tasks:dropPaths', p => addPaths(p.id,Array.isArray(p.paths) ? p.paths : []));

  async function installed(s) {
    let row = await catalog.find(s.app.id);
    /* Rescan for a missing Store app only when the catalog is stale: the Tasks page asks on every redraw,
       and each scan is several PowerShell runs. */
    if (!row && s.app.aumid && (await catalog.snapshot()).stale) { await catalog.refresh(); row = await catalog.find(s.app.id); }
    // Imported data never supplies a shortcut command or arguments. An executable
    // picked on a different computer can still be opened after an explicit click.
    if (!row && s.app.exe && !s.app.aumid && !s.app.distinctShortcut) row = { ...s.app, shortcut: '', logo: '' };
    return row;
  }
  H('tasks:sourceInfo', async p => {
    const s = byId(p);
    if (!s) return { missing: true };
    if (s.type === 'website') return { missing: false };
    const a = s.type === 'app' ? await installed(s) : null;
    const file = a ? a.shortcut || a.exe : s.path;
    if (isRemote(file)) return { missing: false, icon: '' };   // never reach out to a network share unasked
    const missing = a?.aumid ? !a.available : !file || !await stat(file);
    return { missing, icon: missing ? '' : await catalog.image(file,a?.logo) };
  });
  H('tasks:locateSource', async p => {
    const old = byId(p);
    if (!old || old.type === 'website') return result('gone');
    let row;
    if (old.type === 'app') {
      const [app] = await catalog.browse(true);
      if (!app) return result(null,{ canceled: true });
      row = { type: 'app', app };
    } else {
      const pick = await ctx.dialog.showOpenDialog(ctx.win(),{ properties: [old.type === 'folder' ? 'openDirectory' : 'openFile'] });
      if (pick.canceled) return result(null,{ canceled: true });
      const file = localPath(pick.filePaths[0]), info = file && await stat(file);
      if (!info || (old.type === 'folder' ? !info.isDirectory() : !info.isFile())) return result('missing');
      row = { type: old.type, path: file };
    }
    const next = source({ ...row, addedAt: old.addedAt }), current = task(p.id);
    const i = current?.sources.findIndex(s => s.id === old.id) ?? -1;
    if (i < 0 || !next) return result('gone');
    if (current.sources.some((s,k) => k !== i && s.id === next.id)) return result('duplicate');
    ctx.store.mutate(() => { current.sources[i] = next; }); ctx.pushSnapshot(); return result(null);
  });
  H('tasks:openSource', async p => {
    const s = byId(p);
    if (!s) return result('gone');
    try {
      if (s.type === 'website') {
        const browser = hasRules(ctx) ? await associate(new URL(s.url).protocol.slice(0,-1)) : '';
        const d = ctx.store.data;
        if (!byId(p)) return result('gone');
        if (Rules.wouldBlock({ ...d.sites, study: Rules.studyEntries(d.tasks) },ctx.session.isFocusPhase(),s.url) || !appAllowed(ctx,browser)) return result('restricted');
        await ctx.shell.openExternal(s.url); return result(null);
      }
      const a = s.type === 'app' ? await installed(s) : null;
      if (s.type === 'app' && !a?.available) return result('missing');
      const file = a ? a.shortcut || a.exe : s.path;
      if (isRemote(file) && (s.type === 'app' || /\.exe$/i.test(file) || indirect.test(file))) return result('remote');
      if (!a?.aumid) {
        const info = file && await stat(file);
        if (!info || (s.type === 'folder' ? !info.isDirectory() : !info.isFile())) return result('missing');
      }
      let exe = a?.exe || (s.type === 'folder' ? path.join(process.env.SystemRoot || 'C:\\Windows','explorer.exe') : '');
      if (!a && /\.exe$/i.test(file)) exe = file;
      if (!a && s.type === 'file' && indirect.test(file) &&
          (hasRules(ctx) || Rules.isBlockingActive(ctx.store.data.sites,ctx.session.isFocusPhase()))) return result('restricted');
      if (!exe && hasRules(ctx)) exe = await associate(path.extname(file || ''));
      if (!appAllowed(ctx,exe)) return result('restricted');
      if (!byId(p)) return result('gone');
      if (a?.aumid) await (ctx.openPackage || openPackage)(a.aumid);
      else if (await ctx.shell.openPath(file)) {
        if (process.platform === 'win32' && s.type === 'file' && !await associate(path.extname(file)) && !hasRules(ctx)) {
          await (ctx.chooseAssociation || chooseAssociation)(file);
        } else return result('open');
      }
      return result(null);
    } catch { return result('open'); }
  });
}
module.exports = { registerSources, appAllowed };

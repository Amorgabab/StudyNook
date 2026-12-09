'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { application, unique, pathKey, localPath, isRemote } = require('./source-data');
const providers = ['StartMenu','Store','Registry','Running'];
const MAX_AGE = 6 * 60 * 60 * 1000;

async function runProvider(provider, signal, association) {
  if (process.platform !== 'win32') return '';
  // Only bundled code is evaluated. Provider names and file associations are data.
  const script = await fs.promises.readFile(path.join(__dirname, 'windows-catalog.ps1'), 'utf8');
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  return new Promise((resolve,reject) => {
    execFile(ps, ['-NoLogo','-NoProfile','-NonInteractive','-Command','& {\n' + script + '\n} $env:NOOK_CATALOG_PROVIDER'],
      { windowsHide: true, timeout: 45000, maxBuffer: 12*1024*1024, signal,
        env: { ...process.env, NOOK_CATALOG_PROVIDER: provider, NOOK_ASSOCIATION: association || '' } },
      (err,out) => err ? reject(err) : resolve(out));
  });
}
async function discover(provider, signal) {
  const lines = (await runProvider(provider,signal)).split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  const rows = lines.filter(r => !r.partial);
  rows.partial = lines.some(r => r.partial);
  return rows;
}
function visible(row) {
  if (row.method === 'Manual') return true;
  const util = /(?:^|[\s._-])(?:unins(?:tall(?:er)?|\d*)|install(?:er)?|setup|updates?|updater|crashpad(?:_handler)?|service|repair)(?:$|[\s._-])/i;
  return !util.test(row.label) && !util.test(path.win32.basename(row.exe,'.exe'));
}
function mergeCatalog(groups, manuals) {
  const rows = [...providers.flatMap(p => groups[p] || []), ...(manuals || [])].map(application).filter(Boolean);
  const packages = new Map(), result = new Map();
  for (const row of rows) {
    if (!row.aumid || !row.exe) continue;
    const key = pathKey(row.exe);
    if (!packages.has(key)) packages.set(key,row);
    else if (packages.get(key)?.id !== row.id) packages.set(key,null);
  }
  for (const row of rows) {
    if (!visible(row)) continue;
    const app = !row.distinctShortcut && !row.aumid && packages.get(pathKey(row.exe)) || row;
    const old = result.get(app.id);
    if (!old) result.set(app.id, { ...app });
    else {
      old.publisher ||= row.publisher;
      old.shortcut ||= row.shortcut;
      old.logo ||= row.logo;
    }
  }
  return [...result.values()].sort((a,b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
}
class ApplicationCatalog {
  constructor(ctx, scan = discover) {
    this.ctx = ctx;
    this.scan = scan;
    this.file = path.join(ctx.DATA_DIR,'application-catalog-v1.json');
    this.groups = {};
    this.updated = 0;
    this.failed = [];
    this.icons = new Map();
    this.controller = new AbortController();
    this.ready = this.readCache();
  }
  async readCache() {
    try {
      const saved = JSON.parse(await fs.promises.readFile(this.file,'utf8'));
      if (saved.version !== 1) return;
      for (const key of providers) this.groups[key] = unique(saved.groups[key],application);
      this.updated = Number(saved.updated) || 0;
      this.failed = Array.isArray(saved.failed) ? saved.failed : [];
    } catch { /* No usable cache. Discovery starts when a picker opens. */ }
  }
  items() {
    const manual = this.ctx.store.data.apps.manualCatalog;
    if (!this.rows || this.manual !== manual) {
      this.rows = mergeCatalog(this.groups, manual);
      this.index = new Map(this.rows.map(row => [row.id,row]));
      this.manual = manual;
    }
    return this.rows;
  }
  async snapshot() {
    await this.ready;
    return { rows: this.items(), stale: !this.updated || Date.now() - this.updated > MAX_AGE, failed: this.failed, scanning: !!this.pending };
  }
  async find(id) { await this.ready; this.items(); return this.index.get(id); }
  async refresh() {
    await this.ready;
    this.pending ||= this.scanAll().finally(() => { this.pending = null; });
    await this.pending;
    return this.snapshot();
  }
  async scanAll() {
    const signal = this.controller.signal;
    const results = await Promise.allSettled(providers.map(key => this.scan(key,signal)));
    if (signal.aborted) return;
    this.failed = [];
    results.forEach((r,i) => {
      const key = providers[i];
      if (r.status === 'fulfilled') {
        const old = r.value.partial ? this.groups[key] || [] : [];
        this.groups[key] = unique(r.value.concat(old),application);
      }
      if (r.status === 'rejected' || r.value.partial) this.failed.push(key);
    });
    const manuals = this.ctx.store.data.apps.manualCatalog || [];
    const flags = await Promise.all(manuals.map(r => isRemote(r.exe) ? r.available !== false : fs.promises.stat(r.exe).then(s => s.isFile(), () => false)));
    if (signal.aborted) return;
    if (manuals === this.ctx.store.data.apps.manualCatalog && manuals.some((a,i) => a.available !== flags[i])) {
      this.ctx.store.mutate(d => { d.apps.manualCatalog = manuals.map((a,i) => ({ ...a, available: flags[i] })); });
    }
    this.rows = null;
    this.updated = Date.now(); this.icons.clear();
    try {
      await fs.promises.mkdir(path.dirname(this.file),{ recursive: true });
      await fs.promises.writeFile(this.file + '.tmp', JSON.stringify({ version: 1, updated: this.updated, groups: this.groups, failed: this.failed }));
      await fs.promises.rename(this.file + '.tmp',this.file);
    } catch { /* Read-only profiles still get a working in-memory catalog. */ }
  }
  async browse(single = false) {
    const pick = await this.ctx.dialog.showOpenDialog(this.ctx.win(), { properties: single ? ['openFile'] : ['openFile','multiSelections'],
      filters: [{ name: 'Windows (.exe)', extensions: ['exe'] }] });
    if (pick.canceled) return [];
    const chosen = [];
    for (const file of pick.filePaths) {
      const row = application({ exe: file, method: 'Manual' });
      if (row && await fs.promises.stat(row.exe).then(s => s.isFile(), () => false)) chosen.push(row);
    }
    if (chosen.length) this.ctx.store.mutate(d => { d.apps.manualCatalog = unique(chosen.concat(d.apps.manualCatalog || []),application).slice(0,500); });
    return chosen.map(c => this.items().find(a => a.id === c.id) || this.items().find(a => !a.distinctShortcut && pathKey(a.exe) === pathKey(c.exe)) || c);
  }
  image(file,logo) {
    if (isRemote(logo)) logo = '';
    if (isRemote(file)) return Promise.resolve('');
    const key = logo || file;
    if (!key) return Promise.resolve('');
    if (!this.icons.has(key)) {
      if (this.icons.size > 1500) this.icons.delete(this.icons.keys().next().value);
      const read = async () => {
        try {
          if (logo && this.ctx.nativeImage) {
            const icon = this.ctx.nativeImage.createFromPath(logo);
            if (!icon.isEmpty()) return icon.resize({ width: 32, height: 32 }).toDataURL();
          }
          return (await this.ctx.app.getFileIcon(file,{ size: 'small' })).toDataURL();
        } catch { return ''; }
      };
      this.icons.set(key,read());
    }
    return this.icons.get(key);
  }
  dispose() { this.controller.abort(); this.icons.clear(); }
}
async function associatedExe(ext) {
  if (!ext || process.platform !== 'win32') return '';
  try { return localPath((await runProvider('Association',undefined,ext)).trim()); } catch { return ''; }
}
function openPackage(id) {
  if (!/^[\w.-]+_[\w]+![\w.-]+$/.test(id)) return Promise.reject(new Error('Invalid package'));
  return new Promise((resolve,reject) => execFile(path.join(process.env.SystemRoot,'explorer.exe'),['shell:AppsFolder\\' + id],
    { windowsHide: true, timeout: 8000 }, err => err && err.code !== 1 ? reject(err) : resolve()));
}
module.exports = { ApplicationCatalog, discover, mergeCatalog, associatedExe, openPackage };

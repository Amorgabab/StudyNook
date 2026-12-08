'use strict';

const path = require('node:path');
const { createHash } = require('node:crypto');
const Links = require('../shared/links');

function localPath(value) {
  if (typeof value !== 'string' || !value || value.length > 32767 || [...value].some(c => c.charCodeAt(0) < 32)) return '';
  /* Local drives only. Network (UNC) paths like \\\\server\\share are refused everywhere (sources, app rules,
     imports): StudyNook stays on this computer and never opens a connection to another one. */
  if (/^[a-z]:[\\/]/i.test(value)) {
    if (/[<>|"*?]/.test(value) || value.slice(2).includes(':')) return '';
    return path.win32.normalize(value);
  }
  return process.platform !== 'win32' && path.posix.isAbsolute(value) ? path.posix.normalize(value) : '';
}
/** A network (UNC) path such as \\server\share\x. StudyNook never touches one by itself (stat, icon):
    an imported data.json could name any host, and Windows would connect to it and may send the user's
    NTLM hash. Programs on a share are never launched from a task. */
function isRemote(value) { return typeof value === 'string' && /^\\\\/.test(value); }
function pathKey(value) {
  const p = localPath(value);
  return /^(?:[a-z]:|\\\\)/i.test(p) ? p.toLowerCase().replace(/\\$/, '') : p;
}
function identifier(kind, key) {
  return kind + '-' + createHash('sha256').update(key).digest('hex').slice(0,32);
}
function application(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const exe = localPath(raw.exe), shortcut = localPath(raw.shortcut);
  const aumid = typeof raw.aumid === 'string' && /^[\w.-]+_[\w]+![\w.-]+$/.test(raw.aumid) ? raw.aumid : '';
  if ((!exe && !aumid) || (exe && !/\.exe$/i.test(exe)) || (shortcut && !/\.lnk$/i.test(shortcut))) return null;
  const distinctShortcut = !!(shortcut && raw.distinctShortcut);
  const key = aumid ? aumid.toLowerCase() : pathKey(distinctShortcut ? shortcut : exe);
  const label = String((typeof raw.label === 'string' && raw.label) || path.win32.basename(exe, '.exe') || aumid).slice(0,250);
  return { id: identifier('app',key), label, exe, aumid, shortcut, distinctShortcut,
    publisher: typeof raw.publisher === 'string' ? raw.publisher.slice(0,200) : '', method: typeof raw.method === 'string' ? raw.method.slice(0,32) : '',
    logo: localPath(raw.logo), available: raw.available !== false };
}
function source(raw) {
  if (typeof raw === 'string') raw = { url: raw };
  if (!raw || typeof raw !== 'object') return null;
  const type = raw.type || (raw.url ? 'website' : '');
  let item, key;
  if (type === 'website') {
    const url = Links.normalize(raw.url);
    if (!url) return null;
    item = { type, url }; key = url;
  } else if (type === 'app' || type === 'application') {
    const app = application(raw.app || { ...raw, exe: raw.exe || raw.path, label: raw.name || raw.label });
    if (!app) return null;
    item = { type: 'app', app }; key = app.id;
  } else if (type === 'file' || type === 'folder') {
    const location = localPath(raw.path);
    if (!location) return null;
    item = { type, path: location }; key = pathKey(location);
  } else return null;
  return { ...item, id: identifier(item.type, key), addedAt: Math.max(0, Number(raw.addedAt) || 0) };
}
function unique(rows, parse) {
  const map = new Map();
  for (const raw of Array.isArray(rows) ? rows : []) {
    const item = parse(raw);
    if (item && !map.has(item.id)) map.set(item.id, item);
  }
  return [...map.values()];
}
function addSources(task, raw) {
  const old = task.sources || [];
  task.sources = unique(old.concat(raw), source);
  return task.sources.length - old.length;
}
module.exports = { localPath, isRemote, pathKey, application, source, unique, addSources };

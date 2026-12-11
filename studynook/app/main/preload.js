/* ============================================================
   StudyNook · preload.js — the ONLY bridge between the UI and
   the engine. Exposes a tiny, whitelisted API as `window.nook`.
   (contextIsolation: on, nodeIntegration: off → safe)
   ============================================================ */
'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

// Commands the UI may send → main process
const INVOKE = new Set([
  'get-snapshot',
  'session:start', 'session:pause', 'session:resume', 'session:skip', 'session:stop',
  'settings:set', 'profile:set', 'pet:rename', 'pet:pet',
  'catalog:list', 'catalog:refresh', 'catalog:browse', 'catalog:icon', 'apps:addDiscovered',
  'tasks:addApplications', 'tasks:pickPaths', 'tasks:dropPaths', 'tasks:locateSource', 'tasks:openSource', 'tasks:sourceInfo',
  'tasks:add', 'tasks:toggle', 'tasks:complete', 'tasks:remove', 'tasks:addSource', 'tasks:removeSource', 'open:url', 'app:openReleases',
  'subjects:set', 'notes:add', 'notes:save', 'notes:remove',
  'notes:attach', 'notes:attachPaths', 'notes:openAttachment', 'notes:removeAttachment',
  'data:backupNow', 'data:openBackups', 'data:openSounds', 'sound:get',
  'apps:add', 'apps:remove', 'apps:toggle', 'apps:addCatalog', 'apps:scan',
  'apps:previewAllow', 'apps:killNow', 'lists:loosenStart',
  'sites:set', 'guardian:pause', 'ext:detect',
  'data:export', 'data:exportFile', 'data:import', 'data:importFile', 'data:reset', 'data:openFolder',
  'ambient:minute', 'onboarding:done', 'iron:passed',
  'win:min', 'win:close', 'win:show-main',
  'reminder:allowOnce', 'reminder:killNow', 'reminder:dismiss'
]);

// Synchronous calls, used only while the window is closing: an async save could still be in flight
// when the process exits, so these block until main has written the data to disk.
const SYNC = new Set(['notes:saveNow']);

// Events the UI may listen to ← main process
const ON = new Set([
  'snapshot', 'tick', 'session-event', 'reward', 'guard', 'reminder', 'ext-status', 'iron-gate',
  'close-blocked', 'data-blocked', 'list-frozen', 'toast'
]);

contextBridge.exposeInMainWorld('nook', {
  invoke: (channel, payload) => {
    if (!INVOKE.has(channel)) return Promise.reject(new Error('Blocked channel: ' + channel));
    return ipcRenderer.invoke(channel, payload);
  },
  on: (channel, cb) => {
    if (!ON.has(channel)) return () => {};
    const listener = (_e, data) => cb(data);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
  sendSync: (channel, payload) => (SYNC.has(channel) ? ipcRenderer.sendSync(channel, payload) : null),
  // Dropped files only expose their path through webUtils (Electron 32+). Used to attach PDFs by drag and drop.
  pathForFile: (file) => { try { return webUtils.getPathForFile(file); } catch (e) { return ''; } }
});

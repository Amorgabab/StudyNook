'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store } = require('../app/main/store.js');
const { SessionEngine } = require('../app/main/session.js');
const { registerIpc } = require('../app/main/ipc.js');

/* A fake Electron + the live objects ipc.js expects, around a real Store in a temp folder. */
function rig(configure) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nook-ipc-'));
  const store = new Store(path.join(dir, 'data.json'));
  const session = new SessionEngine({ getSettings: () => store.data.settings.timer, onPhaseEnd: () => {}, onState: () => {} });
  const handlers = new Map();
  const syncHandlers = new Map();
  const sent = [];
  const guardian = { pauseFor: () => true, _loop: () => {}, previewAllowlist: async () => [], killNow: async () => 0, allowOnce: () => true, pausedMinLeft: () => 0, isArmed: () => false, pendingReminder: null };
  const ctx = {
    ipcMain: { handle: (ch, fn) => handlers.set(ch, fn), on: (ch, fn) => syncHandlers.set(ch, fn) },
    shell: { openPath: () => {}, openExternal: () => {} },
    store, session, guardian, server: { error: null },
    DATA_DIR: dir, SOUNDS_DIR: path.join(dir, 'sounds'), EXT_DIR: path.join(__dirname, '..', 'extension'),
    app: { isPackaged: false }, nativeTheme: { shouldUseDarkColors: false },
    extConnected: false, gateCleared: false,
    T: (k) => k, broadcast: (ch, p) => sent.push([ch, p]), pushSnapshot: () => {}, addFeed: () => {},
    grantXp: () => [], sendRewardEvents: () => {}, grantAchievements: () => [], writeBackup: () => 'backup.json',
    applyLoginItem: () => {}, buildTrayMenu: () => {}, hideReminderWindow: () => {}, win: () => null,
    snapshotFor: () => ({ ok: 'snapshot' })
  };
  if (configure) configure(ctx);
  registerIpc(ctx);
  const call = (ch, payload) => handlers.get(ch)({ sender: 'x' }, payload);   // Electron passes (event, payload)
  // ipcRenderer.sendSync: the handler sets event.returnValue
  const callSync = (ch, payload) => { const e = { sender: 'x', returnValue: undefined }; syncHandlers.get(ch)(e, payload); return e.returnValue; };
  return { ctx, handlers, syncHandlers, call, callSync, sent, store, session };
}

module.exports = { rig };

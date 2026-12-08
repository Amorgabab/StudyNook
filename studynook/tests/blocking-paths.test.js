/* Path-picked app entries must never block less than a name entry would. */
'use strict';
const assert = require('node:assert/strict');
const { chooseTargets } = require('../app/main/planner.js');
const { presetForProcesses } = require('../app/shared/catalog.js');

const SQ = 'C:\\Users\\u\\AppData\\Local\\Discord\\app-1.0.9200\\Discord.exe';
const row = (pid, exe, name = 'Discord.exe') => ({ pid, name, norm: name.toLowerCase().replace(/\.exe$/, ''), exe, hasWindow: true });
const entry = (paths) => ({ label: 'Discord', procs: ['discord'], paths, enabled: true });
const pids = (t) => t.map((x) => x.pid);

suite('blocking · path-picked entries', () => {
  test('a blocked app whose path cannot be read (elevated, fallback list) is still blocked by name', () => {
    assert.deepEqual(pids(chooseTargets([row(1, null)], { mode: 'block', block: [entry([SQ])], allow: [] })), [1]);
  });
  test('an update into a new version folder does not free a blocked app', () => {
    assert.deepEqual(pids(chooseTargets([row(2, SQ.replace('9200', '9201'))], { mode: 'block', block: [entry([SQ])], allow: [] })), [2]);
    const store = 'C:\\Program Files\\WindowsApps\\5319275A.WhatsAppDesktop_2.2440.9.0_x64__cv1g1gvanyjgm\\WhatsApp.exe';
    const e = { label: 'WhatsApp', procs: ['whatsapp'], paths: [store], enabled: true };
    assert.deepEqual(pids(chooseTargets([row(3, store.replace('2.2440.9.0', '2.2450.6.0'), 'WhatsApp.exe')], { mode: 'block', block: [e], allow: [] })), [3]);
  });
  test('an update does not close an allowed app; another install of the same name still closes', () => {
    const o = { mode: 'allow', block: [], allow: [entry([SQ])], requireWindow: true };
    assert.deepEqual(pids(chooseTargets([row(4, SQ.replace('9200', '9201'))], o)), []);
    assert.deepEqual(pids(chooseTargets([row(5, 'D:\\Portable\\Discord.exe')], o)), [5]);
  });
  test('an entry whose paths were all dropped falls back to its names', () => {
    assert.deepEqual(pids(chooseTargets([row(6, 'C:\\Games\\Discord.exe')], { mode: 'block', block: [entry([])], allow: [] })), [6]);
  });
  test('a typed name becomes a preset only when the preset blocks that name on this platform', () => {
    assert.equal(presetForProcesses(['java'], 'win'), null);
    assert.equal(presetForProcesses(['discord.exe'], 'win').id, 'discord');
  });
});

suite('blocking · presets never reach unrelated programs', () => {
  const { sanitizeData } = require('../app/main/store.js');
  const catalog = require('../app/shared/catalog.js');
  test('a generic name (javaw, agent, python...) never becomes a whole preset', () => {
    for (const n of ['javaw', 'agent', 'python', 'microsoft.media.player']) assert.equal(presetForProcesses([n], 'win'), null);
    assert.equal(presetForProcesses(['steam'], 'win').id, 'steam');
  });
  test('Battle.net no longer closes every agent.exe, Netflix no longer closes Media Player, old saved presets included', () => {
    const byId = (id) => catalog.DISTRACTION_CATALOG.find((x) => x.id === id).procs.win;
    assert.equal(byId('battlenet').includes('agent'), false);
    assert.equal(byId('netflix').includes('microsoft.media.player'), false);
    const d = sanitizeData({ apps: { block: [{ label: 'Battle.net', catalogId: 'battlenet', procs: ['battle.net', 'agent'] }, { label: 'My agent', procs: ['agent'] }], allow: [] } });
    assert.deepEqual(d.apps.block.map((e) => e.procs), [['battle.net'], ['agent']]);   // a name you typed yourself stays
  });
});

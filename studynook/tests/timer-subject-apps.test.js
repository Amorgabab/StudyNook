'use strict';
const assert = require('node:assert/strict');
const { rig } = require('./ipc-fixture.js');
const { Store } = require('../app/main/store.js');
const { SessionEngine } = require('../app/main/session.js');
const { SUBJECT_COLORS, subjectColor } = require('../app/shared/uiprefs.js');
const { presetForProcesses } = require('../app/shared/catalog.js');

suite('Planned sessions, subject colors, and executable presets', () => {
  test('two four-round Pomodoros finish after eight focus rounds with long breaks at four and eight', async () => {
    const { call, store, session } = rig();
    store.data.settings.timer.rounds = 4;
    const task = await call('tasks:add', { text: 'Read', kind: 'pomodoro', est: 2 });
    const state = await call('session:start', { taskId: task.id, mode: 'free', useTaskTime: true });
    assert.equal(state.rounds, 8);
    for (let round = 1; round <= 8; round++) {
      assert.equal(session.publicState().phase, 'focus');
      assert.equal(session._endPhase(true).phase, round % 4 ? 'short' : 'long');
      session._endPhase(true);
    }
    assert.equal(session.publicState().active, false);
    assert.equal(store.data.settings.timer.rounds, 4);
  });

  test('a partially completed task resumes on its remaining set boundary after recovery', async () => {
    const { call, store, session } = rig();
    store.data.settings.timer.rounds = 4;
    const task = await call('tasks:add', { text: 'Revise', kind: 'pomodoro', est: 2 });
    task.pomosDone = 3;
    await call('session:start', { taskId: task.id, useTaskTime: true });
    const recovered = new SessionEngine(session.hooks);
    recovered.restore(session.persistState());
    assert.equal(recovered.publicState().rounds, 5);
    assert.equal(recovered._endPhase(true).phase, 'long');
    recovered.stop({ abandon: true });
    session.stop({ abandon: true });
  });

  test('selecting a task preserves manual duration until its time is applied', async () => {
    const { call, session } = rig();
    const task = await call('tasks:add', { text: 'Review', kind: 'free', min: 40 });
    const manual = await call('session:start', { taskId: task.id, mode: 'free', freeMin: 15 });
    assert.equal(manual.totalSec, 15 * 60);
    session.stop({ abandon: true });
    const applied = await call('session:start', { taskId: task.id, mode: 'pomodoro', useTaskTime: true });
    assert.equal(applied.mode, 'free');
    assert.equal(applied.totalSec, 40 * 60);
    session.stop({ abandon: true });
  });

  test('chosen subject colors survive an edit, reload, and legacy list updates', async () => {
    const { call, store, ctx } = rig();
    const name = 'Astronomy';
    await call('subjects:set', { action: 'add', name, color: SUBJECT_COLORS[1] });
    assert.equal(subjectColor(name, store.data.subjectColors), SUBJECT_COLORS[1]);
    await call('subjects:set', { action: 'color', name, color: SUBJECT_COLORS[4] });
    await call('subjects:set', { list: [name, 'Math'] });
    await call('subjects:set', { action: 'color', name, color: 'invalid' });
    store.saveNow();
    const reopened = new Store(require('node:path').join(ctx.DATA_DIR, 'data.json'));
    assert.equal(subjectColor(name, reopened.data.subjectColors), SUBJECT_COLORS[4]);
    assert.ok(SUBJECT_COLORS.includes(subjectColor('Math', {})));
  });

  test('typed executables match the intended preset once and mixed process lists stay custom', async () => {
    const { call, store } = rig();
    store.data.apps.block = [];
    const auto = await call('apps:add', { list: 'block', label: 'DISCORD.EXE', procs: ['DISCORD.EXE'] });
    const picked = await call('apps:addCatalog', { list: 'block', id: 'discord' });
    assert.equal(auto.id, picked.id);
    assert.equal(auto.label, 'Discord');
    assert.equal(store.data.apps.block.length, 1);
    assert.equal(presetForProcesses(['RiotClientServices.exe']), null);
    assert.equal(presetForProcesses(['Discord.exe', 'Code.exe']), null);
    const custom = await call('apps:add', { list: 'block', label: 'Custom editor', procs: ['editor.exe'] });
    assert.deepEqual(custom.procs, ['editor']);
    assert.equal(custom.catalogId, undefined);
  });
});

'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { rig } = require('./ipc-fixture');
const { Store, defaultData, sanitizeData } = require('../app/main/store');
const { source, application } = require('../app/main/source-data');
const { ApplicationCatalog, mergeCatalog } = require('../app/main/application-catalog');
const { chooseTargets } = require('../app/main/planner');
const { Guardian } = require('../app/main/guardian');
const progress = require('../app/shared/task-progress');
const links = require('../app/shared/links');
const rules = require('../extension/rules');

function fixture() {
  let catalog;
  const picks = [], launches = [], options = [];
  const r = rig(ctx => {
    ctx.dialog = { showOpenDialog: async (_w, opts) => {
      options.push(opts);
      const files = picks.shift();
      return { canceled: !files, filePaths: files || [] };
    } };
    ctx.shell = { openPath: async p => { launches.push(p); return ''; }, openExternal: async p => { launches.push(p); } };
    ctx.openPackage = async id => { launches.push(id); };
    ctx.associatedExe = async () => 'C:\\Study\\Reader.exe';
    catalog = new ApplicationCatalog(ctx,async () => []);
    ctx.applicationCatalog = catalog;
  });
  const add = async (text = 'Review') => (await r.call('tasks:add',{ text, kind: 'free', min: 25 })).id;
  function file(name) { const p = path.join(r.ctx.DATA_DIR,name); fs.writeFileSync(p,'test fixture'); return p; }
  return { ...r, add, file, catalog, picks, launches, options };
}

suite('Task progress and compatibility', () => {
  test('old tasks retain their IDs, dates, subjects, completion, Pomodoros and sources through two migrations', () => {
    const d = defaultData();
    d.tasks = [{ id: 'old', text: 'Notes', date: '2025-07-15', subject: 'History', done: true,
      pomosDone: 2, est: 4, min: 45, sources: ['Example.org',{ url: 'https://example.org/', addedAt: 9 },
        { type: 'application', name: 'Reader', path: 'C:\\Study\\Reader.exe' },{ type: 'file', path: 'C:\\Notes\\week.a1' }] }];
    d.sessions = [{ taskId:'old', min: 6 },{ taskId:'old', min: 3, completed:false },{ taskId:'other', min: 30 }];
    sanitizeData(d);
    const first = JSON.parse(JSON.stringify(d.tasks[0]));
    assert.deepEqual([first.id,first.subject,first.date,first.done,first.pomosDone,first.studiedMin,first.kind],
      ['old','History','2025-07-15',true,2,9,'free']);
    assert.deepEqual(first.sources.map(s => s.type),['website','app','file']);
    d.sessions = []; sanitizeData(d);
    assert.deepEqual(d.tasks[0],first);
  });
  test('free-time credit includes completed and partial focus, excludes breaks, and caps just the bar', () => {
    const t = { id:'a', kind:'free', min:10 };
    progress.credit(t,{ phase:'break', minutes:45 });
    progress.credit(t,{ phase:'focus', mode:'free', completed:false, minutes:4 });
    const s = { taskId:'a', phase:'focus', active:true, totalSec:600, remainingSec:420 };
    assert.deepEqual(progress.measure(t,s),{free:true,goal:10,actual:7,percent:70});
    assert.equal(progress.measure(t,{...s,taskId:'b'}).actual,4);
    progress.credit(t,{phase:'focus',mode:'free',completed:true,minutes:10});
    assert.deepEqual(progress.measure(t),{free:true,goal:10,actual:14,percent:100});
  });
  test('Pomodoro progress counts completed rounds and survives switching pages or reloading', async () => {
    const r = fixture();
    const t = await r.call('tasks:add',{ text:'Theory', kind:'pomodoro', est:1 });   // one Pomodoro = one set of the 4 default rounds
    for (const [mode,completed] of [['free',true],['pomodoro',false],['pomodoro',true]]) {
      progress.credit(t,{phase:'focus',minutes:10,mode,completed});
    }
    r.store.saveNow();
    assert.deepEqual(progress.measure(new Store(r.store.file).data.tasks[0]),{free:false,goal:4,actual:1,percent:25});
    assert.equal(progress.measure({kind:'pomodoro',est:0,pomosDone:0}).percent,0);
  });
  test('valid websites are normalized and local paths, credentials, controls and non-web schemes are rejected', () => {
    assert.equal(links.normalize('Example.org:8443/handout?q=3#top'),'https://example.org:8443/handout?q=3#top');
    for (const s of ['javascript:alert(1)','file:///tmp/lesson','https://user@example.org','http://bad host.org','example.org/\u0001','//example.org']) assert.equal(links.normalize(s),'');
  });
  test('web rule exceptions retain their legacy scope and never include files or applications', () => {
    const d = defaultData();
    d.sites.mode = 'block'; d.sites.block = ['example.org/games']; d.tasks = [];
    assert.equal(links.needsGrant(d,'https://example.org/lesson',rules),false);
    assert.equal(links.needsGrant(d,'https://example.org/',rules),true);
    d.tasks = [{sources:[source('https://example.org/lesson'),source({type:'file',path:'C:\\Study\\x.web'})]}];
    assert.deepEqual(rules.studyEntries(d.tasks),['example.org/lesson']);
    assert.equal(links.needsGrant(d,'https://example.org/another',rules),false);
  });
});

suite('Shared Windows application catalog', () => {
  const one = {exe:'C:\\Study\\reader.exe',label:'Reader',method:'StartMenu'};
  const two = {exe:'D:\\Lab\\reader.exe',label:'Lab Reader',method:'Registry'};
  test('providers merge identical executables, keep different paths and preserve shortcut and Store launch identities', () => {
    const pkg = {...one,aumid:'School.Reader_123abc!Reader',method:'Store'};
    const rows = mergeCatalog({StartMenu:[one,{...one,shortcut:'C:\\Start\\Lecture.lnk',distinctShortcut:true}],
      Registry:[two,{exe:'C:\\Study\\uninstall.exe',label:'Uninstall'}], Store:[pkg], Running:[one]},[]);
    assert.equal(rows.length,3);
    assert.deepEqual(new Set(rows.map(x=>x.id)),new Set([application(pkg).id,application(two).id,application({...one,shortcut:'C:\\Start\\Lecture.lnk',distinctShortcut:true}).id]));
    assert.equal(application(pkg).id,application({...pkg,exe:'D:\\Apps\\reader.exe'}).id);
    assert.equal(application(one).id,application({...one,exe:'c:\\STUDY\\READER.EXE'}).id);
  });
  test('concurrent refreshes share one scan, partial providers preserve cached rows, and unrelated providers still update', async () => {
    const r = fixture(), c = r.catalog;
    let calls = 0, pass = 1;
    c.scan = async name => {
      calls++;
      if (name === 'Registry') { if (pass === 2) throw new Error('Unavailable'); return [two]; }
      if (name === 'StartMenu') return pass === 1 ? [one] : Object.assign([],{partial:true});
      if (name === 'Store' && pass === 2) return [{aumid:'School.Reader_123abc!Other',label:'Another app'}];
      return [];
    };
    const [a,b] = await Promise.all([c.refresh(),c.refresh()]);
    assert.equal(calls,4); assert.deepEqual(a.rows,b.rows); assert.equal(a.rows.length,2);
    pass = 2;
    const partial = await c.refresh();
    assert.equal(partial.rows.length,3);
    assert.deepEqual(partial.failed.sort(),['Registry','StartMenu']);
    const cached = await new ApplicationCatalog(r.ctx).snapshot();
    assert.deepEqual(cached.rows,partial.rows); assert.equal(cached.stale,false);
  });
  test('manual browsing shares app identity between a task, a blocking list and the persistent catalog', async () => {
    const r = fixture(), id = await r.add(), exe = r.file('Preview Tool.exe');
    r.picks.push([exe]);
    const [a] = await r.call('catalog:browse');
    assert.equal((await r.call('tasks:addApplications',{id,appIds:[a.id]})).added,1);
    assert.equal((await r.call('tasks:addApplications',{id,appIds:[a.id]})).duplicates,1);
    assert.equal((await r.call('apps:addDiscovered',{list:'block',appIds:[a.id]})).added,1);
    assert.equal((await r.call('apps:addDiscovered',{list:'block',appIds:[a.id]})).added,0);
    r.store.saveNow();
    const data = new Store(r.store.file).data;
    assert.equal(data.tasks[0].sources[0].app.id,a.id);
    assert.equal(data.apps.block.at(-1).catalogId,a.id);
    assert.deepEqual(data.apps.block.at(-1).paths,[exe]);
    fs.unlinkSync(exe);
    await r.catalog.refresh();
    assert.equal((await r.catalog.find(a.id)).available,false);
    assert.equal((await r.call('tasks:sourceInfo',{id,sourceId:data.tasks[0].sources[0].id})).missing,true);
  });
  test('an app with just a Store identity can launch, but adding it as a process rule requires a known executable', async () => {
    const r = fixture(), id = await r.add(), row = application({label:'Course App',aumid:'School.Course_abc123!App'});
    r.catalog.scan = async k => k === 'Store' ? [row] : [];
    await r.catalog.refresh(); await r.call('tasks:addApplications',{id,appIds:[row.id]});
    assert.equal((await r.call('apps:addDiscovered',{list:'block',appIds:[row.id]})).error,'identity');
    const src = r.store.data.tasks[0].sources[0];
    assert.equal((await r.call('tasks:openSource',{id,sourceId:src.id})).ok,true);
    assert.deepEqual(r.launches,[row.aumid]);
  });
});

suite('Local task sources and existing focus restrictions', () => {
  test('multi-file and folder pickers, drops, duplicates, open, remove, and restart use the stored reference', async () => {
    const r = fixture(), id = await r.add(), a = r.file('Chapter.pdf'), b = r.file('raw.unknown'), dir = path.join(r.ctx.DATA_DIR,'Folder');
    fs.mkdirSync(dir); r.picks.push([a,b],[dir],null);
    assert.equal((await r.call('tasks:pickPaths',{id})).added,2);
    assert.deepEqual(r.options[0],{properties:['openFile','multiSelections']});
    assert.equal((await r.call('tasks:pickPaths',{id,folder:true})).added,1);
    assert.equal((await r.call('tasks:pickPaths',{id})).canceled,true);
    const drop = await r.call('tasks:dropPaths',{id,paths:[a,b,dir,path.join(dir,'gone')]});
    assert.deepEqual([drop.added,drop.duplicates,drop.unavailable],[0,3,1]);
    const rows = r.store.data.tasks[0].sources;
    assert.deepEqual(rows.map(s=>s.type),['file','file','folder']);
    await r.call('tasks:openSource',{id,sourceId:rows[1].id,path:'unrelated'});
    await r.call('tasks:openSource',{id,sourceId:rows[2].id});
    assert.deepEqual(r.launches,[b,dir]);
    await r.call('tasks:removeSource',{id,sourceId:rows[0].id}); r.store.saveNow();
    assert.deepEqual(new Store(r.store.file).data.tasks[0].sources.map(s=>s.path),[b,dir]);
    assert.ok(fs.existsSync(a));
  });
  test('missing sources can be located, reject duplicates, and survive an intervening deletion', async () => {
    const r = fixture(), id = await r.add(), old = r.file('old.txt'), other = r.file('other.txt');
    await r.call('tasks:dropPaths',{id,paths:[old,other]});
    const sourceId = r.store.data.tasks[0].sources[0].id, params = {id,sourceId};
    fs.unlinkSync(old);
    assert.equal((await r.call('tasks:openSource',params)).error,'missing');
    assert.equal((await r.call('tasks:sourceInfo',params)).missing,true);
    const next = r.file('moved.newtype');
    r.picks.push(null,[other],[next]);
    assert.equal((await r.call('tasks:locateSource',params)).canceled,true);
    assert.equal((await r.call('tasks:locateSource',params)).error,'duplicate');
    assert.equal((await r.call('tasks:locateSource',params)).ok,true);
    assert.equal(r.store.data.tasks[0].sources[0].path,next);
    assert.equal((await r.call('tasks:openSource',params)).error,'gone');
    r.ctx.dialog.showOpenDialog = async () => { await r.call('tasks:remove',{id}); return {filePaths:[next]}; };
    assert.equal((await r.call('tasks:pickPaths',{id})).error,'gone');
  });
  test('attaching a file or app never grants permission in either guard mode', async () => {
    const r = fixture(), id = await r.add(), pdf = r.file('Study.pdf');
    await r.call('tasks:dropPaths',{id,paths:[pdf]});
    const params = {id,sourceId:r.store.data.tasks[0].sources[0].id};
    const entry = {label:'Reader',procs:['reader'],paths:['C:\\Study\\Reader.exe'],enabled:true};
    r.ctx.guardian.isArmed = () => true;
    r.store.data.apps.block = [entry]; r.store.data.settings.guardian.mode = 'block';
    assert.equal((await r.call('tasks:openSource',params)).error,'restricted');
    r.store.data.settings.guardian.mode = 'allow'; r.store.data.apps.allow = [{...entry,paths:['D:\\Other\\Reader.exe']}];
    assert.equal((await r.call('tasks:openSource',params)).error,'restricted');
    r.store.data.apps.allow = [entry];
    assert.equal((await r.call('tasks:openSource',params)).ok,true);
    assert.deepEqual(r.launches,[pdf]); assert.equal(r.store.data.apps.block.length,1);
  });
  test('adding or reopening a website during Iron uses the same timed approval as list changes', async () => {
    const r = fixture(), id = await r.add();
    r.store.data.sites.mode = 'allow'; r.store.data.sites.allow = [];
    r.session.isIronFocus = () => true;
    const request = {id,url:'https://course.example/reading'};
    assert.equal(await r.call('tasks:addSource',request),false);
    const g = await r.call('lists:loosenStart');
    assert.equal(await r.call('tasks:addSource',{...request,grant:g.token}),false);
    const now = Date.now;
    try { Date.now = () => now() + 120000; assert.equal(await r.call('tasks:addSource',{...request,grant:g.token}),true); }
    finally { Date.now = now; }
    assert.equal(await r.call('tasks:addSource',{id,url:'https://other.example',grant:g.token}),false);
    r.store.data.tasks[0].done = true;
    assert.equal(await r.call('tasks:toggle',{id}),false);
    r.session.isIronFocus = () => false;
    assert.equal(await r.call('tasks:toggle',{id}),true);
  });
  test('same-name processes keep their exact identities at scan time and on a fresh verification', async () => {
    const entry = {label:'Chosen',procs:['reader'],paths:['C:\\Study\\Reader.exe'],enabled:true};
    const files = ['C:\\Study\\reader.exe','D:\\Different\\reader.exe'];
    const rows = files.map((exe,i)=>({pid:9000+i,name:'Reader.exe',norm:'reader',exe,hasWindow:true}));
    assert.deepEqual(chooseTargets(rows,{mode:'block',block:[entry]}).map(v=>v.pid),[9000]);
    assert.deepEqual(chooseTargets(rows,{mode:'allow',allow:[entry]}).map(v=>v.pid),[9001]);
    const r = fixture(), calls = [];
    r.store.data.apps.block = [entry]; r.store.data.settings.guardian.mode = 'block';
    const g = new Guardian({store:r.store,session:r.session,platform:'win32',onEvent:()=>{},
      listProcesses:async()=>[{...rows[1],pid:9000}],killProcess:async pid=>{calls.push(pid);return true;}});
    g.isArmed = () => true;
    assert.deepEqual(await g._close(['reader'],[9000],true),{closed:0,failed:[]});
    assert.deepEqual(calls,[]);
  });
});

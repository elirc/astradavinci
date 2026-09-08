import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';
import { Store,atomicJson,assetDiskName } from '../server/store.mjs';
import { importArchive,ARCHIVE_LIMITS } from '../server/archive.mjs';

async function fixture(t) {
  const parent=path.resolve(os.tmpdir()),root=await fs.mkdtemp(path.join(parent,'astradavinci-storage-'));
  const store=new Store(root);await store.init(false);
  t.after(async()=>{assert.equal(path.dirname(path.resolve(root)),parent);assert.ok(path.basename(root).startsWith('astradavinci-storage-'));await fs.rm(root,{recursive:true,force:true});});
  return {store,root};
}
function zipBytes(files) {
  const local=[],central=[];let offset=0;
  for(const file of files) {
    const name=Buffer.from(file.name),bytes=Buffer.from(file.bytes??''),size=file.size??bytes.length;
    const header=Buffer.alloc(30);header.writeUInt32LE(0x04034b50);header.writeUInt16LE(20,4);header.writeUInt16LE(file.method??0,8);header.writeUInt32LE(crc32(bytes),14);header.writeUInt32LE(bytes.length,18);header.writeUInt32LE(size,22);header.writeUInt16LE(name.length,26);
    local.push(header,name,bytes);
    const record=Buffer.alloc(46);record.writeUInt32LE(0x02014b50);record.writeUInt16LE((3<<8)|20,4);record.writeUInt16LE(20,6);record.writeUInt16LE(file.method??0,10);record.writeUInt32LE(crc32(bytes),16);record.writeUInt32LE(bytes.length,20);record.writeUInt32LE(size,24);record.writeUInt16LE(name.length,28);record.writeUInt32LE(file.attrs??0,38);record.writeUInt32LE(offset,42);central.push(record,name);offset+=header.length+name.length+bytes.length;
  }
  const records=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(records.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,records,end]);
}
async function archive(root,files,name='restore.zip') {const target=path.join(root,name);await fs.writeFile(target,zipBytes(files));return target;}
async function withAsset(store) {
  let project=await store.create({title:'Original documentary'});
  const bytes=Buffer.from('preserved camera original'),asset={id:'original-media',sceneId:'',kind:'video',filename:'camera.mov',mime:'video/quicktime',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),createdAt:new Date().toISOString()};
  await fs.mkdir(path.join(store.dir(project.id),'assets'));await fs.writeFile(path.join(store.dir(project.id),'assets',assetDiskName(asset)),bytes);
  project=await store.mutate(project.id,p=>({...p,assets:[asset]}));
  return {project,asset:project.assets[0],bytes};
}
const manifestEntries=(project,asset,bytes)=>[{name:'project.json',bytes:JSON.stringify({...project,assets:[{...asset,relativePath:`assets/${assetDiskName(asset)}`} ]})},{name:`assets/${assetDiskName(asset)}`,bytes}];

// These tests exercise persisted state and adverse input, not just helper output.
test('durable JSON replacement leaves readable latest contents and no temporary files',async t=>{
  const {root}=await fixture(t),file=path.join(root,'state','value.json');
  await atomicJson(file,{revision:1});await atomicJson(file,{revision:2,value:'edited'});
  assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')),{revision:2,value:'edited'});
  assert.deepEqual(await fs.readdir(path.dirname(file)),['value.json']);
});

test('v1 projects normalize to v2 in memory and migrate only on the next real save',async t=>{
  const {store}=await fixture(t),project=await store.create({title:'Legacy film'});
  const legacy={...project,schemaVersion:1};delete legacy.production;delete legacy.publishing;delete legacy.reviewNotes;
  await atomicJson(path.join(store.dir(project.id),'project.json'),legacy);
  const normalized=await store.read(project.id);assert.equal(normalized.schemaVersion,2);assert.equal(normalized.production.phase,'idea');assert.equal(normalized.publishing.visibility,'private');
  assert.equal(JSON.parse(await fs.readFile(path.join(store.dir(project.id),'project.json'),'utf8')).schemaVersion,1);
  const saved=await store.save(project.id,{...normalized,title:'Migrated film'});assert.equal(saved.revision,1);assert.equal(saved.schemaVersion,2);
});

test('all manifest mutations have bounded revision history and stale concurrent writes do not create revisions',async t=>{
  const {store}=await fixture(t);let project=await store.create({title:'History film'});
  project=await store.save(project.id,{...project,title:'Script approved'});
  project=await store.mutate(project.id,p=>({...p,notes:'Asset import or AI edit'}));
  let history=await store.history(project.id);assert.deepEqual(history.map(entry=>entry.revision),[2,1,0]);assert.equal(history[1].title,'Script approved');assert.equal(history[0].assetCount,0);
  const results=await Promise.allSettled(['A','B'].map(title=>store.save(project.id,{...project,title})));
  assert.equal(results.filter(result=>result.status==='fulfilled').length,1);assert.equal(results.find(result=>result.status==='rejected').reason.status,409);
  assert.deepEqual((await store.history(project.id)).map(entry=>entry.revision),[3,2,1,0]);
  for(let index=0;index<53;index++)project=await store.mutate(project.id,p=>({...p,notes:`Edit ${index}`}));
  history=await store.history(project.id);assert.equal(history.length,50);assert.equal(history[0].revision,56);assert.equal(history.at(-1).revision,7);
  assert.equal((await fs.readdir(path.join(store.dir(project.id),'history'))).length,49);
  assert.equal(JSON.parse(await fs.readFile(path.join(store.dir(project.id),'project.json.bak'),'utf8')).revision,55);
  const reopened=new Store(store.root);await reopened.init(false);assert.deepEqual(await reopened.history(project.id),history);
});

test('restoring a revision creates a new revision, guards stale writers, and preserves later original media',async t=>{
  const {store}=await fixture(t);const {project,asset,bytes}=await withAsset(store);
  const restored=await store.restore(project.id,0,project.revision);assert.equal(restored.revision,2);assert.deepEqual(restored.assets,[]);
  assert.deepEqual(await fs.readFile(path.join(store.dir(project.id),'assets',assetDiskName(asset))),bytes);
  await assert.rejects(store.restore(project.id,1,project.revision),error=>error.status===409);
  const recovered=await store.restore(project.id,1,restored.revision);assert.equal(recovered.revision,3);assert.equal(recovered.assets[0].id,asset.id);
  await fs.writeFile(path.join(store.dir(project.id),'assets',assetDiskName(asset)),Buffer.alloc(bytes.length));
  await assert.rejects(store.restore(project.id,1,recovered.revision),/checksum/);
  assert.equal((await store.read(project.id)).revision,3);
});

test('restore rejects missing media before changing the current manifest',async t=>{
  const {store}=await fixture(t);const {project,asset}=await withAsset(store);
  await fs.rename(path.join(store.dir(project.id),'assets',assetDiskName(asset)),path.join(store.dir(project.id),'assets','temporarily-offline.mov'));
  await assert.rejects(store.restore(project.id,project.revision,project.revision),/missing/);
  assert.deepEqual(await store.read(project.id),project);
});

test('restore rejects dangling media selections in a history snapshot',async t=>{
  const {store}=await fixture(t);let project=await store.create({title:'Referenced film'});
  project=await store.save(project.id,{...project,notes:'A later valid revision'});
  const snapshot=path.join(store.dir(project.id),'history','0.json');
  const prior=JSON.parse(await fs.readFile(snapshot,'utf8'));
  prior.publishing.thumbnailAssetId='missing-thumbnail';await atomicJson(snapshot,prior);
  await assert.rejects(store.restore(project.id,0,project.revision),error=>error.status===409);
  assert.deepEqual(await store.read(project.id),project);
});

test('changing final media invalidates viewing checks while restoring reviewed history preserves them',async t=>{
  const {store}=await fixture(t);let {project,asset,bytes}=await withAsset(store);
  const alternate={...asset,id:'alternate-render',filename:'alternate.mov'};
  const cover={...asset,id:'cover-image',kind:'image',filename:'cover.png',mime:'image/png'};
  for(const item of [alternate,cover])await fs.writeFile(path.join(store.dir(project.id),'assets',assetDiskName(item)),bytes);
  project=await store.mutate(project.id,p=>({...p,assets:[...p.assets,alternate,cover],publishing:{...p.publishing,renderAssetId:asset.id}}));
  project=await store.save(project.id,{...project,publishing:{...project.publishing,checks:{watchedExport:true,audioChecked:true,thumbnailChecked:true}}});
  const reviewedRevision=project.revision;
  project=await store.save(project.id,{...project,publishing:{...project.publishing,renderAssetId:alternate.id}});
  assert.deepEqual(project.publishing.checks,{});
  project=await store.restore(project.id,reviewedRevision,project.revision);
  assert.equal(project.publishing.renderAssetId,asset.id);assert.equal(project.publishing.checks.watchedExport,true);
  project=await store.mutate(project.id,p=>({...p,publishing:{...p.publishing,thumbnailAssetId:cover.id}}));
  assert.equal(project.publishing.checks.watchedExport,true);assert.equal(project.publishing.checks.thumbnailChecked,false);
  project=await store.mutate(project.id,p=>({...p,publishing:{...p.publishing,renderAssetId:alternate.id}}));
  assert.deepEqual(project.publishing.checks,{});
});

test('oversized accumulated metadata is rejected before creating a new revision',async t=>{
  const {store}=await fixture(t),project=await store.create({title:'Size guard'});
  const source='x'.repeat(20000),assets=Array.from({length:450},(_,index)=>({id:`asset-${index}`,sceneId:'',kind:'video',filename:'original.mov',mime:'video/quicktime',size:1,source,createdAt:new Date().toISOString()}));
  await assert.rejects(store.mutate(project.id,p=>({...p,assets})),error=>error.status===413);
  assert.deepEqual(await store.read(project.id),project);
  assert.deepEqual((await store.history(project.id)).map(entry=>entry.revision),[0]);
});

test('asset attribution can be corrected without permitting changes to its file identity',async t=>{
  const {store}=await fixture(t);let {project,asset}=await withAsset(store);
  project=await store.save(project.id,{...project,assets:[{...asset,source:'Recorded on location',license:'Original camera footage; permission documented',prompt:'No generation prompt'}]});
  assert.equal(project.assets[0].source,'Recorded on location');assert.equal(project.assets[0].sha256,asset.sha256);
  await assert.rejects(store.save(project.id,{...project,assets:[{...project.assets[0],filename:'different.mov'}]}),/asset import controls/);
  assert.deepEqual(await store.read(project.id),project);
});

test('a corrupt project and corrupt task history do not prevent healthy projects from opening',async t=>{
  const {store}=await fixture(t),bad=await store.create({title:'Recover me'}),healthy=await store.create({title:'Keep working'});
  await fs.writeFile(path.join(store.dir(bad.id),'project.json'),'{interrupted write');
  const jobs=path.join(store.dir(healthy.id),'jobs');await fs.mkdir(jobs);await fs.writeFile(path.join(jobs,'bad-job.json'),'invalid json');
  const reopened=new Store(store.root);await reopened.init();assert.deepEqual((await reopened.list()).map(project=>project.id),[healthy.id]);
  assert.equal(reopened.warnings()[0].id,bad.id);assert.match(reopened.warnings()[0].message,/preserved|unreadable/);
  await assert.rejects(reopened.read(bad.id),error=>error.status===409);assert.equal((await reopened.read(healthy.id)).title,'Keep working');
  assert.equal(await fs.readFile(path.join(store.dir(bad.id),'project.json'),'utf8'),'{interrupted write');
});

test('a portable archive restores validated original media into a new independent project',async t=>{
  const {store,root}=await fixture(t),{project,asset,bytes}=await withAsset(store);
  const original=await store.read(project.id),files=manifestEntries(project,asset,bytes);
  files.push({name:'START-HERE.md',bytes:'Manual editing instructions'},{name:'timeline.fcpxml',bytes:'<fcpxml/>'},{name:'youtube.md',bytes:'Upload notes'},{name:'review-notes.csv',bytes:'time,note'},{name:'production-checklist.md',bytes:'Watch the export'});
  const restored=await importArchive(store,await archive(root,files));
  assert.notEqual(restored.id,project.id);assert.equal(restored.revision,0);assert.equal(restored.assets[0].id,asset.id);assert.equal(restored.assets[0].sha256,asset.sha256);
  assert.deepEqual(await fs.readFile(path.join(store.dir(restored.id),'assets',assetDiskName(asset))),bytes);assert.deepEqual(await store.read(project.id),original);
  assert.equal((await store.list()).length,2);assert.deepEqual(await fs.readdir(path.join(root,'.staging')),[]);
});

test('archives without optional checksums gain verified checksums when restored',async t=>{
  const {store,root}=await fixture(t),{project,asset,bytes}=await withAsset(store),withoutHash={...asset};delete withoutHash.sha256;
  const restored=await importArchive(store,await archive(root,manifestEntries(project,withoutHash,bytes)));
  assert.equal(restored.assets[0].sha256,createHash('sha256').update(bytes).digest('hex'));
});

test('bad checksums, missing media, undeclared files, and unsafe manifest paths are all-or-nothing failures',async t=>{
  const {store,root}=await fixture(t),{project,asset,bytes}=await withAsset(store);
  const failures=[
    manifestEntries(project,{...asset,sha256:'0'.repeat(64)},bytes),
    manifestEntries(project,asset,bytes).slice(0,1),
    [...manifestEntries(project,asset,bytes),{name:'assets/undeclared.mov',bytes:'extra'}],
    [{name:'project.json',bytes:JSON.stringify({...project,assets:[{...asset,relativePath:'../outside.mov'}]})},{name:`assets/${assetDiskName(asset)}`,bytes}],
    manifestEntries(project,{...asset,size:bytes.length+1},bytes),
    manifestEntries(project,{...asset,mime:'text/html'},bytes),
    manifestEntries(project,{...asset,filename:'payload.html',mime:'text/html'},bytes),
    [{name:'project.json',bytes:JSON.stringify({...project,schemaVersion:999})}],
  ];
  for(const [index,files] of failures.entries()) {
    await assert.rejects(importArchive(store,await archive(root,files,`bad-${index}.zip`)),/Cannot restore/);
    assert.deepEqual(await store.read(project.id),project);assert.equal((await store.list()).length,1);
  }
  assert.deepEqual(await fs.readdir(path.join(root,'.staging')),[]);
});

test('ZIP traversal, backslashes, absolute paths, duplicates, case collisions, and symlinks are rejected',async t=>{
  const {store,root}=await fixture(t),project=await store.create({title:'Protected project'}),manifest={name:'project.json',bytes:JSON.stringify(project)};
  const malicious=[
    [{name:'../escape.txt'}], [{name:'assets\\escape.mov'}], [{name:'/absolute.txt'}], [{name:'C:/outside.txt'}],
    [manifest,manifest], [{name:'assets/One.mov'},{name:'assets/one.mov'}],
    [{name:'assets/link.mov',bytes:'../../outside',attrs:(0xa1ff<<16)>>>0}], [{name:'assets/CON.mov'}]
  ];
  for(const [index,files] of malicious.entries())await assert.rejects(importArchive(store,await archive(root,files,`unsafe-${index}.zip`)),/Cannot restore/);
  assert.deepEqual(await store.read(project.id),project);assert.equal((await store.list()).length,1);
});

test('ZIP entry and declared expansion limits are enforced before extraction',async t=>{
  const {store,root}=await fixture(t);
  const tooMany=Array.from({length:ARCHIVE_LIMITS.entries+1},(_,index)=>({name:`file-${index}.txt`}));
  await assert.rejects(importArchive(store,await archive(root,tooMany)),/more than 600/);
  const tooLarge=[{name:'assets/one.mov',size:0xfffffff0,method:8},{name:'assets/two.mov',size:100,method:8}];
  await assert.rejects(importArchive(store,await archive(root,tooLarge)),/4 GiB/);
  await assert.rejects(importArchive(store,await archive(root,[{name:'project.json',size:ARCHIVE_LIMITS.manifestBytes+1,method:8}])),/too large/);
  assert.deepEqual(await store.list(),[]);assert.equal((await fs.readdir(root)).includes('.staging'),false);
});

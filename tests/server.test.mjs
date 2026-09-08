import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { setTimeout as delay } from 'node:timers/promises';
import { createApp } from '../server/app.mjs';

const scene = (id = 'first-shot', extra = {}) => ({
  id, title: 'A small beginning', duration: 2.5, purpose: 'Introduce the seedling',
  narration: 'A little green survived.', visualPrompt: 'A seedling under a warm lamp',
  camera: 'Slow push in', audioNotes: 'Quiet room tone', status: 'planned', lessonId: 'first-cut', ...extra
});
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1kAAAAASUVORK5CYII=', 'base64');

async function fixture(t, options = {}) {
  const tempParent = path.resolve(os.tmpdir());
  const dataRoot = await fs.mkdtemp(path.join(tempParent, 'astradavinci-test-'));
  let runtime, server, base;
  const stop = async () => {
    runtime?.close();
    if (server?.listening) {
      server.closeAllConnections();
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  };
  const reopen = async () => {
    await stop();
    runtime = await createApp({
      dataRoot, seed: false,
      providerRunner: async () => { throw new Error('A test attempted to use a live provider.'); },
      statusReader: async () => [], ...options
    });
    server = http.createServer(runtime.app);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    base = `http://127.0.0.1:${server.address().port}`;
  };
  t.after(async () => {
    await stop();
    assert.equal(path.dirname(path.resolve(dataRoot)), tempParent);
    assert.ok(path.basename(dataRoot).startsWith('astradavinci-test-'));
    await fs.rm(dataRoot, { recursive: true, force: true });
  });
  await reopen();
  const request = (pathname, init) => fetch(`${base}${pathname}`, init);
  const json = async (pathname, { body, ...init } = {}) => {
    const response = await request(pathname, {
      ...init, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...init.headers } })
    });
    return { status: response.status, body: await response.json() };
  };
  const create = async (body = {}) => {
    const response = await json('/api/projects', { method: 'POST', body: { title: 'First film', ...body } });
    assert.equal(response.status, 201);
    return response.body;
  };
  const save = async project => {
    const response = await json(`/api/projects/${project.id}`, { method: 'PUT', body: project });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    return response.body;
  };
  const upload = async (project, { filename = 'seedling.png', bytes = pixel, kind = 'image', sceneId = '' } = {}) => {
    const form = new FormData();
    form.set('file', new Blob([bytes]), filename);
    form.set('kind', kind);
    form.set('sceneId', sceneId);
    form.set('source', 'Original test artwork');
    form.set('license', 'Test fixture');
    return request(`/api/projects/${project.id}/assets`, { method: 'POST', body: form });
  };
  const waitForJob = async (projectId, jobId, status) => {
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      const response = await json(`/api/projects/${projectId}/jobs`);
      assert.equal(response.status, 200);
      const job = response.body.find(item => item.id === jobId);
      if (job?.status === status) return job;
      await delay(20);
    }
    assert.fail(`Task ${jobId} did not reach ${status}`);
  };
  return { dataRoot, reopen, request, json, create, save, upload, waitForJob, get store() { return runtime.store; }, get port() { return server.address().port; } };
}

function unzipEntries(buffer) {
  assert.equal(buffer.readUInt32LE(0), 0x04034b50, 'export starts with a ZIP local file header');
  let end = buffer.length - 22;
  while (end >= Math.max(0, buffer.length - 65557) && buffer.readUInt32LE(end) !== 0x06054b50) end--;
  assert.ok(end >= 0, 'export has a ZIP end-of-central-directory record');
  const count = buffer.readUInt16LE(end + 10), entries = new Map();
  let cursor = buffer.readUInt32LE(end + 16);
  for (let index = 0; index < count; index++) {
    assert.equal(buffer.readUInt32LE(cursor), 0x02014b50);
    const method = buffer.readUInt16LE(cursor + 10), size = buffer.readUInt32LE(cursor + 20);
    const originalSize = buffer.readUInt32LE(cursor + 24), nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30), commentLength = buffer.readUInt16LE(cursor + 32);
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
    const local = buffer.readUInt32LE(cursor + 42);
    assert.equal(buffer.readUInt32LE(local), 0x04034b50);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const compressed = buffer.subarray(start, start + size);
    assert.ok(method === 0 || method === 8, 'ZIP uses a supported standard compression method');
    const content = method === 8 ? inflateRawSync(compressed) : compressed;
    assert.equal(content.length, originalSize, `decompressed size matches for ${name}`);
    entries.set(name, content);
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

test('project edits, scene order, skills, and the prior manifest survive reopening', async t => {
  const f = await fixture(t);
  let project = await f.create({ idea: 'Keep a seedling alive', targetDuration: 60 });
  project = await f.save({ ...project, scenes: [scene(), scene('second-shot', { title: 'The discovery', duration: 3 })], notes: 'Record the narration tomorrow', skills: { keyframes: 'practiced' } });
  project = await f.save({ ...project, scenes: [...project.scenes].reverse() });
  const backup = JSON.parse(await fs.readFile(path.join(f.dataRoot, 'projects', project.id, 'project.json.bak'), 'utf8'));
  assert.equal(backup.revision, 1);
  assert.equal(backup.scenes[0].id, 'first-shot');
  await f.reopen();
  const loaded = await f.json(`/api/projects/${project.id}`);
  assert.equal(loaded.status, 200);
  assert.deepEqual(loaded.body, project);
  const listed = await f.json('/api/projects');
  assert.deepEqual(listed.body.map(item => item.id), [project.id]);
});

test('simultaneous edits from the same revision allow one save and reject the stale one', async t => {
  const f = await fixture(t), project = await f.create();
  const responses = await Promise.all(['Version A', 'Version B'].map(title => f.json(`/api/projects/${project.id}`, { method: 'PUT', body: { ...project, title } })));
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  const winner = responses.find(response => response.status === 200).body;
  assert.equal(winner.revision, 1);
  assert.deepEqual((await f.json(`/api/projects/${project.id}`)).body, winner);
});

test('invalid manifests and repeated scene or asset IDs do not change saved data', async t => {
  const f = await fixture(t), project = await f.create();
  const asset = { id: 'asset-one', sceneId: '', kind: 'image', filename: 'image.png', mime: 'image/png', size: 1, createdAt: new Date().toISOString() };
  const invalid = [
    { ...project, schemaVersion: 99 },
    { ...project, scenes: [scene('bad-duration', { duration: 0 })] },
    { ...project, scenes: [scene(), scene()] },
    { ...project, assets: [asset, asset] }
  ];
  for (const body of invalid) {
    const response = await f.json(`/api/projects/${project.id}`, { method: 'PUT', body });
    assert.equal(response.status, 400, JSON.stringify(response.body));
  }
  assert.deepEqual((await f.json(`/api/projects/${project.id}`)).body, project);
  const form = new FormData();
  form.set('file', new Blob([JSON.stringify({ ...project, schemaVersion: 99 })]), 'project.json');
  assert.equal((await f.request('/api/projects/import', { method: 'POST', body: form })).status, 400);
  assert.equal((await f.json('/api/projects')).body.length, 1);
});

test('uploaded media downloads intact and exports as a readable portable ZIP with exact timings', async t => {
  const f = await fixture(t);
  let project = await f.create();
  project = await f.save({ ...project, scenes: [scene()] });
  const upload = await f.upload(project, { filename: '../../seedling.png', sceneId: 'first-shot' });
  assert.equal(upload.status, 200);
  project = await upload.json();
  const asset = project.assets[0];
  assert.equal(asset.filename, 'seedling.png');
  assert.equal(asset.sceneId, 'first-shot');
  const download = await f.request(`/api/projects/${project.id}/assets/${asset.id}/file`);
  assert.equal(download.status, 200);
  assert.match(download.headers.get('content-type'), /^image\/png/);
  assert.equal(download.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), pixel);

  const exported = await f.request(`/api/projects/${project.id}/export`);
  assert.equal(exported.status, 200);
  assert.match(exported.headers.get('content-disposition'), /resolve-kit\.zip/);
  const entries = unzipEntries(Buffer.from(await exported.arrayBuffer()));
  for (const name of ['project.json', 'START-HERE.md', 'timeline.csv', 'captions.srt', 'script.md']) assert.ok(entries.has(name), `${name} exists`);
  const manifest = JSON.parse(entries.get('project.json').toString('utf8'));
  assert.equal(manifest.assets[0].relativePath, `assets/${asset.id}.png`);
  assert.deepEqual(entries.get(manifest.assets[0].relativePath), pixel);
  assert.match(entries.get('timeline.csv').toString('utf8'), /"0","60","60"/);
  assert.match(entries.get('captions.srt').toString('utf8'), /00:00:00,000 --> 00:00:02,500/);
  assert.match(entries.get('script.md').toString('utf8'), /A little green survived\./);
  assert.match(entries.get('START-HERE.md').toString('utf8'), /Manual fallback/);

  const importedForm = new FormData();
  importedForm.set('file', new Blob([entries.get('project.json')]), 'project.json');
  const importedResponse = await f.request('/api/projects/import', { method: 'POST', body: importedForm });
  assert.equal(importedResponse.status, 201);
  const imported = await importedResponse.json();
  assert.notEqual(imported.id, project.id);
  assert.deepEqual(imported.scenes, project.scenes);
  assert.deepEqual(imported.assets, []);
  assert.match(imported.notes, /Reattach the media/);
});

test('invalid uploads, invented assets, and traversal IDs are rejected', async t => {
  const f = await fixture(t), project = await f.create();
  for (const options of [{ filename: 'page.html' }, { kind: 'music' }, { sceneId: 'missing-scene' }, { bytes: Buffer.alloc(0) }]) {
    assert.equal((await f.upload(project, options)).status, 400);
  }
  const invented = { id: 'invented-file', sceneId: '', kind: 'image', filename: 'image.png', mime: 'image/png', size: 1, createdAt: new Date().toISOString() };
  const forged = await f.json(`/api/projects/${project.id}`, { method: 'PUT', body: { ...project, assets: [invented] } });
  assert.equal(forged.status, 400);
  assert.match(forged.body.error, /asset import controls/);
  assert.equal((await f.request('/api/projects/..%2F..%2Foutside')).status, 400);
  assert.equal((await f.request(`/api/projects/${project.id}/assets/..%2Fproject.json/file`)).status, 404);
  assert.deepEqual((await f.json(`/api/projects/${project.id}`)).body, project);
  assert.deepEqual(await fs.readdir(path.join(f.dataRoot,'.uploads')), []);
});

test('removing a scene retains its original media as an unassigned downloadable asset', async t => {
  const f = await fixture(t);
  let project = await f.create();
  project = await f.save({ ...project, scenes: [scene()] });
  const uploaded = await f.upload(project, { sceneId: 'first-shot' });
  assert.equal(uploaded.status, 200);
  project = await uploaded.json();
  const original = project.assets[0];
  project = await f.save({ ...project, scenes: [], assets: [{ ...original, sceneId: '' }] });
  assert.deepEqual(project.assets, [{ ...original, sceneId: '' }]);
  await f.reopen();
  assert.deepEqual((await f.json(`/api/projects/${project.id}`)).body.assets, [{ ...original, sceneId: '' }]);
  const download = await f.request(`/api/projects/${project.id}/assets/${original.id}/file`);
  assert.equal(download.status, 200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), pixel);
  const tampered = await f.json(`/api/projects/${project.id}`, {
    method: 'PUT', body: { ...project, assets: [{ ...project.assets[0], filename: 'another-file.png' }] }
  });
  assert.equal(tampered.status, 400);
});

test('shot-plan import keeps existing IDs, generates IDs for new scenes, and rejects duplicates atomically', async t => {
  const f = await fixture(t);
  let project = await f.create();
  project = await f.save({ ...project, scenes: [scene()] });
  const response = await f.json(`/api/projects/${project.id}/import-plan`, {
    method: 'POST', body: { expectedRevision:project.revision, text: `\`\`\`json\n${JSON.stringify({ scenes: [scene('first-shot', { title: 'A better beginning' }), scene('new-from-ai')] })}\n\`\`\`` }
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.scenes[0].id, 'first-shot');
  assert.notEqual(response.body.scenes[1].id, 'new-from-ai');
  assert.notEqual(response.body.scenes[0].id, response.body.scenes[1].id);
  const duplicate = await f.json(`/api/projects/${project.id}/import-plan`, { method: 'POST', body: { expectedRevision:response.body.revision, text: JSON.stringify({ scenes: [scene(), scene()] }) } });
  assert.equal(duplicate.status, 400);
  assert.deepEqual((await f.json(`/api/projects/${project.id}`)).body, response.body);
});

test('cross-origin requests and non-loopback Host headers are rejected before mutation', async t => {
  const f = await fixture(t);
  const crossOrigin = await f.json('/api/projects', { method: 'POST', headers: { Origin: 'https://attacker.example' }, body: { title: 'Unwanted project' } });
  assert.equal(crossOrigin.status, 403);
  assert.equal((await f.request('/api/health', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  const withHost = host => new Promise((resolve, reject) => {
    const request = http.get({ hostname: '127.0.0.1', port: f.port, path: '/api/health', headers: { Host: host } }, response => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
    });
    request.on('error', reject);
  });
  assert.equal(await withHost(`attacker.example:${f.port}`), 403);
  assert.equal(await withHost(`[2001:db8::1]:${f.port}`), 403);
  assert.equal(await withHost(`[::1]:${f.port}`), 200);
  assert.deepEqual((await f.json('/api/projects')).body, []);
});

test('provider failures are persisted and remain visible after reopening', async t => {
  const f = await fixture(t, { providerRunner: async () => { throw new Error('Subscription allowance unavailable'); } });
  const project = await f.create();
  const response = await f.json(`/api/projects/${project.id}/jobs`, { method: 'POST', body: { provider: 'codex', task: 'Review this story' } });
  assert.equal(response.status, 202);
  const failed = await f.waitForJob(project.id, response.body.id, 'failed');
  assert.equal(failed.error, 'Subscription allowance unavailable');
  assert.equal(failed.result, '');
  await f.reopen();
  assert.deepEqual((await f.json(`/api/projects/${project.id}/jobs`)).body, [failed]);
});

test('cancelling a running provider aborts its signal and persists a cancelled job', async t => {
  let started;
  const began = new Promise(resolve => { started = resolve; });
  let observedAbort = false;
  const f = await fixture(t, { providerRunner: async (_provider, _prompt, { signal }) => {
    started();
    return new Promise((resolve, reject) => {
      const abort = () => { observedAbort = true; reject(new Error('Task cancelled')); };
      if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true });
    });
  } });
  const project = await f.create();
  const response = await f.json(`/api/projects/${project.id}/jobs`, { method: 'POST', body: { provider: 'claude', task: 'Suggest a clearer ending' } });
  assert.equal(response.status, 202);
  await began;
  const cancelled = await f.json(`/api/projects/${project.id}/jobs/${response.body.id}/cancel`, { method: 'POST' });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.status, 'cancelled');
  const final = await f.waitForJob(project.id, response.body.id, 'cancelled');
  assert.equal(observedAbort, true);
  assert.equal(final.result, '');
  await delay(30);
  assert.equal((await f.json(`/api/projects/${project.id}/jobs`)).body[0].status, 'cancelled');
});

test('startup marks an unfinished job interrupted without silently rerunning it', async t => {
  let runs = 0;
  const f = await fixture(t, { providerRunner: async () => { runs++; return 'Unexpected'; } });
  const project = await f.create(), now = new Date().toISOString();
  await f.store.saveJob(project.id, { id: 'interrupted-task', provider: 'codex', task: 'Review pacing', status: 'running', result: '', error: '', createdAt: now, updatedAt: now });
  await f.reopen();
  const jobs = (await f.json(`/api/projects/${project.id}/jobs`)).body;
  assert.equal(jobs[0].status, 'interrupted');
  assert.match(jobs[0].error, /app stopped/);
  assert.equal(runs, 0);
});

test('a complete ZIP round trip restores selected media, production fields and exact original bytes', async t=>{
  const f=await fixture(t);let p=await f.create({fps:30});
  p=await f.save({...p,scenes:[scene()]});p=await(await f.upload(p,{sceneId:'first-shot'})).json();
  p=await f.save({...p,scenes:p.scenes.map(s=>({...s,visualAssetId:p.assets[0].id})),publishing:{...p.publishing,title:'Our first real upload',description:'Made in Resolve',thumbnailAssetId:p.assets[0].id},reviewNotes:[{id:'review-one',sceneId:'first-shot',time:1,text:'Hold the opening longer',resolved:false}]});
  const zip=await f.request(`/api/projects/${p.id}/export`),bytes=Buffer.from(await zip.arrayBuffer());
  assert.equal(zip.status,200);
  const entries=unzipEntries(bytes);
  for(const name of ['timeline.fcpxml','youtube.md','review-notes.csv','production-checklist.md'])assert.ok(entries.has(name));
  assert.match(entries.get('youtube.md').toString(),/Our first real upload/);
  const form=new FormData();form.set('file',new Blob([bytes]),'backup.zip');
  const response=await f.request('/api/projects/import',{method:'POST',body:form});assert.equal(response.status,201);
  const restored=await response.json();assert.notEqual(restored.id,p.id);assert.equal(restored.fps,30);assert.equal(restored.revision,0);
  assert.deepEqual(restored.assets,p.assets);assert.deepEqual(restored.scenes,p.scenes);assert.deepEqual(restored.publishing,p.publishing);assert.deepEqual(restored.reviewNotes,p.reviewNotes);
  const media=await f.request(`/api/projects/${restored.id}/assets/${restored.assets[0].id}/file`,{headers:{Range:'bytes=0-7'}});
  assert.equal(media.status,206);assert.deepEqual(Buffer.from(await media.arrayBuffer()),pixel.subarray(0,8));
  assert.match(media.headers.get('content-security-policy'),/sandbox/);
  assert.deepEqual((await f.json(`/api/projects/${p.id}`)).body,p);
  assert.deepEqual(await fs.readdir(path.join(f.dataRoot,'.uploads')),[]);
});

test('proposal review is read-only and rejects application after a concurrent edit',async t=>{
  const f=await fixture(t);let p=await f.create();p=await f.save({...p,scenes:[scene()]});
  const body={text:JSON.stringify({scenes:[{...p.scenes[0],title:'Reviewed title'}]}),expectedRevision:p.revision};
  const preview=await f.json(`/api/projects/${p.id}/preview-plan`,{method:'POST',body});
  assert.equal(preview.status,200);assert.deepEqual(preview.body.summary,{added:0,removed:0,changed:1});
  assert.deepEqual((await f.json(`/api/projects/${p.id}`)).body,p);
  p=await f.save({...p,notes:'Edited in a second tab'});
  const stale=await f.json(`/api/projects/${p.id}/import-plan`,{method:'POST',body});assert.equal(stale.status,409);
  assert.deepEqual((await f.json(`/api/projects/${p.id}`)).body,p);
  const invalid=await f.json(`/api/projects/${p.id}/preview-plan`,{method:'POST',body:{expectedRevision:p.revision,text:JSON.stringify({scenes:[scene('invented'),scene('invented')]})}});assert.equal(invalid.status,400);
});

test('history routes restore a new revision and readiness reports missing files and final render',async t=>{
  const f=await fixture(t);let p=await f.create();p=await f.save({...p,scenes:[scene()],publishing:{...p.publishing,title:'A video'},production:{...p.production,phase:'ready'}});
  p=await(await f.upload(p,{sceneId:'first-shot'})).json();
  let readiness=(await f.json(`/api/projects/${p.id}/readiness`)).body;
  assert.equal(readiness.ready,false);assert.equal(readiness.checks.find(c=>c.id==='render').status,'blocked');
  assert.equal(readiness.checks.find(c=>c.id==='visuals').status,'pass');
  const revision=p.revision;p=await f.save({...p,title:'New title'});
  const history=(await f.json(`/api/projects/${p.id}/history`)).body.history;
  assert.deepEqual(history.map(h=>h.revision),[3,2,1,0]);
  const restored=await f.json(`/api/projects/${p.id}/history/${revision}/restore`,{method:'POST',body:{expectedRevision:p.revision}});
  assert.equal(restored.status,200);assert.equal(restored.body.title,'First film');assert.equal(restored.body.revision,p.revision+1);
  assert.equal((await f.json(`/api/projects/${p.id}/history/0/restore`,{method:'POST',body:{expectedRevision:p.revision}})).status,409);
  const asset=p.assets[0];await fs.unlink(path.join(f.store.dir(p.id),'assets',`${asset.id}.png`));
  readiness=(await f.json(`/api/projects/${p.id}/readiness`)).body;assert.equal(readiness.checks.find(c=>c.id==='files').status,'blocked');
  assert.equal((await f.request(`/api/projects/${p.id}/export`)).status,409);
});

test('disguised media is rejected, attribution is editable and corrupt projects do not hide healthy ones',async t=>{
  const f=await fixture(t);let p=await f.create();
  assert.equal((await f.upload(p,{bytes:Buffer.from('<script>alert(1)</script>')})).status,400);
  p=await(await f.upload(p)).json();p=await f.save({...p,assets:p.assets.map(a=>({...a,source:'Camera original',license:'Shot by me',prompt:'No AI used'}))});
  assert.equal(p.assets[0].license,'Shot by me');
  await fs.mkdir(path.join(f.dataRoot,'projects','damaged'),{recursive:true});await fs.writeFile(path.join(f.dataRoot,'projects','damaged','project.json'),'{bad');
  const list=(await f.json('/api/projects')).body;assert.equal(list.length,1);assert.equal(list[0].id,p.id);
  assert.equal((await f.json('/api/storage/warnings')).body.warnings[0].id,'damaged');
  assert.deepEqual(await fs.readdir(path.join(f.dataRoot,'.uploads')),[]);
});

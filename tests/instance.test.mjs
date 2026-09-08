import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { acquireInstance } from '../server/instance.mjs';
test('a data folder permits one server writer and concurrent startup cannot steal its lock',async t=>{
  const parent=path.resolve(os.tmpdir()),root=await fs.mkdtemp(path.join(parent,'astra-instance-'));
  t.after(async()=>{assert.equal(path.dirname(root),parent);assert.ok(path.basename(root).startsWith('astra-instance-'));await fs.rm(root,{recursive:true,force:true});});
  const attempts=await Promise.allSettled([acquireInstance(root),acquireInstance(root)]);
  assert.equal(attempts.filter(a=>a.status==='fulfilled').length,1);
  await assert.rejects(acquireInstance(root),/already in use/);
  await attempts.find(a=>a.status==='fulfilled').value();
  const release=await acquireInstance(root);await release();assert.deepEqual(await fs.readdir(root),[]);
});

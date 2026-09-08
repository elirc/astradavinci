import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { inspectMedia, mediaStatus } from '../server/media.mjs';
import { practiceFrame } from '../server/sample.mjs';

async function fixture(t,name,bytes){const root=await fs.mkdtemp(path.join(os.tmpdir(),'astra-media-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const file=path.join(root,name);await fs.writeFile(file,bytes);return file;}
function wav(){const samples=8000,buffer=Buffer.alloc(44+samples*2);buffer.write('RIFF',0);buffer.writeUInt32LE(buffer.length-8,4);buffer.write('WAVEfmt ',8);buffer.writeUInt32LE(16,16);buffer.writeUInt16LE(1,20);buffer.writeUInt16LE(1,22);buffer.writeUInt32LE(samples,24);buffer.writeUInt32LE(samples*2,28);buffer.writeUInt16LE(2,32);buffer.writeUInt16LE(16,34);buffer.write('data',36);buffer.writeUInt32LE(samples*2,40);return buffer;}

test('media files receive an exact streaming checksum and image dimensions',async t=>{
  const bytes=practiceFrame(0),file=await fixture(t,'real.png',bytes),result=await inspectMedia(file,'image');
  assert.equal(result.sha256,createHash('sha256').update(bytes).digest('hex'));
  assert.equal(result.mime,'image/png');assert.equal(result.metadata.width,960);assert.equal(result.metadata.height,540);
  assert.equal(result.metadata.duration,null);
});
test('text disguised as media and mismatched asset kinds are rejected with HTTP 400',async t=>{
  const file=await fixture(t,'fake.mp4',Buffer.from('<script>alert(1)</script>'));
  await assert.rejects(inspectMedia(file,'video'),e=>e.status===400&&/contents/.test(e.message));
  const audio=await fixture(t,'voice.wav',wav());
  await assert.rejects(inspectMedia(audio,'image'),e=>e.status===400&&/selected asset type/.test(e.message));
  await assert.rejects(inspectMedia(audio,'video'),e=>e.status===400&&/video stream/.test(e.message));
});
test('a real WAV can be imported and reports truthful probe status',async t=>{
  const bytes=wav(),file=await fixture(t,'voice.wav',bytes),status=await mediaStatus(),result=await inspectMedia(file,'narration');
  assert.equal(result.sha256,createHash('sha256').update(bytes).digest('hex'));
  if(status.installed){assert.equal(result.metadata.probeStatus,'verified');assert.equal(result.metadata.duration,1);assert.equal(result.metadata.hasAudio,true);assert.equal(result.metadata.audioCodec,'pcm_s16le');}
  else{assert.equal(result.metadata.probeStatus,'unavailable');assert.equal(result.metadata.duration,null);assert.match(result.metadata.warning,/FFprobe/);}
});
test('missing configured FFprobe preserves signature checks without claiming verified streams',async t=>{
  const old=process.env.ASTRA_FFPROBE_BIN;
  process.env.ASTRA_FFPROBE_BIN=path.join(os.tmpdir(),'astra-no-such-ffprobe', 'ffprobe.exe');
  t.after(()=>{if(old===undefined)delete process.env.ASTRA_FFPROBE_BIN;else process.env.ASTRA_FFPROBE_BIN=old;});
  assert.equal((await mediaStatus()).installed,false);
  const file=await fixture(t,'voice.wav',wav()),result=await inspectMedia(file,'narration');
  assert.equal(result.metadata.probeStatus,'unavailable');assert.equal(result.metadata.duration,null);
  assert.match(result.metadata.warning,/signature checked/);
});
test('video containers without a video stream cannot masquerade as footage when probing is available',async t=>{
  if(!(await mediaStatus()).installed)return t.skip('FFprobe is not installed');
  const file=await fixture(t,'broken.mov',Buffer.concat([Buffer.from([0,0,0,16]),Buffer.from('ftypisom0000')]));
  await assert.rejects(inspectMedia(file,'video'),e=>e.status===400&&/incomplete|corrupt|video stream/.test(e.message));
});
test('real browser VP8 capture is readable without mistaking its timestamp clock for footage fps',async()=>{
  // Original 320x180 canvas recording produced by Edge MediaRecorder. It has
  // encoded frames but no duration/average-rate header, as with streaming WebM.
  const result=await inspectMedia(fileURLToPath(new URL('./fixtures/browser-capture.webm',import.meta.url)),'video');
  assert.equal(result.mime,'video/webm');
  if((await mediaStatus()).installed){
    assert.equal(result.metadata.probeStatus,'verified');assert.equal(result.metadata.videoCodec,'vp8');
    assert.equal(result.metadata.width,320);assert.equal(result.metadata.height,180);
    assert.equal(result.metadata.fps,null);assert.equal(result.metadata.duration,null);
    assert.match(result.metadata.warning,/reliable frame rate/);
  }else assert.equal(result.metadata.probeStatus,'unavailable');
});

// Optional Windows media inspector; no system PATH or global installation changes.
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash,randomUUID } from 'node:crypto';
import { Readable,Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import yauzl from 'yauzl';

if(process.platform!=='win32'||process.arch!=='x64')throw new Error('Install ffprobe with your operating system package manager and set ASTRA_FFPROBE_BIN to its executable. This optional installer supports Windows x64.');
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const directory=path.resolve(process.env.ASTRA_DATA_DIR||path.join(repo,'data'),'tools');
await fs.mkdir(directory,{recursive:true});
const token=randomUUID(),zipPath=path.join(directory,`${token}.zip`),pending=path.join(directory,`${token}.exe`);
const url='https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip';
const timeout=AbortSignal.timeout(600000);
try {
  console.log('Downloading the current FFmpeg essentials archive from Gyan (linked by ffmpeg.org).');
  const checkResponse=await fetch(`${url}.sha256`,{signal:timeout});
  if(!checkResponse.ok)throw new Error(`Checksum download failed (${checkResponse.status}).`);
  const expected=(await checkResponse.text()).match(/\b[a-f0-9]{64}\b/i)?.[0].toLowerCase();
  if(!expected)throw new Error('Publisher did not provide a valid SHA-256 checksum.');
  const response=await fetch(url,{signal:timeout});if(!response.ok)throw new Error(`Download failed (${response.status}).`);
  let bytes=0;const hash=createHash('sha256');
  await pipeline(Readable.fromWeb(response.body),new Transform({transform(chunk,_enc,done){bytes+=chunk.length;if(bytes>512*1024**2)return done(new Error('Archive exceeds 512 MB.'));hash.update(chunk);done(null,chunk);}}),createWriteStream(zipPath,{flags:'wx'}));
  if(hash.digest('hex')!==expected)throw new Error('Archive checksum does not match the publisher. Nothing was installed; try again after the release files finish updating.');
  await new Promise((resolve,reject)=>yauzl.open(zipPath,{lazyEntries:true},(error,zip)=>{
    if(error)return reject(error);let found=false;
    zip.on('error',reject);zip.on('end',()=>found?resolve():reject(new Error('Archive has no Windows ffprobe executable.')));
    zip.on('entry',entry=>{
      if(!/^[^/]+\/bin\/ffprobe\.exe$/.test(entry.fileName)){zip.readEntry();return;}
      if(found||entry.uncompressedSize>256*1024**2){zip.close();reject(new Error('Unexpected ffprobe archive layout.'));return;}
      found=true;zip.openReadStream(entry,(err,stream)=>{if(err){zip.close();reject(err);return;}pipeline(stream,createWriteStream(pending,{flags:'wx'})).then(()=>zip.readEntry(),error=>{zip.close();reject(error);});});
    });zip.readEntry();
  }));
  // Open/close before rename ensures the executable is fully flushed.
  const handle=await fs.open(pending,'r+');await handle.sync();await handle.close();
  const target=path.join(directory,'ffprobe.exe');await fs.rename(pending,target);
  await fs.writeFile(path.join(directory,'ffprobe-source.json'),JSON.stringify({source:url,archiveSha256:expected,installedAt:new Date().toISOString()},null,2));
  console.log(`Installed verified ffprobe at ${target}. Restart the app, then import media to inspect its metadata.`);
} finally {
  await Promise.all([zipPath,pending].map(file=>fs.unlink(file).catch(()=>{})));
}

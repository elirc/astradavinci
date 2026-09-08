import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import yauzl from 'yauzl';
import { normalizeProject } from './schema.mjs';
import { AppError,assetDiskName } from './store.mjs';

export const ARCHIVE_LIMITS=Object.freeze({entries:600,expandedBytes:4*1024**3,manifestBytes:8*1024**2,auxiliaryBytes:16*1024**2});
const AUXILIARY_FILES=new Set(['START-HERE.md','timeline.csv','captions.srt','script.md','build_timeline.py','timeline.fcpxml','youtube.md','review-notes.csv','production-checklist.md']);
const MEDIA_FORMATS={'.png':['image','image/png'],'.jpg':['image','image/jpeg'],'.jpeg':['image','image/jpeg'],'.webp':['image','image/webp'],'.bmp':['image','image/bmp'],'.mp4':['video','video/mp4'],'.mov':['video','video/quicktime'],'.webm':['video','video/webm'],'.wav':['audio','audio/wav'],'.mp3':['audio','audio/mpeg'],'.ogg':['audio','audio/ogg'],'.m4a':['audio','audio/mp4'],'.flac':['audio','audio/flac']};
const invalidArchive=message=>new AppError(`Cannot restore this ZIP: ${message}`,400);

function validateName(entry) {
  const name=entry.fileName;
  if(typeof name!=='string'||!name||name.length>512||name.includes('\\')||name.startsWith('/')||/[\x00-\x1f\x7f:]/.test(name))throw invalidArchive('an entry contains an unsafe path.');
  const parts=(name.endsWith('/')?name.slice(0,-1):name).split('/');
  if(parts.some(part=>!part||part==='.'||part==='..'||/[. ]$/.test(part)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)))throw invalidArchive(`unsafe path ${name}.`);
  const mode=(entry.externalFileAttributes>>>16)&0xf000;
  if(mode===0xa000)throw invalidArchive('symbolic links are not allowed.');
  if(mode!==0&&mode!==0x8000&&mode!==0x4000)throw invalidArchive('special files are not allowed.');
  if(mode===0x4000&&!name.endsWith('/'))throw invalidArchive('a directory is disguised as a file.');
  if(entry.generalPurposeBitFlag&1)throw invalidArchive('encrypted archives are not supported.');
  return name;
}

async function openZip(file) {
  return new Promise((resolve,reject)=>yauzl.open(file,{lazyEntries:true,autoClose:false,strictFileNames:true,validateEntrySizes:true},(error,zip)=>error?reject(error):resolve(zip)));
}
async function indexEntries(zip) {
  return new Promise((resolve,reject)=>{
    const entries=new Map(),folded=new Set();let size=0,count=0;
    zip.on('error',reject);
    zip.on('entry',entry=>{
      try {
        const name=validateName(entry),key=name.replace(/\/$/,'').toLowerCase();
        if(++count>ARCHIVE_LIMITS.entries)throw invalidArchive(`more than ${ARCHIVE_LIMITS.entries} entries.`);
        if(folded.has(key))throw invalidArchive(`duplicate entry ${name}.`);
        folded.add(key);
        if(!Number.isSafeInteger(entry.uncompressedSize)||entry.uncompressedSize<0)throw invalidArchive('invalid declared file size.');
        size+=entry.uncompressedSize;
        if(size>ARCHIVE_LIMITS.expandedBytes)throw invalidArchive('expanded content exceeds the 4 GiB restore limit.');
        if(name.endsWith('/')) {
          if(name!=='assets/'||entry.uncompressedSize!==0)throw invalidArchive(`unexpected directory ${name}.`);
        } else {
          if(name==='project.json'&&entry.uncompressedSize>ARCHIVE_LIMITS.manifestBytes)throw invalidArchive('project.json is too large.');
          if(AUXILIARY_FILES.has(name)&&entry.uncompressedSize>ARCHIVE_LIMITS.auxiliaryBytes)throw invalidArchive(`supporting file ${name} is too large.`);
          entries.set(name,entry);
        }
        zip.readEntry();
      } catch(error){reject(error);}
    });
    zip.once('end',()=>resolve(entries));zip.readEntry();
  });
}
async function entryStream(zip,entry) {
  return new Promise((resolve,reject)=>zip.openReadStream(entry,(error,stream)=>error?reject(error):resolve(stream)));
}
async function readManifest(zip,entry) {
  const chunks=[];let size=0;
  for await(const chunk of await entryStream(zip,entry)) {
    size+=chunk.length;if(size>ARCHIVE_LIMITS.manifestBytes)throw invalidArchive('project.json is too large.');chunks.push(chunk);
  }
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
  catch{throw invalidArchive('project.json is not valid JSON.');}
}

/** Restore a portable kit as a new project; never overwrite an existing project. */
export async function importArchive(store,zipPath) {
  let zip,staging;
  const stagingBase=path.join(store.root,'.staging');
  try {
    zip=await openZip(zipPath);
    const entries=await indexEntries(zip),manifestEntry=entries.get('project.json');
    if(!manifestEntry)throw invalidArchive('project.json is missing from the archive root.');
    const raw=await readManifest(zip,manifestEntry);
    let project;
    try{project=normalizeProject(raw);}catch{throw invalidArchive('the project manifest is invalid or uses an unsupported version.');}
    const declared=new Map();
    for(let index=0;index<project.assets.length;index++) {
      const asset=project.assets[index],original=raw.assets[index],name=`assets/${assetDiskName(asset)}`;
      const format=MEDIA_FORMATS[path.extname(asset.filename).toLowerCase()];
      if(!format||asset.mime!==format[1]||(format[0]==='audio'?!['narration','music','sfx'].includes(asset.kind):asset.kind!==format[0]))throw invalidArchive(`unsupported media type for ${asset.filename}.`);
      // Do not let schema normalization strip an unsafe supplied path or checksum.
      if(original.relativePath!==undefined&&original.relativePath!==name)throw invalidArchive(`invalid relative path for ${asset.filename}.`);
      if(original.sha256!==undefined&&(typeof original.sha256!=='string'||!/^[a-fA-F0-9]{64}$/.test(original.sha256)))throw invalidArchive(`invalid checksum for ${asset.filename}.`);
      const entry=entries.get(name);
      if(!entry)throw invalidArchive(`declared media is missing: ${asset.filename}.`);
      if(entry.uncompressedSize!==asset.size)throw invalidArchive(`media size does not match the manifest: ${asset.filename}.`);
      asset.relativePath=name;if(original.sha256)asset.sha256=original.sha256.toLowerCase();
      declared.set(name,asset);
    }
    for(const name of entries.keys())if(name!=='project.json'&&!declared.has(name)&&!AUXILIARY_FILES.has(name))throw invalidArchive(`undeclared file ${name}.`);
    await fs.mkdir(stagingBase,{recursive:true});
    if((await fs.lstat(stagingBase)).isSymbolicLink())throw invalidArchive('the import staging folder cannot be a symbolic link.');
    staging=await fs.mkdtemp(path.join(stagingBase,'restore-'));
    await fs.mkdir(path.join(staging,'assets'));
    let expanded=0;
    for(const [name,asset] of declared) {
      const hash=createHash('sha256');let size=0;
      const verifier=new Transform({transform(chunk,_encoding,callback){
        size+=chunk.length;expanded+=chunk.length;
        if(size>asset.size||expanded>ARCHIVE_LIMITS.expandedBytes)return callback(invalidArchive('expanded media exceeds its declared size or the restore limit.'));
        hash.update(chunk);callback(null,chunk);
      }});
      const destination=path.join(staging,'assets',assetDiskName(asset));
      await pipeline(await entryStream(zip,entries.get(name)),verifier,createWriteStream(destination,{flags:'wx'}));
      if(size!==asset.size)throw invalidArchive(`incomplete media: ${asset.filename}.`);
      const checksum=hash.digest('hex');
      if(asset.sha256&&checksum!==asset.sha256)throw invalidArchive(`checksum failed for ${asset.filename}.`);
      asset.sha256=checksum;
      const handle=await fs.open(destination,'r+');try{await handle.sync();}finally{await handle.close();}
    }
    zip.close();zip=undefined;
    const imported=await store.importComplete(project,staging);staging=undefined;
    return imported;
  } catch(error){
    if(error instanceof AppError)throw error;
    throw invalidArchive(error.code==='ENOSPC'?'there is not enough disk space. No existing project was changed.':error.message||'the archive is invalid or could not be read.');
  } finally {
    zip?.close();
    // Only remove the private temporary directory created by this invocation.
    if(staging&&path.dirname(path.resolve(staging))===path.resolve(stagingBase)&&path.basename(staging).startsWith('restore-'))await fs.rm(staging,{recursive:true,force:true});
  }
}


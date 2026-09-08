import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { normalizeProject,createSchema,idSchema } from './schema.mjs';
import { sampleScenes,practiceFrame } from './sample.mjs';

export class AppError extends Error { constructor(message,status=400){super(message);this.status=status;} }
export const assetDiskName=asset=>`${asset.id}${path.extname(asset.filename).toLowerCase()}`;
const HISTORY_LIMIT=50;
export const MANIFEST_LIMIT_BYTES=8*1024**2;
function assertManifestSize(project) {
  if(Buffer.byteLength(JSON.stringify(project,null,2))>MANIFEST_LIMIT_BYTES)throw new AppError('This project manifest exceeds 8 MiB. Shorten asset notes or split the production into smaller projects before saving.',413);
}
function resetChangedMediaChecks(previous,project) {
  if(project.publishing.renderAssetId!==previous.publishing.renderAssetId)project.publishing.checks={};
  if(project.publishing.thumbnailAssetId!==previous.publishing.thumbnailAssetId)project.publishing.checks={...project.publishing.checks,thumbnailChecked:false};
}

// Windows does not expose directory fsync; file contents are still flushed before rename.
async function syncDirectory(directory) {
  let handle;
  try {handle=await fs.open(directory,'r');await handle.sync();}
  catch(error){if(!['EPERM','EACCES','EINVAL','ENOTSUP','EISDIR','EBADF'].includes(error.code))throw error;}
  finally{await handle?.close();}
}
export async function atomicJson(file,value) {
  await fs.mkdir(path.dirname(file),{recursive:true});
  const tmp=`${file}.${randomUUID()}.tmp`;
  let handle;
  try {
    handle=await fs.open(tmp,'wx');
    await handle.writeFile(JSON.stringify(value,null,2),'utf8');
    await handle.sync();await handle.close();handle=undefined;
    await fs.rename(tmp,file);await syncDirectory(path.dirname(file));
  } catch(error){await handle?.close().catch(()=>{});await fs.rm(tmp,{force:true}).catch(()=>{});throw error;}
}

function validateMediaReferences(project) {
  const assets=new Map(project.assets.map(asset=>[asset.id,asset]));
  for(const asset of project.assets)if(asset.sceneId&&!project.scenes.some(scene=>scene.id===asset.sceneId))throw new AppError('This revision assigns media to a missing scene.',409);
  for(const scene of project.scenes) {
    if(scene.visualAssetId&&!['image','video'].includes(assets.get(scene.visualAssetId)?.kind))throw new AppError(`The selected visual is missing or invalid for ${scene.title}.`,409);
    if(scene.narrationAssetId&&assets.get(scene.narrationAssetId)?.kind!=='narration')throw new AppError(`The selected narration is missing or invalid for ${scene.title}.`,409);
  }
  if(project.publishing.thumbnailAssetId&&assets.get(project.publishing.thumbnailAssetId)?.kind!=='image')throw new AppError('The selected thumbnail is missing or invalid.',409);
  if(project.publishing.renderAssetId&&assets.get(project.publishing.renderAssetId)?.kind!=='video')throw new AppError('The selected final render is missing or invalid.',409);
}
export async function validateAssetFiles(directory,project) {
  validateMediaReferences(project);
  if(project.assets.length) {
    let directoryStat;
    try{directoryStat=await fs.lstat(path.join(directory,'assets'));}
    catch(error){if(error.code==='ENOENT')throw new AppError('The original media folder is missing. Restore it before restoring this revision.',409);throw error;}
    if(!directoryStat.isDirectory()||directoryStat.isSymbolicLink())throw new AppError('The original media folder must be a local project directory.',409);
  }
  const names=new Set();
  for(const asset of project.assets) {
    const name=assetDiskName(asset),folded=name.toLowerCase();
    if(names.has(folded))throw new AppError(`Asset filenames collide: ${name}.`,409);
    names.add(folded);
    if(asset.relativePath!==undefined&&asset.relativePath!==`assets/${name}`)throw new AppError(`Invalid asset path for ${asset.filename}.`,409);
    let stat;
    try{stat=await fs.lstat(path.join(directory,'assets',name));}
    catch(error){if(error.code==='ENOENT')throw new AppError(`Original media is missing: ${asset.filename}. Reattach it before restoring this revision.`,409);throw error;}
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==asset.size)throw new AppError(`Original media does not match the saved revision: ${asset.filename}.`,409);
    if(asset.sha256){
      const hash=createHash('sha256');
      for await(const chunk of createReadStream(path.join(directory,'assets',name)))hash.update(chunk);
      if(hash.digest('hex')!==asset.sha256.toLowerCase())throw new AppError(`Media checksum does not match: ${asset.filename}.`,409);
    }
  }
}

export class Store {
  constructor(root){this.root=path.resolve(root);this.locks=new Map();this.readWarnings=new Map();}
  dir(id){return path.join(this.root,'projects',idSchema.parse(id));}
  warnings(){return [...this.readWarnings].map(([id,message])=>({id,message}));}
  async withLock(id,fn){
    const prior=this.locks.get(id)||Promise.resolve();
    const next=prior.catch(()=>{}).then(fn);this.locks.set(id,next);
    try{return await next;}finally{if(this.locks.get(id)===next)this.locks.delete(id);}
  }
  async init(seed=true){
    const projectsDir=path.join(this.root,'projects');
    await fs.mkdir(projectsDir,{recursive:true});
    // An unreadable existing project must not be mistaken for a first launch.
    if(seed&&!(await fs.readdir(projectsDir,{withFileTypes:true})).some(entry=>entry.isDirectory()))await this.create({sample:true,title:'The last garden on Mars'});
    for(const p of await this.list())for(const job of await this.jobs(p.id)) {
      if(['queued','running'].includes(job.status))await this.saveJob(p.id,{...job,status:'interrupted',error:'The app stopped during this task. You can start it again using the saved project context.',updatedAt:new Date().toISOString()});
    }
  }
  async list(){
    const entries=await fs.readdir(path.join(this.root,'projects'),{withFileTypes:true});
    const projects=[];this.readWarnings.clear();
    for(const entry of entries)if(entry.isDirectory()) {
      try{projects.push(await this.read(entry.name));}
      catch(error){this.readWarnings.set(entry.name,error.status===404?'The project manifest is missing. Recover project.json from its backup or revision history.':`This project could not be opened: ${error.message}`);}
    }
    return projects.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  }
  async read(id){
    const file=path.join(this.dir(id),'project.json');
    try {
      const project=normalizeProject(JSON.parse(await fs.readFile(file,'utf8')));
      if(project.id!==id)throw new Error('The manifest ID does not match its project folder.');
      this.readWarnings.delete(id);return project;
    } catch(error){
      if(error.code==='ENOENT')throw new AppError('Project not found',404);
      const message=`Saved project ${id} is unreadable. Its files have been preserved. Recover project.json from project.json.bak or the history folder, then reload.`;
      this.readWarnings.set(id,message);throw new AppError(message,409);
    }
  }
  async create(input){
    const v=createSchema.parse(input),now=new Date().toISOString();
    let p={schemaVersion:2,id:randomUUID(),revision:0,title:v.title,idea:v.idea,style:v.style,audience:v.audience,targetDuration:v.targetDuration,aspectRatio:v.aspectRatio,fps:v.fps??24,createdAt:now,updatedAt:now,scenes:[],assets:[],skills:{},notes:'',characters:'',resolveVersion:'',resolveEdition:'unknown',stageChecks:{}};
    if(v.sample){
      p.title=input.title||'The last garden on Mars';p.targetDuration=60;p.aspectRatio='16:9';
      p.idea='A lone programmer on Mars discovers that the station AI has spent six months keeping a forgotten seedling alive.';
      p.style='Warm rust-colored landscapes, restrained blue shadows, a small green light of hope. Procedural still artwork for editing practice.';
      p.characters='Mara: a lone programmer in an ivory space suit. The station AI is heard through narration, never shown as a person.';
      p.scenes=sampleScenes();
      await fs.mkdir(path.join(this.dir(p.id),'assets'),{recursive:true});
      for(let i=0;i<p.scenes.length;i++) {
        const bytes=practiceFrame(i),asset={id:randomUUID(),sceneId:p.scenes[i].id,kind:'image',filename:`shot-${String(i+1).padStart(2,'0')}.png`,mime:'image/png',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),source:'Original procedural practice artwork generated by AstraDaVinci',license:'You may use and adapt this generated practice artwork in your own videos.',prompt:p.scenes[i].visualPrompt,createdAt:now};
        await fs.writeFile(path.join(this.dir(p.id),'assets',assetDiskName(asset)),bytes);p.assets.push(asset);
      }
    }
    p=normalizeProject(p);assertManifestSize(p);await atomicJson(path.join(this.dir(p.id),'project.json'),p);return p;
  }
  async recordChange(id,old,project){
    assertManifestSize(project);
    const historyDir=path.join(this.dir(id),'history');
    await atomicJson(path.join(historyDir,`${old.revision}.json`),old);
    await atomicJson(path.join(this.dir(id),'project.json.bak'),old);
    await atomicJson(path.join(this.dir(id),'project.json'),project);
    // The current manifest is also a history entry, so retain 49 previous revisions.
    try {
      const revisions=(await fs.readdir(historyDir)).filter(name=>/^\d+\.json$/.test(name)).sort((a,b)=>Number(b.slice(0,-5))-Number(a.slice(0,-5)));
      for(const name of revisions.slice(HISTORY_LIMIT-1))await fs.unlink(path.join(historyDir,name));
    } catch(error){this.readWarnings.set(id,`Project saved, but old revision cleanup failed: ${error.message}`);}
    return project;
  }
  async save(id,input){
    return this.withLock(id,async()=>{
      const old=await this.read(id),p=normalizeProject(input);
      if(p.id!==id)throw new AppError('Project ID cannot be changed');
      if(p.revision!==old.revision)throw new AppError('This project changed in another tab. Reload it before saving.',409);
      // File identities are server-owned; assignment and attribution remain editable.
      const fileIdentity=assets=>assets.map(({sceneId,source,license,prompt,...rest})=>rest);
      if(JSON.stringify(fileIdentity(p.assets))!==JSON.stringify(fileIdentity(old.assets)))throw new AppError('Use the asset import controls to change files.');
      if(p.assets.some(a=>a.sceneId&&!p.scenes.some(s=>s.id===a.sceneId)))throw new AppError('An asset is assigned to a missing scene. Unassign it before saving.');
      p.createdAt=old.createdAt;p.updatedAt=new Date().toISOString();p.revision++;
      resetChangedMediaChecks(old,p);
      return this.recordChange(id,old,p);
    });
  }
  async mutate(id,fn){
    return this.withLock(id,async()=>{
      const old=await this.read(id),p=normalizeProject(await fn(structuredClone(old)));
      if(p.id!==id)throw new AppError('Project ID cannot be changed');
      p.createdAt=old.createdAt;p.updatedAt=new Date().toISOString();p.revision=old.revision+1;
      resetChangedMediaChecks(old,p);
      return this.recordChange(id,old,p);
    });
  }
  async history(id){
    const current=await this.read(id),directory=path.join(this.dir(id),'history');
    let files=[];
    try{files=await fs.readdir(directory);}catch(error){if(error.code!=='ENOENT')throw error;}
    const revisions=new Map([[current.revision,current]]);
    for(const file of files.filter(name=>/^\d+\.json$/.test(name))) {
      try {
        const project=normalizeProject(JSON.parse(await fs.readFile(path.join(directory,file),'utf8')));
        if(project.id!==id||project.revision!==Number(file.slice(0,-5)))throw new Error('Revision metadata does not match its file.');
        if(project.revision<current.revision)revisions.set(project.revision,project);
      } catch{this.readWarnings.set(id,`A damaged history entry (${file}) was skipped. Your current project is intact.`);}
    }
    return [...revisions.values()].sort((a,b)=>b.revision-a.revision).slice(0,HISTORY_LIMIT).map(p=>({revision:p.revision,updatedAt:p.updatedAt,title:p.title,sceneCount:p.scenes.length,assetCount:p.assets.length}));
  }
  async restore(id,revision,expectedRevision){
    if(!Number.isSafeInteger(revision)||revision<0||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw new AppError('Choose a valid revision and supply the current project revision.');
    return this.withLock(id,async()=>{
      const current=await this.read(id);
      if(current.revision!==expectedRevision)throw new AppError('This project changed in another tab. Reload it before restoring.',409);
      let restored;
      try{restored=revision===current.revision?structuredClone(current):normalizeProject(JSON.parse(await fs.readFile(path.join(this.dir(id),'history',`${revision}.json`),'utf8')));}
      catch(error){if(error.code==='ENOENT')throw new AppError('This revision is no longer available.',404);throw new AppError('The saved revision is damaged. Your current project has not been changed.',409);}
      if(restored.id!==id||restored.revision!==revision)throw new AppError('The revision does not belong to this project.',409);
      if(restored.assets.some(a=>a.sceneId&&!restored.scenes.some(scene=>scene.id===a.sceneId)))throw new AppError('This revision refers to a missing scene.',409);
      await validateAssetFiles(this.dir(id),restored);
      restored.createdAt=current.createdAt;restored.updatedAt=new Date().toISOString();restored.revision=current.revision+1;
      return this.recordChange(id,current,restored);
    });
  }
  async importComplete(input,stagingDir){
    const base=path.join(this.root,'.staging'),staging=path.resolve(stagingDir);
    if(path.dirname(staging)!==base)throw new AppError('Import staging must be inside this data folder.');
    if((await fs.lstat(base)).isSymbolicLink())throw new AppError('The import staging folder cannot be a symbolic link.');
    const stat=await fs.lstat(staging);
    if(!stat.isDirectory()||stat.isSymbolicLink()||path.dirname(await fs.realpath(staging))!==await fs.realpath(base))throw new AppError('Invalid import staging directory.');
    const now=new Date().toISOString();
    const project=normalizeProject({...input,id:randomUUID(),revision:0,createdAt:now,updatedAt:now});
    assertManifestSize(project);
    await validateAssetFiles(staging,project);
    let committed=false;
    try {
      await atomicJson(path.join(staging,'project.json'),project);
      await fs.rename(staging,this.dir(project.id));committed=true;await syncDirectory(path.join(this.root,'projects'));
    } catch(error){if(!committed)await fs.unlink(path.join(staging,'project.json')).catch(()=>{});throw error;}
    return project;
  }
  async jobs(id){
    const dir=path.join(this.dir(id),'jobs');
    let files;try{files=await fs.readdir(dir);}catch(e){if(e.code==='ENOENT')return [];throw e;}
    const jobs=[];
    for(const file of files.filter(f=>f.endsWith('.json'))) {
      try{const job=JSON.parse(await fs.readFile(path.join(dir,file),'utf8'));idSchema.parse(job.id);if(typeof job.createdAt!=='string')throw new Error('Missing job timestamp');jobs.push(job);}
      catch{this.readWarnings.set(id,`A damaged task record (${file}) was skipped. Your project and media are intact.`);}
    }
    return jobs.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  }
  async saveJob(id,job){
    const snapshot=structuredClone(job),jobId=idSchema.parse(snapshot.id);
    return this.withLock(`${id}:job:${jobId}`,async()=>{await atomicJson(path.join(this.dir(id),'jobs',`${jobId}.json`),snapshot);return snapshot;});
  }
}

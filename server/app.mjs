import express from 'express';
import multer from 'multer';
import archiver from 'archiver';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Store,AppError,assetDiskName,validateAssetFiles } from './store.mjs';
import { normalizeProject,assetSchema } from './schema.mjs';
import { lessons } from './lessons.mjs';
import { providerStatuses,runProvider,makePrompt } from './providers.mjs';
import { exportManifest,timelineCsv,captionsSrt,handoffGuide,scriptMarkdown,makeFcpXml } from './handoff.mjs';
import { importArchive,ARCHIVE_LIMITS } from './archive.mjs';
import { inspectMedia,mediaStatus } from './media.mjs';
import { productionReadiness,youtubeMarkdown,reviewCsv,checklistMarkdown } from './production.mjs';
import { proposalSchema,previewPlan,checkRevision } from './plans.mjs';

const repoRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const kinds={'.png':['image','image/png'],'.jpg':['image','image/jpeg'],'.jpeg':['image','image/jpeg'],'.webp':['image','image/webp'],'.bmp':['image','image/bmp'],'.mp4':['video','video/mp4'],'.mov':['video','video/quicktime'],'.webm':['video','video/webm'],'.wav':['audio','audio/wav'],'.mp3':['audio','audio/mpeg'],'.ogg':['audio','audio/ogg'],'.m4a':['audio','audio/mp4'],'.flac':['audio','audio/flac']};
export async function createApp({dataRoot=path.join(repoRoot,'data'),seed=true,providerRunner=runProvider,statusReader=providerStatuses}={}){
  const store=new Store(dataRoot);await store.init(seed);
  const app=express(),controllers=new Map();app.disable('x-powered-by');
  app.use((req,res,next)=>{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
    const host=req.headers.host||'';
    if(!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/.test(host))return res.status(403).json({error:'This app only accepts local requests.'});
    const origin=req.headers.origin;
    if((origin&&origin!==`http://${req.headers.host}`)||req.headers['sec-fetch-site']==='cross-site')return res.status(403).json({error:'Cross-site requests are not allowed.'});
    next();
  });
  app.use('/api',express.json({limit:'8mb'}));
  app.use('/api',(_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});
  app.get('/api/health',(_req,res)=>res.json({ok:true,version:'0.2.0'}));
  app.get('/api/projects',async(_req,res)=>res.json(await store.list()));
  app.get('/api/storage/warnings',async(_req,res)=>{await store.list();res.json({warnings:store.warnings()});});
  app.post('/api/projects',async(req,res)=>res.status(201).json(await store.create(req.body)));
  // Uploaded bytes go straight to disk, including multi-gigabyte video and backup files.
  const temporary=path.join(store.root,'.uploads');
  const diskStorage=multer.diskStorage({destination:(_req,_file,done)=>{fs.mkdir(temporary,{recursive:true}).then(()=>done(null,temporary),done);},filename:(_req,file,done)=>done(null,`${randomUUID()}${path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g,'').slice(0,12)}`)});
  const cleanup=async req=>{if(req.file?.path&&path.dirname(req.file.path)===temporary)await fs.unlink(req.file.path).catch(()=>{});};
  const importFile=multer({storage:diskStorage,limits:{fileSize:4*1024**3,files:1,fields:1}});
  app.post('/api/projects/import',importFile.single('file'),async(req,res)=>{
    try {
      if(!req.file)throw new AppError('Choose a project ZIP backup or project.json file.');
      if(path.extname(req.file.originalname).toLowerCase()==='.zip')return res.status(201).json(await importArchive(store,req.file.path));
      if(req.file.size>8*1024**2)throw new AppError('JSON plans must be under 8 MB. Use a ZIP backup to include media.');
      let input;try{input=normalizeProject(JSON.parse(await fs.readFile(req.file.path,'utf8')));}catch{throw new AppError('This file is not a valid version 1 or 2 project manifest.');}
      // A plan-only import deliberately resets references to absent media.
      input={...input,assets:[],scenes:input.scenes.map(s=>({...s,visualAssetId:'',narrationAssetId:'',sourceIn:0,narrationIn:0})),publishing:{...input.publishing,thumbnailAssetId:'',renderAssetId:'',checks:{}},notes:`${input.notes}\nImported plan. Reattach the media from your portable project folder. Import the ZIP instead to restore all media.`.slice(-20000)};
      const stagingRoot=path.join(store.root,'.staging');await fs.mkdir(stagingRoot,{recursive:true});
      const staging=await fs.mkdtemp(path.join(stagingRoot,'plan-'));
      try{res.status(201).json(await store.importComplete(input,staging));}finally{if(path.dirname(path.resolve(staging))===stagingRoot)await fs.rm(staging,{recursive:true,force:true}).catch(()=>{});}
    } finally {await cleanup(req);}
  });
  app.get('/api/projects/:id',async(req,res)=>res.json(await store.read(req.params.id)));
  app.put('/api/projects/:id',async(req,res)=>res.json(await store.save(req.params.id,req.body)));
  app.get('/api/projects/:id/history',async(req,res)=>res.json({history:await store.history(req.params.id)}));
  app.post('/api/projects/:id/history/:revision/restore',async(req,res)=>{
    const {expectedRevision}=z.object({expectedRevision:z.number().int().nonnegative()}).parse(req.body);
    res.json(await store.restore(req.params.id,Number(req.params.revision),expectedRevision));
  });
  async function readiness(p) {
    const checks=await Promise.all(p.assets.map(async a=>{try{const s=await fs.stat(path.join(store.dir(p.id),'assets',assetDiskName(a)));return s.isFile()&&s.size===a.size?null:a.filename;}catch{return a.filename;}}));
    return productionReadiness(p,{missingFiles:checks.filter(Boolean)});
  }
  app.get('/api/projects/:id/readiness',async(req,res)=>res.json(await readiness(await store.read(req.params.id))));
  app.get('/api/lessons',(_req,res)=>res.json(lessons));
  app.get('/api/status',async(_req,res)=>{
    const installed=await fs.access(process.env.ASTRA_RESOLVE_BIN||'C:\\Program Files\\Blackmagic Design\\DaVinci Resolve\\Resolve.exe').then(()=>true,()=>false);
    const [providers,media]=await Promise.all([statusReader(),mediaStatus()]);
    res.json({resolve:{installed,version:null,edition:'unknown',message:installed?'Resolve executable found. Enter your version and edition in the project; connection and scripting are not yet verified.':'Resolve was not found in the standard installation location. The portable editing kit and manual lessons work without a live connection.'},providers,media});
  });
  const upload=multer({storage:diskStorage,limits:{fileSize:2*1024**3,files:1,fields:8,fieldSize:20000}});
  app.post('/api/projects/:id/assets',async(req,_res,next)=>{await store.read(req.params.id);next();},upload.single('file'),async(req,res)=>{
    let movedAsset,movedPath;
    try {
    if(!req.file?.size)throw new AppError('Choose a nonempty media file (up to 2 GB).');
    const name=path.basename(req.file.originalname.replaceAll('\\','/'));
    const format=kinds[path.extname(name).toLowerCase()];
    if(!format)throw new AppError('Supported media: PNG, JPG, WebP, BMP, MP4, MOV, WebM, WAV, MP3, OGG, M4A, FLAC.');
    const kind=req.body.kind||(format[0]==='audio'?'narration':format[0]);
    if((format[0]==='audio'&&!['narration','music','sfx'].includes(kind))||(format[0]!=='audio'&&kind!==format[0]))throw new AppError('The selected asset type does not match the file.');
    const inspected=await inspectMedia(req.file.path,kind);
    const asset=assetSchema.parse({id:randomUUID(),sceneId:req.body.sceneId||'',kind,filename:name,mime:format[1],size:req.file.size,source:req.body.source||'',license:req.body.license||'',prompt:req.body.prompt||'',createdAt:new Date().toISOString(),sha256:inspected.sha256,metadata:inspected.metadata});
    res.json(await store.mutate(req.params.id,async p=>{
      if(req.body.expectedRevision!==undefined)checkRevision(p,z.coerce.number().int().nonnegative().parse(req.body.expectedRevision));
      if(asset.sceneId&&!p.scenes.some(s=>s.id===asset.sceneId))throw new AppError('Choose an existing scene.');
      if(p.assets.length>=500)throw new AppError('A project can hold up to 500 assets.');
      const dir=path.join(store.dir(p.id),'assets');await fs.mkdir(dir,{recursive:true});
      const file=await fs.open(req.file.path,'r+');try{await file.sync();}finally{await file.close();}
      movedPath=path.join(dir,assetDiskName(asset));await fs.rename(req.file.path,movedPath);movedAsset=asset.id;p.assets.push(asset);return p;
    }));
    }catch(error){
      if(movedAsset){const saved=await store.read(req.params.id).catch(()=>null);if(saved&&!saved.assets.some(a=>a.id===movedAsset))await fs.unlink(movedPath).catch(()=>{});}
      throw error;
    }finally{await cleanup(req);}
  });
  app.get('/api/projects/:id/assets/:assetId/file',async(req,res)=>{
    const p=await store.read(req.params.id),a=p.assets.find(a=>a.id===req.params.assetId);
    if(!a)throw new AppError('Asset not found',404);
    const safeType=kinds[path.extname(a.filename).toLowerCase()]?.[1];
    res.setHeader('Content-Security-Policy',"sandbox; default-src 'none'");
    res.type(safeType||'application/octet-stream');if(!safeType)res.attachment(a.filename);
    res.sendFile(path.join(store.dir(p.id),'assets',assetDiskName(a)));
  });
  app.delete('/api/projects/:id/assets/:assetId',async(req,res)=>res.json(await store.mutate(req.params.id,p=>{
    if(req.body?.expectedRevision!==undefined)checkRevision(p,z.number().int().nonnegative().parse(req.body.expectedRevision));
    const id=req.params.assetId;if(!p.assets.some(a=>a.id===id))throw new AppError('Asset not found',404);
    p.assets=p.assets.filter(a=>a.id!==id);
    p.scenes=p.scenes.map(s=>({...s,...(s.visualAssetId===id?{visualAssetId:'',sourceIn:0}:{}),...(s.narrationAssetId===id?{narrationAssetId:'',narrationIn:0}:{})}));
    if(p.publishing.thumbnailAssetId===id)p.publishing.thumbnailAssetId='';
    if(p.publishing.renderAssetId===id){p.publishing.renderAssetId='';p.publishing.checks={};}
    return p;
  })));
  app.get('/api/projects/:id/export',async(req,res,next)=>{
    const p=await store.read(req.params.id);
    await validateAssetFiles(store.dir(p.id),p);
    const helper=await fs.readFile(path.join(repoRoot,'resolve','build_timeline.py'),'utf8').catch(()=>null);
    const xml=makeFcpXml(p),checks=await readiness(p);
    const documents={'project.json':JSON.stringify(exportManifest(p),null,2),'START-HERE.md':handoffGuide(p),'timeline.csv':timelineCsv(p),'captions.srt':captionsSrt(p),'script.md':scriptMarkdown(p),'timeline.fcpxml':xml,'youtube.md':youtubeMarkdown(p),'review-notes.csv':reviewCsv(p),'production-checklist.md':checklistMarkdown(p,checks),...(helper?{'build_timeline.py':helper}:{})};
    for(const [name,contents] of Object.entries(documents))if(Buffer.byteLength(contents)>(name==='project.json'?ARCHIVE_LIMITS.manifestBytes:ARCHIVE_LIMITS.auxiliaryBytes))throw new AppError(`${name} exceeds the portable kit document limit. Shorten the project notes before exporting.`,409);
    const documentSize=Object.values(documents).reduce((n,s)=>n+Buffer.byteLength(s),0);
    // Reserve ZIP headers and worst-case deflate overhead so our exports also fit the upload limit.
    if(documentSize+p.assets.reduce((n,a)=>n+a.size,0)>ARCHIVE_LIMITS.expandedBytes-8*1024**2)throw new AppError('This portable kit exceeds the 4 GB restore limit. Keep original footage backed up separately and use smaller editing proxies in this project.',409);
    if(req.query.check==='1')return res.json({ok:true,revision:p.revision});
    const zip=archiver('zip',{zlib:{level:6}});
    zip.on('error',error=>{if(res.headersSent)res.destroy(error);else next(error);});
    res.on('close',()=>{if(!res.writableFinished)zip.abort();});
    res.attachment(`${p.title.replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,80)||'project'}-resolve-kit.zip`);zip.pipe(res);
    for(const [name,contents] of Object.entries(documents))zip.append(contents,{name});
    for(const asset of p.assets)zip.file(path.join(store.dir(p.id),'assets',assetDiskName(asset)),{name:`assets/${assetDiskName(asset)}`});
    await zip.finalize();
  });
  const taskSchema=z.object({task:z.string().trim().min(1).max(8000)});
  app.post('/api/projects/:id/prompt',async(req,res)=>{const p=await store.read(req.params.id);res.json({prompt:makePrompt(p,taskSchema.parse(req.body).task)});});
  app.post('/api/projects/:id/preview-plan',async(req,res)=>{
    const body=proposalSchema.parse(req.body),p=await store.read(req.params.id);checkRevision(p,body.expectedRevision);
    res.json(previewPlan(p,body.text));
  });
  app.post('/api/projects/:id/import-plan',async(req,res)=>{
    const body=proposalSchema.parse(req.body);
    res.json(await store.mutate(req.params.id,p=>{
      checkRevision(p,body.expectedRevision);p.scenes=previewPlan(p,body.text).scenes;
      const seen=new Set(p.scenes.map(s=>s.id));
      p.assets=p.assets.map(a=>({...a,sceneId:seen.has(a.sceneId)?a.sceneId:''}));p.reviewNotes=p.reviewNotes.map(n=>({...n,sceneId:seen.has(n.sceneId)?n.sceneId:''}));return p;
    }));
  });
  app.get('/api/projects/:id/jobs',async(req,res)=>{await store.read(req.params.id);res.json(await store.jobs(req.params.id));});
  app.post('/api/projects/:id/jobs',async(req,res)=>{
    const {task,provider}=taskSchema.extend({provider:z.enum(['codex','claude'])}).parse(req.body),p=await store.read(req.params.id);
    if(controllers.size>=2)throw new AppError('Two AI tasks are already running. Finish or cancel one first.',429);
    const now=new Date().toISOString(),job={id:randomUUID(),provider,task,status:'queued',result:'',error:'',createdAt:now,updatedAt:now};
    const control=new AbortController();controllers.set(job.id,control);
    try{await store.saveJob(p.id,job);}catch(error){controllers.delete(job.id);throw error;}res.status(202).json(job);
    (async()=>{
      try{
        job.status='running';job.updatedAt=new Date().toISOString();await store.saveJob(p.id,job);
        const cwd=path.join(store.dir(p.id),'work');await fs.mkdir(cwd,{recursive:true});
        job.result=String(await providerRunner(provider,makePrompt(p,task),{cwd,signal:control.signal})).slice(0,200000);
        job.status=control.signal.aborted?'cancelled':'completed';
      }catch(error){job.status=control.signal.aborted?'cancelled':'failed';job.error=error.message;}
      finally{job.updatedAt=new Date().toISOString();try{await store.saveJob(p.id,job);}finally{controllers.delete(job.id);}}
    })().catch(error=>console.error('Could not save AI task state:',error.message));
  });
  app.post('/api/projects/:id/jobs/:jobId/cancel',async(req,res)=>{
    const job=(await store.jobs(req.params.id)).find(j=>j.id===req.params.jobId);if(!job)throw new AppError('Task not found',404);
    const control=controllers.get(job.id);if(control){control.abort();job.status='cancelled';job.updatedAt=new Date().toISOString();await store.saveJob(req.params.id,job);}res.json(job);
  });
  app.use('/api',(_req,res)=>res.status(404).json({error:'API endpoint not found'}));
  app.use((error,_req,res,_next)=>{
    const status=error.status||(error instanceof z.ZodError?400:error instanceof multer.MulterError?400:500);
    const message=error instanceof z.ZodError?error.issues.map(e=>`${e.path.join('.')||'Input'}: ${e.message}`).join('; '):error instanceof multer.MulterError?'Upload rejected. Select one media file up to 2 GB or one ZIP backup up to 4 GB.':status>=500?'The app could not complete this operation. Check the local server log.':error.message;
    if(status>=500)console.error(error);if(!res.headersSent)res.status(status).json({error:message});else res.destroy();
  });
  return {app,store,close:()=>{for(const c of controllers.values())c.abort();}};
}

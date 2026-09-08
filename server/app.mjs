import express from 'express';
import multer from 'multer';
import archiver from 'archiver';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Store,AppError,assetDiskName } from './store.mjs';
import { projectSchema,sceneSchema,assetSchema } from './schema.mjs';
import { lessons } from './lessons.mjs';
import { providerStatuses,runProvider,makePrompt } from './providers.mjs';
import { exportManifest,timelineCsv,captionsSrt,handoffGuide,scriptMarkdown } from './handoff.mjs';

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
  app.use('/api',express.json({limit:'4mb'}));
  app.get('/api/health',(_req,res)=>res.json({ok:true,version:'0.1.0'}));
  app.get('/api/projects',async(_req,res)=>res.json(await store.list()));
  app.post('/api/projects',async(req,res)=>res.status(201).json(await store.create(req.body)));
  const importFile=multer({storage:multer.memoryStorage(),limits:{fileSize:4*1024*1024,files:1}});
  app.post('/api/projects/import',importFile.single('file'),async(req,res)=>{
    if(!req.file)throw new AppError('Choose a project.json file.');
    let input;try{input=projectSchema.parse(JSON.parse(req.file.buffer.toString('utf8')));}catch{throw new AppError('This file is not a valid version 1 project manifest.');}
    const created=await store.create({title:input.title,idea:input.idea,style:input.style,audience:input.audience,targetDuration:input.targetDuration,aspectRatio:input.aspectRatio});
    const imported=await store.save(created.id,{...input,id:created.id,revision:0,createdAt:created.createdAt,updatedAt:created.updatedAt,assets:[],notes:`${input.notes}\nImported plan. Reattach the media from your portable project folder.`.slice(-20000)});
    res.status(201).json(imported);
  });
  app.get('/api/projects/:id',async(req,res)=>res.json(await store.read(req.params.id)));
  app.put('/api/projects/:id',async(req,res)=>res.json(await store.save(req.params.id,req.body)));
  app.get('/api/lessons',(_req,res)=>res.json(lessons));
  app.get('/api/status',async(_req,res)=>{
    const installed=await fs.access(process.env.ASTRA_RESOLVE_BIN||'C:\\Program Files\\Blackmagic Design\\DaVinci Resolve\\Resolve.exe').then(()=>true,()=>false);
    res.json({resolve:{installed,version:null,edition:'unknown',message:installed?'Resolve executable found. Enter your version and edition in the project; connection and scripting are not yet verified.':'Resolve was not found in the standard installation location. The portable editing kit and manual lessons work without a live connection.'},providers:await statusReader()});
  });
  const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:100*1024*1024,files:1,fields:8}});
  app.post('/api/projects/:id/assets',upload.single('file'),async(req,res)=>{
    if(!req.file?.size)throw new AppError('Choose a nonempty media file (up to 100 MB).');
    const name=path.basename(req.file.originalname.replaceAll('\\','/'));
    const format=kinds[path.extname(name).toLowerCase()];
    if(!format)throw new AppError('Supported media: PNG, JPG, WebP, BMP, MP4, MOV, WebM, WAV, MP3, OGG, M4A, FLAC.');
    const kind=req.body.kind||(format[0]==='audio'?'narration':format[0]);
    if((format[0]==='audio'&&!['narration','music','sfx'].includes(kind))||(format[0]!=='audio'&&kind!==format[0]))throw new AppError('The selected asset type does not match the file.');
    const asset=assetSchema.parse({id:randomUUID(),sceneId:req.body.sceneId||'',kind,filename:name,mime:format[1],size:req.file.size,source:req.body.source||'',license:req.body.license||'',prompt:req.body.prompt||'',createdAt:new Date().toISOString()});
    res.json(await store.mutate(req.params.id,async p=>{
      if(asset.sceneId&&!p.scenes.some(s=>s.id===asset.sceneId))throw new AppError('Choose an existing scene.');
      if(p.assets.length>=500)throw new AppError('A project can hold up to 500 assets.');
      const dir=path.join(store.dir(p.id),'assets');await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,assetDiskName(asset)),req.file.buffer);p.assets.push(asset);return p;
    }));
  });
  app.get('/api/projects/:id/assets/:assetId/file',async(req,res)=>{
    const p=await store.read(req.params.id),a=p.assets.find(a=>a.id===req.params.assetId);
    if(!a)throw new AppError('Asset not found',404);
    res.type(a.mime);res.sendFile(path.join(store.dir(p.id),'assets',assetDiskName(a)));
  });
  app.delete('/api/projects/:id/assets/:assetId',async(req,res)=>res.json(await store.mutate(req.params.id,p=>{if(!p.assets.some(a=>a.id===req.params.assetId))throw new AppError('Asset not found',404);p.assets=p.assets.filter(a=>a.id!==req.params.assetId);return p;})));
  app.get('/api/projects/:id/export',async(req,res,next)=>{
    const p=await store.read(req.params.id);
    for(const asset of p.assets)await fs.access(path.join(store.dir(p.id),'assets',assetDiskName(asset))).catch(()=>{throw new AppError(`Missing file: ${asset.filename}. Reimport it before exporting.`,409);});
    const helper=await fs.readFile(path.join(repoRoot,'resolve','build_timeline.py'),'utf8').catch(()=>null);
    const zip=archiver('zip',{zlib:{level:6}});
    zip.on('error',error=>{if(res.headersSent)res.destroy(error);else next(error);});
    res.attachment(`${p.title.replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,80)||'project'}-resolve-kit.zip`);zip.pipe(res);
    zip.append(JSON.stringify(exportManifest(p),null,2),{name:'project.json'});zip.append(handoffGuide(p),{name:'START-HERE.md'});zip.append(timelineCsv(p),{name:'timeline.csv'});zip.append(captionsSrt(p),{name:'captions.srt'});zip.append(scriptMarkdown(p),{name:'script.md'});
    if(helper)zip.append(helper,{name:'build_timeline.py'});
    for(const asset of p.assets)zip.file(path.join(store.dir(p.id),'assets',assetDiskName(asset)),{name:`assets/${assetDiskName(asset)}`});
    await zip.finalize();
  });
  const taskSchema=z.object({task:z.string().trim().min(1).max(8000)});
  app.post('/api/projects/:id/prompt',async(req,res)=>{const p=await store.read(req.params.id);res.json({prompt:makePrompt(p,taskSchema.parse(req.body).task)});});
  app.post('/api/projects/:id/import-plan',async(req,res)=>{
    const body=z.object({text:z.string().max(200000)}).parse(req.body);
    const text=body.text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
    let data;try{data=JSON.parse(text);}catch{throw new AppError('Paste a JSON object containing a scenes array.');}
    const parsed=z.object({scenes:z.array(sceneSchema.omit({id:true}).extend({id:z.string().optional()})).min(1).max(200)}).parse(data);
    res.json(await store.mutate(req.params.id,p=>{
      const seen=new Set();
      p.scenes=parsed.scenes.map(s=>{const id=s.id&&p.scenes.some(old=>old.id===s.id)?s.id:randomUUID();if(seen.has(id))throw new AppError('The plan repeats a scene ID.');seen.add(id);return {...s,id};});
      p.assets=p.assets.map(a=>({...a,sceneId:seen.has(a.sceneId)?a.sceneId:''}));return p;
    }));
  });
  app.get('/api/projects/:id/jobs',async(req,res)=>{await store.read(req.params.id);res.json(await store.jobs(req.params.id));});
  app.post('/api/projects/:id/jobs',async(req,res)=>{
    const {task,provider}=taskSchema.extend({provider:z.enum(['codex','claude'])}).parse(req.body),p=await store.read(req.params.id);
    if(controllers.size>=2)throw new AppError('Two AI tasks are already running. Finish or cancel one first.',429);
    const now=new Date().toISOString(),job={id:randomUUID(),provider,task,status:'queued',result:'',error:'',createdAt:now,updatedAt:now};
    const control=new AbortController();controllers.set(job.id,control);await store.saveJob(p.id,job);res.status(202).json(job);
    (async()=>{
      try{
        job.status='running';job.updatedAt=new Date().toISOString();await store.saveJob(p.id,job);
        const cwd=path.join(store.dir(p.id),'work');await fs.mkdir(cwd,{recursive:true});
        job.result=String(await providerRunner(provider,makePrompt(p,task),{cwd,signal:control.signal})).slice(0,200000);
        job.status=control.signal.aborted?'cancelled':'completed';
      }catch(error){job.status=control.signal.aborted?'cancelled':'failed';job.error=error.message;}
      finally{job.updatedAt=new Date().toISOString();await store.saveJob(p.id,job);controllers.delete(job.id);}
    })().catch(error=>console.error('Could not save AI task state:',error.message));
  });
  app.post('/api/projects/:id/jobs/:jobId/cancel',async(req,res)=>{
    const job=(await store.jobs(req.params.id)).find(j=>j.id===req.params.jobId);if(!job)throw new AppError('Task not found',404);
    const control=controllers.get(job.id);if(control){control.abort();job.status='cancelled';job.updatedAt=new Date().toISOString();await store.saveJob(req.params.id,job);}res.json(job);
  });
  app.use('/api',(_req,res)=>res.status(404).json({error:'API endpoint not found'}));
  app.use((error,_req,res,_next)=>{
    const status=error.status||(error instanceof z.ZodError?400:error instanceof multer.MulterError?400:500);
    const message=error instanceof z.ZodError?error.issues.map(e=>`${e.path.join('.')||'Input'}: ${e.message}`).join('; '):error instanceof multer.MulterError?'Upload rejected. Select one file up to 100 MB.':status>=500?'The app could not complete this operation. Check the local server log.':error.message;
    if(status>=500)console.error(error);res.status(status).json({error:message});
  });
  return {app,store,close:()=>{for(const c of controllers.values())c.abort();}};
}

import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { sceneSchema } from './schema.mjs';
import { AppError } from './store.mjs';

export const proposalSchema=z.object({text:z.string().max(200000),expectedRevision:z.number().int().nonnegative()});
export function checkRevision(project,expectedRevision) {
  if(project.revision!==expectedRevision)throw new AppError('This project changed after you started reviewing. Reload it and review the proposal again.',409);
}
export function previewPlan(project,text) {
  const clean=text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
  let data;try{data=JSON.parse(clean);}catch{throw new AppError('Paste a JSON object containing a scenes array.');}
  const raw=z.object({scenes:z.array(z.object({id:z.string().optional()}).passthrough()).min(1).max(200)}).parse(data);
  const provided=raw.scenes.map(s=>s.id).filter(Boolean);
  if(new Set(provided).size!==provided.length)throw new AppError('The plan repeats a scene ID.');
  const seen=new Set(),old=new Map(project.scenes.map(s=>[s.id,s]));
  const scenes=raw.scenes.map(s=>{
    const existing=old.get(s.id),id=existing?s.id:randomUUID();
    if(seen.has(id))throw new AppError('The plan repeats a scene ID.');seen.add(id);
    return sceneSchema.parse({...existing,...s,id});
  });
  if(scenes.reduce((sum,s)=>sum+s.duration,0)>3600)throw new AppError('Timeline must be under one hour.');
  for(const s of scenes)for(const [key,kinds] of [['visualAssetId',['image','video']],['narrationAssetId',['narration']]])if(s[key]&&!project.assets.some(a=>a.id===s[key]&&kinds.includes(a.kind)))throw new AppError(`The proposal selects a missing or incompatible asset for ${s.title}.`);
  const added=scenes.filter(s=>!old.has(s.id)).length,removed=project.scenes.filter(s=>!seen.has(s.id)).length;
  const changed=scenes.filter((s,i)=>old.has(s.id)&&(JSON.stringify(s)!==JSON.stringify(old.get(s.id))||project.scenes[i]?.id!==s.id)).length;
  return {scenes,summary:{added,removed,changed},baseRevision:project.revision};
}

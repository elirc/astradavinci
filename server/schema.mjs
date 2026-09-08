import { z } from 'zod';

export const idSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const short = z.string().max(500);
const prose = z.string().max(20000);
export const sceneSchema = z.object({
  id: idSchema, title: short.min(1), duration: z.number().min(0.1).max(600),
  purpose: prose.default(''), narration: prose.default(''), visualPrompt: prose.default(''),
  camera: short.default('Static'), audioNotes: prose.default(''),
  status: z.enum(['planned','ready','edited']).default('planned'), lessonId: short.default('first-cut'),
  visualAssetId: z.union([idSchema,z.literal('')]).default(''), narrationAssetId: z.union([idSchema,z.literal('')]).default(''),
  sourceIn: z.number().min(0).max(86400).default(0), narrationIn: z.number().min(0).max(86400).default(0)
});
export const assetSchema = z.object({
  id: idSchema, sceneId: z.union([idSchema,z.literal('')]),
  kind: z.enum(['image','video','narration','music','sfx']),
  filename: z.string().min(1).max(255).refine(s => !/[\\/\x00-\x1f]/.test(s), 'Use a file name, not a path'),
  mime: short, size: z.number().nonnegative(), source: prose.default(''), license: prose.default(''),
  prompt: prose.default(''), createdAt: z.string(), sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  metadata: z.object({
    duration: z.number().nonnegative().nullable().default(null), width: z.number().int().positive().nullable().default(null),
    height: z.number().int().positive().nullable().default(null), fps: z.number().positive().nullable().default(null),
    videoCodec: short.nullable().default(null), audioCodec: short.nullable().default(null), hasAudio: z.boolean().default(false),
    probeStatus: z.enum(['verified','unavailable','failed']).default('unavailable'), warning: short.default('')
  }).default({})
});
export const projectSchema = z.object({
  schemaVersion: z.literal(2), id: idSchema, revision: z.number().int().nonnegative(),
  title: short.min(1), idea: prose, style: prose, audience: short,
  targetDuration: z.number().min(1).max(3600), aspectRatio: z.enum(['16:9','9:16','1:1']), fps: z.union([z.literal(24),z.literal(25),z.literal(30),z.literal(50),z.literal(60)]),
  createdAt: z.string(), updatedAt: z.string(), scenes: z.array(sceneSchema).max(200),
  assets: z.array(assetSchema).max(500), skills: z.record(z.enum(['not-started','practiced','confident'])),
  notes: prose, characters: prose, resolveVersion: short, resolveEdition: z.enum(['unknown','free','studio']),
  stageChecks: z.record(z.boolean()),
  production: z.object({
    phase: z.enum(['idea','script','assets','edit','review','ready','published']).default('idea'),
    hook: prose.default(''), callToAction: prose.default(''), targetDate: short.default(''), blockers: prose.default(''),
    checklist: z.record(z.boolean()).default({})
  }).default({}),
  publishing: z.object({
    format: z.enum(['video','short']).default('video'), title: z.string().max(100).default(''), description: z.string().max(5000).default(''),
    tags: z.array(z.string().max(100)).max(100).default([]), visibility: z.enum(['private','unlisted','public']).default('private'),
    thumbnailAssetId: z.union([idSchema,z.literal('')]).default(''), renderAssetId: z.union([idSchema,z.literal('')]).default(''),
    publishedUrl: z.string().max(2000).refine(s => !s || /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(s), 'Use an HTTPS YouTube URL').default(''), publishedAt: short.default(''),
    chapters: z.array(z.object({id:idSchema,title:short.min(1),time:z.number().nonnegative().max(86400)})).max(200).default([]),
    checks: z.record(z.boolean()).default({})
  }).default({}),
  reviewNotes: z.array(z.object({id:idSchema,sceneId:z.union([idSchema,z.literal('')]).default(''),time:z.number().nonnegative().max(86400).nullable().default(null),text:prose.min(1),resolved:z.boolean().default(false)})).max(500).default([])
}).superRefine((p,ctx) => {
  if (new Set(p.scenes.map(s=>s.id)).size !== p.scenes.length) ctx.addIssue({code:'custom',message:'Scene IDs must be unique'});
  if (new Set(p.assets.map(a=>a.id)).size !== p.assets.length) ctx.addIssue({code:'custom',message:'Asset IDs must be unique'});
  if (p.scenes.reduce((sum,s)=>sum+s.duration,0)>3600) ctx.addIssue({code:'custom',message:'Timeline must be under one hour'});
  for (const scene of p.scenes) {
    for (const [key,kinds] of [['visualAssetId',['image','video']],['narrationAssetId',['narration']]]) {
      if (scene[key] && !p.assets.some(a=>a.id===scene[key]&&kinds.includes(a.kind))) ctx.addIssue({code:'custom',message:`${scene.title}: selected ${key} is missing or has the wrong media type`});
    }
  }
  for (const [key,kind] of [['thumbnailAssetId','image'],['renderAssetId','video']]) {
    if (p.publishing[key] && !p.assets.some(a=>a.id===p.publishing[key]&&a.kind===kind)) ctx.addIssue({code:'custom',message:`Selected ${key} is missing or has the wrong media type`});
  }
  if (new Set(p.reviewNotes.map(n=>n.id)).size!==p.reviewNotes.length) ctx.addIssue({code:'custom',message:'Review note IDs must be unique'});
  if (new Set(p.publishing.chapters.map(c=>c.id)).size!==p.publishing.chapters.length) ctx.addIssue({code:'custom',message:'Chapter IDs must be unique'});
});
export function normalizeProject(input) {
  if (input?.schemaVersion === 1) return projectSchema.parse({...input,schemaVersion:2});
  return projectSchema.parse(input);
}
export const createSchema = z.object({
  title: short.min(1).default('Untitled film'), idea: prose.default(''), style: prose.default('Warm cinematic illustration'),
  audience: short.default('YouTube viewers'), targetDuration: z.number().min(1).max(3600).default(60),
  aspectRatio: z.enum(['16:9','9:16','1:1']).default('16:9'), fps: z.union([z.literal(24),z.literal(25),z.literal(30),z.literal(50),z.literal(60)]).default(24), sample: z.boolean().default(false)
});

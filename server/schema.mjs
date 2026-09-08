import { z } from 'zod';

export const idSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const short = z.string().max(500);
const prose = z.string().max(20000);
export const sceneSchema = z.object({
  id: idSchema, title: short.min(1), duration: z.number().min(0.1).max(600),
  purpose: prose.default(''), narration: prose.default(''), visualPrompt: prose.default(''),
  camera: short.default('Static'), audioNotes: prose.default(''),
  status: z.enum(['planned','ready','edited']).default('planned'), lessonId: short.default('first-cut')
});
export const assetSchema = z.object({
  id: idSchema, sceneId: z.union([idSchema,z.literal('')]),
  kind: z.enum(['image','video','narration','music','sfx']),
  filename: z.string().min(1).max(255).refine(s => !/[\\/\x00-\x1f]/.test(s), 'Use a file name, not a path'),
  mime: short, size: z.number().nonnegative(), source: prose.default(''), license: prose.default(''),
  prompt: prose.default(''), createdAt: z.string()
});
export const projectSchema = z.object({
  schemaVersion: z.literal(1), id: idSchema, revision: z.number().int().nonnegative(),
  title: short.min(1), idea: prose, style: prose, audience: short,
  targetDuration: z.number().min(1).max(3600), aspectRatio: z.enum(['16:9','9:16','1:1']), fps: z.literal(24),
  createdAt: z.string(), updatedAt: z.string(), scenes: z.array(sceneSchema).max(200),
  assets: z.array(assetSchema).max(500), skills: z.record(z.enum(['not-started','practiced','confident'])),
  notes: prose, characters: prose, resolveVersion: short, resolveEdition: z.enum(['unknown','free','studio']),
  stageChecks: z.record(z.boolean())
}).superRefine((p,ctx) => {
  if (new Set(p.scenes.map(s=>s.id)).size !== p.scenes.length) ctx.addIssue({code:'custom',message:'Scene IDs must be unique'});
  if (new Set(p.assets.map(a=>a.id)).size !== p.assets.length) ctx.addIssue({code:'custom',message:'Asset IDs must be unique'});
  if (p.scenes.reduce((sum,s)=>sum+s.duration,0)>3600) ctx.addIssue({code:'custom',message:'Timeline must be under one hour'});
});
export const createSchema = z.object({
  title: short.min(1).default('Untitled film'), idea: prose.default(''), style: prose.default('Warm cinematic illustration'),
  audience: short.default('YouTube viewers'), targetDuration: z.number().min(1).max(3600).default(60),
  aspectRatio: z.enum(['16:9','9:16','1:1']).default('16:9'), sample: z.boolean().default(false)
});

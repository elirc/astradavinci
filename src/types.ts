export type View = 'storyboard' | 'production' | 'project' | 'learn' | 'assets' | 'copilot' | 'resolve';
export type ProviderId = 'codex' | 'claude';
export type SkillProgress = 'not-started' | 'practiced' | 'confident';
export interface Scene {
  id: string; title: string; duration: number; purpose: string; narration: string;
  visualPrompt: string; camera: string; audioNotes: string;
  status: 'planned' | 'ready' | 'edited'; lessonId: string;
  visualAssetId: string; narrationAssetId: string; sourceIn: number; narrationIn: number;
}
export interface Asset {
  id: string; sceneId: string; kind: 'image' | 'video' | 'narration' | 'music' | 'sfx';
  filename: string; mime: string; size: number; source: string; license: string;
  prompt: string; createdAt: string;
  sha256?: string;
  metadata: { duration: number | null; width: number | null; height: number | null; fps: number | null; videoCodec: string | null; audioCodec: string | null; hasAudio: boolean; probeStatus: 'verified' | 'unavailable' | 'failed'; warning: string };
}
export interface Project {
  schemaVersion: 2; id: string; revision: number; title: string; idea: string; style: string;
  audience: string; targetDuration: number; aspectRatio: '16:9' | '9:16' | '1:1'; fps: 24 | 25 | 30 | 50 | 60;
  createdAt: string; updatedAt: string; scenes: Scene[]; assets: Asset[];
  skills: Record<string, SkillProgress>; notes: string; resolveVersion: string;
  resolveEdition: 'unknown' | 'free' | 'studio'; stageChecks: Record<string, boolean>; characters: string;
  production: { phase: 'idea' | 'script' | 'assets' | 'edit' | 'review' | 'ready' | 'published'; hook: string; callToAction: string; targetDate: string; blockers: string; checklist: Record<string, boolean> };
  publishing: { format: 'video' | 'short'; title: string; description: string; tags: string[]; visibility: 'private' | 'unlisted' | 'public'; thumbnailAssetId: string; renderAssetId: string; publishedUrl: string; publishedAt: string; chapters: { id: string; title: string; time: number }[]; checks: Record<string, boolean> };
  reviewNotes: { id: string; sceneId: string; time: number | null; text: string; resolved: boolean }[];
}
export interface Lesson {
  id: string; title: string; category: string; minutes: number; why: string; steps: string[];
  expected: string; exercise: string; check: string; source: string;
}
export interface ProviderStatus {
  id: ProviderId; name: string; installed: boolean; authenticated: boolean;
  authMode: string; message: string; usage: string;
}
export interface SystemStatus {
  resolve: { installed: boolean; version: string | null; edition: string; message: string };
  providers: ProviderStatus[];
  media?: { installed: boolean; message: string };
}
export interface Readiness { checks: { id: string; label: string; status: 'pass' | 'warning' | 'blocked'; detail: string }[]; ready: boolean; counts: { scenes: number; visuals: number; narrations: number; unresolvedNotes: number }; totalDuration: number }
export interface Revision { revision: number; updatedAt: string; title: string; sceneCount: number; assetCount: number }
export interface PlanPreview { scenes: Scene[]; summary: { added: number; removed: number; changed: number }; baseRevision: number }
export interface Job {
  id: string; provider: ProviderId; task: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'interrupted';
  result: string; error: string; createdAt: string; updatedAt: string;
}

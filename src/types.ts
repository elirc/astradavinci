export type View = 'storyboard' | 'project' | 'learn' | 'assets' | 'copilot' | 'resolve';
export type ProviderId = 'codex' | 'claude';
export type SkillProgress = 'not-started' | 'practiced' | 'confident';
export interface Scene {
  id: string; title: string; duration: number; purpose: string; narration: string;
  visualPrompt: string; camera: string; audioNotes: string;
  status: 'planned' | 'ready' | 'edited'; lessonId: string;
}
export interface Asset {
  id: string; sceneId: string; kind: 'image' | 'video' | 'narration' | 'music' | 'sfx';
  filename: string; mime: string; size: number; source: string; license: string;
  prompt: string; createdAt: string;
}
export interface Project {
  schemaVersion: 1; id: string; revision: number; title: string; idea: string; style: string;
  audience: string; targetDuration: number; aspectRatio: '16:9' | '9:16' | '1:1'; fps: 24;
  createdAt: string; updatedAt: string; scenes: Scene[]; assets: Asset[];
  skills: Record<string, SkillProgress>; notes: string; resolveVersion: string;
  resolveEdition: 'unknown' | 'free' | 'studio'; stageChecks: Record<string, boolean>; characters: string;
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
}
export interface Job {
  id: string; provider: ProviderId; task: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'interrupted';
  result: string; error: string; createdAt: string; updatedAt: string;
}

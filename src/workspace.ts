import type { Asset, Project, Scene } from './types';

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, headers: { ...(init?.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...init?.headers } });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : data?.error?.message || data?.message || `Request failed (${response.status}). Please try again.`);
  return data as T;
}
export const json = (body: unknown) => JSON.stringify(body);
export const time = (seconds: number) => {
  const rounded = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(rounded / 60);
  return `${minutes.toString().padStart(2, '0')}:${(rounded % 60).toString().padStart(2, '0')}`;
};
export const assetUrl = (project: Project, asset: Asset) => `/api/projects/${project.id}/assets/${asset.id}/file`;
export async function downloadKit(project: Project): Promise<void> {
  await api<{ ok: boolean }>(`/api/projects/${project.id}/export?check=1`);
  window.location.assign(`/api/projects/${project.id}/export`);
}
export const sceneTake = (project: Project, scene: Scene, kind: 'visual' | 'narration') => {
  const selected = kind === 'visual' ? scene.visualAssetId : scene.narrationAssetId;
  if (selected) return project.assets.find(asset => asset.id === selected);
  return project.assets.slice().reverse().find(asset => asset.sceneId === scene.id && (kind === 'visual' ? ['image', 'video'].includes(asset.kind) : asset.kind === 'narration'));
};

export function uploadWithProgress<T>(path: string, body: FormData, onProgress: (percent: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', path);
    request.responseType = 'json';
    request.upload.onprogress = event => { if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100)); };
    request.onload = () => {
      const response = request.response;
      if (request.status >= 200 && request.status < 300) resolve(response as T);
      else reject(new Error(typeof response?.error === 'string' ? response.error : `Upload failed (${request.status}). Please try again.`));
    };
    request.onerror = () => reject(new Error('The upload connection was interrupted. Check that the local app is running and try again.'));
    request.onabort = () => reject(new Error('The upload was cancelled.'));
    request.send(body);
  });
}

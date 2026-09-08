import { AlertCircle, CheckCircle2, Film, Music2 } from 'lucide-react';
import { Field } from './Field';
import type { Asset, Project, Scene } from './types';
import { assetUrl, sceneTake, time } from './workspace';

export function AssetAttribution({ asset, project, onChange }: { asset: Asset; project: Project; onChange: (update: Partial<Asset>) => void }) {
  return <details className="asset-edit-details"><summary>Edit assignment & attribution</summary>
    <Field label={`Scene assignment for ${asset.filename}`}><select value={asset.sceneId} onChange={e => onChange({ sceneId: e.target.value })}><option value="">Project-wide</option>{project.scenes.map((scene, index) => <option key={scene.id} value={scene.id}>{index + 1}. {scene.title}</option>)}</select></Field>
    <Field label={`Source for ${asset.filename}`}><textarea rows={2} maxLength={20000} value={asset.source} onChange={e => onChange({ source: e.target.value })} placeholder="Original creator, source URL, or creation tool" /></Field>
    <Field label={`License for ${asset.filename}`}><textarea rows={2} maxLength={20000} value={asset.license} onChange={e => onChange({ license: e.target.value })} placeholder="Record permission for your intended use" /></Field>
    <Field label={`Creation notes for ${asset.filename}`}><textarea rows={3} maxLength={20000} value={asset.prompt} onChange={e => onChange({ prompt: e.target.value })} /></Field>
    <p className="text-small muted">Use Save project to keep these changes.</p>
  </details>;
}

export function AssetMetadata({ asset }: { asset: Asset }) {
  const meta = asset.metadata;
  if (!meta) return null;
  const facts = [meta.duration !== null ? time(meta.duration) : '', meta.width && meta.height ? `${meta.width} × ${meta.height}` : '', meta.fps ? `${Number(meta.fps.toFixed(3))} fps` : '', meta.videoCodec || meta.audioCodec || ''].filter(Boolean);
  return <div className={`media-metadata ${meta.probeStatus}`}>
    {facts.length > 0 && <div>{facts.map(fact => <span key={fact}>{fact}</span>)}</div>}
    <small>{meta.probeStatus === 'verified' ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}{meta.probeStatus === 'verified' ? 'File metadata verified' : meta.warning || 'File metadata unavailable; verify in Resolve.'}</small>
    {meta.probeStatus === 'verified' && meta.warning && <small>{meta.warning}</small>}
  </div>;
}

export function SceneMediaControls({ project, scene, onChange }: { project: Project; scene: Scene; onChange: (update: Partial<Scene>) => void }) {
  const visual = sceneTake(project, scene, 'visual');
  const narration = sceneTake(project, scene, 'narration');
  const selectedLabel = (asset: Asset) => `${asset.filename}${asset.sceneId === scene.id ? ' · this scene' : ''}`;
  return <section className="scene-takes" aria-label="Selected scene media">
    <div className="take-heading"><Film size={15} /><h3>Choose the takes</h3></div>
    <Field label="Visual take" hint="Choose a specific file to keep the handoff stable as you add versions."><select value={scene.visualAssetId} onChange={e => onChange({ visualAssetId: e.target.value, sourceIn: 0 })}>
      <option value="">Latest visual assigned to this scene</option>
      {project.assets.filter(asset => ['image', 'video'].includes(asset.kind)).map(asset => <option key={asset.id} value={asset.id}>{selectedLabel(asset)}</option>)}
    </select></Field>
    {visual && <><p className="take-filename">Using {visual.filename}</p><AssetMetadata asset={visual} />{visual.kind === 'video' && <><video className="take-video" key={visual.id} src={assetUrl(project, visual)} controls preload="metadata" aria-label="Selected visual preview" /><Field label="Visual source in (seconds)" hint={`Use ${scene.duration}s of the clip starting here. The browser player shows the original clip.`}><input type="number" min="0" step="0.01" max="86400" value={scene.sourceIn} onChange={e => onChange({ sourceIn: Number(e.target.value) })} /></Field>{visual.metadata?.duration !== null && visual.metadata?.duration !== undefined && scene.sourceIn + scene.duration > visual.metadata.duration + 0.05 && <p className="inline-warning">This cut extends beyond the source clip. Choose a longer take or shorten the scene.</p>}</>}</>}
    <Field label="Narration take"><select value={scene.narrationAssetId} onChange={e => onChange({ narrationAssetId: e.target.value, narrationIn: 0 })}>
      <option value="">Latest narration assigned to this scene</option>
      {project.assets.filter(asset => asset.kind === 'narration').map(asset => <option key={asset.id} value={asset.id}>{selectedLabel(asset)}</option>)}
    </select></Field>
    {narration && <><p className="take-filename"><Music2 size={12} /> {narration.filename}</p><audio className="take-audio" key={narration.id} src={assetUrl(project, narration)} controls preload="metadata" /><Field label="Narration source in (seconds)"><input type="number" min="0" step="0.01" max="86400" value={scene.narrationIn} onChange={e => onChange({ narrationIn: Number(e.target.value) })} /></Field><AssetMetadata asset={narration} /></>}
  </section>;
}

import { useEffect, useState } from 'react';
import { Check, Eye, Upload } from 'lucide-react';
import { Field } from './Field';
import type { PlanPreview, Project } from './types';
import { api, json, time } from './workspace';

interface Props {
  project: Project; dirty: boolean; busy: boolean; text: string;
  onText: (value: string) => void; save: () => Promise<Project>;
  run: (operation: () => Promise<void>) => Promise<void>; onApply: (project: Project) => void;
}
export function PlanReview({ project, dirty, busy, text, onText, save, run, onApply }: Props) {
  const [preview, setPreview] = useState<PlanPreview | null>(null);
  const [previewText, setPreviewText] = useState('');
  useEffect(() => { setPreview(null); }, [project.id]);
  const stale = !!preview && (dirty || project.revision !== preview.baseRevision || text !== previewText);
  return <section className="panel plan-review">
    <div className="panel-heading"><Upload size={17} /><h2>Apply a scene proposal</h2></div>
    <p className="muted">Paste your assistant’s JSON object with a <code>scenes</code> array. Review the proposed order and changes before replacing your scene list. Every applied version is saved in project history.</p>
    <Field label="Proposed scene JSON"><textarea className="code-text" rows={7} value={text} onChange={e => { onText(e.target.value); setPreview(null); }} placeholder={'{ "scenes": [ { "title": "Opening shot", "duration": 6 } ] }'} /></Field>
    <button className="button" disabled={busy || !text.trim()} onClick={() => void run(async () => {
      const current = await save();
      const result = await api<PlanPreview>(`/api/projects/${current.id}/preview-plan`, { method: 'POST', body: json({ text, expectedRevision: current.revision }) });
      setPreviewText(text); setPreview(result);
    })}><Eye size={15} /> Review proposal</button>
    {preview && <div className="proposal-preview">
      <div className="proposal-counts"><span><strong>{preview.summary.added}</strong> added</span><span><strong>{preview.summary.changed}</strong> changed</span><span><strong>{preview.summary.removed}</strong> removed</span></div>
      <p className="text-small muted">{preview.scenes.length} proposed scenes · {time(preview.scenes.reduce((total, scene) => total + scene.duration, 0))} planned runtime</p>
      <ol>{preview.scenes.map((scene, index) => {
        const previous = project.scenes.find(item => item.id === scene.id);
        return <li key={`${scene.id}-${index}`}><span><strong>{scene.title}</strong>{previous && previous.title !== scene.title && <small>Previously: {previous.title}</small>}{scene.narration && <p>{scene.narration}</p>}</span><span>{scene.duration}s</span></li>;
      })}</ol>
      {preview.summary.removed > 0 && <p className="inline-warning">Removed scenes lose their scene assignments; their files stay in the asset library.</p>}
      {stale && <p className="inline-warning">The project or proposal changed. Review the proposal again before applying it.</p>}
      <button className="button primary" disabled={busy || stale} onClick={() => void run(async () => {
        const next = await api<Project>(`/api/projects/${project.id}/import-plan`, { method: 'POST', body: json({ text: previewText, expectedRevision: preview.baseRevision }) });
        onApply(next); onText(''); setPreview(null);
      })}><Check size={15} /> Apply reviewed proposal</button>
    </div>}
  </section>;
}

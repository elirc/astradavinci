import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Check, CheckCircle2, Clock3, Download, ExternalLink, Film, History, ImagePlus, ListChecks, LoaderCircle, MessageSquare, Plus, RotateCcw, Trash2, Upload, Youtube } from 'lucide-react';
import { Field } from './Field';
import { AssetMetadata } from './MediaControls';
import type { Project, Readiness, Revision } from './types';
import { api, assetUrl, json, time, downloadKit } from './workspace';

interface Props {
  project: Project; dirty: boolean; busy: boolean;
  change: (update: Partial<Project>) => void;
  save: () => Promise<Project>;
  run: (operation: () => Promise<void>) => Promise<void>;
  onRestore: (project: Project) => void;
  onImport: () => void;
  onAssets: () => void;
  onResolve: () => void;
}

const phases: { id: Project['production']['phase']; title: string; detail: string }[] = [
  { id: 'idea', title: 'Idea', detail: 'Define the promise, audience, and opening hook.' },
  { id: 'script', title: 'Script', detail: 'Lock the story and choose the shots that tell it.' },
  { id: 'assets', title: 'Assets', detail: 'Gather visuals, record narration, and choose your takes.' },
  { id: 'edit', title: 'Edit', detail: 'Build and refine your timeline in DaVinci Resolve.' },
  { id: 'review', title: 'Review', detail: 'Watch the actual export and capture timestamped fixes.' },
  { id: 'ready', title: 'Ready', detail: 'Check the render, package the video, and prepare to publish.' },
  { id: 'published', title: 'Published', detail: 'Record the live video link and keep a complete project backup.' },
];
const releaseChecks = [
  { id: 'watchedExport', label: 'Watched the exported video from start to finish' },
  { id: 'audioChecked', label: 'Checked dialogue, music levels, and headphones' },
  { id: 'captionsChecked', label: 'Reviewed caption wording and timing' },
  { id: 'rightsChecked', label: 'Confirmed permission for all visuals, voices, and music' },
  { id: 'thumbnailChecked', label: 'Checked title and thumbnail at phone size' },
];

function ReadinessPanel({ project, dirty }: { project: Project; dirty: boolean }) {
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    let active = true;
    setReadiness(null); setFailure('');
    api<Readiness>(`/api/projects/${project.id}/readiness`).then(value => { if (active) setReadiness(value); }).catch(error => { if (active) setFailure(error.message); });
    return () => { active = false; };
  }, [project.id, project.revision, attempt]);
  const passes = readiness?.checks.filter(check => check.status === 'pass').length || 0;
  return <section className="panel production-readiness" aria-label="Release readiness">
    <div className="panel-heading"><ListChecks size={18} /><h2>Release readiness</h2></div>
    <p className="text-small muted">Checks the saved project and its files. Your production stage is tracked separately.</p>
    {dirty && <p className="inline-warning">Save your changes to refresh these checks.</p>}
    {failure ? <div className="inline-warning">{failure}<button className="text-button" onClick={() => setAttempt(value => value + 1)}>Retry checks</button></div> : !readiness ? <p className="muted"><LoaderCircle size={15} className="spin" /> Checking project files…</p> : <>
      <div className={`release-score ${readiness.ready ? 'ready' : ''}`}><strong>{passes}<span>/{readiness.checks.length}</span></strong><span>{readiness.ready ? 'Release checks complete' : 'Checks complete'}<small>Saved revision {project.revision}</small></span></div>
      <div className="release-progress"><span style={{ width: `${readiness.checks.length ? passes / readiness.checks.length * 100 : 0}%` }} /></div>
      <ul className="readiness-checks">{readiness.checks.filter(check => showAll || check.status !== 'pass').map(check => <li className={check.status} key={check.id}>{check.status === 'pass' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}<span><strong>{check.label}</strong><small>{check.detail}</small></span></li>)}</ul>
      <button className="text-button readiness-toggle" onClick={() => setShowAll(value => !value)}>{showAll ? 'Show items needing attention' : `Show all ${readiness.checks.length} checks`}</button>
    </>}
  </section>;
}

function ProjectHistory({ project, dirty, busy, save, run, onRestore, onImport }: Pick<Props, 'project' | 'dirty' | 'busy' | 'save' | 'run' | 'onRestore' | 'onImport'>) {
  const [history, setHistory] = useState<Revision[]>([]);
  const [failure, setFailure] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setFailure('');
    api<{ history: Revision[] }>(`/api/projects/${project.id}/history`).then(value => { if (active) setHistory(value.history); }).catch(error => { if (active) setFailure(error.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [project.id, project.revision, attempt]);
  return <div className="stack">
    <section className="panel backup-intro"><div className="panel-heading"><Download size={18} /><h2>A complete copy of your work</h2></div>
      <p className="muted">Download a ZIP containing your project, media, publishing notes, and Resolve handoff. Import that ZIP to restore it as a new project, including its media.</p>
      <div className="panel-action-row"><button className="button primary" disabled={busy} onClick={() => void run(async () => { const current = await save(); await downloadKit(current); })}><Download size={15} /> Download project backup</button><button className="button" disabled={busy} onClick={onImport}><Upload size={15} /> Import backup</button></div>
      <p className="text-small muted">Keep a copy on another drive. Importing a standalone JSON manifest restores the plan; it does not contain your media.</p>
    </section>
    <section className="panel"><div className="panel-heading"><History size={18} /><h2>Project history</h2><span className="count-badge">Revision {project.revision}</span></div>
      <p className="muted">Restore an earlier saved plan as a new revision. Your original media files stay on disk. The most recent 50 snapshots are retained.</p>
      {dirty && <p className="inline-warning">You have unsaved changes. Restoring a snapshot will discard this draft after confirmation.</p>}
      {failure && <div className="inline-warning">{failure}<button className="text-button" onClick={() => setAttempt(value => value + 1)}>Retry history</button></div>}
      {loading ? <p className="muted">Loading saved revisions…</p> : !history.length && !failure ? <p className="muted">Your previous versions will appear after the next save.</p> : <ol className="revision-list">{history.map(revision => <li key={revision.revision}><div className="revision-symbol"><History size={16} /></div><span><strong>Revision {revision.revision} <small>{revision.revision === project.revision ? 'Current' : ''}</small></strong><span>{revision.title}</span><small>{new Date(revision.updatedAt).toLocaleString()} · {revision.sceneCount} scenes · {revision.assetCount} assets</small></span><button className="button small" disabled={busy || revision.revision === project.revision} aria-label={`Restore revision ${revision.revision}`} onClick={() => {
        if (!window.confirm(`${dirty ? 'Discard your unsaved changes and restore' : 'Restore'} revision ${revision.revision}? The current saved project will remain in history.`)) return;
        void run(async () => onRestore(await api<Project>(`/api/projects/${project.id}/history/${revision.revision}/restore`, { method: 'POST', body: json({ expectedRevision: project.revision }) })));
      }}><RotateCcw size={13} /> Restore</button></li>)}</ol>}
    </section>
  </div>;
}

function ReleaseDetails({ project, change, onAssets }: Pick<Props, 'project' | 'change' | 'onAssets'>) {
  const [tags, setTags] = useState(project.publishing.tags.join(', '));
  useEffect(() => { setTags(project.publishing.tags.join(', ')); }, [project.id, project.revision]);
  const update = (value: Partial<Project['publishing']>) => change({ publishing: { ...project.publishing, ...value } });
  const thumbnail = project.assets.find(asset => asset.id === project.publishing.thumbnailAssetId && asset.kind === 'image');
  const generateChapters = () => {
    if (project.publishing.chapters.length && !window.confirm('Replace the current chapters with scene start times?')) return;
    let offset = 0;
    const chapters = project.scenes.map(scene => { const chapter = { id: crypto.randomUUID(), title: scene.title, time: offset }; offset += Math.round(scene.duration * project.fps) / project.fps; return chapter; });
    update({ chapters });
  };
  return <div className="stack">
    <section className="panel"><div className="panel-heading"><Youtube size={19} /><h2>Package your video</h2></div>
      <div className="field-row"><Field label="YouTube format"><select value={project.publishing.format} onChange={e => update({ format: e.target.value as Project['publishing']['format'] })}><option value="video">Regular YouTube video</option><option value="short">YouTube Short</option></select></Field><Field label="Planned visibility"><select value={project.publishing.visibility} onChange={e => update({ visibility: e.target.value as Project['publishing']['visibility'] })}><option value="private">Private</option><option value="unlisted">Unlisted</option><option value="public">Public</option></select></Field></div>
      <Field label="YouTube title" hint={`${project.publishing.title.length}/100 characters`}><input maxLength={100} value={project.publishing.title} onChange={e => update({ title: e.target.value })} placeholder="A clear promise that your video delivers" /></Field>
      <Field label="YouTube description" hint={`${project.publishing.description.length}/5000 characters. Chapters are included separately in the publishing kit.`}><textarea rows={7} maxLength={5000} value={project.publishing.description} onChange={e => update({ description: e.target.value })} placeholder="Lead with what the viewer gets. Add context, credits, and useful links." /></Field>
      <Field label="Video tags" hint="Separate tags with commas."><input value={tags} onChange={e => { setTags(e.target.value); update({ tags: e.target.value.split(',').map(tag => tag.trim()).filter(Boolean) }); }} placeholder="DaVinci Resolve, short film, animation" /></Field>
      <Field label="Thumbnail image"><select value={project.publishing.thumbnailAssetId} onChange={e => update({ thumbnailAssetId: e.target.value, checks: { ...project.publishing.checks, thumbnailChecked: false } })}><option value="">Choose an image from the asset library</option>{project.assets.filter(asset => asset.kind === 'image').map(asset => <option key={asset.id} value={asset.id}>{asset.filename}</option>)}</select></Field>
      <div className={`packaging-preview ${project.publishing.format === 'short' ? 'short-format' : ''}`}><div>{thumbnail ? <img src={assetUrl(project, thumbnail)} alt="Selected thumbnail preview" /> : <span><ImagePlus size={28} />Add a thumbnail</span>}</div><strong>{project.publishing.title || 'Your video title goes here'}</strong><small>{project.publishing.format === 'short' ? 'Shorts packaging' : 'Video packaging'} preview · {project.publishing.visibility}</small></div>
      <button className="text-button" onClick={onAssets}>Import a thumbnail or finished render <ArrowRight size={14} /></button>
    </section>
    <section className="panel"><div className="panel-heading"><Clock3 size={17} /><h2>Chapters</h2></div><p className="muted text-small">Use timestamps from your finished video. Scene start times are a starting point; update them after the edit.</p>
      <div className="chapter-list">{project.publishing.chapters.map((chapter, index) => <div className="chapter-row" key={chapter.id}><Field label={`Chapter ${index + 1} time (seconds)`}><input type="number" min="0" max="86400" step="1" value={chapter.time} onChange={e => update({ chapters: project.publishing.chapters.map(item => item.id === chapter.id ? { ...item, time: Number(e.target.value) } : item) })} /></Field><Field label={`Chapter ${index + 1} title`}><input maxLength={500} value={chapter.title} onChange={e => update({ chapters: project.publishing.chapters.map(item => item.id === chapter.id ? { ...item, title: e.target.value } : item) })} /></Field><button className="icon-button danger" aria-label={`Remove chapter ${index + 1}`} onClick={() => update({ chapters: project.publishing.chapters.filter(item => item.id !== chapter.id) })}><Trash2 size={15} /></button></div>)}</div>
      <div className="panel-action-row"><button className="button small" disabled={project.publishing.chapters.length >= 200} onClick={() => update({ chapters: [...project.publishing.chapters, { id: crypto.randomUUID(), title: `Chapter ${project.publishing.chapters.length + 1}`, time: 0 }] })}><Plus size={14} /> Add chapter</button><button className="text-button" disabled={!project.scenes.length} onClick={generateChapters}>Use scene start times</button></div>
    </section>
    <section className="panel"><div className="panel-heading"><ExternalLink size={17} /><h2>Published video</h2></div><p className="muted text-small">Upload your finished render in YouTube Studio, then record the link here. Publishing metadata remains local until you copy it into YouTube.</p><Field label="Published YouTube URL"><input type="url" maxLength={2000} value={project.publishing.publishedUrl} onChange={e => update({ publishedUrl: e.target.value })} placeholder="https://www.youtube.com/watch?v=…" /></Field><Field label="Publication date"><input type="date" value={project.publishing.publishedAt.slice(0, 10)} onChange={e => update({ publishedAt: e.target.value })} /></Field>{/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(project.publishing.publishedUrl) && <a className="text-link" href={project.publishing.publishedUrl} target="_blank" rel="noreferrer">Open published video <ExternalLink size={13} /></a>}</section>
  </div>;
}

function RenderReview({ project, change, onAssets }: Pick<Props, 'project' | 'change' | 'onAssets'>) {
  const player = useRef<HTMLVideoElement>(null);
  const [note, setNote] = useState('');
  const [noteTime, setNoteTime] = useState('');
  const [noteScene, setNoteScene] = useState('');
  const [showResolved, setShowResolved] = useState(false);
  const [playError, setPlayError] = useState(false);
  const render = project.assets.find(asset => asset.id === project.publishing.renderAssetId && asset.kind === 'video');
  const notes = project.reviewNotes.filter(item => showResolved || !item.resolved);
  const unresolved = project.reviewNotes.filter(item => !item.resolved).length;
  useEffect(() => { setPlayError(false); }, [render?.id]);
  return <div className="stack">
    <section className="panel"><div className="panel-heading"><Film size={18} /><h2>Watch the actual export</h2></div>
      <Field label="Final render"><select value={project.publishing.renderAssetId} onChange={e => change({ publishing: { ...project.publishing, renderAssetId: e.target.value, checks: {} } })}><option value="">Choose an exported video</option>{project.assets.filter(asset => asset.kind === 'video').map(asset => <option key={asset.id} value={asset.id}>{asset.filename}</option>)}</select></Field>
      {render ? <><video key={render.id} ref={player} className="final-render-player" src={assetUrl(project, render)} controls preload="metadata" aria-label="Final render review player" onError={() => setPlayError(true)} /><AssetMetadata asset={render} />{playError && <p className="inline-warning">This browser cannot play the file’s codec. Open it in Resolve or a local media player, and enter review timestamps below.</p>}<div className="panel-action-row"><button className="button small" onClick={() => { const current = player.current?.currentTime || 0; setNoteTime(current.toFixed(2)); player.current?.pause(); document.getElementById('review-note-text')?.focus(); }}><Plus size={14} /> Note at current time</button><a className="text-link" href={assetUrl(project, render)} download={render.filename}>Open render file <Download size={13} /></a></div></> : <div className="render-empty"><Film size={32} /><h3>Bring your Resolve export back here.</h3><p>Import the finished video, review playback, and turn your notes into a clear list of fixes.</p><button className="button" onClick={onAssets}><Upload size={15} /> Open asset library</button></div>}
    </section>
    <section className="panel"><div className="panel-heading"><MessageSquare size={18} /><h2>Review notes</h2><span className="count-badge">{unresolved} open</span></div>
      <Field label="Review note"><textarea id="review-note-text" rows={3} maxLength={20000} value={note} onChange={e => setNote(e.target.value)} placeholder="What needs to change, and what should the viewer see or hear instead?" /></Field>
      <div className="field-row"><Field label="Note time (seconds)" hint="Leave empty for a general note."><input type="number" min="0" max="86400" step="0.01" value={noteTime} onChange={e => setNoteTime(e.target.value)} /></Field><Field label="Related scene"><select value={noteScene} onChange={e => setNoteScene(e.target.value)}><option value="">Whole video</option>{project.scenes.map(scene => <option key={scene.id} value={scene.id}>{scene.title}</option>)}</select></Field></div>
      <button className="button primary" disabled={!note.trim() || project.reviewNotes.length >= 500 || (noteTime !== '' && (!Number.isFinite(Number(noteTime)) || Number(noteTime) < 0 || Number(noteTime) > 86400))} onClick={() => { change({ reviewNotes: [...project.reviewNotes, { id: crypto.randomUUID(), sceneId: noteScene, time: noteTime === '' ? null : Number(noteTime), text: note.trim(), resolved: false }] }); setNote(''); setNoteTime(''); }}><Plus size={15} /> Add review note</button>
      <label className="show-resolved"><input type="checkbox" checked={showResolved} onChange={e => setShowResolved(e.target.checked)} /> Show resolved notes</label>
      {!notes.length ? <p className="muted text-small">{project.reviewNotes.length ? 'All review notes are resolved.' : 'No notes yet. Watch your export and capture anything that interrupts the story.'}</p> : <ul className="review-notes">{notes.map(item => <li className={item.resolved ? 'resolved' : ''} key={item.id}><input type="checkbox" aria-label={`Resolve note: ${item.text}`} checked={item.resolved} onChange={e => change({ reviewNotes: project.reviewNotes.map(value => value.id === item.id ? { ...value, resolved: e.target.checked } : value) })} /><div>{item.time !== null && <button className="review-time" disabled={!render} onClick={() => { if (player.current && item.time !== null) { player.current.currentTime = item.time; player.current.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }}><Clock3 size={12} /> {time(item.time)}</button>}{item.sceneId && <small>{project.scenes.find(scene => scene.id === item.sceneId)?.title || 'Previous scene'}</small>}<p>{item.text}</p></div><button className="icon-button danger" aria-label={`Delete note: ${item.text}`} onClick={() => change({ reviewNotes: project.reviewNotes.filter(value => value.id !== item.id) })}><Trash2 size={14} /></button></li>)}</ul>}
    </section>
    <section className="panel"><div className="panel-heading"><CheckCircle2 size={18} /><h2>Final viewing pass</h2></div><p className="text-small muted">Confirm these after reviewing the actual exported file.</p>{releaseChecks.map(check => <label className="checklist-item" key={check.id}><input type="checkbox" checked={!!project.publishing.checks[check.id]} onChange={e => change({ publishing: { ...project.publishing, checks: { ...project.publishing.checks, [check.id]: e.target.checked } } })} /><span><strong>{check.label}</strong></span></label>)}</section>
  </div>;
}

export function ProductionWorkspace(props: Props) {
  const { project, dirty, busy, change, save, run, onResolve } = props;
  const [tab, setTab] = useState<'release' | 'review' | 'backups'>('release');
  const phaseIndex = phases.findIndex(phase => phase.id === project.production.phase);
  const production = (update: Partial<Project['production']>) => change({ production: { ...project.production, ...update } });
  return <div className="production-workspace">
    <section className="production-flow" aria-label="Production stages"><div className="production-flow-heading"><span className="eyebrow amber">YOUR PRODUCTION</span><span>{project.publishing.format === 'short' ? 'YouTube Short' : 'YouTube video'} · {project.aspectRatio} · {project.fps} fps</span></div><div className="phase-track">{phases.map((phase, index) => <button key={phase.id} className={`${index < phaseIndex ? 'past' : ''} ${index === phaseIndex ? 'current' : ''}`} aria-pressed={phase.id === project.production.phase} onClick={() => production({ phase: phase.id })}><span>{index < phaseIndex ? <Check size={14} /> : index + 1}</span><strong>{phase.title}</strong></button>)}</div><p>{phases[phaseIndex]?.detail}<small>Select a stage to track where you are. Readiness checks stay independent.</small></p></section>
    <div className="production-layout"><div className="stack"><section className="panel production-focus"><div className="panel-heading"><Film size={18} /><h2>The video you’re making</h2></div><Field label="Opening hook"><textarea rows={2} maxLength={20000} value={project.production.hook} onChange={e => production({ hook: e.target.value })} placeholder="What gives someone a reason to keep watching?" /></Field><div className="field-row"><Field label="Call to action"><input maxLength={20000} value={project.production.callToAction} onChange={e => production({ callToAction: e.target.value })} placeholder="What should the viewer do or feel next?" /></Field><Field label="Target publication date"><input type="date" value={project.production.targetDate} onChange={e => production({ targetDate: e.target.value })} /></Field></div><Field label="Next action / blockers"><textarea rows={2} maxLength={20000} value={project.production.blockers} onChange={e => production({ blockers: e.target.value })} placeholder="The next concrete step to get this video finished" /></Field></section>
      <div className="production-tabs" role="group" aria-label="Production workspace sections">{([{ id: 'release', title: 'Release details', icon: Youtube }, { id: 'review', title: 'Render & review', icon: Film }, { id: 'backups', title: 'Backups & history', icon: History }] as const).map(({ id, title, icon: Icon }) => <button key={id} className={tab === id ? 'active' : ''} aria-pressed={tab === id} onClick={() => setTab(id)}><Icon size={16} />{title}{id === 'review' && !!project.reviewNotes.filter(note => !note.resolved).length && <span>{project.reviewNotes.filter(note => !note.resolved).length}</span>}</button>)}</div>
      {tab === 'release' && <ReleaseDetails {...props} />}{tab === 'review' && <RenderReview {...props} />}{tab === 'backups' && <ProjectHistory {...props} />}
    </div><aside className="stack production-sidebar"><ReadinessPanel project={project} dirty={dirty} /><section className="panel production-kit"><span className="eyebrow amber">FROM PLAN TO TIMELINE</span><h2>Take it into Resolve.</h2><p className="muted">Your kit brings selected takes, source trims, captions, media, and publishing notes together.</p><button className="button primary" disabled={busy} onClick={() => void run(async () => { const current = await save(); await downloadKit(current); })}><Download size={15} /> Download production kit</button><button className="text-button" onClick={onResolve}>Resolve setup & instructions <ArrowRight size={13} /></button><p className="text-small muted">Import the timeline XML into Resolve, then verify the cut. Your exported video is uploaded through YouTube Studio.</p></section></aside></div>
  </div>;
}

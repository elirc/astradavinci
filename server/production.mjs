// Derived checks describe the saved plan and media; manual review is recorded separately.
export function selectedTake(project,scene,kind) {
  const key=kind==='visual'?'visualAssetId':'narrationAssetId';
  const matches=a=>kind==='visual'?['image','video'].includes(a.kind):a.kind==='narration';
  return scene[key]?project.assets.find(a=>a.id===scene[key]&&matches(a)):[...project.assets].reverse().find(a=>a.sceneId===scene.id&&matches(a));
}
export const timecode=seconds=>{
  const s=Math.floor(seconds),h=Math.floor(s/3600),m=Math.floor(s%3600/60);
  return `${h?`${h}:`:''}${String(m).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
};
export function productionReadiness(project,{missingFiles=[]}={}) {
  const checks=[],p=project.publishing,add=(id,label,status,detail)=>checks.push({id,label,status,detail});
  const totalDuration=project.scenes.reduce((n,s)=>n+Math.round(s.duration*project.fps)/project.fps,0);
  const visuals=project.scenes.map(s=>selectedTake(project,s,'visual')),narrations=project.scenes.map(s=>selectedTake(project,s,'narration'));
  add('scenes','Shot plan',project.scenes.length?'pass':'blocked',`${project.scenes.length} scenes · ${timecode(totalDuration)} planned at ${project.fps} fps.`);
  const missingVisuals=project.scenes.filter((_,i)=>!visuals[i]);
  add('visuals','Selected visual takes',missingVisuals.length?'blocked':'pass',missingVisuals.length?`Choose a visual for: ${missingVisuals.map(s=>s.title).join(', ')}.`:'Every scene has a selected or assigned visual.');
  add('files','Media on disk',missingFiles.length?'blocked':'pass',missingFiles.length?`Missing files: ${missingFiles.join(', ')}. Restore a backup or reimport them.`:'All imported files are available locally.');
  const shortTakes=project.scenes.filter((s,i)=>visuals[i]?.kind==='video'&&visuals[i].metadata?.duration!=null&&s.sourceIn+Math.round(s.duration*project.fps)/project.fps>visuals[i].metadata.duration+1/project.fps);
  add('trims','Clip lengths',shortTakes.length?'blocked':'pass',shortTakes.length?`Trim extends beyond footage: ${shortTakes.map(s=>s.title).join(', ')}.`:'No known visual trim exceeds its source.');
  const needVoice=project.scenes.filter((s,i)=>s.narration.trim()&&!narrations[i]);
  add('narration','Voice recordings',needVoice.length?'warning':'pass',needVoice.length?`${needVoice.length} scripted scenes have no narration take. Record in Resolve or import audio.`:'Scripted scenes have narration takes, or no narration is planned.');
  const badVoice=project.scenes.filter((s,i)=>narrations[i]?.metadata?.duration!=null&&s.narrationIn>=narrations[i].metadata.duration);
  add('voice-trims','Narration start points',badVoice.length?'blocked':'pass',badVoice.length?`Narration begins beyond the audio file: ${badVoice.map(s=>s.title).join(', ')}.`:'Known narration start points are within their recordings.');
  const used=[...new Map([...visuals,...narrations].filter(Boolean).map(a=>[a.id,a])).values()];
  const unverified=used.filter(a=>a.metadata?.probeStatus!=='verified'||(a.kind!=='image'&&!a.metadata?.duration));
  add('metadata','Source metadata',unverified.length?'warning':'pass',unverified.length?`${unverified.length} selected files need metadata verification; check their length and format in Resolve.`:'Selected media has readable format metadata.');
  const rates=visuals.filter(a=>a?.kind==='video'&&a.metadata?.fps&&Math.abs(a.metadata.fps-project.fps)>0.02);
  add('frame-rates','Source frame rates',rates.length?'warning':'pass',rates.length?`${rates.length} shots use a different source frame rate. Check motion and timing in Resolve.`:'Known source frame rates match the project.');
  const unresolvedNotes=project.reviewNotes.filter(n=>!n.resolved).length;
  add('review','Review notes',unresolvedNotes?'blocked':'pass',unresolvedNotes?`${unresolvedNotes} review notes remain open.`:'All recorded review notes are resolved.');
  add('blockers','Production blockers',project.production.blockers.trim()?'blocked':'pass',project.production.blockers.trim()||'No production blockers recorded.');
  add('title','YouTube title',p.title.trim()?'pass':'blocked',p.title.trim()?`${p.title.length}/100 characters.`:'Write the upload title in Production.');
  add('description','Description',p.description.trim()?'pass':'warning',p.description.trim()?`${p.description.length}/5,000 characters before chapter timestamps.`:'Add the viewer promise, useful links, and any credits.');
  const render=project.assets.find(a=>a.id===p.renderAssetId&&a.kind==='video'),meta=render?.metadata;
  add('render','Final render',render?'pass':'blocked',render?render.filename:'Import your exported video and select it as the final render.');
  const renderVerified=meta?.probeStatus==='verified'&&meta.width&&meta.height&&meta.fps&&meta.duration;
  add('render-metadata','Final render metadata',!render?'blocked':renderVerified?'pass':'warning',renderVerified?`${meta.width} × ${meta.height} · ${meta.fps} fps · ${meta.videoCodec??'unknown codec'}.`:'Verify the exported file in Resolve or install ffprobe and reimport it. Duration, dimensions and frame rate must be known for these checks.');
  const renderDuration=meta?.duration??totalDuration;
  const aspectOK=meta?.width&&meta?.height?meta.width<=meta.height:project.aspectRatio!=='16:9';
  add('format','YouTube format',p.format==='short'&&(!aspectOK||renderDuration>180)?'blocked':'pass',p.format==='short'?'Shorts: square or vertical, up to 3 minutes. Uses final render metadata when available.':aspectOK&&renderDuration<=180?'A square or vertical upload up to 3 minutes may be classified as a Short.':'Regular YouTube video selected.');
  if(p.format==='video'&&aspectOK&&renderDuration<=180)checks.at(-1).status='warning';
  const thumbnail=project.assets.find(a=>a.id===p.thumbnailAssetId&&a.kind==='image');
  add('thumbnail','Thumbnail',thumbnail||p.format==='short'?'pass':'warning',thumbnail?thumbnail.filename:p.format==='short'?'Choose the Shorts thumbnail frame in YouTube.':'Select a thumbnail image for your regular video.');
  const chapters=p.chapters,chapterIssue=chapters.length&&(chapters.length<3||chapters[0].time!==0||chapters.some((c,i)=>(chapters[i+1]?.time??renderDuration)-c.time<10));
  add('chapters','Chapters',chapterIssue?'warning':'pass',chapterIssue?'Use at least 3 ascending timestamps starting at 00:00; each chapter, including the last, must last at least 10 seconds.':chapters.length?'Chapter timing meets the basic YouTube rules. Availability also depends on your channel.':'No manual chapters planned.');
  const description=uploadDescription(project);
  add('description-length','Description with chapters',description.length>5000?'blocked':'pass',`${description.length}/5,000 characters including generated chapter timestamps.`);
  add('tags','Tag length',p.tags.join(',').length>500?'warning':'pass',`${p.tags.join(',').length} characters across ${p.tags.length} tags. Check the final limit in YouTube Studio.`);
  const manuals=[['watchedExport','Watch the full export'],['audioChecked','Listen to the final audio'],['captionsChecked','Check captions or confirm none are needed'],['rightsChecked','Confirm media and music permissions'],['thumbnailChecked','Review the thumbnail or Shorts cover']];
  for(const [id,label] of manuals)add(id,label,p.checks[id]?'pass':'warning',p.checks[id]?'Confirmed by you.':'Complete this review and record the check in Production.');
  return {checks,ready:checks.every(c=>c.status==='pass'),counts:{scenes:project.scenes.length,visuals:visuals.filter(Boolean).length,narrations:narrations.filter(Boolean).length,unresolvedNotes},totalDuration};
}
export function uploadDescription(project) {
  return [project.publishing.description.trim(),project.publishing.chapters.map(c=>`${timecode(c.time)} ${c.title}`).join('\n')].filter(Boolean).join('\n\n');
}
export function youtubeMarkdown(project) {
  const p=project.publishing,asset=id=>project.assets.find(a=>a.id===id)?.filename||'Not selected';
  return `# YouTube upload worksheet\n\nProject revision: ${project.revision}\nFormat: ${p.format}\nVisibility to choose in Studio: ${p.visibility}\nFinal render: ${asset(p.renderAssetId)}\nThumbnail: ${asset(p.thumbnailAssetId)}\n\n## Title\n\n${p.title||project.title}\n\n## Description (copy below)\n\n${uploadDescription(project)}\n\n## Tags\n\n${p.tags.join(', ')}\n\n## Upload\n\n1. Open https://studio.youtube.com and upload the selected final render from this kit's assets folder.\n2. Paste the title and description, choose the audience and any relevant content disclosures, then review YouTube's own checks.\n3. Check HD processing, subtitles, thumbnail, and playback on a phone. Choose visibility yourself.\n4. Copy the published URL back into AstraDaVinci. This kit does not upload or publish automatically.\n\nChapters are based on your chapter editor, not speech recognition. Retiming after an edit is your responsibility. For Shorts, choose a cover frame in YouTube.\n\nSources checked 2026-09-08: [Encoding](https://support.google.com/youtube/answer/1722171), [Chapters](https://support.google.com/youtube/answer/9884579), [Shorts](https://support.google.com/youtube/answer/15424877).\n`;
}
const csv=value=>`"${String(value??'').replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')}"`;
export function reviewCsv(project) {
  return [['Time','Scene','Note','Resolved'],...project.reviewNotes.map(n=>[n.time==null?'':timecode(n.time),project.scenes.find(s=>s.id===n.sceneId)?.title||'',n.text,n.resolved?'yes':'no'])].map(row=>row.map(csv).join(',')).join('\r\n');
}
export function checklistMarkdown(project,readiness=productionReadiness(project)) {
  return `# Production review — revision ${project.revision}\n\n${readiness.checks.map(c=>`- [${c.status==='pass'?'x':' '}] ${c.label}: ${c.detail}`).join('\n')}\n\nAutomated checks inspect saved metadata and local files. They cannot judge the finished edit. Manual confirmations are recorded by you.\n`;
}

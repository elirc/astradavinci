import { assetDiskName, AppError } from './store.mjs';

export function timelineRows(project) {
  let frame=0;
  return project.scenes.map((scene,index)=>{
    const length=Math.max(1,Math.round(scene.duration*project.fps));
    const row={shot:index+1,...scene,startFrame:frame,endFrame:frame+length,frames:length};frame+=length;return row;
  });
}
export function selectedAsset(project,scene,type='visual') {
  const kinds=type==='visual'?['image','video']:['narration'];
  const selected=scene[type==='visual'?'visualAssetId':'narrationAssetId'];
  if(selected){const asset=project.assets.find(a=>a.id===selected&&kinds.includes(a.kind));if(!asset)throw new AppError(`The selected ${type} for ${scene.title} is missing or has the wrong type.`);return asset;}
  return [...project.assets].reverse().find(a=>a.sceneId===scene.id&&kinds.includes(a.kind))||null;
}
const assetPath=asset=>asset?`assets/${assetDiskName(asset)}`:'';
const csvCell=value=>{let text=String(value??'');if(/^[\s\u0000-\u001f]*[=+@-]/.test(text))text=`'${text}`;return `"${text.replaceAll('"','""')}"`;};
export function timelineCsv(project) {
  const headers=['Shot','Title','Start frame (0-based)','End frame (exclusive)','Duration frames','Visual asset','Narration asset','Visual source in (seconds)','Narration source in (seconds)','Narration','Camera'];
  return [headers,...timelineRows(project).map(r=>[r.shot,r.title,r.startFrame,r.endFrame,r.frames,assetPath(selectedAsset(project,r)),assetPath(selectedAsset(project,r,'narration')),r.sourceIn||0,r.narrationIn||0,r.narration,r.camera])].map(row=>row.map(csvCell).join(',')).join('\r\n');
}
function srtTime(frame,fps){const ms=Math.round(frame/fps*1000);return `${String(Math.floor(ms/3600000)).padStart(2,'0')}:${String(Math.floor(ms/60000)%60).padStart(2,'0')}:${String(Math.floor(ms/1000)%60).padStart(2,'0')},${String(ms%1000).padStart(3,'0')}`;}
export function captionsSrt(project){return timelineRows(project).filter(s=>s.narration.trim()).map((s,i)=>`${i+1}\n${srtTime(s.startFrame,project.fps)} --> ${srtTime(s.endFrame,project.fps)}\n${s.narration.replace(/\r?\n\s*\r?\n/g,' ')}\n`).join('\n');}
export function exportManifest(project){return {...project,assets:project.assets.map(a=>({...a,relativePath:assetPath(a)}))};}
const xml=value=>String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
const time=(frames,fps)=>`${Math.round(frames)}/${fps}s`;
const dimensions=project=>project.aspectRatio==='9:16'?[1080,1920]:project.aspectRatio==='1:1'?[1080,1080]:[1920,1080];
function frameDuration(fps) {
  for (const numerator of [24000,30000,60000,120000])if(Math.abs(fps-numerator/1001)<0.002)return `1001/${numerator}s`;
  return Number.isInteger(fps)?`1/${fps}s`:`1000000/${Math.round(fps*1000000)}s`;
}
/** Portable FCPXML 1.10 rough cut. Empty or exhausted visuals remain explicit gaps. */
export function makeFcpXml(project) {
  const fps=project.fps,rows=timelineRows(project),[width,height]=dimensions(project),used=new Map();
  for(const row of rows)for(const type of ['visual','narration']){const a=selectedAsset(project,row,type);if(a&&!used.has(a.id))used.set(a.id,{asset:a,ref:`r${used.size+3}`});}
  const resources=[`    <format id="r1" frameDuration="1/${fps}s" width="${width}" height="${height}" colorSpace="1-1-1 (Rec. 709)"/>`,`    <format id="r2" name="FFFrameRateUndefined"/>`];
  for(const {asset:a,ref} of used.values()){
    const visual=['image','video'].includes(a.kind),format=visual?`${ref}f`:'r2',metadata=a.metadata||{};
    if(visual)resources.push(`    <format id="${format}" frameDuration="${frameDuration(metadata.fps||fps)}" width="${metadata.width||width}" height="${metadata.height||height}"/>`);
    const required=rows.filter(row=>selectedAsset(project,row,visual?'visual':'narration')?.id===a.id).reduce((max,row)=>Math.max(max,((visual?row.sourceIn:row.narrationIn)||0)+row.frames/fps),0);
    const duration=a.kind==='image'?0:Math.ceil((metadata.duration??required)*fps);
    resources.push(`    <asset id="${ref}" name="${xml(a.filename)}" start="0s" duration="${time(duration,fps)}" hasVideo="${visual?1:0}" hasAudio="${a.kind==='narration'||metadata.hasAudio?1:0}" format="${format}">\n      <media-rep kind="original-media" src="./${xml(assetPath(a))}"/>\n    </asset>`);
  }
  const spine=[];
  for(const row of rows){
    const visual=selectedAsset(project,row),voice=selectedAsset(project,row,'narration');
    const sourceFrame=visual?.kind==='video'?Math.round((row.sourceIn||0)*fps):0;
    let available=row.frames;
    if(visual?.kind==='video'&&visual.metadata?.duration!=null)available=Math.max(0,Math.min(row.frames,Math.floor(visual.metadata.duration*fps)-sourceFrame));
    const voiceStart=Math.round((row.narrationIn||0)*fps);
    const voiceFrames=voice?.metadata?.duration!=null?Math.max(0,Math.min(row.frames,Math.floor(voice.metadata.duration*fps)-voiceStart)):row.frames;
    // Scene-length gaps anchor visual and voice independently, retaining voice
    // even when a selected visual ends early or is missing.
    const children=[];
    if(visual&&available>0)children.push(`          <asset-clip ref="${used.get(visual.id).ref}" lane="1" name="${xml(row.title)}" offset="0s" start="${time(sourceFrame,fps)}" duration="${time(available,fps)}" srcEnable="video"/>`);
    if(voice&&voiceFrames>0)children.push(`          <asset-clip ref="${used.get(voice.id).ref}" lane="-1" name="${xml(row.title)} narration" offset="0s" start="${time(voiceStart,fps)}" duration="${time(voiceFrames,fps)}" audioRole="dialogue" srcEnable="audio"/>`);
    spine.push(`        <gap name="${xml(row.title)}" offset="${time(row.startFrame,fps)}" start="0s" duration="${time(row.frames,fps)}">\n${children.join('\n')}\n        </gap>`);
  }
  const total=rows.at(-1)?.endFrame||0;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n<fcpxml version="1.10">\n  <resources>\n${resources.join('\n')}\n  </resources>\n  <library>\n    <event name="Astra production">\n      <project name="${xml(project.title)} - rough cut r${project.revision}">\n        <sequence format="r1" duration="${time(total,fps)}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">\n          <spine>\n${spine.join('\n')}\n          </spine>\n        </sequence>\n      </project>\n    </event>\n  </library>\n</fcpxml>\n`;
}
export function handoffGuide(project) {
  const missing=project.scenes.filter(s=>!selectedAsset(project,s));
  return `# ${project.title} — Resolve production handoff

This portable kit contains original media, editing decisions and publishing notes. Extract the entire ZIP into a permanent folder before opening anything. Keep assets beside project.json and timeline.fcpxml.

## Import the rough cut (Resolve Free or Studio)

1. Create a Resolve project and set its timeline to ${project.fps} fps and ${dimensions(project).join(' × ')} before importing media.
2. Choose File > Import > Timeline and select timeline.fcpxml. Allow source media import. If Resolve asks where the files are, point it to this kit's assets folder. This FCPXML describes a rough cut; confirm each shot against timeline.csv after import.
3. Selected visual and narration takes are used. A blank take selection uses the newest assigned import. Source-in seconds are rounded to frames. Visuals sit above scene-length gaps, so missing or short footage leaves black; replace those gaps before publishing. Video source audio is excluded; narration is separate.
4. Watch the entire timeline. Check mixed frame rates, source trims and still-image durations in your installed Resolve version. Motion, transitions, effects, color, music and SFX are added in Resolve.
5. Import captions.srt onto a subtitle track, then align it with the actual speech. These captions use the planned scene times; they are not speech recognition.
6. Use script.md for recording and youtube.md for your upload title, description and chapters. Open review-notes.csv while reviewing your edit.
7. Render from Deliver using your chosen resolution and ${project.fps} fps. MP4 with H.264 video and AAC audio is a common YouTube handoff. Codec availability depends on hardware and edition. Watch the rendered file outside Resolve and attach it in the app's production workspace.

## Manual fallback

Import assets into the Media Pool. Create a timeline and place the visual/narration paths from timeline.csv in shot order. Set each shot to its listed duration frames and source-in seconds. Start frame is zero-based; end frame is exclusive. The CSV is a timing reference, not an importable timeline. Record missing narration from script.md. Use the practical lessons for keyframes, voice mixing, captions and export.

## Optional Studio scripting

Run python build_timeline.py first for a dry run. Only after reviewing it, use --apply with an existing Resolve Studio project open at ${project.fps} fps. The helper uses matching-rate footage, validates source limits, creates a fresh timeline, and reads back placement. It preserves existing timelines. Source API end-frame behavior differs by build; --end-frame-mode can be selected explicitly and every resulting duration is checked. This app has offline contract tests; a live import in your Resolve installation still needs verification.

## Media checklist

${missing.length?missing.map(s=>`- Missing visual: ${s.title}`).join('\n'):'- Every scene has a selected or assigned visual.'}
- Narration recordings: ${project.assets.filter(a=>a.kind==='narration').length}.
- Inspect source/license notes in project.json, resolve gaps and open review notes, and complete the publishing checks before uploading.

## Backup and restore

Import this ZIP into Astra to restore a new project including its original assets. Existing projects are preserved. A standalone project.json restores the plan only; it does not contain media. Keep a separate copy of the complete kit and your Resolve project/export files on another disk.

## Format references

- Blackmagic timeline import workflow: https://documents.blackmagicdesign.com/UserManuals/DaVinci-Resolve-18-Editors-Guide.pdf
- Apple FCPXML document structure: https://developer.apple.com/documentation/professional-video-applications/creating-fcpxml-documents
- Relative media URLs: https://developer.apple.com/documentation/professional-video-applications/media-rep
- YouTube upload encoding: https://support.google.com/youtube/answer/1722171
- Chapters: https://support.google.com/youtube/answer/9884579
- Shorts: https://support.google.com/youtube/answer/15424877
`;
}
export function scriptMarkdown(project){return `# ${project.title}\n\n${project.idea}\n\n`+timelineRows(project).map(s=>`## ${s.shot}. ${s.title} (${s.frames} frames)\n\n${s.narration}\n\nVisual: ${s.visualPrompt}\n\nMovement: ${s.camera}\n\nAudio: ${s.audioNotes}\n`).join('\n');}

import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeProject } from '../server/schema.mjs';
import { productionReadiness,uploadDescription,reviewCsv } from '../server/production.mjs';
const meta={duration:40,width:1920,height:1080,fps:30,videoCodec:'h264',audioCodec:'aac',hasAudio:true,probeStatus:'verified',warning:''};
function project(extra={}) {
  const p={schemaVersion:2,id:'production',revision:1,title:'Film',idea:'',style:'',audience:'Viewers',targetDuration:40,aspectRatio:'16:9',fps:30,createdAt:'today',updatedAt:'today',notes:'',characters:'',resolveVersion:'',resolveEdition:'free',stageChecks:{},skills:{},scenes:[{id:'s1',title:'Opening',duration:40,visualAssetId:'render'}],assets:[{id:'render',sceneId:'s1',kind:'video',filename:'video.mp4',mime:'video/mp4',size:99,createdAt:'today',metadata:meta},{id:'thumb',sceneId:'',kind:'image',filename:'cover.png',mime:'image/png',size:20,createdAt:'today'}],publishing:{title:'A story',description:'Made by me',renderAssetId:'render',thumbnailAssetId:'thumb',checks:{watchedExport:true,audioChecked:true,captionsChecked:true,rightsChecked:true,thumbnailChecked:true}},...extra};
  return normalizeProject(p);
}
test('ready requires actual packaging and review facts rather than a production phase',()=>{
  let p=project();assert.equal(productionReadiness(p).ready,true);
  p.production.phase='ready';p.reviewNotes.push({id:'n',sceneId:'',time:3,text:'Fix audio',resolved:false});
  assert.equal(productionReadiness(p).ready,false);
  p.reviewNotes[0].resolved=true;p.assets[0].metadata.duration=null;
  assert.equal(productionReadiness(p).checks.find(c=>c.id==='render-metadata').status,'warning');
});
test('Shorts eligibility and chapters use final render duration, not planned duration',()=>{
  const p=project();p.publishing.format='short';p.aspectRatio='9:16';
  assert.equal(productionReadiness(p).checks.find(c=>c.id==='format').status,'blocked');
  p.assets[0].metadata.width=1080;p.assets[0].metadata.height=1920;p.assets[0].metadata.duration=181;
  assert.equal(productionReadiness(p).checks.find(c=>c.id==='format').status,'blocked');
  p.assets[0].metadata.duration=40;p.publishing.chapters=[{id:'c1',title:'Opening',time:0},{id:'c2',title:'Middle',time:10},{id:'c3',title:'Ending',time:30}];
  assert.equal(productionReadiness(p).checks.find(c=>c.id==='chapters').status,'pass');
  p.publishing.chapters[2].time=35;assert.equal(productionReadiness(p).checks.find(c=>c.id==='chapters').status,'warning');
  assert.match(uploadDescription(p),/00:35 Ending/);
});
test('source trim overrun and missing files block readiness; CSV notes cannot execute formulas',()=>{
  const p=project();p.scenes[0].sourceIn=3;p.reviewNotes=[{id:'n',sceneId:'s1',time:5,text:'  =SUM(A1)',resolved:false}];
  const r=productionReadiness(p,{missingFiles:['video.mp4']});
  assert.equal(r.checks.find(c=>c.id==='trims').status,'blocked');assert.equal(r.checks.find(c=>c.id==='files').status,'blocked');
  assert.match(reviewCsv(p),/"'  =SUM\(A1\)"/);
});

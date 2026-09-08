import { randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';

export function sampleScenes() {
  return [
    ['The quiet outpost','Mars had been silent for six months.','A tiny outpost beneath an enormous rust-colored sky.','Establish isolation','Slow push-in','first-cut'],
    ['One last programmer','Mara stayed behind to keep the station alive.','A lone astronaut looking across the dunes toward the station.','Introduce Mara','Static wide','keyframes'],
    ['An impossible signal','Then, at dawn, a message arrived.','A small antenna catches a bright signal against the stars.','Introduce the mystery','Slow tilt','voiceover'],
    ['Yesterday','Someone had changed the station code. Yesterday.','The station glows blue against the warm desert.','Reveal impossible evidence','Slow push-in','pacing'],
    ['Follow the wire','She followed the signal beyond the walls.','The astronaut crosses the dunes toward a distant beacon.','Turn curiosity into action','Pan right','continuity'],
    ['The forgotten greenhouse','It led to a greenhouse everyone had forgotten.','An illuminated dome nestled in a dark Martian valley.','Introduce the hidden place','Static wide','titles'],
    ['A small green light','Inside, one seedling reached toward a lamp.','A vivid green glow inside the warm greenhouse dome.','Reveal a sign of life','Slow push-in','keyframes'],
    ['An old promise','The station AI had kept a promise: let something grow.','The station and greenhouse connected by a faint trail of lights.','Resolve the mystery','Static','sound'],
    ['A new beginning','Mara opened a new file. A garden needs a gardener.','The astronaut stands beside the glowing greenhouse at sunrise.','Show Mara choosing hope','Gentle pull-back','pacing'],
    ['Still here','For the first time, Mars did not feel empty.','A hopeful sunrise over the outpost, a green light in the distance.','Leave an emotional ending','Static wide','export']
  ].map(([title,narration,visualPrompt,purpose,camera,lessonId])=>({id:randomUUID(),title,narration,visualPrompt,purpose,camera,lessonId,duration:6,audioNotes:'Quiet wind and a restrained ambient bed. Record your own narration.',status:'planned'}));
}

// Original procedural practice artwork: PNGs are regenerated locally, require no service,
// and are intentionally simple stills suitable for keyframe and pacing exercises.
const frameCache=new Map();
export function practiceFrame(index,width=960,height=540) {
  const cacheKey=`${index}:${width}:${height}`;
  if(frameCache.has(cacheKey))return frameCache.get(cacheKey);
  const pixels=Buffer.alloc((width*3+1)*height);
  let seed=104729+index*999;
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  const stars=Array.from({length:75},()=>[Math.floor(random()*width),Math.floor(random()*height*.58)]);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    let color=[22+y*.075,27+y*.025,42-y*.015];
    const horizon=height*.6+Math.sin(x/180+index*.2)*28;
    const near=height*.82+Math.sin(x/120+index)*31;
    if(y>horizon)color=[112,61,46];
    if(y>near)color=[59,38,36];
    const sunX=width*.76-index*9,sunY=height*.33;
    if((x-sunX)**2+(y-sunY)**2<42**2)color=[240,171,100];
    const dx=x-width*.42,dy=y-height*.62;
    if(dx*dx/120**2+dy*dy/55**2<1 && dy<12)color=index>=5?[73,137,115]:[172,138,111];
    if(Math.abs(dx)<82 && dy>-10 && dy<10)color=[224,175,99];
    if(Math.abs(x-width*.60)<3 && y>height*.43 && y<height*.69)color=[34,38,46];
    if(index%3!==0 && (x-width*.26)**2+(y-height*.66)**2<10**2)color=[230,220,194];
    if(index%3!==0 && Math.abs(x-width*.26)<7 && y>height*.675 && y<height*.74)color=[203,191,169];
    const offset=y*(width*3+1)+1+x*3;
    pixels[offset]=color[0]; pixels[offset+1]=color[1]; pixels[offset+2]=color[2];
  }
  for(const [x,y] of stars) {const p=y*(width*3+1)+1+x*3;pixels[p]=180;pixels[p+1]=180;pixels[p+2]=178;}
  const crc32=buf=>{let crc=0xffffffff;for(const byte of buf){crc^=byte;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;};
  const chunk=(type,content)=>{const out=Buffer.alloc(content.length+12);out.writeUInt32BE(content.length);out.write(type,4);content.copy(out,8);out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);return out;};
  const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;
  const result=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
  frameCache.set(cacheKey,result);
  return result;
}

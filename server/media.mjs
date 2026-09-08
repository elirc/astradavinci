import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { AppError } from './store.mjs';

const require = createRequire(import.meta.url);
const emptyMetadata = () => ({ duration:null, width:null, height:null, fps:null, videoCodec:null, audioCodec:null, hasAudio:false, probeStatus:'unavailable', warning:'' });
async function executable() {
  const candidates = process.env.ASTRA_FFPROBE_BIN ? [process.env.ASTRA_FFPROBE_BIN] : (process.env.PATH || '').split(path.delimiter).filter(Boolean).map(dir => path.join(dir, process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe'));
  if (!process.env.ASTRA_FFPROBE_BIN) {
    const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
    const filename=process.platform==='win32'?'ffprobe.exe':'ffprobe';
    if(process.env.ASTRA_DATA_DIR)candidates.push(path.join(process.env.ASTRA_DATA_DIR,'tools',filename));
    candidates.push(path.join(root,'data','tools',filename));
    try { candidates.push(require('ffprobe-static').path); } catch {}
  }
  for (const candidate of candidates) { try { if ((await fs.stat(candidate)).isFile()) return path.resolve(candidate); } catch {} }
  return null;
}
export async function mediaStatus() {
  const installed = Boolean(await executable());
  return { installed, message: installed ? 'FFprobe is available for local duration, dimensions, codec and frame-rate inspection.' : 'FFprobe is unavailable. Install FFmpeg or set ASTRA_FFPROBE_BIN to inspect video and audio metadata. File signatures and checksums are still checked.' };
}
function signature(data) {
  if (data.length >= 24 && data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && data.toString('ascii',12,16)==='IHDR') return {format:'png_pipe',mime:'image/png',image:true,width:data.readUInt32BE(16),height:data.readUInt32BE(20)};
  if (data.length >= 4 && data[0]===255 && data[1]===216 && data[2]===255) {
    let width=null,height=null,cursor=2;
    while (cursor+4<data.length) {
      if (data[cursor]!==255) break;
      const marker=data[cursor+1]; if (marker===255) {cursor++;continue;}
      if (marker===0xd9 || marker===0xda) break;
      const size=data.readUInt16BE(cursor+2); if(size<2)break;
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker) && cursor+9<data.length) {height=data.readUInt16BE(cursor+5);width=data.readUInt16BE(cursor+7);break;}
      cursor+=size+2;
    }
    return {format:'jpeg_pipe',mime:'image/jpeg',image:true,width,height};
  }
  const riff=data.length>=16 && data.toString('ascii',0,4)==='RIFF';
  if (riff && data.toString('ascii',8,12)==='WEBP') {
    let width=null,height=null;
    const codec=data.toString('ascii',12,16);
    if(codec==='VP8X' && data.length>=30){width=1+data.readUIntLE(24,3);height=1+data.readUIntLE(27,3);}
    else if(codec==='VP8 ' && data.length>=30 && data.subarray(23,26).equals(Buffer.from([0x9d,1,0x2a]))){width=data.readUInt16LE(26)&0x3fff;height=data.readUInt16LE(28)&0x3fff;}
    else if(codec==='VP8L' && data.length>=25 && data[20]===0x2f){const bits=data.readUInt32LE(21);width=(bits&0x3fff)+1;height=((bits>>>14)&0x3fff)+1;}
    return {format:'webp_pipe',mime:'image/webp',image:true,width,height};
  }
  if(data.length>=26 && data.toString('ascii',0,2)==='BM') {
    const old=data.readUInt32LE(14)===12;
    return {format:'bmp_pipe',mime:'image/bmp',image:true,width:old?data.readUInt16LE(18):Math.abs(data.readInt32LE(18)),height:old?data.readUInt16LE(20):Math.abs(data.readInt32LE(22))};
  }
  if(riff && data.toString('ascii',8,12)==='WAVE')return {format:'wav',mime:'audio/wav'};
  if(data.length>=4 && data.toString('ascii',0,4)==='fLaC')return {format:'flac',mime:'audio/flac'};
  if(data.length>=27 && data.toString('ascii',0,4)==='OggS')return {format:'ogg',mime:'audio/ogg'};
  if(data.length>=10 && (data.toString('ascii',0,3)==='ID3' || (data[0]===255 && (data[1]&0xe0)===0xe0 && (data[1]&0x06)!==0)))return {format:'mp3',mime:'audio/mpeg'};
  if(data.length>=12 && ['ftyp','moov','mdat','wide','free'].includes(data.toString('ascii',4,8)))return {format:'mov',mime:'video/mp4'};
  if(data.length>=4 && data.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])))return {format:'matroska',mime:'video/webm'};
  throw new AppError('The file contents are not a supported image, video or audio format. Export a real media file and try again.');
}
function probe(binary,filePath,format) {
  return new Promise((resolve,reject)=>{
    const child=spawn(binary,['-v','error','-protocol_whitelist','file,pipe','-f',format,'-show_entries','format=duration:stream=codec_type,codec_name,width,height,avg_frame_rate,r_frame_rate,duration:stream_disposition=attached_pic','-of','json',path.resolve(filePath)],{shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});
    let output='',error='',settled=false;
    const finish=(err,value)=>{if(settled)return;settled=true;clearTimeout(timer);err?reject(err):resolve(value);};
    const timer=setTimeout(()=>{child.kill();finish(new Error('timeout'));},20000);timer.unref();
    child.stdout.on('data',chunk=>{output+=chunk.toString();if(Buffer.byteLength(output)>1024*1024){child.kill();finish(new Error('output limit'));}});
    child.stderr.on('data',chunk=>{if(error.length<4000)error+=chunk.toString();});
    child.on('error',err=>finish(err));
    child.on('close',code=>{if(code!==0)return finish(new Error(error?'invalid media':'probe unavailable'));try{finish(null,JSON.parse(output));}catch{finish(new Error('invalid probe response'));}});
  });
}
const positive=value=>Number.isFinite(Number(value))&&Number(value)>0?Number(value):null;
const rate=value=>{const [n,d='1']=String(value??'').split('/');return positive(Number(n)/Number(d));};

/** Inspects a file already streamed to staging; no media bytes are held in RAM beyond a 1 MiB header. */
export async function inspectMedia(filePath,kind) {
  const handle=await fs.open(filePath,'r');let head;
  try {head=Buffer.alloc(1024*1024);const {bytesRead}=await handle.read(head,0,head.length,0);head=head.subarray(0,bytesRead);} finally {await handle.close();}
  const identified=signature(head);
  if(Boolean(identified.image)!==(kind==='image'))throw new AppError('The media contents do not match the selected asset type.');
  if(kind==='video' && !['mov','matroska','ogg'].includes(identified.format))throw new AppError('A video asset must contain a video stream.');
  const hash=createHash('sha256');for await(const chunk of createReadStream(filePath))hash.update(chunk);
  const metadata=emptyMetadata();
  if(identified.image){metadata.width=positive(identified.width);metadata.height=positive(identified.height);if(!metadata.width||!metadata.height)throw new AppError('The image header is incomplete or has invalid dimensions.');}
  const binary=await executable();
  if(!binary){metadata.warning='File signature checked; install FFprobe to verify streams, duration and codecs.';return {sha256:hash.digest('hex'),metadata,mime:identified.mime};}
  let info;
  try {info=await probe(binary,filePath,identified.format);} catch(error) {
    if(error.message==='invalid media')throw new AppError('FFprobe could not read this media file. It may be incomplete or corrupt.');
    metadata.probeStatus='failed';metadata.warning='Metadata inspection could not finish. Check this file in Resolve before editing.';
    return {sha256:hash.digest('hex'),metadata,mime:identified.mime};
  }
  const streams=info.streams||[],video=streams.find(s=>s.codec_type==='video'&&!s.disposition?.attached_pic),audio=streams.find(s=>s.codec_type==='audio');
  if(kind==='video'&&!video)throw new AppError('The selected video file has no readable video stream.');
  if(['narration','music','sfx'].includes(kind)&&!audio)throw new AppError('The selected audio file has no readable audio stream.');
  if(kind==='image'&&!video)throw new AppError('The image has no readable picture.');
  const averageRate=rate(video?.avg_frame_rate),nominalRate=rate(video?.r_frame_rate);
  // Browser WebM can expose its 1000 Hz timestamp clock as r_frame_rate while
  // avg_frame_rate is unknown. Do not present that clock as measured footage fps.
  const uncertainRate=Boolean(video&&kind!=='image'&&!averageRate&&nominalRate>240);
  Object.assign(metadata,{duration:kind==='image'?null:positive(info.format?.duration)||positive(video?.duration)||positive(audio?.duration),width:positive(video?.width)||metadata.width,height:positive(video?.height)||metadata.height,fps:kind==='image'?null:averageRate||(uncertainRate?null:nominalRate),videoCodec:video?.codec_name||null,audioCodec:audio?.codec_name||null,hasAudio:Boolean(audio),probeStatus:'verified',warning:uncertainRate?'The container does not report a reliable frame rate. Confirm its timing in Resolve.':''});
  return {sha256:hash.digest('hex'),metadata,mime:['narration','music','sfx'].includes(kind)&&identified.format==='mov'?'audio/mp4':identified.mime};
}

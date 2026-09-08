import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.mjs';
import { acquireInstance } from './instance.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const port=Number(process.env.PORT||4317),production=process.argv.includes('--production');
const dataRoot=path.resolve(process.env.ASTRA_DATA_DIR||path.join(root,'data'));
const release=await acquireInstance(dataRoot);
let runtime;try{runtime=await createApp({dataRoot});}catch(error){await release();throw error;}
const {app,close}=runtime;
let vite;
if(production){app.use(express.static(path.join(root,'dist')));app.use((_req,res)=>res.sendFile(path.join(root,'dist','index.html')));}
else {const {createServer}=await import('vite');vite=await createServer({server:{middlewareMode:true},appType:'spa'});app.use(vite.middlewares);}
const server=app.listen(port,'127.0.0.1',()=>console.log(`AstraDaVinci is ready at http://127.0.0.1:${port}`));
server.requestTimeout=30*60*1000; // Local 2 GB footage uploads may take time.
server.headersTimeout=60000;
server.on('error',async error=>{console.error(`Cannot start: ${error.message}`);close();await vite?.close();await release();process.exit(1);});
let stopping=false;
async function shutdown(){if(stopping)return;stopping=true;close();await vite?.close();server.close(async()=>{await release();process.exit(0);});setTimeout(()=>{server.closeAllConnections();},5000).unref();}
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);

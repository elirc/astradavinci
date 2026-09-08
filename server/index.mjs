import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const port=Number(process.env.PORT||4317),production=process.argv.includes('--production');
const {app,close}=await createApp({dataRoot:process.env.ASTRA_DATA_DIR||path.join(root,'data')});
let vite;
if(production){app.use(express.static(path.join(root,'dist')));app.use((_req,res)=>res.sendFile(path.join(root,'dist','index.html')));}
else {const {createServer}=await import('vite');vite=await createServer({server:{middlewareMode:true},appType:'spa'});app.use(vite.middlewares);}
const server=app.listen(port,'127.0.0.1',()=>console.log(`AstraDaVinci is ready at http://127.0.0.1:${port}`));
server.on('error',error=>{console.error(`Cannot start: ${error.message}`);process.exit(1);});
async function shutdown(){close();await vite?.close();server.close(()=>process.exit(0));}
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);

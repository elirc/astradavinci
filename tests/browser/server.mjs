// Real application API + compiled UI; only account detection is replaced.
// A server-side fixture avoids browser request interception and never runs a CLI.
import express from 'express';
import path from 'node:path';
import { createApp } from '../../server/app.mjs';

const {app,close}=await createApp({
  dataRoot:process.env.ASTRA_DATA_DIR,
  statusReader:async()=>['codex','claude'].map(id=>({id,name:id,installed:false,authenticated:false,authMode:'unknown',message:'Use manual prompt exchange.',usage:'Unknown'})),
});
app.use(express.static(path.resolve('dist')));
app.use((_req,res)=>res.sendFile(path.resolve('dist/index.html')));
const server=app.listen(Number(process.env.PORT||4318),'127.0.0.1');
const shutdown=()=>{close();server.close(()=>process.exit(0));};
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);

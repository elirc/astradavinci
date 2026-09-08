import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

// One writer process per data folder. A live or ambiguous lock is never removed.
export async function acquireInstance(dataRoot) {
  await fs.mkdir(dataRoot,{recursive:true});
  const file=path.join(path.resolve(dataRoot),'app.lock'),token=randomUUID();
  const guard=`${file}.acquire`;
  try{await fs.mkdir(guard);}catch(error){if(error.code==='EEXIST')throw new Error(`This data folder is being opened by another process. Retry in a moment. If this persists after all AstraDaVinci servers stop, remove the empty ${guard} directory.`);throw error;}
  try {
  for(let attempt=0;attempt<2;attempt++) {
    try {
      const handle=await fs.open(file,'wx');
      try{await handle.writeFile(JSON.stringify({pid:process.pid,token,startedAt:new Date().toISOString()}));await handle.sync();}finally{await handle.close();}
      return async()=>{let current;try{current=JSON.parse(await fs.readFile(file,'utf8'));}catch{return;}if(current.token===token)await fs.unlink(file).catch(()=>{});};
    } catch(error) {
      if(error.code!=='EEXIST')throw error;
      let lock;try{lock=JSON.parse(await fs.readFile(file,'utf8'));}catch{throw new Error(`The data folder has an unreadable app.lock. Confirm no AstraDaVinci server is running before removing ${file}.`);}
      if(!Number.isSafeInteger(lock.pid)||lock.pid<=0)throw new Error(`Invalid process lock: ${file}`);
      let alive=true;try{process.kill(lock.pid,0);}catch(err){if(err.code==='ESRCH')alive=false;}
      if(alive)throw new Error(`This data folder is already in use by process ${lock.pid}. Open the running app, or stop that server first.`);
      // Re-read to avoid removing a replacement lock.
      const current=JSON.parse(await fs.readFile(file,'utf8'));
      if(current.token!==lock.token)throw new Error('The app lock changed; restart after the other process has stopped.');
      await fs.unlink(file);
    }
  }
  throw new Error('Could not acquire the data folder lock.');
  } finally {await fs.rmdir(guard);}
}

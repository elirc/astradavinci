// Optional live integration check. Consumes a small amount of the signed-in subscription.
import fs from 'node:fs/promises';
import path from 'node:path';
import { providerStatus,runProvider } from '../server/providers.mjs';

const provider=process.argv[2]||'codex';
if(!['codex','claude'].includes(provider))throw new Error('Choose codex or claude');
const status=await providerStatus(provider);
if(!status.authenticated)throw new Error(status.message);
const cwd=path.resolve('data','integration-check');await fs.mkdir(cwd,{recursive:true});
const response=await runProvider(provider,'You are a filmmaking tutor. Do not use tools. In two short sentences, explain how a beginner can make a still image gently zoom in on the DaVinci Resolve Edit page. Do not claim to have edited a video.',{cwd});
if(response.length<30)throw new Error('Provider response was unexpectedly empty.');
console.log(`${provider} subscription integration passed. Response:\n${response}`);

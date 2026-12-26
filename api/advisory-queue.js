// Private Vercel Queue consumer. The trigger makes this route inaccessible
// externally; no school session token or evidence content is stored in messages.
import {QueueClient} from '@vercel/queue';
import durable from '../lib/advisory-queue.cjs';
import scope from '../lib/leadership-scope.cjs';
import {getEnvConfig,sbFetch} from './cloud.js';
import {runProvider} from './gemini.js';
export const maxDuration=60;
let blockedUntil=0;
async function provider(body){
 let status=503,data;
 await runProvider(body,{status(n){status=n;return this;},json(payload){data=payload;return payload;}},{rubricSynthesis:true,queued:true});
 const answer=data?.candidates?.[0]?.content?.parts?.filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join('');
 const quota=data?.quota===true;
 if(status!==200&&[429,503,504].includes(status))blockedUntil=Date.now()+(quota||status===429?900000:90000);
 return {status,quota,answer};
}
export default new QueueClient().handleNodeCallback(async message=>{
 if(process.env.VERCEL_ENV!=='production')return;
 if(blockedUntil>Date.now())throw Object.assign(Error('provider cooldown'),{retryAfter:Math.ceil((blockedUntil-Date.now())/1000)});
 const cfg=getEnvConfig();
 if(!cfg.supabaseUrl||!cfg.serviceKey)throw Error('advisory queue storage unavailable');
 const result=await durable.consume({message,query:(path,options)=>sbFetch(cfg,path,options),roster:()=>scope.readRoster(),provider});
 console.info('advisory-queue',JSON.stringify({state:result.state||'skipped',completed:result.completed||0,retryAfter:result.retryAfter||0}));
 if(result.retryAfter)throw Object.assign(Error('advisory retry scheduled'),{retryAfter:result.retryAfter});
},{visibilityTimeoutSeconds:120,retry:(error,metadata)=>metadata.deliveryCount>=9?{acknowledge:true}:{afterSeconds:Math.max(20,Math.min(3600,Number(error?.retryAfter)||180))}});

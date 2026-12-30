// Private Vercel Queue consumer. The trigger makes this route inaccessible
// externally; no school session token or evidence content is stored in messages.
import {QueueClient} from '@vercel/queue';
import automaticEvidence from '../lib/automatic-evidence.cjs';
import durable from '../lib/advisory-queue.cjs';
import fallback from '../lib/openai-fallback.cjs';
import openaiBudget from '../lib/openai-budget.cjs';
import scope from '../lib/leadership-scope.cjs';
import {getEnvConfig,sbFetch} from './cloud.js';
import {runProvider} from './gemini.js';
export const maxDuration=90;
let blockedUntil=0,blockedQuota=false;
async function provider(body,rubricSynthesis=true){
 if(blockedUntil>Date.now())return {status:blockedQuota?429:503,quota:blockedQuota};
 let status=503,data;
 await runProvider(body,{status(n){status=n;return this;},json(payload){data=payload;return payload;}},{rubricSynthesis,queued:true});
 const answer=data?.candidates?.[0]?.finishReason==='STOP'?data?.candidates?.[0]?.content?.parts?.filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join(''):null;
 const quota=data?.quota===true;
 if(status!==200&&[429,503,504].includes(status)){blockedQuota=quota||status===429;blockedUntil=Date.now()+(blockedQuota?900000:90000);}
 return {status,quota,answer};
}
export default new QueueClient().handleNodeCallback(async message=>{
 if(process.env.VERCEL_ENV!=='production')return;

 const cfg=getEnvConfig();
 if(!cfg.supabaseUrl||!cfg.serviceKey)throw Error('advisory queue storage unavailable');
 if(message?.kind==='auto-evidence'){
  const result=await automaticEvidence.consume({message,query:(path,options)=>sbFetch(cfg,path,options),roster:()=>scope.readRoster(),send:(payload,idempotencyKey)=>new QueueClient().send(durable.TOPIC,payload,{idempotencyKey,retentionSeconds:259200}),provider});
  console.info('automatic-evidence',JSON.stringify({state:result.state}));if(result.retryAfter)throw Object.assign(Error('automatic evidence retry scheduled'),{retryAfter:result.retryAfter});return;
 }
 const budget=openaiBudget.make((path,options)=>sbFetch(cfg,path,options)),available=(await budget.status())?.available===true;
 const result=await durable.consume({message,query:(path,options)=>sbFetch(cfg,path,options),roster:()=>scope.readRoster(),provider,paidProvider:async selected=>{const result=await fallback.callOpenAI(selected,{budget});console.info('openai-advisory',JSON.stringify({status:result.status,usage:result.usage||null}));return result;},paidReady:q=>available&&fallback.configured()&&q.paidConsent?.keyTag===fallback.keyTag(cfg.sessionSecret)});
 console.info('advisory-queue',JSON.stringify({state:result.state||'skipped',completed:result.completed||0,newGrades:result.newGrades||0,retryAfter:result.retryAfter||0,provider:result.provider||null}));
 if(result.retryAfter)throw Object.assign(Error('advisory retry scheduled'),{retryAfter:result.retryAfter});
},{visibilityTimeoutSeconds:120,retry:(error,metadata)=>metadata.deliveryCount>=9?{acknowledge:true}:{afterSeconds:Math.max(20,Math.min(3600,Number(error?.retryAfter)||180))}});


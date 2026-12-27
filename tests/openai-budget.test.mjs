import test from 'node:test';
import assert from 'node:assert/strict';
import b from '../lib/openai-budget.cjs';
import visual from '../lib/openai-visual.cjs';
import fallback from '../lib/openai-fallback.cjs';
const env={VERCEL_ENV:'production',OPENAI_EVAL_FALLBACK_ENABLED:'true',OPENAI_EVAL_KEY_LIMIT_USD:'5',OPENAI_EVAL_BUDGET_MODE:'one-time-v1',OPENAI_EVAL_FALLBACK_KEY:'fake'};
test('lifetime reservation fails closed and never resets by month',async()=>{
 let committed=0,settled=0;const holds=new Map();
 const budget=b.make(async(path,opts)=>{
  if(!opts)return [{cap_micros:b.CAP,committed_micros:committed,settled_micros:settled}];
  const {p_id,p_micros}=JSON.parse(opts.body);
  if(path.includes('reserve')){if(committed+p_micros>b.CAP)return false;committed+=p_micros;holds.set(p_id,p_micros);return true;}
  if(!holds.has(p_id))return false;
  committed+=p_micros-holds.get(p_id);settled+=p_micros;holds.delete(p_id);return true;
 });
 const first=await budget.reserve();assert(first);
 assert.equal(await budget.settle(first,{input_tokens:1000,output_tokens:100}),true);
 assert.equal(settled,1680);assert.equal(await budget.settle(first,{input_tokens:1,output_tokens:1}),false);
 for(let i=0;i<8;i++)assert(await budget.reserve());
 assert.equal(await budget.reserve(),null);assert.equal((await budget.status()).available,false);
 assert.equal((await budget.status()).committedMicros,4801680);
 assert.equal(await budget.settle('unknown',null),false);
});
test('unknown or unavailable ledger prevents any paid network traffic',async()=>{
 const budget=b.make(async()=>{throw Error('offline')});
 assert.equal(await budget.status(),null);assert.equal(await budget.reserve(),null);
 let n=0;const fetcher=async()=>{n++;throw Error('must not be called')};
 assert.equal((await fallback.callOpenAI({},{env,budget,fetcher})).status,402);
 assert.equal((await visual.callVisual([],[],{env,budget,fetcher})).status,412);
 assert.equal(n,0);assert.equal(b.estimate({input_tokens:400000,output_tokens:4096})<b.RESERVE,true);
 assert.equal(b.estimate({input_tokens:400001,output_tokens:0}),null);
});

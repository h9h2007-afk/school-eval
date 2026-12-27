// Durable one-time spend guard: reserve upper bound BEFORE each provider call.
// Unknown usage / lost settlement leaves the full reservation charged locally.
const crypto=require('node:crypto');
const CAP=5000000, RESERVE=600000;
const exactInt=n=>Number.isSafeInteger(n)&&n>=0;
function estimate(usage){
 if(!usage||!exactInt(usage.input_tokens)||!exactInt(usage.output_tokens)||usage.input_tokens>400000||usage.output_tokens>4096)return null;
 // GPT-5.4 mini standard rates in micro-USD/token. Ignore caching discounts;
 // reserve a 40% safety margin for pricing / processing variations.
 return Math.ceil((usage.input_tokens*0.75+usage.output_tokens*4.5)*1.4);
}
function make(query){
 const rpc=(name,p_id,p_micros)=>query('rpc/'+name,{method:'POST',body:JSON.stringify({p_id,p_micros})});
 return {
  async status(){
   try{const r=(await query('openai_eval_budget_v1?id=eq.one-time-v1&select=cap_micros,committed_micros,settled_micros&limit=1'))?.[0];
    if(r?.cap_micros!==CAP||!exactInt(r.committed_micros)||!exactInt(r.settled_micros)||r.settled_micros>r.committed_micros||r.committed_micros>CAP)return null;
    return {capMicros:CAP,committedMicros:r.committed_micros,settledMicros:r.settled_micros,remainingMicros:CAP-r.committed_micros,available:CAP-r.committed_micros>=RESERVE};
   }catch{return null;}
  },
  async reserve(){
   try{const id=crypto.randomUUID(),ok=await rpc('reserve_openai_eval_v1',id,RESERVE);return ok===true?id:null;}catch{return null;}
  },
  async settle(id,usage){
   const amount=estimate(usage);if(!id||amount===null||amount>RESERVE)return false;
   try{return await rpc('settle_openai_eval_v1',id,amount)===true;}catch{return false;}
  }
 };
}
module.exports={CAP,RESERVE,estimate,make};

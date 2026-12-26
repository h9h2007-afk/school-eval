import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';
import handler from '../api/gemini.js';
test('rubric synthesis uses a stronger existing Gemini model, falls back on unsupported schema, and logs only counts',async()=>{
  const env={CLOUD_SESSION_SECRET:'synthetic-secret',PRINCIPAL_CODE:'fake-principal',VICE_PRINCIPAL_CODE:'fake-vp',STUDENT_VP_CODE:'fake-student',FIRST_GRADE_VP_CODE:'fake-first',SCHOOL_CODE:'fake-school',GEMINI_API_KEY:'fake-api-key'};
  const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
  const oldFetch=globalThis.fetch,oldInfo=console.info;const calls=[],logs=[];
  const body=Buffer.from(JSON.stringify({role:'principal',exp:Date.now()+60000})).toString('base64url');
  const token=body+'.'+crypto.createHmac('sha256',env.CLOUD_SESSION_SECRET).update(body).digest('base64url');
  const result={assessments:[{criterionId:'c_lesson_plan',proposal:3,reason:'synthetic private observation',checks:[{level:3,index:3,passage:1,kind:'plan',explanation:'synthetic private observation'}]}]};
  globalThis.fetch=async(url,opts)=>{
    calls.push({url,body:JSON.parse(opts.body)});
    if(calls.length===1)return new Response(JSON.stringify({error:{message:'unsupported responseJsonSchema'}}),{status:400});
    return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(result)}]}}]}),{status:200});
  };
  console.info=x=>logs.push(x);
  try{
    let status,payload;const response={setHeader(){},status(n){status=n;return this},json(x){payload=x;return x},end(){}};
    await handler({method:'POST',headers:{authorization:'Bearer '+token,'x-analysis-purpose':'rubric-synthesis'},body:{contents:[{role:'user',parts:[{text:'synthetic private input'}]}],generationConfig:{responseMimeType:'application/json',responseJsonSchema:{type:'object'},maxOutputTokens:8192}}},response);
    assert.equal(status,200);assert.equal(payload.usedModel,'gemini-3.6-flash');
    assert.equal(calls.length,2);assert.equal(calls[0].body.generationConfig.thinkingConfig.thinkingLevel,'medium');
    assert.equal(calls[1].body.generationConfig.responseJsonSchema,undefined);assert(!calls[1].body.generationConfig.thinkingConfig);
    assert.equal(JSON.parse(logs[0]).rows,1);assert.equal(JSON.parse(logs[0]).checks,1);
    assert(!logs.join('').includes('synthetic private'));assert(!logs.join('').includes(env.GEMINI_API_KEY));
  }finally{console.info=oldInfo;globalThis.fetch=oldFetch;for(const[k,v]of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v}}
});
test('count-only rubric client diagnostics never invoke Gemini',async()=>{
  const env={CLOUD_SESSION_SECRET:'synthetic-secret',PRINCIPAL_CODE:'fake-principal',VICE_PRINCIPAL_CODE:'fake-vp',STUDENT_VP_CODE:'fake-student',FIRST_GRADE_VP_CODE:'fake-first',SCHOOL_CODE:'fake-school',GEMINI_API_KEY:'fake-api-key'};
  const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
  const oldFetch=globalThis.fetch,oldInfo=console.info;let logs=[];
  globalThis.fetch=()=>{throw Error('provider must not be used')};console.info=x=>logs.push(x);
  const body=Buffer.from(JSON.stringify({role:'principal',exp:Date.now()+60000})).toString('base64url');
  const token=body+'.'+crypto.createHmac('sha256',env.CLOUD_SESSION_SECRET).update(body).digest('base64url');
  try{
    let status,payload;const response={setHeader(){},status(n){status=n;return this},json(x){payload=x;return x},end(){}};
    await handler({method:'POST',headers:{authorization:'Bearer '+token},body:{action:'rubric_diagnostics',counts:{requested:10,received:10,omitted:0,supported:3,provisional:5,unverified:1,noEvidence:1,private:'never log this'}}},response);
    assert.equal(status,200);assert.equal(JSON.parse(logs[0]).event,'rubric_client');assert(!logs.join('').includes('never log this'));
  }finally{console.info=oldInfo;globalThis.fetch=oldFetch;for(const[k,v]of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v}}
});
test('provider 401 is not a school session failure; fall back and classify exhausted keys',async()=>{
 const env={CLOUD_SESSION_SECRET:'synthetic-secret',PRINCIPAL_CODE:'fake-principal',SCHOOL_CODE:'fake-school',GEMINI_API_KEY:'fake-api-key'};
 const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
 const oldFetch=globalThis.fetch;let calls=0;
 const payload=Buffer.from(JSON.stringify({role:'principal',exp:Date.now()+60000})).toString('base64url');
 const token=payload+'.'+crypto.createHmac('sha256',env.CLOUD_SESSION_SECRET).update(payload).digest('base64url');
 try{
  globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({error:{message:'provider credential rejected'}}),{status:401})};
  let status,result;const res={setHeader(){},status(n){status=n;return this},json(x){result=x;return x},end(){}};
  const req={method:'POST',headers:{authorization:'Bearer '+token,'x-analysis-purpose':'rubric-synthesis'},body:{contents:[{role:'user',parts:[{text:'fixture'}]}]}};
  await handler(req,res);assert(calls>1);assert.equal(status,502);assert.equal(result.error.code,'PROVIDER_AUTH_FAILED');
  const before=calls;await handler({...req,headers:{authorization:'Bearer forged'}},res);assert.equal(status,401);assert.equal(result.error.code,'SCHOOL_AUTH_REQUIRED');assert.equal(calls,before);
 }finally{globalThis.fetch=oldFetch;for(const[k,v]of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v}}
});
test('rubric proxy preserves fallback budget; warm exhausted quota never becomes 500',async()=>{
 const {default:isolated}=await import('../api/gemini.js?quota-regression');
 const env={CLOUD_SESSION_SECRET:'synthetic-secret',PRINCIPAL_CODE:'fake-principal',SCHOOL_CODE:'fake-school',GEMINI_API_KEY:'fake-api-key'};
 const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
 const oldFetch=globalThis.fetch,oldInfo=console.info,logs=[],calls=[];
 const payload=Buffer.from(JSON.stringify({role:'principal',exp:Date.now()+60000})).toString('base64url');
 const token=payload+'.'+crypto.createHmac('sha256',env.CLOUD_SESSION_SECRET).update(payload).digest('base64url');
 const req={method:'POST',headers:{authorization:'Bearer '+token,'x-analysis-purpose':'rubric-synthesis'},body:{contents:[{role:'user',parts:[{text:'synthetic cached reading'}]}]}};
 let status,result;const res={setHeader(){},status(n){status=n;return this},json(x){result=x;return x},end(){}};
 try{
  console.info=x=>logs.push(x);
  globalThis.fetch=async(url)=>{
   calls.push(url);
   if(calls.length===1)throw Object.assign(Error('timeout'),{name:'AbortError'});
   return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:'{"assessments":[]}'}]}}]}),{status:200});
  };
  await isolated(req,res);assert.equal(status,200);assert.equal(result.usedModel,'gemini-3.1-flash-lite');
  assert.match(calls[0],/gemini-3.6-flash/);assert.match(calls[1],/gemini-3.1-flash-lite/);
  globalThis.fetch=async()=>{calls.push('network');throw Error('synthetic network failure')};
  await isolated(req,res);assert.equal(status,503);assert.equal(result.error.code,'PROVIDER_UNAVAILABLE');
  globalThis.fetch=async()=>{calls.push('upstream 500');return new Response(JSON.stringify({error:{message:'internal error'}}),{status:500})};
  await isolated(req,res);assert.equal(status,503);
  globalThis.fetch=async()=>{calls.push('quota');return new Response(JSON.stringify({error:{message:'daily quota exceeded'}}),{status:429})};
  await isolated(req,res);assert.equal(status,429);
  const n=calls.length;await isolated(req,res);assert.equal(calls.length,n);assert.equal(status,429);
  assert.equal(JSON.parse(logs.at(-1)).providerCalls,0);assert(!logs.join('').includes('synthetic cached reading'));
 }finally{console.info=oldInfo;globalThis.fetch=oldFetch;for(const[k,v]of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v}}
});

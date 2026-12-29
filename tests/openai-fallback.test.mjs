import test from 'node:test';
import assert from 'node:assert/strict';
import fallback from '../lib/openai-fallback.cjs';
import durable from '../lib/advisory-queue.cjs';
import sync from '../lib/advisory-sync.cjs';
import engine from '../lib/advisory-engine.cjs';
const staff='Synthetic Person';
const c={id:'c_plc',title:'التفاعل مع المجتمع المهني'};
const summary='يوثق التقرير تنفيذ زيارة تبادلية بين المعلمين وتبادل الملاحظات والتغذية الراجعة لتحسين الدرس. البريد fake@example.invalid، الرابط https://example.invalid/id، رقم الهوية: 1234567890، اسم المعلم: اسم تجريبي.';
const raw={name:'synthetic confidential filename.pdf',ok:true,visual:true,summary};
const work=[{c,results:[raw]}];
const env={VERCEL_ENV:'production',OPENAI_EVAL_FALLBACK_ENABLED:'true',OPENAI_EVAL_KEY_LIMIT_USD:'5',OPENAI_EVAL_FALLBACK_KEY:'fake-api-token',OPENAI_EVAL_BUDGET_MODE:'one-time-v1'};
const prepared=()=>fallback.prepare(work,[staff,'اسم تجريبي']);
function response(selected){
 const passage=selected.items[0].passages[0].passage;
 return {assessments:[{criterionId:c.id,proposal:3,reason:'ممارسة موثقة',checks:[{level:3,index:1,passage,kind:'practice',explanation:'يثبت الشاهد الزيارة التبادلية وتبادل الخبرات الموثقة.'},{level:5,index:1,passage:999,kind:'practice',explanation:'مرجع غير مرسل لا يقبل.'}]}]};
}
test('preview omits full observations, identifiers, names, URLs, filenames and preserves cited passage numbers',()=>{
 const p=prepared(),selected=fallback.select(p,[c.id]);assert(p.digest);assert(selected);
 const t=selected.text;
 for(const v of ['fake@example.invalid','https://example.invalid','1234567890','اسم تجريبي','synthetic confidential filename.pdf','"files"','رقم الهوية:'])assert(!t.includes(v),v);
 assert(t.includes('زيارة تبادلية'));assert.equal(p.digest,prepared().digest);
 assert(!fallback.redact('حالة صحية فردية خاصة',[]));
 assert(selected.schema.additionalProperties===false);
 assert(selected.schema.properties.assessments.items.additionalProperties===false);
});
test('provider never runs without configured lifetime budget; actual payload is text-only and no guessed citation survives',async()=>{
 const selected=fallback.select(prepared(),[c.id]),calls=[];
 const fetcher=async(url,opts)=>{calls.push({url,body:JSON.parse(opts.body)});return new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(response(selected))}]}],usage:{input_tokens:350,output_tokens:120}}),{status:200});};
 for(const config of [{...env,OPENAI_EVAL_KEY_LIMIT_USD:'2'},{...env,OPENAI_EVAL_FALLBACK_ENABLED:'false'},{...env,OPENAI_EVAL_BUDGET_MODE:'monthly'},{...env,VERCEL_ENV:'preview'}]){
  assert.equal((await fallback.callOpenAI(selected,{fetcher,env:config})).status,412);
 }
 assert.equal(calls.length,0);
 assert.equal((await fallback.callOpenAI(selected,{fetcher,env})).status,402);
 assert.equal(calls.length,0);
 const budget={reserve:async()=> 'fixture',settle:async()=>true};
 const result=await fallback.callOpenAI(selected,{fetcher,env,budget});
 assert.equal(result.status,200);assert.equal(calls.length,1);assert.equal(calls[0].url,'https://api.openai.com/v1/responses');assert.equal(calls[0].body.store,false);assert.equal(calls[0].body.max_output_tokens,4096);
 assert.equal(JSON.parse(result.answer).assessments[0].checks.length,1);
 assert(!JSON.stringify(calls[0].body).includes('1234567890'));
});
test('synthetic proof is bound to capped key, role, validity, and cannot be forged',()=>{
 const proof=fallback.issueProof('fixture-secret','principal',env);
 assert(fallback.verifyProof(proof,'fixture-secret','principal',env));
 assert(!fallback.verifyProof(proof+'x','fixture-secret','principal',env));
 assert(!fallback.verifyProof(proof,'fixture-secret','student_vp',env));
 assert(!fallback.verifyProof(proof,'fixture-secret','principal',{...env,OPENAI_EVAL_FALLBACK_KEY:'new-fake'}));
 assert(!fallback.verifyProof(proof,'fixture-secret','principal',env,Date.now()+90000000));
});
const snapshot={year:'1448/1449هـ',roster:[{id:'teacher-fixture',name:staff,assignments:[]}]};
function fixture(approve=true){
 const record={id:'record-fixture',stage:'midyear',modelKey:'teacher',academicYear:snapshot.year,waedTeacherId:'teacher-fixture',name:staff,workflowStatus:'draft',reportSignatures:{},scores:{[c.id]:5},attachments:{[c.id]:[{name:raw.name,evidenceId:'synthetic',teacherId:'teacher-fixture'}]},aiAnalyses:{[c.id]:{totalEvidence:1,results:[raw],summary:'synthetic saved'}}};
 const q=durable.makeJob(record,'principal',sync.cleanPayload(record,{allowPending:true}));
 if(approve)q.paidConsent={digest:durable.previewFor(record,q,snapshot).digest,role:'principal'};
 record.advisoryQueue=q;
 let row={id:record.id,stage:'midyear',model_key:'teacher',workflow_status:'draft',version:1,updated_at:new Date().toISOString(),record_json:record};
 const query=async(path,opts)=>{if(path.includes('id=eq.final_'))return [];if(!opts)return [structuredClone(row)];const body=JSON.parse(opts.body);assert.deepEqual(body.record_json.scores,record.scores);assert.deepEqual(body.record_json.attachments,record.attachments);row={...row,...body,updated_at:new Date(Date.now()+body.version).toISOString()};return [structuredClone(row)]};
 const message={recordId:record.id,jobId:q.id};return {query,message,get:()=>row};
}
const run=(db,provider,paidProvider,now=()=>Date.now())=>durable.consume({message:db.message,query:db.query,roster:async()=>snapshot,provider,paidProvider,paidReady:()=>true,now});
test('paid fallback is a separate bounded delivery after Gemini 503, never duplicates successful or paid work',async()=>{
 const db=fixture();let g=0,p=0;
 const provider=async()=>{g++;return {status:503}};
 const paid=async selected=>{p++;return {status:200,answer:fallback.filterReply(JSON.stringify(response(selected)),selected)}};
 const first=await run(db,provider,paid);assert.equal(first.provider,'gemini');assert.equal(p,0);assert.equal(db.get().record_json.advisoryQueue.paidPending,true);
 const second=await run(db,provider,paid,()=>Date.now()+30000);assert.equal(second.provider,'openai');assert.equal(p,1);assert.equal(g,1);assert.equal(db.get().record_json.scores[c.id],5);
 assert(db.get().record_json.advisoryQueue.paidAttempted);
 assert(engine.currentSemanticAssessment(db.get().record_json.aiAnalyses[c.id],c));
 await run(db,provider,paid,()=>Date.now()+900000);assert.equal(p,1);
});
test('unconsented jobs and changed redaction digest never call paid model; paid failures do not repeat',async()=>{
 let p=0;
 const provider=async()=>({status:503}),paid=async()=>{p++;return {status:503}};
 const no=fixture(false);await run(no,provider,paid);assert.equal(no.get().record_json.advisoryQueue.paidPending,false);
 const changed=fixture();await run(changed,provider,paid);changed.get().record_json.advisoryQueue.paidConsent.digest='stale';
 await run(changed,provider,paid,()=>Date.now()+30000);assert.equal(p,0);
 const failed=fixture();await run(failed,provider,paid);await run(failed,provider,paid,()=>Date.now()+30000);assert.equal(p,1);
 await run(failed,provider,paid,()=>Date.now()+900000);assert.equal(p,1);
});

test('review ticket requires no synthetic probe and binds exact consent to record, mode, role, digest, time and key',()=>{
 const secret='test-secret',now=Date.now(),digest=prepared().digest;
 const ticket=fallback.issueReviewTicket(secret,'principal','record1','second-opinion',digest,env,now);
 assert(ticket);assert(fallback.verifyReviewTicket(ticket,secret,'principal','record1','second-opinion',digest,env,now));
 for(const [role,id,mode,d,config,time] of [
  ['student_vp','record1','second-opinion',digest,env,now],
  ['principal','record2','second-opinion',digest,env,now],
  ['principal','record1','fallback',digest,env,now],
  ['principal','record1','second-opinion','changed',env,now],
  ['principal','record1','second-opinion',digest,{...env,OPENAI_EVAL_FALLBACK_KEY:'different'},now],
  ['principal','record1','second-opinion',digest,env,now+901000]
 ])assert(!fallback.verifyReviewTicket(ticket,secret,role,id,mode,d,config,time));
 assert(!fallback.verifyReviewTicket(ticket+'x',secret,'principal','record1','second-opinion',digest,env,now));
 assert.equal(fallback.issueReviewTicket(secret,'principal','record1','second-opinion',digest,{...env,OPENAI_EVAL_FALLBACK_ENABLED:'false'},now),'');
});
test('reviewed automatic fallback also switches for provider 502 and omitted Gemini assessments',async()=>{
 for(const failure of [{status:502},{status:500},{status:504},{status:200,answer:'{"assessments":[]}'}]){
  const db=fixture();let paidCount=0;
  const paid=async selected=>{paidCount++;return {status:200,answer:fallback.filterReply(JSON.stringify(response(selected)),selected)};};
  await run(db,async()=>failure,paid);
  assert.equal(db.get().record_json.advisoryQueue.paidPending,true);
  const result=await run(db,async()=>{throw Error('unexpected Gemini retry');},paid,()=>Date.now()+30000);
  assert.equal(result.provider,'openai');assert.equal(paidCount,1);assert.equal(db.get().record_json.scores[c.id],5);
 }
});

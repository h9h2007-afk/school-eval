import test from 'node:test';
import assert from 'node:assert/strict';
import durable from '../lib/advisory-queue.cjs';
import engine from '../lib/advisory-engine.cjs';
import sync from '../lib/advisory-sync.cjs';
import scope from '../lib/leadership-scope.cjs';
const snapshot={year:'1448/1449هـ',roster:Array.from({length:40},(_,i)=>({id:'teacher-'+i,name:'Synthetic '+i,assignments:[]}))};
function setup(i=0,criteria=scope.CRITERIA){
 const id='record-'+i,teacherId='teacher-'+i;
 const r={id,stage:'midyear',modelKey:'teacher',academicYear:snapshot.year,waedTeacherId:teacherId,name:'Synthetic '+i,workflowStatus:'draft',reportSignatures:{},scores:{},attachments:{},aiAnalyses:{}};
 for(const [cid] of criteria){
  r.scores[cid]=4;
  r.attachments[cid]=[{name:'fixture-'+cid,evidenceId:'mock-'+cid,teacherId}];
  r.aiAnalyses[cid]={totalEvidence:1,results:[{name:'fixture-'+cid,ok:true,visual:true,summary:'ملاحظة تجريبية مصطنعة للاختبار ولا تثبت تحقق معيار.'}],summary:'saved'};
 }
 const incoming=sync.cleanPayload(r,{allowPending:true});
 r.advisoryQueue=durable.makeJob(r,'principal',incoming);
 return {id,model_key:'teacher',stage:'midyear',workflow_status:'draft',version:1,updated_at:new Date().toISOString(),record_json:r};
}
function database(rows){
 const table=new Map(rows.map(r=>[r.id,r]));
 return {table,query:async(path,opts)=>{
  const id=decodeURIComponent(path.match(/id=eq\.([^&]+)/)?.[1]||'');
  let r=table.get(id);
  if(!opts)return r?[structuredClone(r)]:[];
  assert.equal(opts.method,'PATCH');
  if(!r||!path.includes('version=eq.'+r.version+'&workflow_status=eq.'+r.workflow_status))return [];
  const body=JSON.parse(opts.body);
  // The worker is never allowed to patch official score, stage, signoff, or files.
  assert.deepEqual(body.record_json.scores,r.record_json.scores);
  assert.deepEqual(body.record_json.attachments,r.record_json.attachments);
  assert.deepEqual(body.record_json.reportSignatures,r.record_json.reportSignatures);
  assert.equal(body.record_json.workflowStatus,r.record_json.workflowStatus);
  r={...r,...body,updated_at:new Date(Date.now()+body.version).toISOString()};
  table.set(id,r);return [structuredClone(r)];
 }};
}
const message=r=>({recordId:r.id,jobId:r.record_json.advisoryQueue.id});
function answer(body,choose=x=>x){
 assert.equal(body.contents[0].parts.length,1);
 assert.equal(body.contents[0].parts[0].inlineData,undefined);
 const items=JSON.parse(body.contents[0].parts[0].text.split('بيانات القراءة المحفوظة: ').pop());
 return {status:200,answer:JSON.stringify({assessments:choose(items).map(x=>({criterionId:x.criterionId,proposal:0,reason:'لا يوجد سند مرتبط مباشرة',checks:[]}))})};
}
const run=(db,r,provider,now=()=>Date.now())=>durable.consume({message:message(r),query:db.query,roster:async()=>snapshot,provider,now});
test('queue processes 40 × 11 cached criteria even when first teacher has 503; no automatic official score',async()=>{
 const rows=Array.from({length:40},(_,i)=>setup(i));const db=database(rows);
 let calls=0;const provider=async body=>{calls++;return answer(body)};
 const first=await run(db,rows[0],async()=>{calls++;return {status:503}});
 assert.equal(first.state,'waiting');assert(first.retryAfter>=60);
 for(const r of rows.slice(1)){const out=await run(db,r,provider);assert.equal(out.state,'done');assert.equal(out.completed,11);}
 assert.equal(calls,40);
 const resumed=await run(db,rows[0],provider,()=>Date.now()+120000);
 assert.equal(resumed.state,'done');assert.equal(resumed.completed,11);
 assert.equal(calls,41);
 for(const r of db.table.values()){
  assert.equal(r.record_json.advisoryQueue.completed,11);
  for(const [cid] of scope.CRITERIA){assert.equal(r.record_json.scores[cid],4);assert.equal(r.record_json.aiAnalyses[cid].suggestedScore,null);}
 }
 await run(db,rows[0],provider);assert.equal(calls,41);
});
test('partial 200 persists five and retries only missing six',async()=>{
 const r=setup(),db=database([r]);let used=[];
 const first=await run(db,r,async b=>answer(b,x=>(used.push(x.length),x.slice(0,5))));
 assert.equal(first.completed,5);assert.equal(first.state,'waiting');
 const second=await run(db,r,async b=>answer(b,x=>(used.push(x.length),x)),()=>Date.now()+30000);
 assert.deepEqual(used,[11,6]);assert.equal(second.state,'done');assert.equal(db.table.get(r.id).record_json.advisoryQueue.completed,11);
});
test('locked, cancelled, replaced source, wrong role, archived, and stale job cannot transmit readings',async()=>{
 for(const mutate of [
  r=>{r.workflow_status='approved';r.record_json.workflowStatus='approved'},
  r=>{r.record_json.reportSignatures={principal:'synthetic'}},
  r=>{r.record_json.advisoryQueue.state='cancelled'},
  r=>{for(const a of Object.values(r.record_json.aiAnalyses))a.results[0].summary='different source'},
  r=>{r.record_json.advisoryQueue.role='unverified'},
 ]){
  const r=setup();mutate(r);const db=database([r]);let calls=0;await run(db,r,async()=>{calls++;return {status:503}});assert.equal(calls,0);
  assert.notEqual(db.table.get(r.id).record_json.advisoryQueue.state,'done');
 }
 const r=setup(),db=database([r]);
 const final={id:'final_synthetic',record_json:{finalParentRecordId:r.id}};
 const query=async (path,opts)=>path.includes('id=eq.final_')?[final]:db.query(path,opts);
 let calls=0;await durable.consume({message:message(r),query,roster:async()=>snapshot,provider:async()=>{calls++;return {status:503}}});assert.equal(calls,0);
});
test('cancel during provider call, changed source, and official edits win; output never overwrites newer record',async()=>{
 const r=setup(),db=database([r]);
 await run(db,r,async b=>{const fresh=db.table.get(r.id);fresh.record_json.advisoryQueue.state='cancelled';fresh.version++;return answer(b);});
 assert.equal(db.table.get(r.id).record_json.advisoryQueue.state,'cancelled');
 assert(!db.table.get(r.id).record_json.aiAnalyses.c_plc.semanticAssessment);
});
test('raw saved readings are accepted only for explicit queue admission; duplicate registration reuses server job',()=>{
 const r=setup().record_json;
 assert.throws(()=>sync.cleanPayload(r));
 const incoming=sync.cleanPayload(r,{allowPending:true});
 assert.equal(incoming.aiAnalyses.c_plc.suggestedScore,null);assert(!incoming.aiAnalyses.c_plc.semanticAssessment);
 assert.equal(durable.makeJob(r,'principal',incoming).id,r.advisoryQueue.id);
 assert(!JSON.stringify(r.advisoryQueue).includes('ملاحظة'));
});
test('five failed model attempts end in human review, leaving saved readings intact',async()=>{
 const r=setup(),db=database([r]);let calls=0;
 for(let i=0;i<durable.MAX_ATTEMPTS;i++)await run(db,r,async()=>{calls++;return {status:429,quota:true}},()=>Date.now()+i*7200000);
 assert.equal(calls,durable.MAX_ATTEMPTS);assert.equal(db.table.get(r.id).record_json.advisoryQueue.state,'review');
 assert(!db.table.get(r.id).record_json.aiAnalyses.c_plc.semanticAssessment);
});

import fs from 'node:fs';
import vm from 'node:vm';
test('button submits only saved readings to authenticated cloud queue, not client Gemini or raw files',async()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const js=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
 const calls=[];
 const ctx=vm.createContext({console,Intl,URL,Date,Response,Uint8Array,setTimeout,clearTimeout,window:{location:{origin:'https://fixture.invalid'},addEventListener(){},confirm:()=>true},document:{addEventListener(){},getElementById:()=>null},localStorage:{getItem(){return null},setItem(){}},fetch:async(url,opts)=>{calls.push({url,headers:opts.headers,data:JSON.parse(opts.body)});return new Response(JSON.stringify({ok:true,queued:true,deliveryConfirmed:true,aiAnalyses:{},advisoryQueue:{state:'queued',expiresAt:new Date(Date.now()+60000).toISOString(),updatedAt:new Date().toISOString()}}),{status:200})}});
 vm.runInContext(js,ctx);
 const fixture=setup(0,[scope.CRITERIA[1]]).record_json;delete fixture.advisoryQueue;fixture.attachments.c_plc[0].base64='artificial binary omitted';
 ctx.fixture=fixture;
 vm.runInContext("state.cloud.token='synthetic-session';state.cloud.user={role:'principal'};state.cloud.scopeValidated=true;state.roster=[fixture];state.currentTeacher=fixture;state.activeTab='batch';",ctx);
 await vm.runInContext('enqueueDurableBatch()',ctx);
 assert.equal(calls.length,1);assert.equal(calls[0].url,'/api/cloud');assert.equal(calls[0].headers.Authorization,'Bearer synthetic-session');assert.equal(calls[0].data.action,'enqueue_advisory');
 assert(!JSON.stringify(calls[0].data).includes('artificial binary'));
 assert(!('scores' in calls[0].data.record));assert.equal(calls[0].data.record.aiAnalyses.c_plc.results.length,1);assert.equal(fixture.advisoryQueue.state,'queued');
});

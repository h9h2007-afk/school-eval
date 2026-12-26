import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../lib/advisory-engine.cjs';
import sync from '../lib/advisory-sync.cjs';
import durable from '../lib/advisory-queue.cjs';
import fallback from '../lib/openai-fallback.cjs';
import scope from '../lib/leadership-scope.cjs';
import fs from 'node:fs';
import vm from 'node:vm';
const snapshot={year:'1448/1449هـ',roster:[{id:'synthetic-teacher',name:'Synthetic Teacher',assignments:[]}]};
const fixtures={
 c_duties:['يوثق السجل أداء المعلم للحصص المسندة ومناوبة المدرسة بانتظام.','سجل الحضور والانصراف يثبت الالتزام بمواعيد الدوام.'],
 c_plc:['شارك المعلم في لقاء مهني أسبوعي مع الزملاء.','يوثق المحضر مشاركة المعلم خبراته وأدواته مع الزملاء في لقاء مهني.'],
 c_parents:['يوثق التقرير التواصل المنتظم مع أولياء الأمور وإرسال الخطة الأسبوعية.','أبلغ المعلم ولي الأمر بنتائج التقويم وخطوات الدعم.'],
 c_strategies:['نفذ المعلم استراتيجية التعلم النشط في درس محدد.','يوثق التقرير مجموعات النقاش والتعلم التعاوني في الحصة.'],
 c_lesson_plan:['أعد المعلم تحضير الدرس مع توزيع المنهج على أسابيع الفصل الدراسي.'],
 c_tech:['استخدم المعلم أداة رقمية لمحاكاة المفهوم العلمي داخل الحصة.','يوثق السجل استخدام منصة تعليمية في عدد من الدروس.']
};
const ids=scope.CRITERIA.map(([id,title,weight])=>({id,title,weight}));
const criterion=id=>ids.find(c=>c.id===id);
function result(id,r,proposal=3){
 const c=criterion(id);
 const body=engine.buildRubricRequest([{c,results:r}]);const items=JSON.parse(body.contents[0].parts[0].text.split('بيانات القراءة المحفوظة: ').pop());
 return {criterionId:id,proposal,reason:'شواهد موثقة للممارسة، والتحقق النهائي لدى المقوّم.',checks:items[0].passages.slice(0,2).map((p,i)=>({level:3,index:id==='c_lesson_plan'?3:i+1,passage:p.passage,kind:id==='c_lesson_plan'?'plan':'practice',explanation:'يربط المقطع الموثق بالممارسة التعليمية المطلوبة للشرط.'}))};
}
function fixture(){
 const record={id:'synthetic-record',stage:'midyear',modelKey:'teacher',waedTeacherId:'synthetic-teacher',name:'Synthetic Teacher',academicYear:snapshot.year,workflowStatus:'draft',reportSignatures:{},scores:{},attachments:{},aiAnalyses:{}};
 for(const [id,summaries] of Object.entries(fixtures)){
  const results=summaries.map((summary,i)=>({name:'fixture-'+id+'-'+i,ok:true,visual:true,summary}));
  record.attachments[id]=results.map((r,i)=>({name:r.name,evidenceId:'synthetic-'+id+'-'+i,teacherId:'synthetic-teacher'}));
  const raw=['c_plc','c_parents'].includes(id)?result(id,results):{criterionId:id,proposal:0,reason:'لم يثبت سند كاف.',checks:[]};
  record.aiAnalyses[id]={totalEvidence:results.length,results,summary:'synthetic',semanticAssessment:['c_plc','c_parents'].includes(id)?engine.parseRubricReply([{c:criterion(id),results}],JSON.stringify({assessments:[raw]})).get(id).semanticAssessment:engine.materializeSemanticAssessmentV4(criterion(id),raw,results)};
  record.scores[id]=4;
 }
 return record;
}
function database(record){
 let row={id:record.id,stage:'midyear',model_key:'teacher',workflow_status:'draft',version:1,updated_at:new Date().toISOString(),record_json:record};
 return {get:()=>row,query:async(path,opts)=>{if(path.includes('id=eq.final_'))return [];if(!opts)return [structuredClone(row)];assert(path.includes('version=eq.'+row.version+'&workflow_status=eq.'+row.workflow_status));const body=JSON.parse(opts.body);assert.deepEqual(body.record_json.scores,record.scores);assert.deepEqual(body.record_json.attachments,record.attachments);assert.deepEqual(body.record_json.reportSignatures,record.reportSignatures);row={...row,...body,updated_at:new Date(Date.now()+body.version).toISOString()};return [structuredClone(row)]}};
}
test('six cached criteria, two scored, four eligible for second opinion; five without reads excluded',()=>{
 const r=fixture(),graded=ids.filter(c=>engine.displayAdvisory(r,engine.currentAnalysis(r,c),c)?.score!=null).map(c=>c.id);
 assert.deepEqual(graded,['c_plc','c_parents']);
 assert.equal(durable.pending(r).length,0);
 assert.deepEqual(durable.secondWork(r).map(w=>w.c.id),['c_duties','c_strategies','c_lesson_plan','c_tech']);
 const proof=durable.makeSecondJob(r,'principal',sync.cleanPayload(r,{allowPending:true}));
 assert.equal(proof.total,4);assert.equal(proof.mode,'second-opinion');assert(!proof.sources.c_plc);
});
test('second opinion adds only an independently validated grade; preserves prior grades and non-grading results; no Gemini call',async()=>{
 const r=fixture(),q=durable.makeSecondJob(r,'principal',sync.cleanPayload(r,{allowPending:true}));
 q.paidConsent={digest:durable.previewFor(r,q,snapshot).digest,role:'principal'};q.paidPending=true;r.advisoryQueue=q;
 const db=database(r),prior=structuredClone(r.aiAnalyses);let g=0,p=0;
 const params={message:{recordId:r.id,jobId:q.id},query:db.query,roster:async()=>snapshot,provider:async()=>{g++;return {status:503}},paidReady:()=>true,paidProvider:async selected=>{
  p++;assert.deepEqual(selected.items.map(x=>x.criterionId),['c_duties','c_strategies','c_lesson_plan','c_tech']);
  const source=prior.c_strategies.results;
  const answer=fallback.filterReply(JSON.stringify({assessments:[result('c_strategies',source)]}),selected);
  return {status:200,answer};
 }};
 const out=await durable.consume(params);
 assert.equal(g,0);assert.equal(p,1);assert.equal(out.newGrades,1);assert.equal(out.completed,4);
 const next=db.get().record_json;
 assert.deepEqual(next.aiAnalyses.c_plc,prior.c_plc);assert.deepEqual(next.aiAnalyses.c_parents,prior.c_parents);
 assert.deepEqual(next.aiAnalyses.c_duties.semanticAssessment,prior.c_duties.semanticAssessment);
 assert.equal(next.aiAnalyses.c_duties.openaiSecondOpinion.outcome,'needs-review');
 assert.equal(next.aiAnalyses.c_strategies.openaiSecondOpinion.outcome,'grade-supported');
 assert.equal(engine.displayAdvisory(next,next.aiAnalyses.c_strategies,criterion('c_strategies')).score,3);
 assert.equal(durable.secondWork(next).length,0);
 await durable.consume(params);assert.equal(p,1);
 const stale=sync.cleanPayload(r,{allowPending:true});const merged=sync.mergeAdvisory(next,stale);
 assert.equal(merged.next.aiAnalyses.c_strategies.openaiSecondOpinion.outcome,'grade-supported');
});
test('no approved consent, changed source, and existing grade prohibit the paid second opinion',async()=>{
 for(const mode of ['no-consent','stale','locked']){
  const r=fixture(),q=durable.makeSecondJob(r,'principal',sync.cleanPayload(r,{allowPending:true}));r.advisoryQueue=q;
  if(mode!=='no-consent')q.paidConsent={digest:mode==='stale'?'bad':durable.previewFor(r,q,snapshot).digest};
  const db=database(r);if(mode==='locked')db.get().workflow_status='approved';
  let called=0;await durable.consume({message:{recordId:r.id,jobId:q.id},query:db.query,roster:async()=>snapshot,provider:async()=>{called++;return {status:503}},paidReady:()=>true,paidProvider:async()=>{called++;return {status:200}}});assert.equal(called,0);
 }
});
test('actual dashboard enables second opinion for exactly one eligible filtered record when ordinary pending count is zero',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const js=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
 const root={innerHTML:''};const ctx=vm.createContext({console,Intl,URL,Date,Response,Uint8Array,setTimeout,clearTimeout,window:{location:{origin:'https://fixture.invalid'},addEventListener(){},confirm:()=>true},document:{addEventListener(){},getElementById:()=>null,querySelector:()=>null},localStorage:{getItem(){return null},setItem(){}},fetch:()=>{throw Error('no network')}});
 vm.runInContext(js,ctx);ctx.document.getElementById=id=>id==='tabContent'?root:null;ctx.fixture=fixture();
 vm.runInContext("state.cloud.token='synthetic';state.cloud.user={role:'principal'};state.cloud.scopeValidated=true;state.roster=[fixture];state.currentTeacher=fixture;state.activeTab='batch';renderBatchDashboard()",ctx);
 assert.match(root.innerHTML,/onclick="previewOpenAITrial\(&#39;second-opinion&#39;\)" >رأي ثانٍ/);
 assert.match(root.innerHTML,/٤ عناصر مؤهلة للرأي الثاني/);
});

test('duplicate queue delivery during a paid second opinion cannot dismiss its live claim',async()=>{
 const r=fixture(),q=durable.makeSecondJob(r,'principal',sync.cleanPayload(r,{allowPending:true}));
 q.paidConsent={digest:durable.previewFor(r,q,snapshot).digest,role:'principal'};q.paidPending=true;r.advisoryQueue=q;
 const db=database(r);let calls=0;
 let started,finish;
 const inFlight=new Promise(resolve=>{started=resolve});
 const release=new Promise(resolve=>{finish=resolve});
 const params={message:{recordId:r.id,jobId:q.id},query:db.query,roster:async()=>snapshot,provider:async()=>{throw Error('unexpected Gemini call')},paidReady:()=>true,paidProvider:async selected=>{
  calls++;started();await release;
  return {status:200,answer:fallback.filterReply(JSON.stringify({assessments:[result('c_strategies',r.aiAnalyses.c_strategies.results)]}),selected)};
 }};
 const first=durable.consume(params);
 await inFlight;
 try {
  const duplicate=await durable.consume(params);
  assert.equal(db.get().record_json.advisoryQueue.state,'running');
  assert(duplicate.retryAfter>0);
 } finally {finish();}
 const out=await first;
 assert.equal(calls,1);
 assert.equal(out.newGrades,1);
 assert.equal(engine.displayAdvisory(db.get().record_json,db.get().record_json.aiAnalyses.c_strategies,criterion('c_strategies')).score,3);
});

test('expired paid execution lease requires review without issuing a second paid call',async()=>{
 const r=fixture(),q=durable.makeSecondJob(r,'principal',sync.cleanPayload(r,{allowPending:true}));
 q.paidConsent={digest:durable.previewFor(r,q,snapshot).digest,role:'principal'};
 Object.assign(q,{state:'running',paidAttempted:true,attempts:1,nextAt:new Date(Date.now()-1000).toISOString()});r.advisoryQueue=q;
 const db=database(r);let calls=0;
 const out=await durable.consume({message:{recordId:r.id,jobId:q.id},query:db.query,roster:async()=>snapshot,provider:async()=>{calls++},paidReady:()=>true,paidProvider:async()=>{calls++}});
 assert.equal(calls,0);assert.equal(out.state,'review');assert.equal(db.get().record_json.advisoryQueue.state,'review');
});

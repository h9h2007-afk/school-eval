import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import engine from '../lib/advisory-engine.cjs';
import durable from '../lib/advisory-queue.cjs';
import scope from '../lib/leadership-scope.cjs';
const samples={
 c_duties:'جدول أسبوعي للحصص والمناوبات يبين الأيام والحصص.',
 c_plc:'صورة لاجتماع داخل قاعة فيها مجموعة حضور تشبه لقاء مهنيا.',
 c_parents:'خطة التواصل مع أولياء الأمور في الفصل.',
 c_strategies:'خطة درس تذكر التعلم التعاوني وعصف ذهني.',
 c_improve_results:'خطة علاجية للطلاب المتعثرين.',
 c_lesson_plan:'تحضير درس يحتوي أهدافا وإجراءات.',
 c_tech:'صورة لأداة رقمية ووسيلة تقنية.',
 c_environment:'صورة ركن تعليمي وبيئة صفية.',
 c_classroom_mgmt:'ميثاق وقوانين للإدارة الصفية يتضمن الانضباط واحترام الوقت.',
 c_analysis:'تقرير تحليلي لنتائج المتعلمين.',
 c_assessment:'نموذج لاختبار تحريري وأسئلة تقويم.'
};
const criteria=scope.CRITERIA.map(([id,title,weight])=>({id,title,weight}));
const actor={name:'مقوّم تجريبي',role:'principal'};
function fixture(){
 const r={id:'synthetic',waedTeacherId:'synthetic-teacher',name:'Synthetic teacher',workflowStatus:'draft',stage:'midyear',scores:{},attachments:{},aiAnalyses:{},reportSignatures:{}};
 for(const [id,summary] of Object.entries(samples)){
  const name='fixture-'+id;
  r.attachments[id]=[{name,evidenceId:id}];
  r.aiAnalyses[id]={totalEvidence:1,results:[{name,summary,ok:true,visual:true,score:null}],summary};
 }
 return r;
}
function body(r,c,confirm=true){
 const p=engine.partialEvidenceCandidate(r,engine.currentAnalysis(r,c),c);
 return {recordId:r.id,criterionId:c.id,sourceKey:p.sourceKey,fileKey:p.fileKey,confirm};
}
for(const c of criteria)test(c.id+' partial evidence is not a grade; attestation is provisional and reversible only for its verified source',()=>{
 const r=fixture(),initial=structuredClone(r),a=engine.currentAnalysis(r,c);
 assert(engine.partialEvidenceCandidate(r,a,c));
 // The fixture is a document only; it must not become a grade by itself.
 // Some existing direct positive rubric support can yield an existing estimate;
 // the partial flow must not overwrite any existing estimate.
 if(engine.displayAdvisory(r,a,c)?.score!=null){assert.throws(()=>engine.preparePartialConfirmation(r,body(r,c),actor,2),/توجد درجة/);return;}
 const next=engine.preparePartialConfirmation(r,body(r,c),actor,2,new Date('2026-12-26T00:00:00Z'));
 assert.equal(engine.displayAdvisory(next,engine.currentAnalysis(next,c),c).score,3);
 assert.equal(engine.displayAdvisory(next,engine.currentAnalysis(next,c),c).kind,'provisional');
 assert.equal(engine.displayAdvisory(next,engine.currentAnalysis(next,c),c).humanConfirmed,true);
 assert.equal(next.advisoryConfirmations[c.id].actor,actor.name);
 assert.deepEqual(next.scores,r.scores);assert.deepEqual(next.attachments,r.attachments);assert.deepEqual(next.aiAnalyses,r.aiAnalyses);assert.deepEqual(r,initial);
 assert(!durable.pending(next).some(w=>w.c.id===c.id));assert(!durable.secondWork(next).some(w=>w.c.id===c.id));
 const revoked=engine.preparePartialConfirmation(next,body(next,c,false),actor,3);
 assert.equal(engine.displayAdvisory(revoked,engine.currentAnalysis(revoked,c),c)?.score??null,null);
 assert.equal(revoked.advisoryConfirmationRevision,3);
});
test('no attestation when source changed, record is locked, identity mismatched, or no authenticated actor',()=>{
 const r=fixture(),c=criteria[0],request=body(r,c);
 for(const bad of [{...request,sourceKey:'stale'},{...request,fileKey:'stale'},{...request,recordId:'other'},{...request,confirm:'yes'}])assert.throws(()=>engine.preparePartialConfirmation(r,bad,actor,2));
 for(const opts of [{workflowStatus:'approved'},{workflowStatus:'submitted'},{reportSignatures:{principal:'sign'}}])assert.throws(()=>engine.preparePartialConfirmation({...r,...opts},request,actor,2));
 assert.throws(()=>engine.preparePartialConfirmation(r,request,{},2));
 const next=engine.preparePartialConfirmation(r,request,actor,2);
 next.attachments[c.id][0].evidenceId='replacement';
 assert.equal(engine.displayAdvisory(next,engine.currentAnalysis(next,c),c)?.score??null,null);
});
test('unrelated celebration and blank forms are not eligible',()=>{
 const r=fixture(),c=criteria[1];r.aiAnalyses[c.id].results[0].summary='صورة فعالية اليوم الوطني يظهر فيها شخص بالزي التقليدي.';
 assert.equal(engine.partialEvidenceCandidate(r,engine.currentAnalysis(r,c),c),null);
 r.aiAnalyses[c.id].results[0].summary='نموذج فارغ لاجتماع المجتمع المهني.';
 assert.equal(engine.partialEvidenceCandidate(r,engine.currentAnalysis(r,c),c),null);
});
test('browser shows three partial cards and action posts one attestation, never sends readings or official scores',async()=>{
 const r=fixture();for(const c of criteria)if(!['c_duties','c_plc','c_classroom_mgmt'].includes(c.id)){delete r.aiAnalyses[c.id];delete r.attachments[c.id];}
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),js=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
 const host={innerHTML:''},calls=[];
 const ctx=vm.createContext({console,Intl,URL,Date,Response,Uint8Array,setTimeout,clearTimeout,window:{location:{origin:'https://fixture.invalid'},addEventListener(){}},document:{addEventListener(){},getElementById:id=>id==='teacherAdvisorySummary'?host:null,querySelector:()=>null},localStorage:{getItem(){return null},setItem(){}},fetch:async(url,opts)=>{
  assert.equal(url,'/api/cloud');const b=JSON.parse(opts.body);calls.push(b);assert.equal(b.action,'confirm_partial_execution');assert(!b.record&&!b.results&&!b.scores);
  return Response.json({ok:true,record:engine.preparePartialConfirmation(r,b,actor,2)});
 }});
 vm.runInContext(js,ctx);ctx.fixture=r;
 vm.runInContext("state.cloud.token='synthetic';state.cloud.user={role:'principal'};state.cloud.scopeValidated=true;state.currentTeacher=fixture;state.roster=[fixture];renderTeacherAdvisoryHeader();renderActiveTab=()=>{};syncTopSummary=()=>renderTeacherAdvisoryHeader();showToast=()=>{};",ctx);
 assert.equal((host.innerHTML.match(/شاهد جزئي/g)||[]).length,3);
 assert.match(vm.runInContext("partialConfirmationHtml(fixture,currentAnalysis(fixture,TEACHER_CRITERIA[0]),TEACHER_CRITERIA[0],null)",ctx),/أؤكد أنني تحققت من التنفيذ/);
 await vm.runInContext("confirmPartialExecution('c_duties',true)",ctx);
 assert.equal(calls.length,1);assert.match(host.innerHTML,/٣ \/ ٥/);assert.deepEqual(r.scores,{});
});

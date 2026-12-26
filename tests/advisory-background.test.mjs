import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import engine from '../lib/advisory-engine.cjs';
import bg from '../lib/advisory-background.cjs';
const teacher='teacher-a';
const quotes=['يوثق التقرير التواصل المنتظم عند الحاجة من خلال إشعار ولي الأمر بدرجات الاختبارات والواجبات.','يثبت الشاهد إرسال الخطة الأسبوعية لولي الأمر بشكل واضح في بداية كل أسبوع.'];
function row(id='r',owner=teacher,status='draft'){
 const results=quotes.map((summary,i)=>({name:'synthetic '+i,ok:true,visual:true,summary}));
 const a={totalEvidence:2,results,semanticAssessment:engine.materializeSemanticAssessmentV4({id:'c_parents'},{criterionId:'c_parents',proposal:4,reason:'ادعاء بلا سند',checks:[]},results),summary:'cached',suggestedScore:null};
 return {id,model_key:'teacher',stage:'midyear',workflow_status:status,version:2,updated_at:'2026-12-26T00:00:00Z',record_json:{id,stage:'midyear',waedTeacherId:owner,academicYear:'1448/1449هـ',workflowStatus:status,attachments:{c_parents:results.map(r=>({name:r.name}))},aiAnalyses:{c_parents:a},scores:{c_parents:5},reportSignatures:{},version:2}};
}
const snapshot={year:'1448/1449هـ'},scope=new Set([teacher]);
test('cloud engine is generated from exactly the current browser functions',()=>execFileSync(process.execPath,['scripts/generate-advisory-engine.cjs','--check'],{cwd:new URL('../',import.meta.url)}));
test('cron secret fails closed and rejects guessed or missing credentials',()=>{
 const s='x'.repeat(40);assert(!bg.cronAuthorized('',s));assert(!bg.cronAuthorized('Bearer '+s,''));assert(!bg.cronAuthorized('Bearer wrong',s));assert(bg.cronAuthorized('Bearer '+s,s));
});
test('cloud correction uses exact cached evidence; preserves official data; rerun is idempotent',async()=>{
 let r=row();const before=structuredClone(r),calls=[];
 const query=async(path,options)=>{calls.push([path,options]);if(options?.method==='PATCH'){const body=JSON.parse(options.body);r={...r,...body};return [r];}return path.includes('order=id')?[r]:[];};
 const first=await bg.runBackground({snapshot,scope,query});
 assert.equal(first.changedCriteria,1);assert.equal(first.changedRecords,1);assert.equal(first.errors,0);
 assert.equal(r.record_json.aiAnalyses.c_parents.suggestedScore,3);assert.equal(r.record_json.aiAnalyses.c_parents.semanticAssessment.version,6);
 assert.deepEqual(r.record_json.scores,before.record_json.scores);
 assert.deepEqual(r.record_json.attachments,before.record_json.attachments);
 assert.deepEqual(r.record_json.aiAnalyses.c_parents.results,before.record_json.aiAnalyses.c_parents.results);
 assert.equal(r.version,3);assert.match(calls[2][0],/version=eq.2&workflow_status=eq.draft&updated_at=eq./);
 assert.equal((await bg.runBackground({snapshot,scope,query})).changedCriteria,0);
 assert.equal(calls.filter(c=>c[1]?.method==='PATCH').length,1);
});
test('protect locked, signed, archive parent, unmatched scope and duplicate rows',async()=>{
 const a=row('a'),b=row('b','teacher-b','approved'),c=row('c','teacher-c'),d=row('d','teacher-d'),e=row('e','teacher-e'),f=row('f','teacher-e'),g=row('g','other');
 c.record_json.reportSignatures={principal:'signature'};
 const final={...row('final','teacher-d','submitted'),stage:'final'};final.record_json={...final.record_json,stage:'final',finalParentRecordId:d.id};
 a.record_json.academicYear='1447هـ';
 const stats=await bg.runBackground({snapshot,scope:new Set([teacher,'teacher-b','teacher-c','teacher-d','teacher-e']),query:async(path,options)=>{assert(!options);return [a,b,c,d,e,f,g,final];}});
 assert.equal(stats.changedRecords,0);assert.equal(stats.locked,4);assert.equal(stats.ambiguous,2);
});
test('concurrent revision or newly archived parent cannot be overwritten',async()=>{
 const r=row();let patches=0;
 let stats=await bg.runBackground({snapshot,scope,query:async(path,options)=>{if(options){patches++;return [];}return path.includes('order=id')?[r]:[];}});
 assert.equal(stats.conflicts,1);assert.equal(stats.changedCriteria,0);
 stats=await bg.runBackground({snapshot,scope,query:async(path,options)=>{assert(!options);return path.includes('order=id')?[r]:[{record_json:{finalParentRecordId:r.id}}];}});
 assert.equal(stats.locked,1);assert.equal(patches,1);
});
test('no cached reading or changed file name remains ungraded, never a default score',()=>{
 const r=row().record_json;r.attachments.c_parents[0].name='replacement';assert.equal(bg.reconcileRecord(r).changed,0);
});
test('cloud recovers peer observation from cached draft only, preserves attachments and official score',async()=>{
 const r=row(),id='c_plc',c={id};
 const results=[{name:'synthetic peer visit',ok:true,visual:true,summary:'يوضح الشاهد قيام المعلم بزيارة تبادلية لزميل وتوثيق تبادل الملاحظات والتغذية الراجعة حول سير الحصة وأساليب التدريس. لا يثبت الشاهد تكرار هذه العملية بانتظام.'}];
 r.record_json.attachments={[id]:results.map(r=>({name:r.name}))};
 r.record_json.scores={[id]:5};r.record_json.aiAnalyses={[id]:{totalEvidence:1,results,semanticAssessment:engine.materializeSemanticAssessmentV4(c,{criterionId:id,proposal:0,reason:'needs review',checks:[]},results),summary:'cached'}};
 const before=structuredClone(r);const settled=bg.reconcileRecord(r.record_json);
 assert.equal(settled.changed,1);assert.equal(settled.next.aiAnalyses[id].semanticAssessment.version,7);
 assert.equal(settled.next.aiAnalyses[id].suggestedScore,3);assert.equal(engine.displayAdvisory(settled.next,settled.next.aiAnalyses[id],c).kind,'provisional');
 assert.deepEqual(settled.next.scores,before.record_json.scores);assert.deepEqual(settled.next.attachments,before.record_json.attachments);assert.deepEqual(settled.next.aiAnalyses[id].results,results);
 assert.equal(bg.reconcileRecord(settled.next).changed,0);
 assert.equal(bg.reconcileRecord({...r.record_json,workflowStatus:'submitted'}).changed,0);
 assert.equal(bg.reconcileRecord({...r.record_json,workflowStatus:'approved'}).changed,0);
});
test('cloud composite rating preserves official score and accepts version 8 only as advisory',async()=>{
 const sync=(await import('../lib/advisory-sync.cjs')).default;
 const r=row(),id='c_strategies',c={id};
 const results=[{name:'peer learning',ok:true,visual:true,summary:'يظهر الشاهد استخدام استراتيجية التعلم بالأقران داخل الفصل الدراسي، مع قيام المعلم بدور الميسر.'},{name:'student teaches',ok:true,visual:true,summary:'يثبت الشاهد تطبيق استراتيجية الطالب المعلم في درس التاريخ حيث يقوم الطالب بالشرح.'}];
 r.record_json.name='Synthetic';r.record_json.subject='History';
 r.record_json.attachments={[id]:results.map((r,i)=>({name:r.name,evidenceId:'mock-'+i,teacherId:teacher}))};
 r.record_json.scores={[id]:5};r.record_json.aiAnalyses={[id]:{totalEvidence:results.length,results,semanticAssessment:engine.materializeSemanticAssessmentV4(c,{criterionId:id,proposal:0,reason:'needs review',checks:[]},results),summary:'cached'}};
 const before=structuredClone(r);const settled=bg.reconcileRecord(r.record_json);
 assert.equal(settled.changed,1);assert.equal(settled.next.aiAnalyses[id].semanticAssessment.version,8);
 assert.equal(settled.next.aiAnalyses[id].suggestedScore,3);
 const incoming=sync.cleanPayload(settled.next),merged=sync.mergeAdvisory(r.record_json,incoming);
 assert.equal(merged.changed,1);assert.equal(merged.next.aiAnalyses[id].semanticAssessment.version,8);
 assert.deepEqual(merged.next.scores,before.record_json.scores);assert.deepEqual(merged.next.attachments,before.record_json.attachments);
 assert.equal(bg.reconcileRecord(merged.next).changed,0);
 assert.equal(bg.reconcileRecord({...r.record_json,workflowStatus:'approved'}).changed,0);
});

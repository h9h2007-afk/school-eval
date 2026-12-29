const test=require('node:test'),assert=require('node:assert/strict'),E=require('../lib/advisory-engine.cjs');
const photo='يظهر الشاهد صوراً لتطبيق عملي لتصنيف ديوي العشري وبعض الأنشطة الصفية، ولكنه لا يتضمن أي شواهد تتعلق بتقديم دعم إضافي للمتعثرين، أو وجود تشخيص وخطط علاجية ومتابعة لأدائهم.';
function run(...summaries){
 const id='c_improve_results',c={id},results=summaries.map((summary,i)=>({ok:true,visual:true,name:'file'+i,summary})),a={results,totalEvidence:results.length};
 const r={workflowStatus:'draft',attachments:{[id]:results.map(({name})=>({name}))},aiAnalyses:{[id]:a},scores:{}};
 const before=JSON.stringify(r),g=E.displayAdvisory(r,a,c),p=E.partialEvidenceCandidate(r,a,c);
 assert.equal(JSON.stringify(r),before);return {g,p};
}
test('activity supports a targeted evaluator check, not an automatic result',()=>{
 const {g,p}=run(photo);assert.equal(g.score,null);assert.match(p.passages[0].text,/تطبيق عملي/);assert.doesNotMatch(p.passages[0].text,/لا يتضمن/);
});
const activity='نفذ المعلم نشاطاً إثرائياً للطلاب المتفوقين في مهارات البحث.';
test('executed enrichment qualifies as additional support',()=>{const {g}=run(activity);assert.equal(g.score,3);assert.deepEqual(g.missing,['أهداف لتحسين الأداء'])});
test('goal and intervention across two saved files',()=>{const {g}=run(activity,'هدف البرنامج الإثرائي تنمية مهارات البحث لدى الطلاب.');assert.equal(g.kind,'supported');assert.equal(g.score,3)});
for(const s of ['لم ينفذ المعلم نشاطاً إثرائياً للطلاب.','صور لأنشطة صفية.','خطة مقترحة لتنفيذ نشاط إثرائي للطلاب.'])test(s,()=>assert.equal(run(s).g?.score??null,null));
test('goal alone never establishes execution',()=>assert.equal(run('هدف البرنامج الإثرائي تنمية مهارات البحث لدى الطلاب.').g?.score??null,null));
test('authorized confirmation simulation only proposes 3 and keeps official scores intact',()=>{
 const id='c_improve_results',c={id},a={results:[{ok:true,visual:true,name:'doc',summary:photo}],totalEvidence:1};
 const r={id:'fixture',waedTeacherId:'example',workflowStatus:'draft',attachments:{[id]:[{name:'doc'}]},aiAnalyses:{[id]:a},scores:{[id]:4}};
 const p=E.partialEvidenceCandidate(r,a,c);
 const copy=E.preparePartialConfirmation(r,{recordId:r.id,criterionId:id,sourceKey:p.sourceKey,fileKey:p.fileKey,confirm:true},{name:'test',role:'principal'},1);
 assert.equal(E.displayAdvisory(copy,a,c).score,3);assert.equal(copy.scores[id],4);
});

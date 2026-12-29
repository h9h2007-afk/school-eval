const test=require('node:test'),assert=require('node:assert/strict'),E=require('../lib/advisory-engine.cjs'),UI=require('../fairness-ui.js');
const {CRITERIA}=require('../lib/leadership-scope.cjs');
const meeting='يظهر الشاهد تقرير اجتماع لأولياء الأمور يتضمن الإجراءات والتنفيذ (عرض مستوى التحصيل، مناقشة الحضور والمواظبة، توضيح قنوات التواصل)، بالإضافة إلى التوصيات (تخصيص وقت يومي للمراجعة ومتابعة مستوى الطالب بصفة دورية).';
const recurring='يوثق التقرير تواصل المعلم مع أولياء الأمور أسبوعيا عبر رسائل موثقة.';
function run(s,id='c_parents',opts={}){
 const results=s.map((summary,i)=>({name:'doc'+i,summary,ok:true,visual:true})),a={results,totalEvidence:s.length},c={id};
 const r={workflowStatus:'draft',attachments:{[id]:results.map(({name})=>({name}))},aiAnalyses:{[id]:a},scores:{[id]:4},...opts},before=JSON.stringify(r);
 const g=E.displayAdvisory(r,a,c),f=E.fairnessAudit(r,a,c,g);
 assert.equal(JSON.stringify(r),before);return {g,f,m:UI.decisionModel(f,g)};
}
test('minutes evidence clear content, recommendation is not repeated contact',()=>{
 const {g,f,m}=run([meeting,'يوضح الشاهد شهادة تقدير لطالب.']);
 assert.deepEqual(g.missing,['تواصل منتظم عند الحاجة']);assert.equal(g.score,3);assert.equal(g.kind,'provisional');
 assert.equal(f.levels[0].verified,0);assert.match(m.basis,/معلومات واضحة/);assert.doesNotMatch(m.questions.join(' '),/معلومات واضحة/);assert.doesNotMatch(g.checks[0].quote,/التوصيات/);
});
test('combine independent evidence across files, never infer partnership',()=>{
 const {g,f}=run([meeting,recurring]);assert.equal(g.kind,'supported');assert.equal(g.score,3);assert.deepEqual(g.checks.map(k=>k.file),[2,1]);assert.deepEqual(f.levels[0].missing,['تحليلات وتوصيات','شراكة أسرية']);
});
test('distinct content and recurrence in one sentence',()=>{
 const {g}=run(['يوثق التقرير تواصل المعلم مع أولياء الأمور أسبوعيا وعرض مستوى التحصيل.']);assert.equal(g.kind,'supported');assert.equal(g.confidence,60);
});
test('complete documented level four can be distinguished from three',()=>{
 const {g,f}=run([meeting,recurring,'قدم المعلم لأولياء الأمور تحليلا لنتائج الطلاب مع توصيات فردية للدعم.','نفذ المعلم شراكة أسرية مع أولياء الأمور لمعالجة الغياب.']);assert.equal(f.levels[0].complete,true);assert.equal(g.score,4);
});
test('archived policy untouched',()=>{for(const workflowStatus of ['submitted','approved']){const {f}=run([meeting],'c_parents',{workflowStatus,advisoryPolicyVersion:20});assert.equal(f.locked,true);assert.equal(f.baseline.verifiedRequirements.includes('معلومات واضحة'),false)}});
for(const [id] of CRITERIA)test('future-only clause cannot establish execution: '+id,()=>{
 const {g,f}=run(['التوصيات: نفذ المعلم مهام المناوبة وتواصل المعلم مع أولياء الأمور أسبوعيا وقدم المعلم ورشة تدريبية للزملاء واستخدم المعلم استراتيجيات متنوعة وطبق المعلم خطة علاجية واستخدم المعلم منصة مدرستي بانتظام ونظم المعلم وقت الحصة وحلل المعلم نتائج الطلاب وطبق المعلم اختبارا تشخيصيا.'],id);
 assert.equal(g?.score??null,null);assert.ok(f.levels.every(l=>l.verified===0));
});

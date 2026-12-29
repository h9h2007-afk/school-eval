const {test}=require('node:test'), assert=require('node:assert/strict');
const E=require('../lib/advisory-engine.cjs');
const report='يوضح التقرير إحصائيات تفعيل الدروس والاختبارات للمعلم ومتابعة حلول الطلاب خلال الفترة.';
function estimate(summary,opts={},failed=false){
  const results=[summary,'يظهر الشاهد جدول حصص الانتظار للمدرسة.','يظهر الشاهد جدول مناوبة دون تحديد من نفذها.','تظهر الوثيقة شهادة حضور برنامج تدريبي.'].map((summary,i)=>({name:'doc'+i,summary,ok:!(i===1&&failed),visual:true}));
  const a={results,totalEvidence:4},r={workflowStatus:'draft',attachments:{c_duties:results.map(({name})=>({name}))},aiAnalyses:{c_duties:a},...opts};
  const before=JSON.stringify(r),g=E.displayAdvisory(r,a,{id:'c_duties'});assert.equal(JSON.stringify(r),before);return g;
}
test('saved activity report supports a preliminary practice only, independent of official mark',()=>{
  for(const mark of [undefined,1,5]){
    const g=estimate(report,{scores:{c_duties:mark}});
    assert.equal(g.score,3);assert.equal(g.kind,'provisional');assert.equal(g.practice.file,1);assert.equal(g.checks.length,0);assert.ok(g.missing.includes('الالتزام بالمواعيد'));
  }
});
test('no recovery for generic, planned, negative or zero activity',()=>{
  for(const s of [report.replace('للمعلم','للمدرسة'),report.replace('تفعيل','خطة تفعيل'),report.replace('تفعيل','عدم تفعيل'),report.replace('تفعيل','صفر تفعيل'),report.replace('للمعلم','للمعلمين'),report.replace('متابعة حلول الطلاب','قائمة الطلاب'),'يوضح الشاهد جدول المناوبة.'])assert.equal(estimate(s)?.score??null,null,s);
});
test('protected or incomplete records remain without new estimates',()=>{
  for(const workflowStatus of ['submitted','approved'])assert.equal(estimate(report,{workflowStatus,advisoryPolicyVersion:20})?.score??null,null);
  assert.equal(estimate(report,{reviewSession:{acknowledged:true}})?.score??null,null);
  assert.equal(estimate(report,{},true)?.score??null,null);
});

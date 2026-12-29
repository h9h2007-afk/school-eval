import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../lib/advisory-engine.cjs';
import durable from '../lib/advisory-queue.cjs';
import scope from '../lib/leadership-scope.cjs';

const samples={
 c_duties:['إهمال الواجبات الوظيفية وتأخر الحصص دون مبرر','التزام جزئي بالمهام ويحتاج توجيها مستمرا'],
 c_plc:['مشاركة محدودة جدا في المجتمع المهني','مشاركة متقطعة في لقاءات المجتمع المهني'],
 c_parents:['تواصل فقط عند الضرورة ومعلومات أساسية لأولياء الأمور','تواصل متقطع ومعلومات غير كافية لأولياء الأمور'],
 c_strategies:['طرق تقليدية دون إشراك المتعلمين','تنويع محدود غير ملائم للأهداف'],
 c_improve_results:['نادرا ما يقدم دعما للمتعثرين','دعم غير كاف لتحسين مستوى المتعثرين'],
 c_lesson_plan:['نادرا ما يعد خطة للدرس','أهداف غير واضحة واعتماد على مواد جاهزة دون تخصيص'],
 c_tech:['نادرا ما يستخدم الوسائل المناسبة','استخدام محدود غير ملائم للمحتوى'],
 c_environment:['نادرا ما يهيئ بيئة محفزة','بيئة تعليمية تدعم الفهم جزئيا'],
 c_classroom_mgmt:['نادرا ما يدير الصف بفاعلية','يدير الصف دون مراعاة القوانين والتعليمات الصفية'],
 c_analysis:['نادرا ما يحلل النتائج منهجيا','تحليل محدود دون أدوات دقيقة'],
 c_assessment:['نادرا ما يستخدم أدوات تقويم مناسبة','يعتمد على نوع واحد غير شامل من التقويم']
};
const criterion=id=>{const [,title,weight]=scope.CRITERIA.find(c=>c[0]===id);return {id,title,weight}};
function fixture(id,quotes,opts={}){
 const results=quotes.map((summary,i)=>({name:'synthetic-'+i,ok:true,visual:true,summary,provider:i%2?'gemini':'openai',score:null}));
 const r={id:'synthetic',stage:'midyear',waedTeacherId:'synthetic-teacher',workflowStatus:'draft',reportSignatures:{},scores:{[id]:4},attachments:{[id]:results.map(x=>({name:x.name}))},aiAnalyses:{[id]:{totalEvidence:results.length,results}},...opts};
 return {r,c:criterion(id),a:r.aiAnalyses[id]};
}
for(const [id,levels] of Object.entries(samples))for(const [i,quote] of levels.entries())test(id+' cached level '+(i+1)+' requires direct observation, not an AI proposal',()=>{
 const {r,c,a}=fixture(id,['وثقت متابعة ميدانية للمعلم '+quote+'.']);
 const before=structuredClone(r);
 const estimate=engine.displayAdvisory(r,a,c);
 assert.equal(estimate.score,i+1);assert.equal(estimate.kind,'provisional');
 assert.equal(estimate.checks[0].quote,a.results[0].summary);
 assert.equal(estimate.cachedLow,true);
 assert.deepEqual(r,before);
 assert(!durable.secondWork(r).some(w=>w.c.id===id));
});
test('missing proof, plans, generic statements, unrelated criteria, unread and conflicting levels never become a low score',()=>{
 const cases=[
 ['c_duties',['جدول أسبوعي للحصص والمناوبة؛ لا يثبت الشاهد الالتزام بالمواعيد.']],
 ['c_plc',['صورة اجتماع وشهادة حضور؛ لا يثبت الشاهد المشاركة المنتظمة.']],
 ['c_classroom_mgmt',['ميثاق وقوانين الصف؛ لا يظهر تطبيقها أثناء الحصة.']],
 ['c_plc',['وثقت متابعة ميدانية للمعلم مشاركة متقطعة ومحدودة في لقاء مهني. لم يثبت التعاون.'].map(x=>x.replace('وثقت','لم توثق'))],
 ['c_plc',['مشاركة متقطعة في المجتمع المهني.']],
 ['c_duties',['وثقت متابعة ميدانية للمعلم مشاركة محدودة جدا في المجتمع المهني.']],
 ['c_plc',['وثقت متابعة ميدانية مشاركة محدودة جدا في المجتمع المهني.','وثقت متابعة ميدانية مشاركة متقطعة في المجتمع المهني.']],
 ['c_plc',['وثقت متابعة ميدانية مشاركة متقطعة في المجتمع المهني لدى معلم آخر.']],
 ['c_plc',['مثال: وثقت متابعة ميدانية مشاركة متقطعة في المجتمع المهني.']]
 ];
 for(const [id,quotes] of cases){const {r,c,a}=fixture(id,quotes);assert.equal(engine.displayAdvisory(r,a,c)?.score??null,null,quotes.join(' '));}
 const {r,c,a}=fixture('c_plc',['وثقت متابعة ميدانية مشاركة متقطعة في المجتمع المهني.']);a.results[0].visual=false;assert.equal(engine.displayAdvisory(r,a,c)?.score??null,null);
});
test('approved, signed and submitted records do not acquire new low grades',()=>{
 for(const opts of [{workflowStatus:'approved',advisoryPolicyVersion:9},{workflowStatus:'submitted'},{reportSignatures:{principal:'synthetic-signature'},advisoryPolicyVersion:9}]){
  const {r,c,a}=fixture('c_plc',['وثقت متابعة ميدانية مشاركة متقطعة في المجتمع المهني.'],opts);
  assert.equal(engine.displayAdvisory(r,a,c)?.score??null,null);
 }
});
test('positive baseline and existing higher supported grades are not downgraded',()=>{
 const {r,c,a}=fixture('c_plc',['وثقت متابعة ميدانية مشاركة متقطعة في المجتمع المهني.','وثقت مشاركة أسبوعية في لقاءات المجتمع المهني على مدار أسابيع.','وثق التقرير تبادل الخبرات مع الزملاء.']);
 const estimate=engine.displayAdvisory(r,a,c);assert.notEqual(estimate?.score,2);
});

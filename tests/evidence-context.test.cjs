const {test}=require('node:test'),assert=require('node:assert/strict');
const E=require('../lib/advisory-engine.cjs');
function run(id,summary,name='synthetic',opts={}){const a={totalEvidence:1,results:[{name,summary,ok:true,visual:true}]};const r={id:'fixture',workflowStatus:'draft',scores:{[id]:2},attachments:{[id]:[{name}]},aiAnalyses:{[id]:a},...opts};const before=JSON.stringify(r),g=E.displayAdvisory(r,a,{id});assert.equal(JSON.stringify(r),before);return g;}
const screenshot='يوثق التقرير وجود تواصل منتظم عبر منصة مدرستي يتضمن إرسال تقارير أسبوعية عن الواجبات ونتائج الأنشطة، ولا يثبت وجود شراكة أسرية متقدمة.';
const title='إرسال رسائل لأولياء الأمور عبر منصة مدرستي';
test('regression: synthetic parent communication reading, nominal finding with audience anchored by title',()=>{const g=run('c_parents',screenshot,title);assert.equal(g.score,3);assert.equal(g.kind,'provisional');assert.equal(g.nominalContext,true);assert.equal(g.previousScore,null);assert.equal(g.checks.length,0);});
test('title alone never proves performance; ambiguous audience never inferred',()=>{assert.equal(run('c_parents',screenshot,'رسائل إدارية')?.score??null,null);assert.equal(run('c_parents','يوضح الشاهد إمكانية إرسال رسائل لأولياء الأمور عبر منصة مدرستي.',title)?.score??null,null);});
const examples={
c_duties:'يثبت الشاهد تنفيذ مهام المناوبة وتغطية حصص الانتظار في المدرسة.',
c_plc:'يوثق التقرير مشاركة في مجتمع تعلم مهني وتبادل خبرات تدريسية مع الزملاء.',
c_parents:'يثبت الشاهد وجود تواصل مع أولياء الأمور عبر رسائل تتضمن تفاصيل الواجبات.',
c_strategies:'يوضح الشاهد تطبيق التعلم التعاوني والصف المقلوب في الحصة مع مجموعات الطلاب.',
c_improve_results:'يوضح التقرير تقديم جلسات علاجية للطلاب المتعثرين في المهارات.',
c_lesson_plan:'يوثق التقرير إعداد خطة درس تتضمن أهدافًا وأنشطة وتقويمًا.',
c_tech:'تظهر الوثيقة استخدام منصة مدرستي في أنشطة التعلم الجماعي للطلاب.',
c_environment:'يوضح التقرير استخدام مصادر تعليمية متنوعة لتعزيز فهم الطلاب والفروق الفردية.',
c_classroom_mgmt:'يوثق التقرير تنظيم وقت الحصة وتطبيق القواعد الصفية.',
c_analysis:'يوضح التقرير تحليل نتائج الاختبار وتصنيف مستويات الطلاب.',
c_assessment:'يوثق الشاهد استخدام اختبار تشخيصي لقياس مهارات الطلاب.'
};
for(const [id,s] of Object.entries(examples))test('nominal positive finding: '+id,()=>{const g=run(id,s);assert.ok(g?.score>=3);});
for(const s of ['يثبت الشاهد وجود خطة للتواصل مع أولياء الأمور تتضمن إرسال تقارير شهرية عن الواجبات.','يثبت الشاهد وجود تواصل منتظم عبر مدرستي وإرسال تقارير عن الواجبات، لم يحدث التواصل.','يوضح الشاهد إمكانية التواصل مع أولياء الأمور عبر مدرستي وإرسال تقارير عن الواجبات.','يثبت الشاهد وجود تواصل مع أولياء الأمور من معلم آخر وإرسال تقارير عن الواجبات.'])test('reject unsupported recovery: '+s,()=>assert.notEqual(run('c_parents',s,title)?.nominalContext,true));
test('protected historical records not upgraded',()=>{for(const opts of [{workflowStatus:'approved',advisoryPolicyVersion:18},{workflowStatus:'submitted',advisoryPolicyVersion:18},{reviewSession:{acknowledged:true},advisoryPolicyVersion:18}])assert.notEqual(run('c_parents',screenshot,title,opts)?.nominalContext,true);});

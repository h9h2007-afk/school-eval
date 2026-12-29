const {test}=require('node:test'),assert=require('node:assert/strict');
const E=require('../lib/advisory-engine.cjs'),UI=require('../fairness-ui.js'),A=require('../lib/fairness-audit.cjs');
const {CRITERIA}=require('../lib/leadership-scope.cjs');
function fixture(id,summaries,opts={}){
 const a={totalEvidence:summaries.length,results:summaries.map((summary,i)=>({name:'synthetic-'+i,summary,ok:true,visual:true}))};
 return {c:{id},a,r:{id:'synthetic',waedTeacherId:'synthetic-t',academicYear:'1448',stage:'midyear',workflowStatus:'draft',scores:{[id]:2},attachments:{[id]:a.results.map(x=>({name:x.name}))},aiAnalyses:{[id]:a},...opts}};
}
const positive={
 c_duties:'يوضح التقرير تنفيذ المعلم مهام المناوبة وتغطية حصص الانتظار، لا يثبت أثر المبادرات على المدرسة.',
 c_plc:'يوثق التقرير مشاركة المعلم في مجتمع تعلم مهني ناقش استراتيجيات تدريس، لا يثبت انتظام المشاركة طوال العام.',
 c_parents:'يوضح التقرير إرسال المعلم الخطة الأسبوعية إلى أولياء الأمور وتتضمن الدروس والواجبات، لا يثبت انتظام التواصل.',
 c_strategies:'يوضح التقرير استخدام المعلم التعلم التعاوني والصف المقلوب في الدرس، لا يثبت انتظام التطبيق.',
 c_improve_results:'يوضح التقرير تقديم المعلم جلسات علاجية للطلاب المتعثرين، لا يثبت استدامة التحسن.',
 c_lesson_plan:'يوضح التقرير تحضير المعلم خطة درس تحتوي على أنشطة ومهام للطلاب، لا يثبت أثرها.',
 c_tech:'تظهر الوثيقة قيام المعلم بتهيئة واستخدام أدوات النقاش في منصة مدرستي كأداة للتعلم الجماعي، لا يثبت تكرار الاستخدام الفعلي مع الطلاب.',
 c_environment:'يوضح التقرير تقديم المعلم مصادر تعليمية متنوعة لتعزيز فهم الطلاب ومراعاة الفروق الفردية، لا يثبت استدامة الأثر.',
 c_classroom_mgmt:'يوضح التقرير إدارة المعلم زمن الحصة وتوزيع وقت الأنشطة، لا يثبت استدامة الانضباط.',
 c_analysis:'يوضح التقرير تحليل المعلم نتائج الاختبار وتصنيف مستويات الطلاب، لا يثبت التكرار.',
 c_assessment:'يوضح التقرير استخدام المعلم اختبارا تشخيصيا لقياس مهارات الطلاب، لا يثبت تكرار التطبيق.'
};
for(const [id,summary] of Object.entries(positive))test('saved affirmative practice remains distinct from a limitation: '+id,()=>{const {r,a,c}=fixture(id,[summary]);const before=JSON.stringify(r),result=E.displayAdvisory(r,a,c);assert.equal(result?.score,3);assert.equal(result.kind,'provisional');assert.equal(JSON.stringify(r),before);assert.equal(E.fairnessAudit(r,a,c,result).status,'checked');});
for(const [id,summary] of Object.entries({c_tech:'يوضح التقرير قيام المعلم بتفعيل منصة مدرستي للطلاب، لا يثبت الاستخدام الفعلي مع الطلاب.',c_environment:'يصف التقرير استخدام المعلم مصادر تعليمية لتعزيز فهم الطلاب، لم يتم تطبيق النشاط.',c_plc:'عرضت الوثيقة خطة مقترحة لتنظيم ورشة للزملاء في المجتمع المهني.',c_duties:'يظهر التقرير جدول مقترح لتغطية حصص الانتظار للمعلم.',c_assessment:'أعد المعلم اختبارا للطلاب، لا يثبت التنفيذ الفعلي للاختبار.',c_strategies:'نفذ معلم آخر ورشة عن استخدام الاستراتيجيات وشارك المعلم في الحضور.'}))test('no newly calibrated grade from plans, denial or another actor: '+id,()=>{const {r,a,c}=fixture(id,[summary]);const g=E.displayAdvisory(r,a,c);assert.notEqual(g?.calibrated,true);});
test('successful recovery reports prior null but never changes official score or exports excerpts',()=>{const {r,a,c}=fixture('c_parents',['يوضح الشاهد إرسال المعلم الخطة الأسبوعية إلى أولياء الأمور وتتضمن الدروس والواجبات، لا يثبت انتظام التواصل.']);const g=E.displayAdvisory(r,a,c);assert.equal(g.calibrated,true);assert.equal(g.previousScore,null);const d=E.fairnessAudit(r,a,c,g);assert.equal(d.calibrated,true);assert.equal(d.previousScore,null);assert.equal(r.scores[c.id],2);assert.doesNotMatch(JSON.stringify(d),/الخطة الأسبوعية|synthetic/);const sum=UI.summarize({status:'ready',teachers:[{id:'t',status:'checked',criteria:[d]}]},[{id:'t'}]);assert.equal(sum.recovered,1);assert.equal(sum.calibrated,1);assert.equal(sum.upgraded,0);});
test('protected v17 historical records are pinned; no new recovery for approved, signed, submitted or acknowledged',()=>{for(const opts of [{workflowStatus:'approved',advisoryPolicyVersion:17},{reportSignatures:{teacher:'signed'},advisoryPolicyVersion:17},{workflowStatus:'submitted',advisoryPolicyVersion:17},{reviewSession:{acknowledged:true},advisoryPolicyVersion:17}]){const {r,a,c}=fixture('c_parents',[positive.c_parents],opts);assert.notEqual(E.displayAdvisory(r,a,c)?.calibrated,true);}});
test('missing, failed and changed attachments remain ungraded',()=>{const {r,a,c}=fixture('c_parents',[positive.c_parents]);a.results[0].ok=false;assert.equal(E.displayAdvisory(r,a,c)?.score??null,null);a.results[0].ok=true;r.attachments[c.id][0].name='changed';assert.equal(E.displayAdvisory(r,a,c),null);});

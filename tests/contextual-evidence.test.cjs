const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict'),test=require('node:test'),Module=require('node:module');
const root=path.join(__dirname,'..'),extra='\n;globalThis.contextTest={contextualPractice,contextualPolicy,currentAdvisoryPolicy,displayAdvisory,fairnessAudit};';
const f=path.join(root,'lib/advisory-engine.cjs'),m=new Module(f,module);m.filename=f;m.paths=module.paths;m._compile(fs.readFileSync(f,'utf8')+extra,f);
const server=globalThis.contextTest,html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const browser=vm.createContext({console,Intl,URL,Date,setTimeout,clearTimeout,setInterval:()=>0,clearInterval(){},window:{addEventListener(){}},document:{addEventListener(){},getElementById:()=>null},localStorage:{setItem(){},getItem(){return null}},fetch:()=>{throw Error('no network')}});
vm.runInContext([...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n')+extra,browser);
// Entirely fictional fixtures: no real teacher record, file name or private data.
const examples={
 c_duties:'يسجل التقرير تغطية حصص الانتظار ضمن تكليفات المعلم المدرسية.',
 c_plc:'يوثق التقرير مشاركة المعلم في زيارات تبادلية مع فريق التخصص وتبادل الخبرات والحلول المهنية.',
 c_parents:'يوثق سجل المعلم إرسال رسائل توضيحية إلى أولياء الأمور عن تحصيل الطلاب.',
 c_strategies:'يوضح التقرير تطبيق التعلم التعاوني في دروس المعلم خلال الفصل.',
 c_improve_results:'يوضح تقرير نتائج الاختبارات ارتفاع متوسط تحصيل الطلاب بعد تطبيق برنامج علاجي.',
 c_lesson_plan:'يوثق التقرير إعداد خطة درس للمعلم تشمل أهدافًا وأنشطة تقويمية.',
 c_tech:'يوثق التقرير استخدام السبورة التفاعلية في شرح المعلم للمفهوم.',
 c_environment:'يوثق التقرير تطبيق المعلم أنشطة متمايزة تراعي الفروق الفردية بين الطلاب.',
 c_classroom_mgmt:'يرصد التقرير تنظيم وقت الحصة وتوجيه الطلاب لاتباع القواعد الصفية ضمن عمل المعلم.',
 c_analysis:'يتضمن تقرير المعلم تصنيف مستويات الطلاب وفق نتائج الطلاب.',
 c_assessment:'يوثق تقرير المعلم إعداد اختبار تحصيلي لقياس مهارات الطلاب.'
};
function setup(id,rows,opts={}){
 const c={id},results=rows.map((summary,i)=>({name:'fiction '+i,summary,ok:true,visual:true}));
 const a={results,totalEvidence:results.length,auditInput:{checks:[]},auditVersion:4};
 const rec={workflowStatus:'draft',scores:{[id]:2},attachments:{[id]:results.map(r=>({name:r.name}))},aiAnalyses:{[id]:a},...opts};
 return {c,a,rec};
}
for(const [side,e] of [['server',server],['browser',browser.contextTest]]){
 for(const [id,summary] of Object.entries(examples))test(side+' '+id+' contextual practice recognized without making it a verified condition',()=>{
  const {c,a,rec}=setup(id,[summary]);const before=JSON.stringify(rec);
  const p=e.contextualPractice(a,c);assert(p.length,summary);assert.equal(p[0].reviewOnly,true);assert.equal(p[0].supported,false);
  const g=e.displayAdvisory(rec,a,c);assert(g?.score>=3&&g.score<=5);assert.equal(JSON.stringify(rec),before);
  if(g?.cumulativePractice){assert.equal(g.kind,'provisional');assert.equal(g.score,3);assert.equal(g.confidence,null);}
 });
 for(const [id,summary] of Object.entries(examples))test(side+' '+id+' rejects prospective, negated and other-teacher claims',()=>{
  const {c,a}=setup(id,['سوف يتم: '+summary,'لا يثبت الشاهد: '+summary,'مثال افتراضي لمعلمة أخرى: '+summary,'تقرير لمعلم آخر: '+summary]);
  assert.equal(e.contextualPractice(a,c).length,0);
 });
 test(side+' report records actual remedial result, but no quantified magnitude or causal proof',()=>{
  const {c,a,rec}=setup('c_improve_results',[examples.c_improve_results]);const p=e.contextualPractice(a,c);
  assert.equal(p[0].stage,'reported_outcome');const g=e.displayAdvisory(rec,a,c);assert.equal(g.score,3);assert.equal(g.kind,'provisional');assert.notEqual(e.fairnessAudit(rec,a,c,g).opportunity,5);
 });
 test(side+' needs diagnosis plus a described teaching procedure does not alone prove environmental implementation',()=>{
  const {c,a}=setup('c_environment',['يوضح تقرير المعلم استخدام استبيان لتحديد أنماط تعلم الطلاب، مع ذكر إجراءات تدريس متباينة حسب الأنماط.']);
  assert.equal(e.contextualPractice(a,c).length,0);
 });
 test(side+' report of growth activities without participation or execution is not enough',()=>{
  const {c,a}=setup('c_plc',['يوضح تقرير النمو المهني للمعلم محاور تبادل الخبرات مع الزملاء في ورشة مقترحة.']);
  assert.equal(e.contextualPractice(a,c).length,0);
 });
 test(side+' explicit nonexecution defeats otherwise affirmative wording',()=>{
  const {c,a}=setup('c_tech',[examples.c_tech+'، لكن لا يثبت الشاهد التطبيق الفعلي للوسيلة.']);
  assert.equal(e.contextualPractice(a,c).length,0);
 });
 test(side+' policy 13 frozen records and acknowledged reviews unchanged, new drafts use 14',()=>{
  for(const opts of [{workflowStatus:'approved',advisoryPolicyVersion:13},{workflowStatus:'submitted',advisoryPolicyVersion:13},{reportSignatures:{teacher:{name:'fiction'}},advisoryPolicyVersion:13},{reviewSession:{acknowledged:true},advisoryPolicyVersion:13}]){
   const {c,a,rec}=setup('c_improve_results',[examples.c_improve_results],opts);assert.equal(e.currentAdvisoryPolicy(rec).advisoryPolicyVersion,13);assert.equal(e.contextualPolicy(rec),false);assert.equal(e.displayAdvisory(rec,a,c)?.score??null,null);
  }
  assert.equal(e.currentAdvisoryPolicy({workflowStatus:'draft',advisoryPolicyVersion:13}).advisoryPolicyVersion,14);
 });
 test(side+' duplicate summaries, failed reads, stale attachment and explicit conflict',()=>{
  const {c,a,rec}=setup('c_tech',[examples.c_tech,examples.c_tech]);assert.equal(e.contextualPractice(a,c).length,1);
  a.results[0].ok=false;a.results[1].visual=false;assert.equal(e.contextualPractice(a,c).length,0);a.results[0].ok=true;a.results[1].visual=true;
  rec.attachments[c.id][0].name='changed';assert.equal(e.displayAdvisory(rec,a,c),null);
 });
}

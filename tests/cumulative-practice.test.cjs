const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict'),test=require('node:test'),Module=require('node:module');
const root=path.join(__dirname,'..'),extra='\n;globalThis.cumTest={cumulativePractice,cumulativeCompositeProof,displayAdvisory,fairnessAudit,currentAdvisoryPolicy};';
const serverFile=path.join(root,'lib/advisory-engine.cjs'),mod=new Module(serverFile,module);
mod.filename=serverFile;mod.paths=module.paths;mod._compile(fs.readFileSync(serverFile,'utf8')+extra,serverFile);
const server=globalThis.cumTest,html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const browser=vm.createContext({console,Intl,URL,Date,setTimeout,clearTimeout,setInterval:()=>0,clearInterval(){},window:{addEventListener(){}},document:{addEventListener(){},getElementById:()=>null},localStorage:{setItem(){},getItem(){return null}},fetch:()=>{throw Error('no network')}});
vm.runInContext([...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n')+extra,browser);
const cases={
 c_duties:'يوثق التقرير أداء المعلم لمهام المناوبة المدرسية.',
 c_plc:'يثبت التقرير تبادل المعلم الخبرات والملاحظات مع الزملاء في مجتمع التعلم المهني.',
 c_parents:'يوثق التقرير رد المعلم على استفسارات أولياء الأمور بشأن تحصيل الطلاب.',
 c_strategies:'يوضح التقرير استخدام المعلم لاستراتيجية التعلم النشط في الدرس.',
 c_improve_results:'يوثق التقرير تقديم المعلم دعمًا علاجيًا للطلاب المتعثرين.',
 c_lesson_plan:'يوثق التقرير إعداد المعلم خطة درس تشمل أهداف الدرس وأنشطة التعلم.',
 c_tech:'يوضح التقرير استخدام المعلم السبورة التفاعلية في شرح الدرس.',
 c_environment:'يثبت الشاهد تنظيم المعلم لبيئة صفية آمنة ومحفزة تتضمن مقاعد نشطة وإضاءة وتهوية ولوحات تعزيزية، كما يشير إلى وجود تفاعل وانضباط طلابي، لا يثبت الشاهد بالتفصيل كيفية مراعاة الفروق الفردية.',
 c_classroom_mgmt:'يوثق التقرير تنظيم المعلم وقت الحصة الدراسية والانتقالات.',
 c_analysis:'يوثق التقرير تصنيف المعلم مستويات الطلاب حسب نتائج الطلاب.',
 c_assessment:'يوثق التقرير إعداد المعلم اختبار تحصيلي لقياس المهارات.'
};
function setup(id,rows,opts={}){
 const c={id},results=rows.map((summary,i)=>({name:'synthetic '+i,summary,ok:true,visual:true}));
 const a={results,totalEvidence:results.length,auditInput:{checks:[]},auditVersion:4};
 const rec={workflowStatus:'draft',scores:{[id]:2},attachments:{[id]:results.map(r=>({name:r.name}))},aiAnalyses:{[id]:a},...opts};
 return {c,a,rec};
}
for(const [side,e] of [['server',server],['browser',browser.cumTest]]){
 for(const [id,summary] of Object.entries(cases))test(side+' '+id+' actual positive practice is retained, never a verified higher condition',()=>{
  const {c,a,rec}=setup(id,[summary]);const before=JSON.stringify(rec);
  const passed=e.cumulativePractice(a,c),g=e.displayAdvisory(rec,a,c);assert(passed.length,summary);assert.equal(passed[0].reviewOnly,true);assert.equal(passed[0].supported,false);
  assert(g?.score>=3&&g.score<=5);assert.equal(JSON.stringify(rec),before);
  if(g.cumulativePractice){assert.equal(g.score,3);assert.equal(g.kind,'provisional');assert(g.missing.length);assert.equal(g.confidence,null);assert(!g.checks.some(k=>k.reviewOnly));}
 });
 for(const [id,summary] of Object.entries(cases))test(side+' '+id+' plan, negation, failed read and generic metadata cannot become supplemental evidence',()=>{
  const {c,a,rec}=setup(id,['سوف يقوم المعلم بتنفيذ ما يلي: '+summary,'لا يثبت الشاهد '+summary,'جدول عام من دون توثيق أداء المعلم.']);
  assert.equal(e.cumulativePractice(a,c).length,0);const x=setup(id,[summary]);x.a.results[0].visual=false;assert.equal(e.cumulativePractice(x.a,x.c).length,0);
 });
 test(side+' environment screenshot equivalent on four stored summaries: preliminary 3, both baseline conditions remain open',()=>{
  const {c,a,rec}=setup('c_environment',[cases.c_environment,'يوضح التقرير استخدام المعلم للسبورة التفاعلية لتعزيز التفاعل الصفي (بصري، سمعي، حركي) وتفعيل الكتاب الإلكتروني والأنشطة الرقمية. لا يثبت الشاهد جوانب تتعلق برعاية الفروق الفردية بشكل مباشر.','يوضح الشاهد استخدام المعلم للوحات النقاش في منصة مدرستي كأداة لتعزيز التفاعل والتعلم الجماعي. لا يثبت الشاهد تفعيل هذه الأداة بشكل فعلي مع الطلاب.','يظهر الشاهد تقرير استخدام المعلم لمنصة Padlet التفاعلية موضحًا أهدافًا لتعزيز التفاعل والتعاون. لا يوضح الشاهد التطبيق الفعلي لهذه الممارسات داخل الفصل الدراسي.']);
  const g=e.displayAdvisory(rec,a,c);assert.equal(g.score,3);assert.equal(g.kind,'provisional');assert.equal(g.cumulativePractice,true);assert.deepEqual(Array.from(g.practiceEvidence,p=>p.file),[1,2]);assert(g.missing.includes('مراعاة الفروق'));assert.equal(e.fairnessAudit(rec,a,c,g).opportunity,null);assert(!g.reason.includes('لا يوجد سند إيجابي'));
 });
 test(side+' a version-12 frozen record is not repriced; submitted or signed draft does not get new preliminary grade',()=>{
  for(const opts of [{workflowStatus:'approved',advisoryPolicyVersion:12},{workflowStatus:'submitted',advisoryPolicyVersion:12},{workflowStatus:'draft',advisoryPolicyVersion:12,reportSignatures:{teacher:{name:'synthetic'}}},{workflowStatus:'draft',advisoryPolicyVersion:12,reviewSession:{acknowledged:true}}]){
   const {c,a,rec}=setup('c_environment',[cases.c_environment],opts);assert.equal(e.currentAdvisoryPolicy(rec).advisoryPolicyVersion,12);assert.equal(e.displayAdvisory(rec,a,c)?.score??null,null);
  }
 });
 test(side+' duplicates are not evidence of repetition; stale file mismatches yield no grade',()=>{
  const {c,a,rec}=setup('c_environment',[cases.c_environment,cases.c_environment]);assert.equal(e.cumulativePractice(a,c).length,1);assert.equal(e.displayAdvisory(rec,a,c).score,3);rec.attachments[c.id][0].name='changed';assert.equal(e.displayAdvisory(rec,a,c),null);
 });
 test(side+' explicit low observation plus an independent positive practice is a conflict, not an automatic low or high grade',()=>{
  const {c,a,rec}=setup('c_duties',[cases.c_duties,'رصد المقوّم في سجل الدوام تأخر المعلم عن الدوام دون مبرر.']);const g=e.displayAdvisory(rec,a,c);assert.equal(g?.score??null,null);assert.equal(e.fairnessAudit(rec,a,c,g).status,'conflict');
 });
}

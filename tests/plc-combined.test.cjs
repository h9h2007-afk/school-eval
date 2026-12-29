const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict'),test=require('node:test'),Module=require('node:module');
const root=path.join(__dirname,'..'),extra='\n;globalThis.plcTest={plcCompositeProof,displayAdvisory,fairnessAudit,currentAdvisoryPolicy,recordAdvisory,materializeSemanticAssessmentV4};';
const serverFile=path.join(root,'lib/advisory-engine.cjs'),mod=new Module(serverFile,module);
mod.filename=serverFile;mod.paths=module.paths;mod._compile(fs.readFileSync(serverFile,'utf8')+extra,serverFile);
const server=globalThis.plcTest,html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const browser=vm.createContext({console,Intl,URL,Date,setTimeout,clearTimeout,setInterval:()=>0,clearInterval(){},window:{addEventListener(){}},document:{addEventListener(){},getElementById:()=>null},localStorage:{setItem(){},getItem(){return null}},fetch:()=>{throw Error('network prohibited')}});
vm.runInContext([...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n')+extra,browser);
const c={id:'c_plc'},ui=require('../fairness-ui.js');
// Anonymized synthetic summaries reproducing the five distinct roles in the example.
const community='يثبت الشاهد مشاركة المعلم في جلسة مجتمع تعلم مهني تضمنت تبادل خبرات حول استراتيجيات التعلم وتوحيد معايير التصحيح. لا يثبت الشاهد تكرار هذه الممارسة بشكل منتظم أو قيام المعلم بدور تنظيمي.';
const duty='يشير الشاهد إلى جدول مناوبة المعلمين خلال اليوم الدراسي. لا يثبت الشاهد أي تفاعل مهني أو تبادل معرفي.';
const visit='يوضح الشاهد إجراء زيارة صفية تبادلية بين المعلم الزائر والمعلم المزور، حيث قام المعلم بتبادل الخبرات وتوثيق الممارسات التدريسية وتوظيف التغذية الراجعة لنقل الأثر للزملاء. لا يثبت الشاهد قيادة المبادرات المؤسسية.';
const transfer='يوضح الشاهد حضور المعلم لبرنامج تدريبي بعنوان التدريس المتمايز وتوثيق نقل الخبرة لزملاء التخصص في الميدان. لا يثبت الشاهد تنظيمًا مستمرًا لأنشطة مهنية.';
const workshop='يوضح الشاهد تقديم المعلم لبرنامج تدريبي وورشة عمل مهنية تضمنت محاور تتعلق بتطوير التدريس، مع توثيق حضور وتفاعل الزملاء وتأكيد نقل الخبرة لزملاء التخصص. لا يثبت الشاهد ما إذا كان النشاط جزءًا من منظومة مستمرة.';
const org='نظم المعلم ورشة عمل مهنية للزملاء حول التقويم البنائي ونفذ النشاط بحضور فريق التخصص.';
const solution='نفذ المعلم مع الزملاء حلولًا مشتركة محددة لمعالجة أخطاء التصحيح في فريق التخصص.';
const regular='يوثق التقرير مشاركة المعلم المنتظمة في لقاءات المجتمع المهني عبر عدة أسابيع.';
const regular2='شارك المعلم بانتظام في لقاءات المجتمع المهني خلال عدة أسابيع.';
const innovation='ابتكر المعلم أداة جديدة للتخطيط المشترك واعتمدها الزملاء في فريق التخصص.';
const effect='يوثق التقرير أثر تدريب المعلم للزملاء وفق نتائج موثقة، حيث تحسن مؤشر تطبيق الممارسات.';
function setup(e,rows,opts={}){const results=rows.map((summary,i)=>({name:'synthetic '+i,summary,ok:true,visual:true}));const a={results,totalEvidence:results.length,auditInput:{checks:[]},auditVersion:4};if(opts.provider){const quote=community.split(' لا يثبت')[0];a.semanticAssessment=e.materializeSemanticAssessmentV4(c,{criterionId:c.id,proposal:3,reason:'مشاركة منتظمة، يحتاج تعاون وتبادل معرفة',checks:[{level:3,index:1,file:1,quote,kind:'practice',supported:true,explanation:'مشاركة منتظمة'}]},results);}
const rec={workflowStatus:'draft',scores:{c_plc:3},attachments:{c_plc:results.map(r=>({name:r.name}))},aiAnalyses:{c_plc:a},...opts.record};return {a,rec};}
for(const [side,e] of [['server',server],['browser',browser.plcTest]]){
 const get=(rows,options)=>{const {rec,a}=setup(e,rows,options);const grade=e.displayAdvisory(rec,a,c),audit=e.fairnessAudit(rec,a,c,grade);return {rec,a,grade,audit,proof:e.plcCompositeProof(a,c)};};
 test(side+' screenshot roles: cooperation confirmed, recurrence not established, level 4 discussion visible',()=>{
  const {rec,grade,audit}=get([community,duty,visit,transfer,workshop],{provider:true});
  assert.equal(grade.score,3);assert.equal(grade.kind,'provisional');assert.deepEqual(Array.from(grade.missing),['مشاركة منتظمة']);assert.match(grade.reason,/نقل الخبرة/);
  assert.equal(audit.opportunity,4);assert.equal(audit.levels[0].verified,1);assert.equal(audit.levels[0].discussionRequirements.length,1);assert.equal(rec.scores.c_plc,3);
  const rendered=ui.details(audit);assert.match(rendered,/مؤشرات مستوى أعلى/);assert.match(rendered,/مؤشر للمناقشة/);
 });
 test(side+' local proof without any AI preference or semantic assessment',()=>{
  assert.equal(get([community,duty,visit,transfer,workshop]).audit.opportunity,4);
  assert.equal(get([visit]).grade.score,3);
 });
 test(side+' attendance, schedule, intended workshop and negation do not qualify as advanced',()=>{
  const o=get([duty,'حضر المعلم برنامج تدريبي عن نقل الخبرة للزملاء.','لا يثبت الشاهد تقديم المعلم ورشة عمل للزملاء.','يخطط المعلم لتنظيم ورشة عمل للزملاء.']);
  assert.equal(o.audit.opportunity,null);assert.equal(o.grade.score,null);
 });
 test(side+' presentation alone is discussion only and no invented organization',()=>{
  const o=get(['يوضح الشاهد تقديم المعلم لورشة عمل مهنية للزملاء.']);
  assert.equal(o.audit.opportunity,4);assert.equal(o.audit.levels[0].verified,0);assert.equal(o.grade.score,null);
 });
 test(side+' real organizing and transfer qualify as preliminary 4 without joint solution',()=>{
  const o=get([community,org,transfer]);assert.equal(o.grade.score,4);assert.equal(o.grade.kind,'provisional');assert(o.grade.missing.includes('حلول مشتركة'));
 });
 test(side+' full level 4 without requiring level 5 institutional leadership or sustained effect',()=>{
  const o=get([community,org,transfer,solution]);assert.equal(o.grade.score,4);assert.equal(o.grade.kind,'supported');assert.equal(o.audit.opportunity,null);
 });
 test(side+' all evidenced level 5, not mere words or unadopted initiative',()=>{
  assert.equal(get([community,regular2,org,transfer,solution,innovation,effect]).grade.score,5);
  assert.equal(get([community,org,transfer,solution,'ابتكر المعلم أداة جديدة للزملاء.',effect]).grade.score,4);
 });
 test(side+' duplicate reports do not prove regularity; failed, stale and other teacher not attributed',()=>{
  let o=get([community,community]);assert.equal(o.grade.score,3);assert(o.grade.missing.includes('مشاركة منتظمة'));
  o=get([community,'حضر المعلم ورشة عمل قدمها المدرب للزملاء.']);assert.equal(o.audit.opportunity,null);
  const {a,rec}=setup(e,[community,org,transfer,solution]);a.results[1].visual=false;assert.notEqual(e.displayAdvisory(rec,a,c).kind,'supported');rec.attachments.c_plc[0].name='changed';assert.equal(e.fairnessAudit(rec,a,c,null).status,'stale');assert.equal(e.recordAdvisory(rec,a,c),null);
 });
 test(side+' policy 10 signed and approved and review submitted records preserve prior behavior',()=>{
  for(const record of [{workflowStatus:'approved',advisoryPolicyVersion:10},{workflowStatus:'draft',advisoryPolicyVersion:10,reportSignatures:{teacher:{name:'synthetic'}}},{workflowStatus:'submitted',advisoryPolicyVersion:10}]){
   const o=get([community,org,transfer,solution],{provider:true,record});assert.equal(e.currentAdvisoryPolicy(o.rec).advisoryPolicyVersion,10);assert.notEqual(o.grade?.compositePLC,true);
  }
  assert.equal(e.currentAdvisoryPolicy({workflowStatus:'draft'}).advisoryPolicyVersion,15);
 });
 test(side+' reading only, official scores and saved observations unchanged',()=>{
  const {a,rec}=setup(e,[community,visit,transfer,workshop]);const before=JSON.stringify(rec);e.displayAdvisory(rec,a,c);e.fairnessAudit(rec,a,c,e.displayAdvisory(rec,a,c));assert.equal(JSON.stringify(rec),before);
 });
}

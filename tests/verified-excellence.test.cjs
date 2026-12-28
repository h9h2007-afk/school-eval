const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict'),test=require('node:test'),Module=require('node:module');
const root=path.join(__dirname,'..');
const exportsCode='\n;globalThis.strictTest={advancedConditionProof,strictAdvisoryPolicy,currentAdvisoryPolicy,materializeSemanticAssessmentV4,displayAdvisory,fairnessAudit,SCORE_REQUIREMENTS};';
const serverFile=path.join(root,'lib/advisory-engine.cjs'),mod=new Module(serverFile,module);mod.filename=serverFile;mod.paths=module.paths;
mod._compile(fs.readFileSync(serverFile,'utf8')+exportsCode,serverFile);const server=globalThis.strictTest;
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),browser=vm.createContext({console,Intl,URL,Date,setTimeout,clearTimeout,setInterval:()=>0,clearInterval(){},window:{addEventListener(){},confirm:()=>true},document:{addEventListener(){},getElementById:()=>null},localStorage:{setItem(){},getItem(){return null}},fetch:()=>{throw Error('no network')}});
vm.runInContext([...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n')+exportsCode,browser);
const note='يوضح الشاهد التزام المعلم بالواجبات الأساسية مثل الحضور والالتزام بالجدول الدراسي وتنفيذ مهام المناوبة وتغطية حصص الانتظار.';
const c={id:'c_duties'};
function fixture(e,extra=[],proposal=4){
 const spec=[[3,1,note],[4,1,note],[4,2,note],...extra];
 const results=[...new Set(spec.map(k=>k[2]))].map((summary,i)=>({name:'fixture '+i,ok:true,visual:true,summary}));
 const checks=spec.map(([level,index,quote,kind])=>({level,index,quote,file:results.findIndex(r=>r.summary===quote)+1,kind:kind||'practice',supported:true,explanation:'سند موثق للمراجعة'}));
 const semanticAssessment=e.materializeSemanticAssessmentV4(c,{criterionId:c.id,proposal,checks,reason:'مراجعة السند'},results);
 const a={totalEvidence:results.length,results,semanticAssessment,auditVersion:4,auditInput:{checks:[]}};
 const rec={workflowStatus:'draft',scores:{c_duties:3},attachments:{c_duties:results.map(r=>({name:r.name}))},aiAnalyses:{c_duties:a}};
 return {a,rec};
}
for(const [name,e] of [['server',server],['browser',browser.strictTest]]){
 test(name+' routine screenshot supports only baseline, not opportunity',()=>{
  const {a,rec}=fixture(e);const grade=e.displayAdvisory(rec,a,c);const audit=e.fairnessAudit(rec,a,c,grade);
  assert.equal(grade.score,3);assert.equal(audit.opportunity,null);assert.equal(rec.scores.c_duties,3);
 });
 test(name+' criterion-specific initiative is detected',()=>{
  const {a,rec}=fixture(e,[[4,2,'نفذ المعلم مبادرة لتحسين إجراءات متابعة الحضور في المدرسة.']]);
  const audit=e.fairnessAudit(rec,a,c,e.displayAdvisory(rec,a,c));assert.equal(audit.opportunity,4);
 });
 test(name+' routine text cannot establish higher conditions',()=>{
  for(const id of Object.keys(e.SCORE_REQUIREMENTS))for(const level of [4,5])for(const i of e.SCORE_REQUIREMENTS[id][level].keys())assert.equal(e.advancedConditionProof({id},level,i+1,note),false,id+' '+level+' '+i);
 });
 test(name+' innovative adopted work and sustained outcomes',()=>{
  assert.equal(e.advancedConditionProof(c,5,2,'ابتكر المعلم أداة جديدة واعتمدها الزملاء في العمل المدرسي.'),true);
  assert.equal(e.advancedConditionProof(c,5,2,'صمم المعلم أداة جديدة مقترحة للعمل المدرسي.'),false);
  assert.equal(e.advancedConditionProof(c,5,3,'تحسن مؤشر الانضباط على مدار فصلين وفق نتائج القياس.'),true);
  assert.equal(e.advancedConditionProof(c,5,3,'تحسن مؤشر الانضباط في قياس واحد.'),false);
 });
 test(name+' active policy 14 and frozen policy 9',()=>{
  assert.equal(e.currentAdvisoryPolicy({workflowStatus:'draft'}).advisoryPolicyVersion,14);
  assert.equal(e.strictAdvisoryPolicy({workflowStatus:'approved',advisoryPolicyVersion:9}),false);
  assert.equal(e.currentAdvisoryPolicy({workflowStatus:'approved',advisoryPolicyVersion:9}).advisoryPolicyVersion,9);
 });
}

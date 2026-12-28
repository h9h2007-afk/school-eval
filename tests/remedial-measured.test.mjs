import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const js=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
const ctx=vm.createContext({console,Intl,URL,Date,setTimeout,clearTimeout,setInterval:()=>0,clearInterval(){},window:{addEventListener(){},confirm:()=>true},document:{addEventListener(){},getElementById:()=>null},localStorage:{setItem(){},getItem(){return null}},fetch:()=>{throw Error('no paid requests')}});
vm.runInContext(js,ctx);const run=s=>vm.runInContext(s,ctx);
const plan='يظهر الشاهد خطة علاجية لتحسين مهارات الرياضيات للطلاب المتعثرين تتضمن تشخيصاً مبدئياً واختبارات قبلية وبعدية وأهدافاً وجلسات علاجية ومتابعة وتوثيق النتائج، ولا يقدم دليلاً على تبني برامج علاجية مبتكرة.';
const measured='يثبت التقرير تطبيق اختبار قبلي وبعدي لـ ٢٤ طالباً ضمن برنامج علاجي، وتحليل نتائج المهارات المستهدفة، ومتابعة تقدم الطلاب وانخفاض عدد المحتاجين للدعم من ١٠ إلى ٢ طلاب، وتحقيق تحسن ملحوظ في نسب الإتقان، ولا يثبت وجود برامج علاجية مبتكرة متبناة مؤسسياً.';
function setup(rows){
  ctx.rows=rows;
  run(`state.currentTeacher=newBlankTeacherRecord();state.currentTeacher.name='Synthetic teacher';state.currentTeacher.scores.c_improve_results=2;state.currentTeacher.attachments.c_improve_results=rows.map((summary,i)=>({name:'synthetic '+i}));state.currentTeacher.aiAnalyses.c_improve_results={auditVersion:4,totalEvidence:rows.length,results:rows.map((summary,i)=>({name:'synthetic '+i,ok:true,visual:true,summary,score:null})),auditInput:{checks:[]},summary:'Synthetic observations'};`);
}
const grade=()=>run("liveAdvisory(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id==='c_improve_results')).score");
test('actual remedial implementation and measured improvement set supported level 4 from cached facts',()=>{
  setup([plan,measured]);assert.equal(grade(),4);assert.equal(run('state.currentTeacher.scores.c_improve_results'),2);
  assert.equal(run("liveAdvisory(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id==='c_improve_results')).checks.length"),4);
  assert.equal(run("new Set(liveAdvisory(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id==='c_improve_results')).checks.map(k=>k.quote)).size"),4);
});
test('program execution and targeted skills without measured improvement do not yield level 4',()=>{
  setup([plan,measured.replace('انخفاض عدد المحتاجين للدعم من ١٠ إلى ٢ طلاب','عدد المحتاجين للدعم من ١٠ إلى ٢ طلاب')]);assert.equal(grade(),3);
  setup([plan,measured.replace('من ١٠ إلى ٢','من ٢ إلى ١٠')]);assert.equal(grade(),3);
});
test('planned or explicitly unimplemented remediation never gives a grade',()=>{
  setup([plan,'خطة مقترحة لتطبيق اختبار قبلي وبعدي ضمن برنامج علاجي، وتحليل نتائج المهارات المستهدفة.']);assert.equal(grade(),null);
  setup([plan,'لا يثبت التقرير تطبيق اختبار قبلي وبعدي ضمن برنامج علاجي، وتحليل نتائج المهارات المستهدفة.']);assert.equal(grade(),null);
  setup([plan,measured]);run('state.currentTeacher.aiAnalyses.c_improve_results.results[1].visual=false');assert.equal(grade(),null);
});
test('a previous signed v5 report keeps its stored strict advisory and signature',()=>{
  setup([plan,measured]);run("state.currentTeacher.advisoryPolicyVersion=5");
  const old=run("reportFingerprint(state.currentTeacher,reportIdentity(state.currentTeacher))");
  // Compute prior-version fingerprint with lock active; no silent recomputation.
  run("state.currentTeacher.workflowStatus='approved'");
  const prior=run("reportFingerprint(state.currentTeacher,reportIdentity(state.currentTeacher))");
  run(`state.currentTeacher.reportSignatures.teacher={signer:state.currentTeacher.name,image:'data:image/png;base64,AA==',fingerprint:'${prior}'}`);
  assert.equal(grade(),null);assert(run("!!signatureCurrent(state.currentTeacher,'teacher',reportIdentity(state.currentTeacher))"));assert.notEqual(old,prior);
  run("state.currentTeacher.workflowStatus='draft';state.currentTeacher.reportSignatures={};state.currentTeacher.advisoryPolicyVersion=6");
  assert.equal(grade(),4);
});

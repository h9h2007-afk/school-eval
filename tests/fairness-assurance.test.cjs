const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const ui=require('../fairness-assurance.js'),gate=require('../lib/fairness-gate.cjs'),{CRITERIA}=require('../lib/leadership-scope.cjs');
const criteria=[{id:'c_duties',title:'الواجبات'}];
const official={c_duties:3},audit=(score,kind='supported',extra={})=>[{id:'c_duties',status:'checked',score,kind,...extra}];
const row=(score,a)=>ui.assess(criteria,{c_duties:score},a,true).rows[0];
test('higher and lower discrepancies flagged without changing either score',()=>{
 const a=audit(4),before=JSON.stringify({official,a});const m=ui.assess(criteria,official,a,true);
 assert.deepEqual(m.rows[0].flags,['lower']);assert.equal(m.rows[0].score,3);assert.equal(m.rows[0].advisory,4);assert.equal(JSON.stringify({official,a}),before);
 assert.deepEqual(row(5,a).flags,['higher']);
});
test('low score needs actual performance observation even with supported advisory; missing proof is not a low rating',()=>{
 assert.deepEqual(row(2,audit(2)).flags,['low_score']);
 const x=row(2,[]);assert.deepEqual(x.flags,['low_score','missing_proof']);assert.equal(x.advisory,null);
 assert.match(ui.messages.low_score,/نقص التوثيق وحده ليس مبررًا/);
 assert.deepEqual(row(null,[]).flags,['missing_official','missing_proof']);
});
test('higher indicator never promotes existing grade and provisional status stays provisional',()=>{
 const x=row(3,audit(3,'supported',{opportunity:4}));assert.deepEqual(x.flags,['higher_indicator']);assert.equal(x.advisory,3);
 assert.deepEqual(row(3,audit(4,'provisional')).flags,['provisional','higher_provisional']);
});
test('conflicting or stale evidence cannot produce a supported score for comparison',()=>{
 for(const status of ['conflict','stale','error','not_read']){const x=row(3,audit(5,'supported',{status,opportunity:5}));assert.equal(x.advisory,null);assert.equal(x.opportunity,null);assert(x.flags.includes(status==='conflict'?'conflict':'missing_proof'));}
});
test('subject guidance uses context not different thresholds and escapes rendered content',()=>{
 assert.notEqual(ui.specialtyContext('الرياضيات'),ui.specialtyContext('اللغة الإنجليزية'));
 const a=ui.assess([{id:'x',title:'<script>bad</script>'}],{x:2},[],true);
 assert(!ui.renderCheck(a,'x').includes('<script>'));assert.match(ui.renderCheck(a,'x'),/&lt;script&gt;/);
});
function sample({n=3,same=true,approved=true,kind='supported'}={}){
 const teachers=[],audits=[];
 for(const [j,reviewer] of ['وكيل شؤون الطلاب','وكيل الشؤون التعليمية'].entries())for(let i=0;i<n;i++){
  const id=j+'-'+i;teachers.push({id,reviewer,subject:same?'الرياضيات':j?'الكيمياء':'الرياضيات',status:'complete',workflow:approved?'approved':'draft',scores:{c_duties:j?4:3}});
  audits.push({id,status:'checked',criteria:audit(3,kind)});
 }
 return {teachers,data:{status:'ready',teachers:audits}};
}
test('calibration compares same subject, criterion, supported advisory level and sufficient distinct teachers only',()=>{
 const s=sample(),m=ui.calibration(s.data,s.teachers);assert.equal(m.comparisons.length,1);assert.equal(m.comparisons[0].gap,1);assert.equal(m.comparisons[0].review,true);assert.equal(m.comparisons[0].countA,3);
 for(const opts of [{n:2},{same:false},{approved:false},{kind:'provisional'}]){const x=sample(opts);assert.equal(ui.calibration(x.data,x.teachers).comparisons.length,0);}
});
test('matching grades no warning; no sample or unavailable data never proves fairness',()=>{
 assert.deepEqual(row(3,audit(3)).flags,[]);assert.equal(ui.calibration(null,[]).status,'unavailable');
 assert.match(ui.renderCalibration({status:'ready',teachers:[]},[],criteria),/العينة المتجانسة غير كافية/);
});
const cloudRow=()=>({id:'synthetic',version:7,workflow_status:'submitted',record_json:{id:'synthetic',workflowStatus:'submitted',scores:Object.fromEntries(CRITERIA.map(([id])=>[id,3])),attachments:{},aiAnalyses:{},reviewSession:{acknowledged:true}}});
const actor={name:'Synthetic reviewer',role:'principal'};
test('server check uses saved record only, rejects unacknowledged check, missing reason and stale version',()=>{
 const r=cloudRow(),before=JSON.stringify(r),m=gate.check(r);assert.equal(m.flagged,11);assert.equal(m.missing,0);
 assert.throws(()=>gate.verify(r,{},actor),/فحص العدالة/);
 const input={acknowledged:true,version:m.version,fingerprint:m.fingerprint};
 assert.throws(()=>gate.verify(r,input,actor),/مبررًا/);
 const accepted=gate.verify(r,{...input,reason:'تمت مراجعة الممارسات الفعلية وتوثيق سند الدرجات مع المعلم.'},actor,new Date('2026-12-28T00:00:00Z'));
 assert.equal(accepted.flagged.length,11);assert.equal(accepted.actor,actor.name);assert.equal(JSON.stringify(r),before);
 assert.throws(()=>gate.verify({...r,version:8},{...input,reason:accepted.reason},actor),/تغير السجل/);
});
test('server check cannot substitute for review with teacher or missing actual grade',()=>{
 const r=cloudRow();delete r.record_json.reviewSession;assert.throws(()=>gate.verify(r,{},actor),/المراجعة مع المعلم/);
 const next=cloudRow();next.record_json.scores.c_duties=0;assert.throws(()=>gate.verify(next,{},actor),/الدرجات اليدوية/);
});
test('actual engine synthetic saved evidence supports a grade and flags mismatch without touching official',()=>{
 const r=cloudRow(),c='c_parents',results=[{name:'a',ok:true,visual:true,summary:'أرسل المعلم رسائل تواصل أسبوعية لأولياء الأمور من خلال منصة مدرستي.'},{name:'b',ok:true,visual:true,summary:'أرسل المعلم لأولياء الأمور تقارير واضحة عن نتائج التحصيل.'}];
 r.workflow_status='draft';r.record_json.workflowStatus='draft';r.record_json.attachments[c]=results.map(x=>({name:x.name}));r.record_json.aiAnalyses[c]={totalEvidence:2,results,auditInput:{checks:[]},auditVersion:4};r.record_json.scores[c]=2;
 const before=JSON.stringify(r),x=gate.check(r).rows.find(x=>x.id===c);assert.equal(x.advisory,3);assert.equal(x.score,2);assert(x.flags.includes('lower'));assert(x.flags.includes('missing_proof'));assert.equal(JSON.stringify(r),before);
});
test('UI and server guard integrated before workflow transition, no teacher-report embedding',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),cloud=fs.readFileSync(path.join(__dirname,'../api/cloud.js'),'utf8');
 assert.match(html,/fairnessOnly:true/);assert.match(html,/await confirmCloudFairness/);assert.match(cloud,/fairnessGate.verify\(existing,body.fairnessAcknowledgement,session\)/);
 assert(cloud.indexOf('fairnessGate.verify(existing')<cloud.indexOf('const updatedJson =',cloud.indexOf('fairnessGate.verify(existing')));
 assert.match(html,/state.cloud.user\?\.role==='principal'\?FairnessAssurance.renderCalibration/);
});

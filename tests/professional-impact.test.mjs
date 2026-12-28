import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import impact from '../lib/professional-impact.cjs';
import growth from '../lib/professional-development.cjs';
import review from '../lib/review-report.cjs';
import scope from '../lib/leadership-scope.cjs';
import dash from '../growth-dashboard.js';
import ui from '../professional-impact.js';
import notify from '../smart-notifications.js';
const t='00000000-0000-4000-8000-000000000001',vp='00000000-0000-4000-8000-000000000003';
const actor={name:'مقوّم تجريبي',role:'student_vp'},now=new Date('2027-03-01T10:00:00Z');
function fixture(){const r={id:'r1',waedTeacherId:t,academicYear:'1448هـ',name:'Synthetic',subject:'رياضيات',scores:Object.fromEntries(scope.CRITERIA.map(([id])=>[id,3])),attachments:{},reportIdentity:{},reportSignatures:{}};r.reviewSession={schema:1,acknowledged:true,digest:review.digest(r),meetingDate:'2027-01-17',documentedAt:'2027-01-17T08:00:00Z',plan:scope.CRITERIA.map(([id,title,weight])=>({id,title,weight,score:3,target:4,due:'2027-02-28',practice:'نشاط',peer:'تعاون',training:'تدريب',indicator:'قياس',support:'المقوّم'}))};return {id:r.id,stage:'midyear',model_key:'teacher',workflow_status:'approved',version:1,record_json:r};}
const baseline={mode:'baseline',unit:'percent',baseline:60,target:80,baselineDate:'2027-01-17',baselineNote:'مصدر قياس قبلي تجريبي'};
const reading=(value,date='2027-02-01')=>({mode:'reading',value,date,source:'مصدر قياس لاحق تجريبي'});
const set=(row,measurement,criterionId='c_duties')=>growth.saveMeasurement(row,{planKey:growth.planKey(row),expectedRevision:growth.state(row).revision,criterionId,measurement},actor,now);
const apply=(row,professionalProgress)=>({...row,record_json:{...row.record_json,professionalProgress}});
test('baseline alone is not improvement; ascending and descending indicators distinguish outcomes',()=>{
 const b=impact.save(null,baseline,actor,now);assert.equal(impact.result(b).status,'awaiting');assert.equal(impact.result(null).status,'not_set');
 for(const [v,status] of [[60,'unchanged'],[70,'improved'],[50,'regressed'],[80,'achieved'],[90,'achieved']]){
  const m=impact.save(b,reading(v),actor,now);assert.equal(impact.result(m).status,status);assert.equal(ui.result(m).status,status);assert.equal(ui.result(m).progress,impact.result(m).progress);
 }
 const descending=impact.save(null,{...baseline,unit:'minutes',baseline:30,target:10},actor,now);
 assert.equal(impact.result(impact.save(descending,reading(20),actor,now)).status,'improved');
 assert.equal(impact.result(impact.save(descending,reading(5),actor,now)).status,'achieved');
 assert.equal(impact.result(impact.save(descending,reading(35),actor,now)).status,'regressed');
});
test('reject future dates, invalid units and values, missing source, and incomparable baseline edits',()=>{
 for(const b of [{...baseline,baseline:null},{...baseline,target:60},{...baseline,target:110},{...baseline,baselineDate:'2027-02-30'},{...baseline,baselineDate:'2027-03-02'},{...baseline,unit:'score'},{...baseline,baselineNote:''},{...baseline,unit:'count',baseline:1.5}])assert.throws(()=>impact.save(null,b,actor,now));
 const b=impact.save(null,baseline,actor,now);
 for(const r of [reading(101),reading(-1),reading(70,'2027-03-02'),reading(70,'2027-01-17'),{...reading(70),source:''}])assert.throws(()=>impact.save(b,r,actor,now));
 const m=impact.save(b,reading(70),actor,now);assert.throws(()=>impact.save(m,baseline,actor,now),/لا يمكن تغيير/);assert.throws(()=>impact.save(m,reading(75,'2027-01-18'),actor,now));
});
test('measurement history retains previous dates, correcting same day does not inflate count',()=>{
 const b=impact.save(null,baseline,actor,now),m1=impact.save(b,reading(70),actor,now),m2=impact.save(m1,reading(74,'2027-02-02'),actor,now),m3=impact.save(m2,reading(76,'2027-02-02'),actor,now);
 assert.deepEqual(m3.readings.map(x=>x.value),[70,76]);assert.equal(m2.readings[1].value,74);assert.equal(impact.result(m3).count,2);
});
test('approved plan only, revision guard, official grades and activities remain untouched across measurement and activity saves',()=>{
 const row=fixture(),orig=JSON.stringify(row);let next=apply(row,set(row,baseline));next=apply(next,set(next,reading(70)));
 assert.equal(JSON.stringify(row),orig);assert.deepEqual(next.record_json.scores,row.record_json.scores);assert.equal(next.workflow_status,'approved');assert.equal(review.digest(next.record_json),review.digest(row.record_json));assert(review.valid(next));assert.equal(growth.summary(next,'2027-03-01').done,0);assert.equal(growth.summary(next,'2027-03-01').observed,0);
 const old=growth.state(next),updated=growth.update(next,{planKey:old.planKey,expectedRevision:old.revision,criterionId:'c_duties',entry:{practice:'done',peer:'pending',training:'pending',impact:'observed',note:'تطبيق موثق'}},actor,now);
 assert.deepEqual(updated.entries.c_duties.measurement,old.entries.c_duties.measurement);
 assert.throws(()=>growth.saveMeasurement(next,{planKey:old.planKey,expectedRevision:0,criterionId:'c_duties',measurement:reading(75)},actor,now),/تغيّرت/);
 assert.throws(()=>set({...row,workflow_status:'draft'},baseline));
 assert.throws(()=>set({...row,workflow_status:'submitted'},baseline));
});
test('scope dashboard exposes counts only, distinguishes qualitative from quantitative, identifies late measurement',()=>{
 let row=fixture();row=apply(row,set(row,baseline));row=apply(row,set(row,reading(70)));row=apply(row,set(row,{...baseline,baseline:30,target:40},'c_plc'));
 const stats=growth.summary(row,'2027-03-01');assert.deepEqual(stats.measurement,{not_set:9,awaiting:1,achieved:0,improved:1,unchanged:0,regressed:0});assert.equal(stats.measurementDue,1);
 const snap={year:'1448/1449هـ',roster:[{id:t,name:'Teacher',subject:'Math',assignments:[{id:vp,label:'وكيل شؤون الطلاب',roles:['admin']}]}]};
 const d=growth.dashboard(snap,actor.role,[row],'2027-03-01');assert.equal(dash.summarize(d).measured,1);assert.equal(dash.select(d,{status:'measured'}).length,1);assert.equal(dash.select(d,{status:'measurementDue'}).length,1);assert.equal(dash.select(d,{status:'achieved'}).length,0);
 const raw=JSON.stringify(d);assert.doesNotMatch(raw,/مصدر قياس|baselineNote|lastValue|readings/);
 const out=dash.render({teachers:d,academicYear:'1448'}, {},scope.CRITERIA.map(([id,title])=>({id,title})));assert.match(out,/قياس أثر التطوير المهني/);assert.match(out,/التقدم|تحسن دون بلوغ المستهدف/);assert.doesNotMatch(out,/مصدر قياس/);
 assert.match(dash.csv(d),/أهداف مقاسة رقميًا/);
 const alerts=notify.build({teachers:[{id:t,name:'Teacher',status:'complete',workflow:'approved'}]},{},{teachers:d},{});assert.match(alerts[0].message,/قياسات أثر متأخرة/);
});
test('private render escapes sources, archived is read-only, API action uses existing CAS and archive guard',()=>{
 const b=impact.save(null,{...baseline,baselineNote:'<img src=x>'},actor,now),m=impact.save(b,{...reading(75),source:'<script>x</script>'},actor,now);
 assert.doesNotMatch(ui.render('c_duties',m),/<script>|<img/);assert.match(ui.render('c_duties',m),/حفظ القياس اللاحق/);assert.doesNotMatch(ui.render('c_duties',m,true),/data-impact-save/);
 const api=fs.readFileSync(new URL('../api/cloud.js',import.meta.url),'utf8');const sec=api.slice(api.indexOf("if(['professional_progress'"),api.indexOf('// Only existing editable teacher drafts'));
 assert.match(sec,/save_professional_measurement/);assert.match(sec,/assertTeacherScope/);assert.match(sec,/if\(archived\)return/);assert.match(sec,/workflow_status=eq.approved/);assert.match(sec,/version=eq/);
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');assert.match(html,/ProfessionalImpact.render\(q.id,v.measurement,view.archived\)/);assert.match(html,/reviewCall\('save_professional_measurement'/);
});

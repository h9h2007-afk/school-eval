import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import history from '../lib/teacher-history.cjs';
import review from '../lib/review-report.cjs';
import growth from '../lib/professional-development.cjs';
import scope from '../lib/leadership-scope.cjs';
import continuity from '../lib/final-continuity.cjs';
import ui from '../teacher-history.js';
import guided from '../guided-workflow.js';
const id='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',vp='00000000-0000-4000-8000-000000000003';
const teacher={id,name:'معلم تجريبي',subject:'رياضيات',reviewer:'وكيل شؤون الطلاب',assignments:[{id:vp,label:'وكيل شؤون الطلاب',roles:['admin']}]};
const today='2028-03-01';
function mid(year='1448',score=3,teacherId=id){
 const r={id:'r-'+year+'-'+teacherId,waedTeacherId:teacherId,academicYear:year+'هـ',name:'معلم تجريبي',subject:'رياضيات',modelKey:'teacher',stage:'midyear',scores:Object.fromEntries(scope.CRITERIA.map(([id])=>[id,score])),attachments:{c_duties:[{name:'SECRETFILE',sourceUrl:'https://private.invalid/token',base64:'SECRETBYTES'}]},reportIdentity:{},reportSignatures:{},aiAnalyses:{secret:'ADVISORY'}};
 r.reviewSession={schema:1,acknowledged:true,digest:review.digest(r),meetingDate:'2027-01-17',documentedAt:'2027-01-17T08:00:00Z',notes:{strengths:'نقطة قوة موثقة',teacherFeedback:'PRIVATE TEACHER STATEMENT'},plan:scope.CRITERIA.map(([id,title,weight])=>({id,title,weight,score,target:Math.min(5,score+1),due:'2027-02-28',practice:'نشاط عملي',peer:'تعاون',training:'تدريب',indicator:'قياس',support:'المقوّم'}))};
 return {id:r.id,stage:'midyear',model_key:'teacher',workflow_status:'approved',weighted_score:score,approved_at:'2027-01-18T08:00:00Z',subject:r.subject,record_json:r};
}
function final(parent,score=4){
 const year=scope.normalizeYear(parent.record_json.academicYear),teacherId=parent.record_json.waedTeacherId;
 const r=continuity.makeFinalRecord(parent,{attachments:{},unmatched:[],archiveId:'00000000-0000-4000-8000-000000000006',finalEvaluationId:'00000000-0000-4000-8000-000000000007',archivedAt:'2027-05-01T08:00:00Z'},year+'هـ');
 r.scores=Object.fromEntries(scope.CRITERIA.map(([k])=>[k,score]));
 return {id:r.id,stage:'final',model_key:'teacher',workflow_status:'approved',weighted_score:score,approved_at:'2027-05-02T08:00:00Z',record_json:r};
}
test('history is sorted by explicit year and separates same-stage and within-year comparisons',()=>{
 const a=mid('1447',2),b=mid('1448',3),f1=final(a,3),f2=final(b,4);
 const result=history.build(teacher,'1448/1449هـ',[f1,b,a,f2],today);
 assert.deepEqual(result.years.map(y=>y.year),['1448','1447']);
 assert.deepEqual(result.comparisons.map(c=>[c.kind,c.stage,c.fromYear,c.toYear,c.delta]),[['annual','midyear','1447','1448',1],['annual','final','1447','1448',1],['within','final','1448','1448',1]]);
 assert.equal(result.years[0].stages[0].band,'وافق التوقعات');
 assert.equal(result.comparisons[0].elements.length,11);
});
test('draft, submitted, duplicate, invalid approval, missing year and foreign teacher never contribute grades',()=>{
 const a=mid('1447',2),b=mid('1448',3),bad=mid('1446',4);bad.record_json.reviewSession.digest='changed';
 const missing=mid('1445',5);delete missing.record_json.academicYear;
 const draft=mid('1444',5);draft.workflow_status='draft';
 const submitted=mid('1443',5);submitted.workflow_status='submitted';
 const future=mid('1449',5);
 const f=final(a);f.record_json.finalArchiveId='';
 const res=history.build(teacher,'1448',[a,b,{...b,id:'duplicate'},bad,missing,draft,submitted,f,future,mid('1448',5,other)],today);
 assert.equal(res.unknown.year,2);assert.equal(res.comparisons.length,0);
 assert.equal(res.years[0].stages[0].status,'duplicate');assert.equal(res.years[1].stages[1].status,'unverified');
 assert.equal(res.years.find(y=>y.year==='1446').stages[0].status,'unverified');
 for(const s of res.years.flatMap(y=>y.stages).filter(s=>s.status!=='approved')){assert(!('scores' in s));assert(!('weighted' in s));assert(!('plan' in s));}
});
test('unverified score and mismatched final parent are excluded',()=>{
 const a=mid('1448',3),f=final(a);f.record_json.finalParentRecordId='wrong';
 const bad=history.build(teacher,'1448',[{...a,weighted_score:4},f],today);
 assert.deepEqual(bad.years[0].stages.map(s=>s.status),['unverified','unverified']);
 assert.equal(history.explicitYear('١٤٤٨/١٤٤٩هـ'),'1448');assert.equal(history.explicitYear('1448/1450هـ'),'');
});
test('approved plan shows saved implementation and measurement, not raw evidence or private files',()=>{
 let a=mid('1448',3);const actor={name:'موثق',role:'student_vp'};
 const now=new Date('2027-03-01T08:00:00Z'),set=(m)=>growth.saveMeasurement(a,{planKey:growth.planKey(a),expectedRevision:growth.state(a).revision,criterionId:'c_duties',measurement:m},actor,now);
 a.record_json.professionalProgress=set({mode:'baseline',unit:'percent',baseline:60,target:80,baselineDate:'2027-01-17',baselineNote:'PRIVATE SOURCE'});
 a.record_json.professionalProgress=set({mode:'reading',value:75,date:'2027-02-01',source:'PRIVATE SOURCE'});
 const result=history.build(teacher,'1448',[a],today),stage=result.years[0].stages[0];assert.equal(stage.plan.execution.measurement.improved,1);
 assert.equal(stage.plan.objectives[0].measurement.latest,75);
 const serialized=JSON.stringify(result);assert.doesNotMatch(serialized,/SECRETFILE|SECRETBYTES|private.invalid|ADVISORY|PRIVATE SOURCE|PRIVATE TEACHER STATEMENT|reportSignatures/);
 assert.match(serialized,/نقطة قوة موثقة/);
});
test('access is verified before bounded identity-only read, no writes or external file calls',async()=>{
 const snapshot={year:'1448/1449هـ',roster:[teacher,{id:other,name:'آخر',subject:'علوم',assignments:[]}]},calls=[];
 const query=async(path,options)=>{calls.push({path,options});return [mid(),mid('1447',5,other)];};
 await assert.rejects(history.load(query,snapshot,'student_vp',other,today),e=>e.status===403);assert.equal(calls.length,0);
 const r=await history.load(query,snapshot,'student_vp',id,today);assert.equal(r.years.length,1);
 assert.equal(calls.length,1);assert.match(calls[0].path,/record_json->>waedTeacherId=eq\./);assert.equal(calls[0].options,undefined);
 await assert.rejects(history.load(async()=>Array(120).fill(mid()),snapshot,'student_vp',id,today),e=>e.status===503);
});
test('empty history and insufficient comparisons are honest; HTML escaped and no historical editing',()=>{
 const r=history.build({...teacher,name:'<img src=x>'},'1448',[],today),markup=ui.render(r,{roster:[{...teacher,name:'<script>x</script>'}],selected:id});
 assert.doesNotMatch(markup,/<img|<script>/);assert.match(markup,/لا توجد تقييمات معتمدة/);assert.match(markup,/لا توجد سجلات مرتبطة/);
 const t={id,name:'معلم',status:'partial',subject:'رياضيات',rated:3,covered:3,cached:3,workflow:'draft'};
 assert.match(guided.smartTeacherCard(t,null),/الذاكرة المهنية/);
 assert.doesNotMatch(guided.smartTeacherCard(t,null,{priority:true}),/الذاكرة المهنية/);
 const api=fs.readFileSync(new URL('../api/cloud.js',import.meta.url),'utf8'),section=api.slice(api.indexOf("if(action==='teacher_professional_history')"),api.indexOf("if(action==='leadership_dashboard')"));
 assert.match(section,/teacherHistory.load/);assert.doesNotMatch(section,/PATCH|POST|writeAudit|fetch\(/);
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');assert.match(html,/reviewCall\('teacher_professional_history'/);assert.match(html,/epoch===careerEpoch/);assert.match(html,/result.teacher\?\.id!==id/);
});

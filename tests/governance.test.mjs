import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const g=require('../lib/governance.cjs'), r=require('../lib/review-report.cjs'), l=require('../lib/leadership-scope.cjs'), ui=require('../quality-governance.js');
const today='2026-12-28';
const a={id:'t1',name:'معلم اختبار',subject:'رياضيات',subjectSource:'manual',reviewer:'وكيل الصف الأول',status:'complete',workflow:'draft',rated:11,covered:11};
const base=()=>{let x={id:'r1',stage:'midyear',model_key:'teacher',workflow_status:'draft',record_json:{id:'r1',waedTeacherId:'t1',academicYear:'1448',name:a.name,subject:a.subject,scores:Object.fromEntries(l.CRITERIA.map(([id],i)=>[id,i%2+3])),reportIdentity:{evaluatorName:'مقوّم'},reportSignatures:{teacher:{signer:a.name,fingerprint:'fp',image:'data:image/png;base64,YQ=='},evaluator:{signer:'مقوّم',fingerprint:'fp',image:'data:image/png;base64,Yg=='}},attachments:{}}};x.record_json.reviewSession={schema:1,acknowledged:true,meetingDate:'2026-12-20',notes:{strengths:'قوة',improvements:'تحسين',recommendations:'توصية',schoolSupport:'دعم'},plan:l.CRITERIA.map(([id,title])=>({id,title,score:x.record_json.scores[id],target:5,due:'2027-01-15',practice:'تطبيق',peer:'تبادل',training:'تعلم',indicator:'مؤشر',support:'داعم'})),digest:r.digest(x.record_json)};return x;};
const d=(teachers=[a],stage='midyear')=>({academicYear:'1448/1449هـ',stage,teachers});
test('documented current review is ready, and approval is reported only if actually approved',()=>{
 const row=base();assert.equal(g.build(d(),[row],today).quality[0].state,'ready');
 row.workflow_status='approved';row.record_json.teacherRelease={schema:1,digest:row.record_json.reviewSession.digest};
 assert.equal(g.build(d([{...a,workflow:'approved'}]),[row],today).quality[0].state,'approved');
});
test('missing plan, wrong target, missing notes and mismatched signature require followup; never alter grade',()=>{
 const row=base();row.record_json.reviewSession.plan[0].target=1;row.record_json.reviewSession.notes.schoolSupport='';row.record_json.reportSignatures.evaluator.fingerprint='other';
 const clone=structuredClone(row),q=g.build(d(),[row],today).quality[0];
 assert.equal(q.state,'verify');assert.ok(q.flags.some(f=>f.code==='plan_incomplete'));assert.ok(q.flags.some(f=>f.code==='review_integrity'));assert.ok(q.flags.some(f=>f.code==='notes_incomplete'));assert.deepEqual(row,clone);
});
test('submitted or approved incomplete state is a verification warning and not quietly ready',()=>{
 const row=base();delete row.record_json.reviewSession;row.workflow_status='approved';
 const q=g.build(d([{...a,workflow:'approved'}]),[row],today).quality[0];assert.equal(q.state,'verify');assert.ok(q.flags.some(x=>x.code==='workflow_incomplete'));
});
test('scope, stage, confirmed year and conflict exclusion are respected',()=>{
 const row=base(),outside=structuredClone(row),old=structuredClone(row),final=structuredClone(row);
 outside.id='evil';outside.record_json.waedTeacherId='t2';old.id='old';old.record_json.academicYear='1447';final.id='final';final.stage='final';
 const x=g.build(d(),[row,outside,old,final],today);assert.deepEqual([...x.auditIds.keys()],['r1']);assert.equal(x.quality.length,1);
 assert.equal(g.build(d([{...a,status:'duplicate'}]),[row],today).quality[0].state,'verify');
 assert.equal(g.build(d([{...a,status:'no_record'}]),[],today).quality[0].state,'pending');
});
test('no evidence or repeated grade is informational, not a grade correction or approval blocker',()=>{
 const row=base();row.record_json.scores=Object.fromEntries(l.CRITERIA.map(([id])=>[id,3]));row.record_json.reviewSession.plan.forEach(p=>p.score=3);row.record_json.reviewSession.digest=r.digest(row.record_json);
 const q=g.build(d([{...a,covered:0}]),[row],today).quality[0];assert.equal(q.state,'ready');assert.ok(q.flags.some(x=>x.code==='official_repetition'&&x.kind==='notice'));assert.ok(q.flags.some(x=>x.code==='evidence_missing'&&x.kind==='notice'));
 assert.equal(g.concentration([3,3,3,3]),false);assert.equal(g.concentration([3,3,3,3,4]),true);
});
test('final stage does not misuse midyear review checks',()=>{
 const row=base();row.stage='final';row.record_json.finalArchiveId='archive';delete row.record_json.reviewSession;
 const q=g.build(d([a],'final'),[row],today).quality[0];assert.equal(q.state,'ready');assert.ok(!q.flags.some(f=>f.code==='review_missing'));
});
test('audit only queries scoped records and never returns changes or outside events; failure is not zero',async()=>{
 const ids=new Map([['r1','t1']]);const result=await g.audit(async path=>{assert.match(path,/record_id=in\.\(r1\)/);return [{record_id:'r1',action:'status_approved',created_at:'2026-12-28T09:00:00Z',changes_json:['SECRET']},{record_id:'outside',action:'create_record',created_at:'2026-12-28T10:00:00Z'}];},ids);
 assert.equal(result.events.length,1);assert.equal(result.events[0].teacherId,'t1');assert.doesNotMatch(JSON.stringify(result),/SECRET|outside/);
 assert.equal((await g.audit(async()=>{throw Error('fail')},ids)).status,'unavailable');
});
test('render filters scoped teachers and audit, escapes names, and exposes no raw data',()=>{
 const q=g.build(d(),[base()],today).quality[0];const html=ui.render({quality:[{...q,name:'<script>private</script>'},{...q,id:'t2',name:'OUTSIDE'}],audit:{status:'ok',events:[{teacherId:'t2',actor:'OUTSIDE',at:'2026-12-28'}]}},[a]);
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/OUTSIDE|<script>/);assert.match(html,/الجودة والحوكمة/);
});
test('integration only extends optional read path and gates the report inspection on same session and record',()=>{
 const cloud=readFileSync(new URL('../api/cloud.js',import.meta.url),'utf8'),html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(cloud,/body.includeGovernance===true/);assert.match(cloud,/governance.build\(dataset,rows,today\)/);assert.match(cloud,/reviewReport.transition\(existing,targetStatus\)/);
 assert.match(html,/includeGovernance:true,includeAudit:false/);assert.match(html,/scope!==guidedScope\(\)/);assert.match(html,/t.recordId===id/);
 const src=readFileSync(new URL('../lib/governance.cjs',import.meta.url),'utf8');assert.doesNotMatch(src,/\bfetch\s*\(|method:\s*['"](?:POST|PATCH|DELETE)/);
});

test('confirmed manual specialty differences are advisory and remain unchanged',()=>{
 const row=base(),manual={...a,subjectConflict:true,subjectSource:'manual'},q=g.build(d([manual]),[row],today).quality[0];
 assert.equal(q.state,'ready');assert.ok(q.flags.some(f=>f.code==='subject_conflict'&&f.kind==='notice'));
 assert.equal(g.build(d([{...manual,subjectSource:'waed'}]),[row],today).quality[0].state,'verify');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import review from '../lib/review-report.cjs';
import qr from '../lib/qr.cjs';
import scope from '../lib/leadership-scope.cjs';
const {CRITERIA}=scope;
const session={name:'Synthetic reviewer',role:'vice_principal'},signature={fingerprint:'same',image:'data:image/png;base64,AAAA',at:'2026-01-01'};
function fixture(){let r={id:'fixture',waedTeacherId:'synthetic',name:'Synthetic teacher',subject:'Synthetic subject',academicYear:'1448هـ',scores:Object.fromEntries(CRITERIA.map(([id],i)=>[id,i%5+1])),reportIdentity:{evaluatorName:session.name},reportSignatures:{teacher:{...signature,signer:'Synthetic teacher'},evaluator:{...signature,signer:session.name}},aiAnalyses:{secret:'PRIVATE_ADVISORY'},attachments:{c_duties:[{name:'PRIVATE_FILE',sourceUrl:'https://private.invalid'}]}};return {id:r.id,stage:'midyear',model_key:'teacher',workflow_status:'draft',version:1,record_json:r};}
function input(row){return {meetingDate:'2026-01-01',acknowledged:true,notes:{strengths:'Strength',improvements:'Improve',recommendations:'Recommend',schoolSupport:'Support'},plan:Object.fromEntries(CRITERIA.map(([id])=>[id,{target:5,due:'2027-01-15',practice:'Practice',peer:'Peer',training:'Training',indicator:'Indicator',support:'Support'}]))};}
test('review requires actual meeting, all official grades, both signatures and all eleven plans',()=>{const r=fixture(),i=input(r);assert.throws(()=>review.prepare(r,{...i,acknowledged:false},session));assert.throws(()=>review.prepare(r,{...i,meetingDate:'2099-01-01'},session));assert.throws(()=>review.prepare(r,{...i,plan:{}},session));assert.throws(()=>review.prepare(r,i,{...session,name:'Other'}));delete r.record_json.scores.c_duties;assert.throws(()=>review.prepare(r,i,session));});
test('approval requires submitted reviewed snapshot; tampered data invalidates; QR never exposes internals',()=>{const r=fixture();assert.throws(()=>review.transition(r,'approved'));assert.throws(()=>review.transition(r,'submitted'));r.record_json.reviewSession=review.prepare(r,input(r),session);assert(review.valid(r));assert.throws(()=>review.transition(r,'approved'));review.transition(r,'submitted');r.workflow_status='submitted';review.transition(r,'approved');r.workflow_status='approved';r.approved_by='Synthetic principal';r.approved_at='2026-01-02';r.record_json.teacherRelease=review.release(r.record_json);const c=review.credentials(r,'SECRET');assert(c);assert(review.access(r,'SECRET',c.token,c.pin));assert(!review.access(r,'SECRET',c.token,'bad'));assert(!review.access(r,'SECRET',c.pin,c.token));const report=review.projection(r),json=JSON.stringify(report);for(const secret of ['PRIVATE_ADVISORY','PRIVATE_FILE','private.invalid','base64','fingerprint','waedTeacherId','nonce'])assert(!json.includes(secret));assert.equal(report.plan.length,11);assert.equal(report.plan[0].score,1);assert(qr('https://school-eval-lovat.vercel.app/teacher-report.html#fixture.'+c.token).includes('<svg'));r.record_json.scores.c_duties=5;assert(!review.access(r,'SECRET',c.token,c.pin));r.record_json.scores.c_duties=1;r.workflow_status='draft';assert(!review.access(r,'SECRET',c.token,c.pin));});
test('reissue invalidates old link and PIN; canonical JSON ordering does not invalidate approved review',()=>{const r=fixture();r.record_json.reviewSession=review.prepare(r,input(r),session);r.workflow_status='approved';r.record_json.teacherRelease=review.release(r.record_json);const c=review.credentials(r,'secret');r.record_json.reportIdentity={...r.record_json.reportIdentity};assert(review.valid(r));r.record_json.teacherRelease=review.release(r.record_json);assert(!review.access(r,'secret',c.token,c.pin));});
import handler from '../api/cloud.js';
import crypto from 'node:crypto';
test('cloud endpoint enforces scoped draft-review-submit-principal approval, public two-part access and revocation',async()=>{
 const prior={...process.env},oldFetch=globalThis.fetch,teacherId='00000000-0000-4000-8000-000000000001',reviewerId='00000000-0000-4000-8000-000000000002';
 const secret='fixture-review-secret';Object.assign(process.env,{SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture-key',CLOUD_SESSION_SECRET:secret,PRINCIPAL_CODE:'fixture-principal',VICE_PRINCIPAL_CODE:'fixture-vice',STUDENT_VP_CODE:'fixture-student',FIRST_GRADE_VP_CODE:'fixture-first',WAED_BRIDGE_URL:'https://bridge.invalid/roster',WAED_SYNC_SECRET:'fixture-bridge',WAED_ACADEMIC_YEAR:'1448/1449هـ'});
 let row=fixture();row.record_json.waedTeacherId=teacherId;row.teacher_name=row.record_json.name;
 function auth(role,name){const b=Buffer.from(JSON.stringify({role,name,exp:Date.now()+600000})).toString('base64url');return 'Bearer '+b+'.'+crypto.createHmac('sha256',secret).update(b).digest('base64url');}
 const deputy=auth('vice_principal',session.name),principal=auth('principal','Synthetic principal');
 const json=x=>new Response(JSON.stringify(x),{status:200});
 globalThis.fetch=async(url,options={})=>{const u=new URL(url);if(u.hostname==='bridge.invalid')return json({ok:true,schema:1,academicYear:process.env.WAED_ACADEMIC_YEAR,teachers:[{id:teacherId,name:'Synthetic teacher',subject:'Test',assignments:[{reviewerId,reviewerName:'وكيل الشؤون التعليمية',roles:['staff_performance_deputy']}]}]});if(u.pathname.endsWith('eval_audit_logs'))return json([]);if(u.searchParams.get('id')!=='eq.'+row.id)return json([]);if(options.method==='PATCH'){if(u.searchParams.has('version')&&u.searchParams.get('version')!=='eq.'+row.version)return json([]);row={...row,...JSON.parse(options.body)};return json([row]);}return json([row]);};
 async function call(action,body={},authHeader=''){let code,payload;await handler({method:'POST',body:{action,recordId:row.id,...body},headers:{authorization:authHeader}},{setHeader(){},status(n){code=n;return this},json(d){payload=d;return d},end(){}});return {code,payload};}
 try{
  assert.equal((await call('change_status',{targetStatus:'approved',expectedVersion:1},principal)).code,409);
  assert.equal((await call('teacher_report_link',{},deputy)).code,409);
  const saved=await call('save_review_session',{...input(row),expectedVersion:1},deputy);assert.equal(saved.code,200,JSON.stringify(saved.payload));assert.equal(row.version,2);
  assert.equal((await call('change_status',{targetStatus:'submitted',expectedVersion:2},deputy)).code,200);
  assert.equal((await call('change_status',{targetStatus:'approved',expectedVersion:3},deputy)).code,403);
  assert.equal((await call('change_status',{targetStatus:'approved',expectedVersion:3},principal)).code,200);
  const link=await call('teacher_report_link',{},deputy);assert.equal(link.code,200);assert(link.payload.qr.startsWith('data:image/svg+xml;base64,'));
  const token=link.payload.url.split('.').at(-1),pin=link.payload.pin;
  assert.equal((await call('read_teacher_report',{token,pin:'0000000000'})).code,404);
  const report=await call('read_teacher_report',{token,pin});assert.equal(report.code,200);assert.equal(report.payload.report.plan.length,11);assert(!JSON.stringify(report.payload).includes('PRIVATE_'));
  assert.equal((await call('change_status',{targetStatus:'draft',expectedVersion:4},principal)).code,200);
  assert.equal((await call('read_teacher_report',{token,pin})).code,404);
 }finally{globalThis.fetch=oldFetch;for(const k of Object.keys(process.env))if(!(k in prior))delete process.env[k];Object.assign(process.env,prior);}
});

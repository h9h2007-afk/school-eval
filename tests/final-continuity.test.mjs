import test from 'node:test';import assert from 'node:assert/strict';
import scope from '../lib/leadership-scope.cjs';import flow from '../lib/final-continuity.cjs';
import cloud from '../api/cloud.js';import waed from '../api/waed.js';
const {CRITERIA}=scope,{finalId,validateFinalResponse,makeFinalRecord}=flow;
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),teacher=uuid(1),year='1448/1449هـ';
const payload=()=>({ok:true,schema:1,stage:'final',academicYear:year,teacher:{id:teacher,name:'تجريبي'},finalEvaluationId:uuid(11),archiveId:uuid(12),archiveState:'sealed',archivedAt:'2027-04-10T06:00:00Z',priorCount:2,finalCount:1,items:CRITERIA.map(([criterionId],i)=>({criterionId,files:i===0?[{evidenceId:uuid(20),origin:'midyear',name:'سابق',includedInFinal:true,signedUrl:'https://mock-waed.invalid/storage/signed-token'},{evidenceId:uuid(21),origin:'midyear',name:'مستبدل',includedInFinal:false},{evidenceId:uuid(22),origin:'final',name:'جديد',includedInFinal:true}]:[]}))});
const parent=()=>({id:'mid-1',stage:'midyear',model_key:'teacher',teacher_name:'تجريبي',subject:'أحياء',record_json:{waedTeacherId:teacher,academicYear:year,scores:Object.fromEntries(CRITERIA.map(([c])=>[c,3])),reportIdentity:{teacherFeedback:'تغذية سابقة'},reportSignatures:{teacher:'not-transferred'}}});
test('sealed archive requires exact year and teacher, validates stable identities and counters',()=>{let a=validateFinalResponse(payload(),teacher,year);assert.equal(a.old,2);assert.equal(a.newCount,1);assert(!JSON.stringify(a).includes('signed-token'));
for(const bad of [{archiveState:'draft'},{academicYear:'1447/1448هـ'},{teacher:{id:uuid(2)}},{priorCount:1},{items:payload().items.slice(0,10)}])assert.throws(()=>validateFinalResponse({...payload(),...bad},teacher,year));const duplicate=payload();duplicate.items[1].files=[duplicate.items[0].files[0]];assert.throws(()=>validateFinalResponse(duplicate,teacher,year))});
test('final is a different record, no grades or signatures copied, removed original stays in baseline',()=>{const p=parent(),a=validateFinalResponse(payload(),teacher,year),before=JSON.stringify(p),r=makeFinalRecord(p,a,year);assert.equal(r.id,finalId(teacher,'1448'));assert.notEqual(r.id,p.id);assert.equal(r.finalParentRecordId,p.id);assert.deepEqual(r.scores,{});assert.deepEqual(r.reportSignatures,{});assert.equal(r.attachments.c_duties.length,2);assert.equal(r.midyearBaselines['1448'].rows[0].evidenceCount,2);assert(r.midyearBaselines['1448'].rows[0].evidenceNames.includes('مستبدل'));assert.equal(r.midyearBaselines['1448'].rows[0].score,3);assert.equal(JSON.stringify(p),before);assert(!JSON.stringify(r).includes('signed-token'));});
test('cannot create final from partial or mismatched year',()=>{const p=parent(),a=validateFinalResponse(payload(),teacher,year);delete p.record_json.scores.c_duties;assert.throws(()=>makeFinalRecord(p,a,year));assert.throws(()=>makeFinalRecord(parent(),a,'1447/1448هـ'));});
test('mock endpoint final transition is idempotent, scoped and leaves parent unchanged',async()=>{
 Object.assign(process.env,{SUPABASE_URL:'https://mock-db.invalid',SUPABASE_SERVICE_ROLE_KEY:'fake-key',CLOUD_SESSION_SECRET:'fake-session',PRINCIPAL_CODE:'principal-fixture',VICE_PRINCIPAL_CODE:'edu-fixture',STUDENT_VP_CODE:'student-fixture',FIRST_GRADE_VP_CODE:'first-fixture',SCHOOL_CODE:'shared-fixture',WAED_BRIDGE_URL:'https://mock-waed.invalid/bridge',WAED_SYNC_SECRET:'fake-waed-secret'});
 const p=parent(),other={...parent(),id:'mid-2',record_json:{...parent().record_json,waedTeacherId:uuid(2)}},rows=[p,other];let archived=false,writes=0;const orig=globalThis.fetch;
 globalThis.fetch=async(raw,opt={})=>{
  const u=new URL(raw),method=opt.method||'GET';
  if(u.host==='mock-waed.invalid'){
   const b=JSON.parse(opt.body||'{}');
   if(b.action==='leadership_roster')return Response.json({ok:true,schema:1,academicYear:year,teachers:[{id:teacher,name:'تجريبي',assignments:[{reviewerId:uuid(9),reviewerName:'وكيل شؤون الطلاب',roles:['admin']}]},{id:uuid(2),name:'آخر',assignments:[{reviewerId:uuid(10),reviewerName:'آخر',roles:['first_grade_deputy']}]}]});
   if(b.action==='get_teacher_final_evidence')return archived?Response.json(payload()):Response.json({ok:false},{status:409});
   throw Error('unexpected upstream call');
  }
  assert.equal(u.host,'mock-db.invalid');const table=u.pathname.split('/').at(-1);
  if(table==='eval_records'){
   if(method==='POST'){writes++;const data=JSON.parse(opt.body);if(!rows.some(x=>x.id===data.id))rows.push(data);return Response.json([data]);}
   if(method!=='GET'){writes++;return Response.json([]);}
   let arr=rows;if(u.searchParams.has('id'))arr=arr.filter(r=>'eq.'+r.id===u.searchParams.get('id'));if(u.searchParams.has('stage'))arr=arr.filter(r=>'eq.'+r.stage===u.searchParams.get('stage'));return Response.json(arr);
  }
  if(table==='eval_audit_logs')return Response.json([]);
  throw Error('unexpected query');
 };
 const request=async(fn,body,token='')=>{let output;const res={code:200,setHeader(){},status(n){this.code=n;return this},json(data){output={code:this.code,data};return this},end(){}};await fn({method:'POST',headers:token?{authorization:'Bearer '+token}:{},body},res);return output};
 try{
 const token=(await request(cloud,{action:'login',role:'student_vp',passcode:'student-fixture',displayName:'fixture'})).data.token;
 const before=JSON.stringify(p);
 assert.equal((await request(cloud,{action:'start_final_record',parentRecordId:p.id},token)).code,409);assert.equal(writes,0);
 assert.equal((await request(cloud,{action:'start_final_record',parentRecordId:other.id},token)).code,403);assert.equal(writes,0);
 archived=true;
 const res=await request(cloud,{action:'start_final_record',parentRecordId:p.id},token);assert.equal(res.code,200);const r=res.data.record;assert.equal(r.stage,'final');assert.equal(writes,1);assert.equal(JSON.stringify(p),before);
 assert.equal((await request(cloud,{action:'start_final_record',parentRecordId:p.id},token)).data.record.id,r.id);assert.equal(writes,1);
 assert.equal((await request(cloud,{action:'upsert_record',record:{...p.record_json,id:p.id,name:'تجريبي'}},token)).code,409);
 assert.equal((await request(cloud,{action:'delete_record',recordId:p.id},token)).code,409);
 assert.equal((await request(waed,{action:'get_teacher_final_evidence',teacherId:uuid(2)},token)).code,403);
 const ev=await request(waed,{action:'get_teacher_final_evidence',teacherId:teacher},token);assert.equal(ev.code,200);assert(ev.data.data.items[0].files[0].fileGrant);
 assert.equal((await request(cloud,{action:'upsert_record',record:{...r,id:'fake',name:'تجريبي'}},token)).code,409);
 assert.equal(writes,1);
 }finally{globalThis.fetch=orig}
});

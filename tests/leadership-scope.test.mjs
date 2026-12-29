import test from 'node:test';
import assert from 'node:assert/strict';
import scope from '../lib/leadership-scope.cjs';
const {CRITERIA,scopedRoster,leadershipDataset,teacherScopeIds,readRoster,roleCodes,fileGrant,verifyFileGrant}=scope;
import cloud from '../api/cloud.js';
import waed from '../api/waed.js';
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const users=[{id:uuid(900),roles:['admin'],label:'وكيل شؤون الطلاب'},{id:uuid(901),roles:['first_grade_deputy'],label:''},{id:uuid(902),roles:['staff_performance_deputy'],label:'مقيم افتراضي'}];
const year='1448/1449هـ';
const roster=Array.from({length:40},(_,i)=>({id:uuid(i+1),name:'معلم تجريبي '+(i+1),subject:i%2?'رياضيات':'علوم',assignments:[users[i<13?0:i<25?1:2]]}));
const snapshot={year,roster};
const row=(i,grade=4,extra={})=>({id:'r'+i,stage:'midyear',model_key:'teacher',workflow_status:'draft',rating_band:'مسجل',record_json:{waedTeacherId:uuid(i),academicYear:year,scores:Object.fromEntries(CRITERIA.map(([id])=>[id,grade])),attachments:{c_duties:[{sourceUrl:'private-sample',base64:'not exposed'}]},reportSignatures:{teacher:'private-signature'},...extra}});
const rows=[row(1),row(2,3),row(3,3,{scores:{c_duties:2}}),row(4,5,{academicYear:''}),row(5,5),row(5,4),row(14,4),row(26,5),row(99,5)];
test('active roster principal and exact deputy scopes',()=>{assert.equal(scopedRoster(snapshot,'principal').length,40);assert.equal(scopedRoster(snapshot,'student_vp').length,13);assert.equal(scopedRoster(snapshot,'first_grade_vp').length,12);assert.equal(scopedRoster(snapshot,'vice_principal').length,15)});
test('generic admin without the verified institutional label is not student VP',()=>{const s={year,roster:roster.map(t=>({...t,assignments:t.assignments.map(a=>a.id===users[0].id?{...a,label:'آخر'}:a)}))};assert.throws(()=>scopedRoster(s,'student_vp'))});
test('ambiguous reviewer and conflicting assignments fail closed',()=>{const changed=structuredClone(snapshot);changed.roster[0].assignments[0]={...users[0],id:uuid(999)};assert.throws(()=>scopedRoster(changed,'student_vp'));const conflict=structuredClone(snapshot);conflict.roster[0].assignments.push(users[1]);assert.equal(scopedRoster(conflict,'student_vp').length,12);assert.equal(scopedRoster(conflict,'first_grade_vp').length,12)});
test('dashboard dedup, no artificial zeros, incomplete/legacy isolated',()=>{const d=leadershipDataset(snapshot,'student_vp',rows);assert.equal(d.teachers.length,13);assert.deepEqual(d.teachers.slice(0,5).map(t=>t.status),['complete','complete','partial','year_unknown','duplicate']);assert.equal(d.teachers[0].weighted,4);assert.equal(d.teachers[2].weighted,null);assert.equal(d.teachers[3].weighted,null);assert.equal(d.teachers[4].weighted,null);assert(!JSON.stringify(d).includes('private-sample'));assert(!JSON.stringify(d).includes('private-signature'));assert(!JSON.stringify(d).includes(uuid(14)))});
test('final only filters final records and school overview detects unlinked',()=>{const d=leadershipDataset(snapshot,'principal',rows);assert.equal(d.unmatched,1);const f=leadershipDataset(snapshot,'principal',[{...row(1),stage:'final'}],'final');assert.equal(f.teachers[0].status,'complete');assert.equal(f.teachers[1].status,'no_record')});
test('shared and duplicate role codes disabled',()=>{const x=roleCodes({PRINCIPAL_CODE:'p',VICE_PRINCIPAL_CODE:'v',STUDENT_VP_CODE:'v',FIRST_GRADE_VP_CODE:'s',SCHOOL_CODE:'s'});assert.equal(x.principal,'p');assert.equal(x.student_vp,'');assert.equal(x.vice_principal,'');assert.equal(x.first_grade_vp,'')});
test('roster bridge invalid or duplicate data never becomes zero',async()=>{await assert.rejects(readRoster({WAED_BRIDGE_URL:'https://mock.invalid/bridge',WAED_SYNC_SECRET:'synthetic'},async()=>Response.json({ok:false})));await assert.rejects(readRoster({WAED_BRIDGE_URL:'https://mock.invalid/bridge',WAED_SYNC_SECRET:'synthetic'},async()=>Response.json({ok:true,schema:1,academicYear:year,teachers:[{id:uuid(1),name:'x',assignments:[]},{id:uuid(1),name:'x',assignments:[]}]})))});
test('file grant binds role, teacher, URL and expiry',()=>{const env={CLOUD_SESSION_SECRET:'fixture-secret'},url='https://mock.invalid/storage/test',grant=fileGrant(url,uuid(1),'student_vp',env);assert(verifyFileGrant(url,uuid(1),'student_vp',grant,env));assert(!verifyFileGrant(url,uuid(2),'student_vp',grant,env));assert(!verifyFileGrant(url,uuid(1),'vice_principal',grant,env));assert(!verifyFileGrant(url+'2',uuid(1),'student_vp',grant,env));assert(!verifyFileGrant(url,uuid(1),'student_vp','1.'+grant.split('.')[1],env))});
test('HTTP handlers with synthetic data enforce scope on all sensitive routes',async()=>{
 Object.assign(process.env,{SUPABASE_URL:'https://mock-db.invalid',SUPABASE_SERVICE_ROLE_KEY:'fake-key',CLOUD_SESSION_SECRET:'fake-session',PRINCIPAL_CODE:'principal-fixture',VICE_PRINCIPAL_CODE:'edu-fixture',STUDENT_VP_CODE:'student-fixture',FIRST_GRADE_VP_CODE:'first-fixture',SCHOOL_CODE:'shared-fixture',WAED_BRIDGE_URL:'https://mock-waed.invalid/bridge',WAED_SYNC_SECRET:'fake-waed-secret'});
 const fixtureURL='https://mock-waed.invalid/storage/v1/object/sign/test';
 let writes=0,bridgeDown=false;const original=globalThis.fetch;
 globalThis.fetch=async(raw,opt={})=>{
  const u=new URL(raw),m=opt.method||'GET';
  if(u.host==='mock-waed.invalid'){
   if(u.pathname.includes('/storage/'))return new Response('fixture',{status:200,headers:{'content-type':'application/pdf'}});
   if(bridgeDown)return Response.json({ok:false},{status:503});
   const body=JSON.parse(opt.body||'{}');
   if(body.action==='leadership_roster')return Response.json({ok:true,schema:1,academicYear:year,teachers:roster.map(t=>({...t,assignments:t.assignments.map(a=>({reviewerId:a.id,reviewerName:a.label,roles:a.roles}))}))});
   if(body.action==='list_teachers')return Response.json({ok:true,teachers:roster.map(t=>({id:t.id,name:t.name}))});
   return Response.json({ok:true,teacher:{id:body.teacherId},items:[{files:[{signedUrl:fixtureURL,name:'fixture'}]}]});
  }
  assert.equal(u.host,'mock-db.invalid');
  const table=u.pathname.split('/').at(-1);
  if(table==='eval_records'){
   if(m!=='GET'){writes++;return Response.json([])}
   const id=u.searchParams.get('id');return Response.json(id?rows.filter(r=>'eq.'+r.id===id):rows);
  }
  if(table==='eval_audit_logs')return Response.json(m==='GET'?[{record_id:'r1'},{record_id:'r26'}]:[]);
  if(table==='eval_school_settings')return Response.json([{school_meta:{academicYear:year}}]);
  throw Error('unexpected fake query');
 };
 const request=async(fn,body,token='')=>{let output;const res={code:200,setHeader(){},status(n){this.code=n;return this},json(data){output={code:this.code,data};return this},send(body){output={code:this.code,data:body};return this},end(){}};await fn({method:'POST',headers:token?{authorization:'Bearer '+token}:{},body},res);return output};
 try{
  assert.equal((await request(waed,{action:'list_teachers'})).code,401);
  const bad=await request(cloud,{action:'login',role:'student_vp',passcode:'shared-fixture',displayName:'fixture'});assert.equal(bad.code,401);
  const login=await request(cloud,{action:'login',role:'student_vp',passcode:'student-fixture',displayName:'fixture'});assert.equal(login.code,200);
  const token=login.data.token;
  assert.equal((await request(cloud,{action:'leadership_scope'},token)).data.teacherIds.length,13);
  const dash=await request(cloud,{action:'leadership_dashboard'},token);assert.equal(dash.code,200);assert.equal(dash.data.teachers.length,13);
  const pull=await request(cloud,{action:'pull_all'},token);assert(pull.data.records.every(r=>teacherScopeIds(snapshot,'student_vp').has(r.waedTeacherId)));assert(pull.data.auditLogs.every(a=>a.recordId==='r1'));
  const count=writes;
  assert.equal((await request(cloud,{action:'upsert_record',record:{id:'r26',name:'fixture',waedTeacherId:uuid(1)}},token)).code,403);
  assert.equal((await request(cloud,{action:'change_status',recordId:'r26',targetStatus:'submitted'},token)).code,403);
  assert.equal((await request(cloud,{action:'delete_record',recordId:'r26'},token)).code,403);
  assert.equal(writes,count);
  assert.equal((await request(cloud,{action:'list_audit_logs',recordId:'r26'},token)).data.auditLogs.some(a=>a.recordId==='r26'),false);
  const list=await request(waed,{action:'list_teachers'},token);assert.equal(list.data.data.teachers.length,13);
  assert.equal((await request(waed,{action:'get_teacher_evidence',teacherId:uuid(26)},token)).code,403);
  const evidence=await request(waed,{action:'get_teacher_evidence',teacherId:uuid(1)},token);assert.equal(evidence.code,200);
  const grant=evidence.data.data.items[0].files[0].fileGrant;
  assert.equal((await request(waed,{action:'fetch_file',teacherId:uuid(26),fileGrant:grant,url:fixtureURL},token)).code,403);
  assert.equal((await request(waed,{action:'fetch_file',teacherId:uuid(1),fileGrant:grant,url:fixtureURL},token)).code,200);
  const previewURL='https://mock-waed.invalid/storage/v1/object/sign/teacher-review-evidence/review/fixture.pdf?token=synthetic';
  const previewGrant=fileGrant(previewURL,uuid(1),'student_vp');
  const batch={action:'authorize_preview_files',teacherId:uuid(1),files:[{url:previewURL,fileGrant:previewGrant},{url:previewURL,fileGrant:'invalid'},{url:'https://evil.invalid/storage/v1/object/sign/teacher-review-evidence/test',fileGrant:fileGrant('https://evil.invalid/storage/v1/object/sign/teacher-review-evidence/test',uuid(1),'student_vp')},{url:fixtureURL,fileGrant:grant}]};
  const authorized=await request(waed,batch,token);assert.equal(authorized.code,200);assert.deepEqual(authorized.data,{ok:true,allowed:[0]});assert(!JSON.stringify(authorized.data).includes('synthetic'));
  assert.equal((await request(waed,{...batch,teacherId:uuid(26)},token)).code,403);
  assert.equal((await request(waed,batch)).code,401);
  bridgeDown=true;assert.equal((await request(cloud,{action:'pull_all'},token)).code,503);assert.equal((await request(waed,{action:'list_teachers'},token)).code,503);
 }finally{globalThis.fetch=original}
});

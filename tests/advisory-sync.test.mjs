import test from 'node:test';import assert from 'node:assert/strict';
import sync from '../lib/advisory-sync.cjs';import cloud from '../api/cloud.js';
const teacher='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',reviewer='00000000-0000-4000-8000-000000000009',year='1448/1449هـ';
const cid='c_parents',file={name:'synthetic',evidenceId:'fixture-1',teacherId:teacher,sourceUrl:'https://example.invalid/token',base64:'DO_NOT_UPLOAD'};
const results=[{name:file.name,ok:true,visual:true,summary:'تقرير تواصل مع الأسر',score:3}];
const analysis=(v=6)=>({totalEvidence:1,results,semanticAssessment:{version:v,sourceKey:sync.sourceKey(results),proposal:3,checks:[],reason:'تجريبي',responseState:'grounded'},reason:'تجريبي',suggestedScore:3});
const record=(id='t-test')=>({id,name:'Fixture',waedTeacherId:teacher,academicYear:year,stage:'midyear',scores:{[cid]:5},reportIdentity:{private:'do not transfer'},attachments:{[cid]:[file]},aiAnalyses:{[cid]:analysis()}});
test('advisory payload strips file bytes and official grades; validates source and signature',()=>{
 const x=sync.cleanPayload(record());assert(!JSON.stringify(x).includes('DO_NOT_UPLOAD'));assert(!JSON.stringify(x).includes('example.invalid'));assert(!x.scores);assert(!x.reportIdentity);
 assert.throws(()=>sync.cleanPayload({...record(),reportSignatures:{teacher:{}}}));
 const y=record();y.aiAnalyses[cid].semanticAssessment.sourceKey='wrong';assert.throws(()=>sync.cleanPayload(y));
});
test('merge preserves official scores, unrelated fields and rejects changed attachment or source; repeating is idempotent',()=>{
 const r=record(),old={...r,aiAnalyses:{[cid]:analysis(4)},scores:{[cid]:5},other:'keep'};
 const next=sync.mergeAdvisory(old,sync.cleanPayload(r));assert.equal(next.changed,1);assert.equal(next.next.scores[cid],5);assert.equal(next.next.other,'keep');
 assert.equal(sync.mergeAdvisory(next.next,sync.cleanPayload(r)).changed,0);
 assert.equal(sync.mergeAdvisory(next.next,sync.cleanPayload({...r,aiAnalyses:{[cid]:analysis(4)}})).changed,0);
 const changed=structuredClone(r);changed.attachments[cid][0].evidenceId='different';assert.deepEqual(sync.mergeAdvisory(old,sync.cleanPayload(changed)).conflicts,[cid]);
});
test('cloud endpoint creates advisory-only draft, pulls it, applies scoped conditional patch, and rejects frozen or other teacher',async()=>{
 Object.assign(process.env,{SUPABASE_URL:'https://mock-db.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture',CLOUD_SESSION_SECRET:'fixture-secret',STUDENT_VP_CODE:'fixture-code',PRINCIPAL_CODE:'fixture-principal',WAED_BRIDGE_URL:'https://mock-waed.invalid/bridge',WAED_SYNC_SECRET:'fixture',WAED_ACADEMIC_YEAR:year});
 const rows=[];let writes=0;const orig=globalThis.fetch;
 globalThis.fetch=async(raw,opt={})=>{const u=new URL(raw),method=opt.method||'GET';
 if(u.host==='mock-waed.invalid')return Response.json({ok:true,schema:1,academicYear:year,teachers:[{id:teacher,name:'Fixture',assignments:[{reviewerId:reviewer,reviewerName:'وكيل شؤون الطلاب',roles:['admin']}]},{id:other,name:'Other',assignments:[]}]});
 const table=u.pathname.split('/').at(-1);if(table!=='eval_records')return Response.json([]);
 let found=rows.filter(r=>!u.searchParams.has('id')||u.searchParams.get('id')==='eq.'+r.id);
 if(u.searchParams.has('record_json->>waedTeacherId'))found=found.filter(r=>'eq.'+r.record_json.waedTeacherId===u.searchParams.get('record_json->>waedTeacherId'));
 if(method==='GET')return Response.json(found);
 const body=JSON.parse(opt.body);if(method==='POST'){rows.push(body);writes++;return Response.json([body]);}
 if(method==='PATCH'){found=found.filter(r=>'eq.'+r.version===u.searchParams.get('version')&&'eq.'+r.workflow_status===u.searchParams.get('workflow_status'));for(const r of found){Object.assign(r,body);writes++;}return Response.json(found);}
 throw Error('unexpected request');
 };
 const request=async(body,token='')=>{let output;const res={code:200,setHeader(){},status(n){this.code=n;return this},json(data){output={code:this.code,data};return this},end(){}};await cloud({method:'POST',headers:token?{authorization:'Bearer '+token}:{},body},res);return output};
 try{
  const login=await request({action:'login',role:'student_vp',displayName:'Fixture',passcode:'fixture-code'});assert.equal(login.code,200);const t=login.data.token;
  const first=await request({action:'sync_advisory',record:{...record(),aiAnalyses:{[cid]:analysis(4)}}},t);assert.equal(first.code,200);assert.equal(writes,1);assert.deepEqual(rows[0].record_json.scores,{});assert.equal(rows[0].weighted_score,0);
  rows[0].record_json.scores[cid]=5;rows[0].weighted_score=1.5;
  assert.equal((await request({action:'sync_advisory',record:record()},t)).code,200);assert.equal(writes,2);assert.equal(rows[0].record_json.scores[cid],5);assert.equal(rows[0].weighted_score,1.5);
  assert.equal((await request({action:'sync_advisory',record:record()},t)).data.changed,0);assert.equal(writes,2);
  const pull=await request({action:'pull_all'},t);assert.equal(pull.data.records[0].aiAnalyses[cid].semanticAssessment.version,6);
  rows[0].workflow_status='approved';
  assert.equal((await request({action:'sync_advisory',record:record()},t)).code,409);
  assert.equal((await request({action:'sync_advisory',record:{...record('other'),waedTeacherId:other,attachments:{[cid]:[{...file,teacherId:other}]}}},t)).code,403);
  assert.equal(writes,2);
 }finally{globalThis.fetch=orig;}
});
test('legacy year can only be established with matching current-year Waed evidence identities',()=>{
 const r=sync.cleanPayload({...record(),academicYear:''});const meta={ok:true,teacher:{id:teacher},academicYear:year,items:[{files:[{id:file.evidenceId,name:file.name}]}]};
 assert.equal(sync.confirmYearEvidence(r,meta,year),true);
 assert.equal(sync.confirmYearEvidence(r,{...meta,academicYear:'1447/1448هـ'},year),false);
 assert.equal(sync.confirmYearEvidence(r,{...meta,teacher:{id:other}},year),false);
 assert.equal(sync.confirmYearEvidence(r,{...meta,items:[{files:[{id:'other',name:file.name}]}]},year),false);
});

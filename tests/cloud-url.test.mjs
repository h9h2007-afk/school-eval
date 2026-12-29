import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';
import handler from '../api/cloud.js';

const origin='https://fixture.supabase.co',secret='fixture-session-secret';
const env={SUPABASE_SERVICE_ROLE_KEY:'fixture-key',CLOUD_SESSION_SECRET:secret,PRINCIPAL_CODE:'fixture-admin-password',STUDENT_VP_CODE:'fixture-student-role',VICE_PRINCIPAL_CODE:'fixture-vice',FIRST_GRADE_VP_CODE:'fixture-first',SCHOOL_CODE:'fixture-school',WAED_BRIDGE_URL:'https://bridge.invalid/functions/v1/eval-sync',WAED_SYNC_SECRET:'fixture-bridge-key',WAED_ACADEMIC_YEAR:'1448/1449هـ'};
const teacher='00000000-0000-4000-8000-000000000001',reviewer='00000000-0000-4000-8000-000000000002';
const token=(()=>{const body=Buffer.from(JSON.stringify({name:'Synthetic reviewer',role:'student_vp',exp:Date.now()+600000})).toString('base64url');return body+'.'+crypto.createHmac('sha256',secret).update(body).digest('base64url')})();
async function call(method,body={},query={}){
  let status,payload;let headers={authorization:'Bearer '+token};
  await handler({method,body,query,headers},{setHeader(){},status(n){status=n;return this},json(x){payload=x;return x},end(){}});
  return {status,payload};
}
test('full dashboard, pull, login and public verification share one correctly normalized REST URL',async()=>{
  const prev=Object.fromEntries([...Object.keys(env),'SUPABASE_URL'].map(k=>[k,process.env[k]]));
  const original=globalThis.fetch,seen=[];Object.assign(process.env,env);
  globalThis.fetch=async(url,options={})=>{
    const u=new URL(url);seen.push({href:u.href,method:options.method||'GET'});
    if(u.origin==='https://bridge.invalid')return new Response(JSON.stringify({ok:true,schema:1,academicYear:env.WAED_ACADEMIC_YEAR,teachers:[{id:teacher,name:'Synthetic teacher',subject:'Test',assignments:[{reviewerId:reviewer,reviewerName:'وكيل شؤون الطلاب',roles:['admin']}]}]}),{status:200});
    assert.equal(u.origin,origin);assert(!u.pathname.includes('/rest/v1/rest/v1'));
    assert(u.pathname.startsWith('/rest/v1/eval_'));
    assert.equal(options.headers.apikey,env.SUPABASE_SERVICE_ROLE_KEY);
    if(u.pathname.endsWith('eval_records')&&!u.searchParams.has('verify_code')){
      return new Response(JSON.stringify([{id:'synthetic-record',stage:'midyear',model_key:'teacher',workflow_status:'draft',record_json:{waedTeacherId:teacher,academicYear:'1448هـ',scores:{c_duties:3}}}]),{status:200});
    }
    return new Response('[]',{status:200});
  };
  try {
    for(const raw of [origin,origin+'/',origin+'/rest/v1',origin+'/rest/v1/',origin+'/rest/v1/rest/v1/','  '+origin+'/rest/v1/  ']){
      process.env.SUPABASE_URL=raw;seen.length=0;
      let d=await call('POST',{action:'leadership_dashboard',stage:'midyear'});assert.equal(d.status,200);assert.equal(d.payload.teachers.length,1);assert.equal(d.payload.teachers[0].rated,1);
      let read=await call('POST',{action:'pull_all'});assert.equal(read.status,200);assert.equal(read.payload.records.length,1);
      let login=await call('POST',{action:'login',role:'student_vp',displayName:'Synthetic',passcode:env.STUDENT_VP_CODE});assert.equal(login.status,200);assert(login.payload.token);
      let verify=await call('GET',{}, {verify:'DIAGNOSTIC-NONEXISTENT'});assert.equal(verify.status,404);assert.equal(verify.payload.ok,true);assert.equal(verify.payload.verified,false);
      assert(seen.some(x=>x.href.includes('/rest/v1/eval_audit_logs')&&x.method==='POST'));
    }
    for(const raw of ['not a URL',origin+'/auth/v1',origin+'?query=bad','http://fixture.supabase.co',origin+'#bad']){
      process.env.SUPABASE_URL=raw;seen.length=0;
      let d=await call('GET');assert.equal(d.payload.configured,false);
      let read=await call('POST',{action:'leadership_dashboard'});assert.equal(read.status,503);assert.equal(seen.length,0);
    }
  }finally{
    globalThis.fetch=original;
    for(const [k,v] of Object.entries(prev)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
  }
});

import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';
import gemini from '../api/gemini.js';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const js=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
const storage={};const input={value:'',classList:{toggle(){}}};
const ctx=vm.createContext({console,Intl,URL,Date,setTimeout,clearTimeout,window:{addEventListener(){},confirm:()=>true},document:{addEventListener(){},getElementById:id=>id==='waedSchoolCodeInput'?input:null},localStorage:{setItem:(k,v)=>storage[k]=v,getItem:k=>storage[k]||null},fetch:()=>{throw Error('no network')}});
vm.runInContext(js,ctx);const run=s=>vm.runInContext(s,ctx);
function setup(id,summary,score=3,proposal=null){
  ctx.fix={id,summary,score,proposal};
  run(`state.currentTeacher=newBlankTeacherRecord();state.currentTeacher.name='معلم تجريبي';state.currentTeacher.scores[fix.id]=4;state.currentTeacher.attachments[fix.id]=[{name:'شاهد'}];state.currentTeacher.aiAnalyses[fix.id]={auditVersion:4,totalEvidence:1,summary:fix.summary,results:[{name:'شاهد',ok:true,visual:true,summary:fix.summary,score:fix.score,reason:'ممارسة مباشرة'}],auditInput:{checks:[],proposal:fix.proposal}};`);
}
const display=()=>run("displayAdvisory(state.currentTeacher,currentAnalysis(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id===fix.id)),TEACHER_CRITERIA.find(c=>c.id===fix.id))");
test('saved model proposal is shown preliminarily even if full rubric is unsupported; never official or weighted',()=>{
  setup('c_plc','شارك المعلم في زيارة تبادلية مع زملائه وناقش أساليب التدريس.');
  assert.equal(display().score,3); assert.equal(display().kind,'provisional');
  assert.equal(run("liveAdvisory(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id===fix.id)).score"),null);
  assert.equal(run("state.currentTeacher.scores.c_plc"),4);
  assert.equal(run("reportRows(state.currentTeacher)[1].adv.score"),null);
});
test('a cited proposal from cached synthesis can display without re-reading files',()=>{
  const q='أعد المعلم تحليل درجات الاختبار وقارن مستويات الطلاب.';
  setup('c_analysis',q,null,{score:3,file:1,quote:q,reason:'تحليل فعلي؛ يحتاج إثبات الدورية'});
  assert.equal(display().score,3);assert.equal(display().kind,'provisional');
});
test('irrelevant certification, negative, planned work, missing and invented citations do not become numeric advice',()=>{
  for(const q of ['حضر المعلم دورة التطوير المهني.','لا يوجد سجل أداء الواجبات الوظيفية.','سوف ينفذ المعلم المناوبة قريبًا.']){
    setup('c_duties',q,3,{score:3,file:1,quote:q,reason:'اقتراح'});assert.equal(display().score,null);
  }
  setup('c_plc','ملف غير مرتبط بالممارسة.',null,{score:3,file:1,quote:'شارك المعلم في لقاء مهني مع الزملاء.',reason:'اقتباس غير موجود'});assert.equal(display().score,null);
});
test('signed record never displays new preliminary score and keeps existing fingerprint',()=>{
  setup('c_plc','شارك المعلم في زيارة تبادلية مع زملائه وناقش أساليب التدريس.');
  run("state.currentTeacher.advisoryPolicyVersion=5;state.currentTeacher.reportSignatures.teacher={signer:state.currentTeacher.name,image:'data:image/png;base64,AA==',fingerprint:reportFingerprint(state.currentTeacher,reportIdentity(state.currentTeacher))}");
  assert.equal(display().score,null);
  assert(run("!!signatureCurrent(state.currentTeacher,'teacher',reportIdentity(state.currentTeacher))"));
});
test('role session survives browser storage load without writing shared school code',()=>{
  input.value='temporary-code';
  storage.school_eval_state_v2=JSON.stringify({cloud:{token:'synthetic-session',user:{name:'fixture',role:'principal'},scopeValidated:true,schoolCode:'old-shared-code'}});
  run('loadLocal()');
  const headers=JSON.parse(run('JSON.stringify(analysisAuthHeaders())'));
  assert.equal(headers.Authorization,'Bearer synthetic-session');assert(!('X-School-Code' in headers));
  assert(!storage.school_eval_state_v2.includes('old-shared-code'));
  run('persistLocal()');assert(!storage.school_eval_state_v2.includes('temporary-code'));
  run("state.cloud.token=''");assert.equal(run("analysisAuthHeaders()['X-School-Code']"),'temporary-code');
});
test('server accepts valid role sessions, rejects expired/forged and invalid code without calling provider',async()=>{
  const env={CLOUD_SESSION_SECRET:'fake-secret-test',PRINCIPAL_CODE:'fake-principal',FIRST_GRADE_VP_CODE:'fake-first',VICE_PRINCIPAL_CODE:'fake-vp',STUDENT_VP_CODE:'fake-student',SCHOOL_CODE:'fake-school',GEMINI_API_KEY:'fake-key'};
  const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
  const oldFetch=globalThis.fetch;globalThis.fetch=()=>{throw Error('PROVIDER MUST NOT BE CALLED')};
  function token(role,exp){const body=Buffer.from(JSON.stringify({role,exp})).toString('base64url');return body+'.'+crypto.createHmac('sha256',env.CLOUD_SESSION_SECRET).update(body).digest('base64url')}
  async function request(headers){let status=0;const response={setHeader(){},status(n){status=n;return this},json(x){return x},end(){}};await gemini({method:'POST',headers,body:{}},response);return status}
  try{
    for(const role of ['principal','first_grade_vp','vice_principal','student_vp'])assert.equal(await request({authorization:'Bearer '+token(role,Date.now()+60000)}),400);
    assert.equal(await request({authorization:'Bearer '+token('principal',Date.now()-1000),'x-school-code':env.SCHOOL_CODE}),401);
    assert.equal(await request({authorization:'Bearer forged'}),401);
    assert.equal(await request({'x-school-code':'wrong'}),401);
    assert.equal(await request({}),401);
    assert.equal(await request({'x-school-code':env.SCHOOL_CODE}),400);
  }finally{globalThis.fetch=oldFetch;for(const [k,v] of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v}}
});

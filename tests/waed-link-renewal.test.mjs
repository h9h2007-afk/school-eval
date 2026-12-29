import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const js=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
const ctx=vm.createContext({console,Intl,URL,Date,Uint8Array,Response,Blob,setTimeout,clearTimeout,window:{location:{href:"https://school-eval.example.invalid/"},addEventListener(){},confirm:()=>true},document:{addEventListener(){},getElementById:()=>null},localStorage:{setItem(){},getItem(){return null}},fetch:()=>{throw Error('no network')}});
vm.runInContext(js,ctx);const run=s=>vm.runInContext(s,ctx);
const object='https://fixture.supabase.co/storage/v1/object/sign/teacher-review-evidence/review/fixture/file.pdf';
const teacher='00000000-0000-4000-8000-000000000001';
function fixture(expired=true){
  ctx.old={name:'Synthetic file',mimeType:'application/pdf',sourceUrl:object+'?token=old',teacherId:teacher,fileGrant:(Date.now()+(expired?-1000:300000))+'.old'};
  ctx.teacher=teacher;
  run(`state.cloud.token='synthetic-role';state.cloud.user={name:'Synthetic',role:'student_vp'};state.cloud.scopeValidated=true;state.cloud.allowedTeacherIds=[teacher];state.currentTeacher=newBlankTeacherRecord();state.currentTeacher.name='Synthetic';state.currentTeacher.id='fixture';state.currentTeacher.waedTeacherId=teacher;state.currentTeacher.academicYear='1448هـ';state.currentTeacher.scores.c_duties=4;state.currentTeacher.attachments.c_duties=[old];state.currentTeacher.aiAnalyses.c_duties={totalEvidence:1,results:[{name:old.name,ok:true,visual:true,summary:'fixture'}]};`);
}
function mock({missing=false,wrongTeacher=false,proxyDenied=false,oldDenied=false,large=false}={}){
  const calls=[];const fresh=object+'?token=fresh';const grant=(Date.now()+580000)+'.new';
  ctx.fetch=async(url,options)=>{let b=options?.body?JSON.parse(options.body):{};calls.push({url,body:b,auth:options?.headers?.Authorization});
    if(b.action==='get_teacher_evidence'){
      assert.equal(b.teacherId,teacher);return new Response(JSON.stringify({ok:true,data:{ok:true,academicYear:'1448/1449هـ',teacher:{id:wrongTeacher?'wrong':teacher},items:[{criterionTitle:'أداء الواجبات الوظيفية',files:[{name:'Synthetic file',mimeType:'application/pdf',signedUrl:missing?object.replace('file.pdf','different.pdf')+'?token=fresh':fresh,fileGrant:grant}]}]}}),{status:200});
    }
    if(b.action==='fetch_file'){
      if(proxyDenied||oldDenied&&b.url.endsWith('old'))return new Response(JSON.stringify({error:'رفض فتح الشاهد'}),{status:403,headers:{'Content-Type':'application/json'}});
      if(large)return new Response(JSON.stringify({tooLargeForProxy:true}),{status:413,headers:{'Content-Type':'application/json'}});
      assert([fresh,object+'?token=old'].includes(b.url));assert.equal(b.teacherId,teacher);
      return new Response(new Uint8Array([37,80,68,70]),{status:200,headers:{'Content-Type':'application/pdf'}});
    }
    if(large&&url===fresh)return new Response(new Uint8Array([37,80,68,70]),{status:200,headers:{'Content-Type':'application/pdf'}});
    throw Error('unexpected direct request');
  };
  return calls;
}
test('expired saved grant renews correct scoped object; local evidence, analysis and official scores are untouched',async()=>{
  fixture();const calls=mock(),old=run('JSON.stringify(state.currentTeacher)');
  const r=await run('fetchEvidenceBytes(state.currentTeacher.attachments.c_duties[0])');
  assert.equal(r.mimeType,'application/pdf');assert.equal(r.bytes.length,4);
  assert.deepEqual(calls.map(x=>x.body.action),['get_teacher_evidence','fetch_file']);assert(calls.every(x=>x.auth==='Bearer synthetic-role'));
  assert.equal(run('JSON.stringify(state.currentTeacher)'),old);
  await run('fetchEvidenceBytes(state.currentTeacher.attachments.c_duties[0])');
  assert.equal(calls.filter(x=>x.body.action==='get_teacher_evidence').length,1);
});
test('expired by server despite local clock: renew once, then read',async()=>{
  fixture(false);const calls=mock({oldDenied:true});
  assert.equal((await run('fetchEvidenceBytes(old)')).bytes.length,4);
  assert.deepEqual(calls.map(x=>x.body.action),['fetch_file','get_teacher_evidence','fetch_file']);
});
test('same filename cannot substitute a different object, and wrong teacher never fetches bytes',async()=>{
  fixture();let calls=mock({missing:true});await assert.rejects(run('fetchEvidenceBytes(old)'),/لم يعد الملف مطابقًا/);assert.equal(calls.length,1);
  fixture();calls=mock({wrongTeacher:true});await assert.rejects(run('fetchEvidenceBytes(old)'),/لا تطابق المعلم/);assert.equal(calls.length,1);
});
test('failed access renewal never falls back to stale direct URLs',async()=>{
  fixture();let calls=mock({proxyDenied:true});await assert.rejects(run('fetchEvidenceBytes(old)'),/رفض/);assert.deepEqual(calls.map(x=>x.body.action),['get_teacher_evidence','fetch_file']);
});
test('large files can use fresh authorized direct link only after server size rejection',async()=>{
  fixture();let calls=mock({large:true});assert.equal((await run('fetchEvidenceBytes(old)')).bytes.length,4);assert.equal(calls.length,3);assert(calls[2].url.endsWith('token=fresh'));
});
test('reimport with refreshed token or reordering retains original attachment identity, signature and cached analysis',()=>{
  fixture();ctx.renewed={...ctx.old,sourceUrl:object+'?token=fresh',fileGrant:(Date.now()+500000)+'.new'};
  assert(run('retainUnchangedWaedEvidence([old],[renewed])[0]===old'));
  assert.equal(run("retainUnchangedWaedEvidence([old],[{...renewed,sourceUrl:renewed.sourceUrl.replace('file.pdf','new.pdf')}])"),null);
  assert.equal(run("retainUnchangedWaedEvidence([old,old],[renewed,renewed])"),null);
});
test('shared manifest recovers a transient timeout once for concurrent previews without mutating the record',async()=>{
 fixture();const calls=mock(),original=ctx.fetch;let attempts=0;ctx.fetch=async(url,options)=>{const b=options?.body&&JSON.parse(options.body);if(b?.action==='get_teacher_evidence'&&++attempts===1)throw Object.assign(new Error('signal timed out'),{name:'TimeoutError'});return original(url,options);};
 const before=run('JSON.stringify(state.currentTeacher)');const results=await Promise.all([run('fetchEvidenceBytes(old)'),run('fetchEvidenceBytes(old)'),run('fetchEvidenceBytes(old)')]);assert.equal(attempts,2);assert.equal(calls.filter(x=>x.body.action==='get_teacher_evidence').length,1);assert(results.every(r=>r.bytes.length===4));assert.equal(run('JSON.stringify(state.currentTeacher)'),before);
});
test('a failed shared manifest is bounded and does not restart for every remaining file; no retries on forbidden',async()=>{
 fixture();let attempts=0;ctx.fetch=async()=>{attempts++;return new Response(JSON.stringify({error:'صلاحية غير متاحة'}),{status:403});};await Promise.allSettled([run('fetchEvidenceBytes(old)'),run('fetchEvidenceBytes(old)')]);await assert.rejects(run('fetchEvidenceBytes(old)'),/صلاحية/);assert.equal(attempts,1);
});
test('transient file proxy failure retries without renewing or fetching unrelated evidence',async()=>{
 fixture();const calls=mock(),original=ctx.fetch;let attempts=0;ctx.fetch=async(url,options)=>{const b=options?.body&&JSON.parse(options.body);if(b?.action==='fetch_file'&&++attempts===1)return new Response(JSON.stringify({error:'Temporary gateway timeout'}),{status:504});return original(url,options);};assert.equal((await run('fetchEvidenceBytes(old)')).bytes.length,4);assert.equal(attempts,2);assert.equal(calls.filter(x=>x.body.action==='get_teacher_evidence').length,1);
});

const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict'),test=require('node:test');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
const url='https://storage.example.test/storage/v1/object/sign/teacher-review-evidence/test.pdf?token=example';
const file=()=>({name:'synthetic.pdf',sourceUrl:url,teacherId:'t1',evidenceId:'f1',fileGrant:(Date.now()+300000)+'.synthetic'});
function setup(handler,role='principal'){
 const calls=[],ctx=vm.createContext({console,Intl,URL,Date,DOMException,AbortController,AbortSignal,Uint8Array,Blob,setTimeout,clearTimeout,setInterval:()=>0,clearInterval(){},window:{location:{origin:'https://eval.example.test'},addEventListener(){}},document:{addEventListener(){},getElementById:()=>null},localStorage:{setItem(){},getItem(){return null}},fetch:(url,opts)=>{const action=opts?.body?JSON.parse(opts.body).action:'direct';calls.push(action);return handler(action,url,opts);}});
 vm.runInContext(script+'\n;globalThis.t={state,manualPreviewBytes,manualPreviewWait,clearManualPreviewCache,syncManualPreviewContext};',ctx);
 const t=ctx.t,rec={waedTeacherId:'t1',stage:'midyear',academicYear:'1448هـ',scores:{c_duties:3},aiAnalyses:{saved:true}};
 t.state.currentTeacher=rec;t.state.cloud={token:'session',user:{role},scopeValidated:true,allowedTeacherIds:[]};
 const open=(f=file(),signal=new AbortController().signal)=>t.manualPreviewBytes(f,rec,t.state.cloud.token,signal);
 return {t,rec,calls,open};
}
const auth=()=>new Response(JSON.stringify({ok:true,allowed:[0]}),{headers:{'content-type':'application/json'}});
const bytes=()=>new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'application/pdf'}});
test('manual preview authorizes before direct storage, no proxy; reopens with fresh auth and cached bytes',async()=>{
 const {open,calls,rec}=setup(async a=>a==='authorize_preview_files'?auth():bytes());
 const before=JSON.stringify(rec);assert.equal((await open()).bytes.length,3);await open();
 assert.deepEqual(calls,['authorize_preview_files','direct','authorize_preview_files']);assert.equal(JSON.stringify(rec),before);
});
test('CORS failure uses authenticated proxy, no AI or repeated download loop',async()=>{
 const {open,calls}=setup(async a=>{if(a==='authorize_preview_files')return auth();if(a==='direct')throw new TypeError('Failed to fetch');return bytes();});
 assert.equal((await open()).bytes.length,3);assert.deepEqual(calls,['authorize_preview_files','direct','fetch_file']);
});
test('denied auth cannot bypass via direct or proxy',async()=>{
 const {open,calls}=setup(async()=>new Response('{}',{status:403}));await assert.rejects(open(),/صلاحية/);assert.deepEqual(calls,['authorize_preview_files']);
});
test('empty allowed list cannot bypass with proxy or cached bytes',async()=>{
 let count=0;const {open,calls}=setup(async a=>a==='direct'?bytes():++count===1?auth():new Response(JSON.stringify({ok:true,allowed:[]})));
 await open();await assert.rejects(open(),/تصريح/);assert.deepEqual(calls,['authorize_preview_files','direct','authorize_preview_files']);
});
test('temporary auth service failure uses only established proxy',async()=>{
 const {open,calls}=setup(async a=>a==='authorize_preview_files'?new Response('{}',{status:503}):bytes());await open();assert.deepEqual(calls,['authorize_preview_files','fetch_file']);
});
test('out of scope cannot request preview',async()=>{
 const {open,calls}=setup(async()=>{throw Error('unexpected');},'student_vp');await assert.rejects(open(),/المخوّل/);assert.deepEqual(calls,[]);
});
test('new account must download again even if cache has matching file',async()=>{
 const {open,calls,t}=setup(async a=>a==='authorize_preview_files'?auth():bytes());await open();t.state.cloud.token='other';await open();assert.deepEqual(calls,['authorize_preview_files','direct','authorize_preview_files','direct']);
});
test('expired grant refreshes manifest then uses authorized direct path',async()=>{
 const {open,calls}=setup(async a=>a==='get_teacher_evidence'?new Response(JSON.stringify({ok:true,teacher:{id:'t1'},academicYear:'1448هـ',items:[file()]})):a==='authorize_preview_files'?auth():bytes());
 await open({...file(),fileGrant:'0.expired'});assert.deepEqual(calls,['get_teacher_evidence','authorize_preview_files','direct']);
});
test('cancelled request rejects promptly without waiting for pending network',async()=>{
 const {t,open,calls}=setup(async(a,u,o)=>new Promise((resolve,reject)=>o.signal.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')),{once:true})));const c=new AbortController(),p=t.manualPreviewWait(open(file(),c.signal),c.signal);c.abort();await assert.rejects(p,/أُلغي/);assert.deepEqual(calls,['authorize_preview_files']);
});

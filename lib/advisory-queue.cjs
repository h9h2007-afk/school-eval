// Durable school-eval queue. Only opaque record IDs and generation IDs enter Vercel
// Queues. Saved readings remain in the existing protected evaluation record.
const crypto=require('node:crypto');
const scopeLib=require('./leadership-scope.cjs');
const sync=require('./advisory-sync.cjs');
const engine=require('./advisory-engine.cjs');
const fallback=require('./openai-fallback.cjs');
const {finalId}=require('./final-continuity.cjs');
const TOPIC='school-eval-advisory-v1';
const MAX_ATTEMPTS=5, TTL=3*86400000;
const fallbackEligible=status=>[200,429,500,502,503,504].includes(status);
const ids=scopeLib.CRITERIA.map(([id,title,weight])=>({id,title,weight}));
const active=q=>['queued','running','waiting'].includes(q?.state)&&Date.parse(q.expiresAt)>Date.now();
const signature=(r,c,a)=>crypto.createHash('sha256').update(JSON.stringify([sync.fileKey(r.attachments?.[c.id]),engine.semanticSourceKey(a.results)])).digest('hex');
const completedVisualReading=a=>!!a?.openaiVisual&&a.openaiVisual.sourceKey===engine.semanticSourceKey(a.results)&&a.results.length>0&&a.results.every(v=>v.ok===true&&v.visual===true);
const pending=(record,allowed)=>ids.flatMap(c=>{
 const a=engine.currentAnalysis(record,c);
 return a?.results?.some(v=>v.ok===true&&v.visual===true)&&!completedVisualReading(a)&&!engine.displayAdvisory(record,a,c)?.humanConfirmed&&!engine.semanticCompleted(engine.currentSemanticAssessment(a,c))&&(!allowed||allowed[c.id]===signature(record,c,a))?[{c,a,results:a.results}]:[];
});
// An explicitly approved OpenAI completion covers saved visual readings
// that are still ungraded, including incomplete Gemini synthesis. Never re-open a valid existing advisory score.
const secondWork=(record,allowed)=>ids.flatMap(c=>{
 const a=engine.currentAnalysis(record,c);
 if(!a?.results?.some(v=>v.ok===true&&v.visual===true)||engine.displayAdvisory(record,a,c)?.score!=null||
   completedVisualReading(a)||a.openaiSecondOpinion?.sourceKey===engine.semanticSourceKey(a.results)||allowed&&allowed[c.id]!==signature(record,c,a))return [];
 return [{c,a,results:a.results}];
});
function makeSecondJob(record,role,incoming,now=Date.now()){
 const sources={};
 for(const {c,a} of secondWork(record)){
  const from=incoming?.aiAnalyses?.[c.id];
  if(from&&sync.fileKey(incoming.attachments[c.id])===sync.fileKey(record.attachments[c.id])&&engine.semanticSourceKey(from.results)===engine.semanticSourceKey(a.results))sources[c.id]=signature(record,c,a);
 }
 if(!Object.keys(sources).length)return null;
 const prior=record.advisoryQueue;
 if(active(prior))return prior.mode==='second-opinion'&&!prior.paidAttempted?prior:null;
 return {schema:1,id:crypto.randomUUID(),role,mode:'second-opinion',state:'queued',sources,attempts:0,completed:0,total:Object.keys(sources).length,nextAt:new Date(now).toISOString(),expiresAt:new Date(now+TTL).toISOString(),updatedAt:new Date(now).toISOString()};
}
const reviewedWork=(record,sources)=>ids.flatMap(c=>{
 const a=engine.currentAnalysis(record,c);
 return a&&sources?.[c.id]===signature(record,c,a)?[{c,a,results:a.results}]:[];
});
const previewFor=(record,job,snapshot)=>{const p=fallback.prepare(reviewedWork(record,job?.sources),[...(snapshot.roster||[]).map(x=>x.name),record.name].filter(Boolean));return p&&job?.mode==='second-opinion'?{...p,digest:crypto.createHash('sha256').update('second-opinion:'+p.digest).digest('hex')}:p;};
const permittedRow=(row,year)=>row&&row.model_key==='teacher'&&['midyear','final'].includes(row.stage)&&row.record_json?.id===row.id&&row.record_json.stage===row.stage&&scopeLib.normalizeYear(row.record_json.academicYear)===scopeLib.normalizeYear(year)&&['draft','returned'].includes(row.workflow_status)&&!sync.frozen(row.record_json)&&!sync.frozen({...row.record_json,workflowStatus:row.workflow_status});
function makeJob(record,role,incoming,now=Date.now()){
 const allowed={};
 for(const {c,a} of pending(record)){
  const from=incoming?.aiAnalyses?.[c.id];
  if(from&&sync.fileKey(incoming.attachments[c.id])===sync.fileKey(record.attachments[c.id])&&engine.semanticSourceKey(from.results)===engine.semanticSourceKey(a.results))allowed[c.id]=signature(record,c,a);
 }
 if(!Object.keys(allowed).length)return null;
 const prior=record.advisoryQueue;
 // Retransmission after uncertain delivery reuses the same job, never repeats a
 // completed reading; newly changed evidence requires a newly requested job.
 if(active(prior)&&Object.entries(allowed).every(([id,key])=>prior.sources?.[id]===key))return prior;
 // Do not supersede an in-flight generation with a second overlapping run.
 if(active(prior))return prior;
 return {schema:1,id:crypto.randomUUID(),role,state:'queued',sources:allowed,attempts:0,completed:0,total:Object.keys(allowed).length,nextAt:new Date(now).toISOString(),expiresAt:new Date(now+TTL).toISOString(),updatedAt:new Date(now).toISOString()};
}
const patchPath=row=>'eval_records?id=eq.'+encodeURIComponent(row.id)+'&version=eq.'+row.version+'&workflow_status=eq.'+encodeURIComponent(row.workflow_status)+'&updated_at=eq.'+encodeURIComponent(row.updated_at);
async function patchRecord(query,row,next){
 if(!Number.isSafeInteger(row.version)||row.version<1||!row.updated_at)return null;
 const version=row.version+1;const saved=await query(patchPath(row),{method:'PATCH',body:JSON.stringify({record_json:{...next,version},version,last_modified_by:'محرك التقدير الاسترشادي',last_modified_role:'system'})});
 return Array.isArray(saved)&&saved.length===1?saved[0]:null;
}
async function getRow(query,id){return (await query('eval_records?id=eq.'+encodeURIComponent(id)+'&select=*&limit=1'))?.[0]||null;}
async function archived(query,row,year){
 if(row.stage!=='midyear')return false;
 const final=await getRow(query,finalId(scopeLib.getRecordTeacher(row),scopeLib.normalizeYear(year)));
 return final?.record_json?.finalParentRecordId===row.id;
}
function retryDelay(status,quota,attempt){
 if(status===429||quota)return Math.min(3600,900*Math.pow(2,Math.max(0,attempt-1)));
 if(status===200)return 20;
 return Math.min(900,60*Math.pow(3,Math.max(0,attempt-1)));
}
function applyReply(row,work,reply){
 const r=row.record_json,next={...r,aiAnalyses:{...r.aiAnalyses}};let count=0;
 for(const {c,a,results} of work){
  const out=reply.get(c.id)?.semanticAssessment;
  if(!out||!engine.semanticCompleted(out)||out.sourceKey!==engine.semanticSourceKey(results))continue;
  const updated={...a,semanticAssessment:out};delete updated.semanticFailure;
  const estimate=engine.displayAdvisory(next,updated,c);
  updated.suggestedScore=estimate?.score??null;updated.reason=estimate?.reason||updated.reason;
  updated.summary=String(a.summary||'').split('\n\nمبرر الدرجة الاسترشادية:')[0]+'\n\nمبرر الدرجة الاسترشادية: '+(updated.reason||'لا توجد درجة مثبتة')+'\nتظل الدرجة الرسمية بيد المقوّم.';
  next.aiAnalyses[c.id]=updated;count++;
 }
 return {next,count};
}
async function consumeSecond({row,q,snapshot,query,paidProvider,paidReady,now}){
 const year=snapshot.year,work=secondWork(row.record_json,q.sources);
 const markReview=async(lastStatus=412)=>patchRecord(query,row,{...row.record_json,advisoryQueue:{...q,state:'review',lastStatus,updatedAt:new Date(now()).toISOString()}});
 if(!work.length||q.paidAttempted||!q.paidConsent||!paidReady(q)||typeof paidProvider!=='function'){await markReview();return {state:'review'};}
 if(Date.parse(q.nextAt)>now())return {retryAfter:Math.max(10,Math.ceil((Date.parse(q.nextAt)-now())/1000))};
 const prepared=previewFor(row.record_json,q,snapshot);
 const selected=prepared&&prepared.digest===q.paidConsent.digest?fallback.select(prepared,work.map(w=>w.c.id)):null;
 if(!selected){await markReview();return {state:'review'};}
 const claimed={...q,state:'running',paidAttempted:true,paidPending:false,attempts:q.attempts+1,nextAt:new Date(now()+120000).toISOString(),updatedAt:new Date(now()).toISOString()};
 row=await patchRecord(query,row,{...row.record_json,advisoryQueue:claimed});if(!row)return {retryAfter:20};
 let status=503,reply=new Map();
 try{const result=await paidProvider(selected);status=result.status;if(status===200&&typeof result.answer==='string')reply=engine.parseRubricReply(work,result.answer);}catch(_){}
 const fresh=await getRow(query,row.id),latest=fresh?.record_json?.advisoryQueue;
 if(!latest||latest.id!==q.id||latest.state!=='running'||latest.attempts!==claimed.attempts||!permittedRow(fresh,year)||await archived(query,fresh,year))return {};
 const still=secondWork(fresh.record_json,q.sources),next={...fresh.record_json,aiAnalyses:{...fresh.record_json.aiAnalyses}};
 let newGrades=0,reviewed=0;
 // Only an explicitly approved, still-ungraded source can be updated. If
 // the second model cannot substantiate a level, preserve the original result.
 if(status===200){
  for(const {c,a,results} of still){
   if(!selected.items.some(x=>x.criterionId===c.id))continue;
   const proposed=reply.get(c.id)?.semanticAssessment;
   const marker={sourceKey:engine.semanticSourceKey(results),at:new Date(now()).toISOString(),outcome:'needs-review'};
   let replacement={...a,openaiSecondOpinion:marker};
   if(proposed&&engine.semanticCompleted(proposed)&&proposed.sourceKey===marker.sourceKey){
    const evaluated={...a,semanticAssessment:proposed};
    const estimate=engine.displayAdvisory(next,evaluated,c);
    if(estimate?.score!=null&&estimate.checks?.length){
     marker.outcome='grade-supported';
     replacement={...evaluated,openaiSecondOpinion:marker,suggestedScore:estimate.score,reason:estimate.reason};
     delete replacement.semanticFailure;
     replacement.summary=String(a.summary||'').split('\n\nمبرر الدرجة الاسترشادية:')[0]+'\n\nمبرر الدرجة الاسترشادية: '+estimate.reason+'\nتظل الدرجة الرسمية بيد المقوّم.';
     newGrades++;
    }
   }
   next.aiAnalyses[c.id]=replacement;reviewed++;
  }
 }
 // A paid attempt is never automatically repeated, including on API failure.
 next.advisoryQueue={...claimed,state:newGrades===q.total?'done':'review',completed:reviewed,newGrades,lastStatus:status,lastProvider:'openai',nextAt:new Date(now()).toISOString(),updatedAt:new Date(now()).toISOString()};
 if(!await patchRecord(query,fresh,next))return {state:'review',provider:'openai'};
 return {retryAfter:null,completed:reviewed,newGrades,state:next.advisoryQueue.state,provider:'openai'};
}
async function consume({message,query,roster,provider,paidProvider,paidReady=()=>false,now=()=>Date.now()}){
 if(typeof message?.recordId!=='string'||message.recordId.length>160||!message.recordId||typeof message?.jobId!=='string'||!/^[0-9a-f-]{36}$/.test(message.jobId))return {};
 let row=await getRow(query,message.recordId);let q=row?.record_json?.advisoryQueue;
 if(!q||q.id!==message.jobId||!active(q))return {};
 const snapshot=await roster(),year=snapshot.year;
 if(!scopeLib.ROLE_LABELS[q.role]||!scopeLib.teacherScopeIds(snapshot,q.role).has(scopeLib.getRecordTeacher(row))||!permittedRow(row,year)||await archived(query,row,year))return {};
 // Duplicate deliveries must respect an existing execution lease before
 // checking paidAttempted or attempt limits. Otherwise they can mark the
 // record as review while the original worker is still saving its reply.
 if(q.state==='running'&&Date.parse(q.nextAt)>now())return {retryAfter:Math.max(10,Math.ceil((Date.parse(q.nextAt)-now())/1000))};
 if(q.mode==='second-opinion')return consumeSecond({row,q,snapshot,query,paidProvider,paidReady,now});
 const work=pending(row.record_json,q.sources);
 if(!work.length||q.attempts>=MAX_ATTEMPTS){
  await patchRecord(query,row,{...row.record_json,advisoryQueue:{...q,state:work.length?'review':q.completed===q.total?'done':'review',updatedAt:new Date(now()).toISOString()}});
  return {};
 }
 if(Date.parse(q.nextAt)>now())return {retryAfter:Math.max(10,Math.ceil((Date.parse(q.nextAt)-now())/1000))};
 // Paid use requires one exact, user-reviewed redacted payload and a
 // separately configured, hard-limited trial key. No legacy queue is eligible.
 const prepared=q.paidConsent&&!q.paidAttempted&&q.paidPending&&paidReady(q)?previewFor(row.record_json,q,snapshot):null;
 const paid=prepared&&prepared.digest===q.paidConsent.digest&&typeof paidProvider==='function'?fallback.select(prepared,work.map(w=>w.c.id)):null;
 const claimed={...q,state:'running',attempts:q.attempts+1,...(q.paidPending?{paidPending:false,paidAttempted:true}:{}),nextAt:new Date(now()+120000).toISOString(),updatedAt:new Date(now()).toISOString()};
 row=await patchRecord(query,row,{...row.record_json,advisoryQueue:claimed});if(!row)return {retryAfter:20};
 // No binary files, URLs, or attachments are sent: reuse exact approved rubric
 // prompt and validation on the synchronized visual reading summaries.
 let status=503,quota=false,reply=new Map();
 try{
  const result=paid?await paidProvider(paid):await provider(engine.buildRubricRequest(work));
  status=paid&&result.status!==200?503:result.status;quota=!paid&&result.quota===true;
  if(status===200&&typeof result.answer==='string')reply=engine.parseRubricReply(work,result.answer);
  if(paid&&status===200&&!reply.size)status=503;
 }catch(_){status=503;}
 // Re-read after the model call: cancellation, changes, approvals or archive
 // transitions win. Never persist a stale grade or change official data.
 const fresh=await getRow(query,message.recordId);
 const latest=fresh?.record_json?.advisoryQueue;
 if(!latest||latest.id!==q.id||latest.state!=='running'||latest.attempts!==claimed.attempts||!permittedRow(fresh,year)||await archived(query,fresh,year))return {};
 const still=pending(fresh.record_json,q.sources).filter(x=>work.some(w=>w.c.id===x.c.id&&signature(fresh.record_json,x.c,x.a)===q.sources[x.c.id]));
 const {next,count}=applyReply(fresh,still,reply);
 const remaining=pending(next,q.sources).length;
 const totalCompleted=Object.keys(q.sources).filter(id=>{const c=ids.find(x=>x.id===id),a=c&&engine.currentAnalysis(next,c);return a&&signature(next,c,a)===q.sources[id]&&engine.semanticCompleted(engine.currentSemanticAssessment(a,c));}).length;
 const terminal=!remaining||claimed.attempts>=MAX_ATTEMPTS||[400,401,403].includes(status);
 const schedulePaid=!terminal&&!paid&&!claimed.paidAttempted&&q.paidConsent&&paidReady(q)&&fallbackEligible(status)&&remaining>0;
 const delay=schedulePaid?20:retryDelay(status,quota,claimed.attempts);
 next.advisoryQueue={...claimed,state:terminal?(totalCompleted===q.total?'done':'review'):'waiting',completed:totalCompleted,lastStatus:status,lastProvider:paid?'openai':'gemini',paidPending:!!schedulePaid,nextAt:new Date(now()+(terminal?0:delay*1000)).toISOString(),updatedAt:new Date(now()).toISOString()};
 if(!await patchRecord(query,fresh,next))return {retryAfter:20};
 return {retryAfter:terminal?null:delay,completed:count,state:next.advisoryQueue.state,provider:paid?'openai':'gemini'};
}
module.exports={TOPIC,MAX_ATTEMPTS,fallbackEligible,active,pending,secondWork,makeJob,makeSecondJob,patchRecord,getRow,permittedRow,archived,consume,retryDelay,previewFor};

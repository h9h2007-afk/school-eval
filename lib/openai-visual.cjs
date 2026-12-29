// Visual rescue disabled in the one-time redacted-text fallback integration.
const crypto=require('node:crypto');
const engine=require('./advisory-engine.cjs');
const sync=require('./advisory-sync.cjs');
const fallback=require('./openai-fallback.cjs');
const {CRITERIA}=require('./leadership-scope.cjs');
const MAX_FILES=12,MAX_BYTES=2500000;
const criteria=CRITERIA.map(([id,title,weight])=>({id,title,weight}));
function candidates(r){
 return criteria.flatMap(c=>{
  const files=r.attachments?.[c.id]||[],a=engine.currentAnalysis(r,c);
  if(!files.length||engine.displayAdvisory(r,a,c)?.score!=null)return [];
  const unread=files.map((f,i)=>({f,i})).filter(({i})=>!a?.results?.[i]?.ok||!a.results[i].visual);
  // Only rescue unread files. A successful visual reading is never sent again.
  return unread.map(({f,i})=>({id:c.id,index:i,name:f.name,title:c.title,fileKey:sync.fileKey(files),sourceKey:sync.sourceKey(a?.results),unread:!a?.results?.[i]?.ok||!a.results[i].visual}));
 });
}
function validate(r,items){
 if(!Array.isArray(items)||!items.length||items.length>MAX_FILES)throw Error('اختر من شاهد واحد إلى ١٢ شاهدًا.');
 const avail=candidates(r),seen=new Set();let bytes=0;
 return items.map(x=>{
  const v=avail.find(y=>y.id===x.id&&y.index===x.index&&y.fileKey===x.fileKey&&y.sourceKey===x.sourceKey);
  const key=x.id+':'+x.index;
  if(!v||seen.has(key)||!['image/jpeg','image/png','image/webp','application/pdf'].includes(x.mime)||typeof x.data!=='string'||x.data.length>Math.ceil(MAX_BYTES/3)*4||!/^([A-Za-z0-9+/]+={0,2})$/.test(x.data))throw Error('الشاهد غير مؤهل أو تغيّر منذ المعاينة.');
  seen.add(key);const b=Buffer.from(x.data,'base64');bytes+=b.length;
  const sig=b.subarray(0,12);
  if(!b.length||bytes>MAX_BYTES||(x.mime==='application/pdf'&&!sig.toString().startsWith('%PDF-'))||(x.mime==='image/jpeg'&&(sig[0]!==255||sig[1]!==216))||(x.mime==='image/png'&&sig.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')||(x.mime==='image/webp'&&(sig.toString('ascii',0,4)!=='RIFF'||sig.toString('ascii',8,12)!=='WEBP')))throw Error('حجم أو صيغة الملف غير صالحة.');
  return {...v,key,mime:x.mime,data:x.data};
 });
}
async function callVisual(){
 // Raw evidence may contain personal data. This integration deliberately only
 // enables the redacted-text fallback; no raw file is sent to OpenAI.
 return {status:412,reason:'raw_evidence_transfer_disabled'};
}

function apply(r,items,readings,at=new Date().toISOString()){
 const next={...r,aiAnalyses:{...(r.aiAnalyses||{})}};let read=0,grades=0;
 for(const c of criteria){
  const chosen=items.filter(x=>x.id===c.id);if(!chosen.length)continue;
  const old=engine.currentAnalysis(r,c),files=r.attachments[c.id];
  if(engine.displayAdvisory(r,old,c)?.score!=null||chosen.some(x=>x.fileKey!==sync.fileKey(files)||x.sourceKey!==sync.sourceKey(old?.results)))continue;
  const results=files.map((f,i)=>old?.results?.[i]||{name:f.name,ok:false,visual:false,summary:'لم يُقرأ بعد',score:null,reason:''});
  let changed=false;
  for(const x of chosen){const v=readings.find(y=>y.key===x.key);if(!v||old?.results?.[x.index]?.ok&&old.results[x.index].visual)continue;
   // Keep the entire prior Gemini analysis in provenance even when the
   // independent new reading is inconclusive.
   results[x.index]={name:files[x.index].name,ok:true,visual:true,summary:v.summary,score:v.score,reason:v.reason,provider:'openai'};changed=true;read++;
  }
  if(!changed)continue;
  const a={mode:'vision',totalEvidence:files.length,visualCount:results.filter(v=>v.ok&&v.visual).length,textCount:results.filter(v=>v.ok&&!v.visual).length,failedCount:results.filter(v=>!v.ok).length,results,summary:results.map((v,i)=>'شاهد '+(i+1)+': '+v.summary).join('\n'),reason:'قراءة OpenAI البصرية الاحتياطية؛ الدرجة الأولية عند وجود سند فقط.',suggestedScore:null,auditVersion:4,at,openaiVisual:{previousSourceKey:sync.sourceKey(old?.results),sourceKey:sync.sourceKey(results),fileKey:sync.fileKey(files),at,priorAnalysis:old||null}};
  if(engine.displayAdvisory(next,a,c)?.score!=null)grades++;
  next.aiAnalyses[c.id]=a;
 }
 return {next,read,grades};
}
module.exports={candidates,validate,callVisual,apply,MAX_FILES,MAX_BYTES};

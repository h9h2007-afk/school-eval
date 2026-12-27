// OpenAI is optional, paid, text-only, and gated by an explicit reviewed preview.
// No source file, attachment ID, signed URL, person name, or raw full observation
// belongs in the provider payload. The authoritative source/citations stay local.
const crypto=require('node:crypto');
const engine=require('./advisory-engine.cjs');
const MODEL='gpt-5.4-mini-2026-03-17';
const MAX_OUTPUT=4096, MAX_INPUT_BYTES=40000;
const MARKER='بيانات القراءة المحفوظة: ';
const normalized=s=>String(s||'').normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g,'');
const esc=s=>s.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&');
function redact(raw,names=[]){
 let text=normalized(raw);
 // Remove actual named entities known to the school roster and explicit
 // personal-data labels. Unknown names need human review before submission.
 const tokens=[...new Set(names.flatMap(n=>normalized(n).split(/\s+/).filter(t=>t.length>=3)))].sort((a,b)=>b.length-a.length);
 for(const n of tokens)text=text.replace(new RegExp('(?<![\\p{L}])'+esc(n)+'(?![\\p{L}])','giu'),'[اسم محجوب]');
 text=text.replace(/(?:https?:\/\/|www\.)\S+/gi,'[رابط محجوب]')
 .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[بريد محجوب]')
 .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,'[معرف محجوب]')
 .replace(/(?:رقم (?:الهوية|السجل|الجوال|الهاتف|الإقامة)|رقم الطالب|الرقم (?:الوظيفي|الوطني))\s*[:：-]?\s*[^،؛\n.]+/g,'[بيانات شخصية محجوبة]')
 .replace(/(?:اسم (?:المعلم|الطالب|الطالبة|ولي الأمر|الموظف)|الاسم(?: الكامل)?)\s*[:：-]\s*[^،؛\n.]+/g,'[اسم محجوب]')
 .replace(/(?:الأستاذ|الأستاذة|الطالب|الطالبة|الدكتور|الدكتورة)\s+[^،؛\n.]{1,90}(?=[،؛\n.]|$)/g,'[شخص محجوب]')
 .replace(/(?:مدرسة|ثانوية|ابتدائية|متوسطة)\s+[\p{L}\s]{2,70}(?=[،؛\n.]|$)/gu,'[مدرسة محجوبة]')
 .replace(/[+＋]?[0-9٠-٩۰-۹][0-9٠-٩۰-۹\s().-]{6,}[0-9٠-٩۰-۹]/g,'[رقم محجوب]')
 .replace(/\b\d{1,4}[-/]\d{1,2}[-/]\d{1,4}\b/g,'[تاريخ محجوب]')
 .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g,'').trim();
 // Individual health, disciplinary or home circumstances are not needed for
 // rating a teacher. Omit the entire passage rather than infer a fact.
 if(/(?:تشخيص طبي|مرض مزمن|إعاقة|رقم منزل|العنوان الوطني|حالة صحية|ملف طبي|عنوان السكن|حساب بنكي)/.test(text))return '';
 return text;
}
function strictSchema(value){
 if(Array.isArray(value))return value.map(strictSchema);
 if(value&&typeof value==='object'){
  const result=Object.fromEntries(Object.entries(value).map(([k,v])=>[k,strictSchema(v)]));
  if(result.type==='object')result.additionalProperties=false;
  return result;
 }
 return value;
}
function prepare(work,names){
 const source=engine.buildRubricRequest(work);if(!source)return null;
 const original=source.contents[0].parts[0].text, split=original.lastIndexOf(MARKER);
 if(split<0)return null;
 const items=JSON.parse(original.slice(split+MARKER.length)).map(({criterionId,title,levels,requirements,passages})=>({
  criterionId,title,levels,requirements,passages:passages.flatMap(p=>{const text=redact(p.text,names);return text.replace(/\[[^\]]*\]/g,'').trim().length>=18?[{passage:p.passage,file:p.file,text}]:[];})
 })).filter(x=>x.passages.length);
 if(!items.length)return null;
 const prefix=original.slice(0,split)+'لا تستخدم معلومات من مقاطع محجوبة أو مستبعدة. لا تحكم على الأداء من غياب الدليل. لا تذكر أي بيانات شخصية. '+MARKER;
 const schema=strictSchema(source.generationConfig.responseJsonSchema);
 const digest=crypto.createHash('sha256').update(JSON.stringify({prefix,items,schema,model:MODEL})).digest('hex');
 const preview=items.map(x=>x.title+'\n'+x.passages.map(p=>'['+p.passage+'] '+p.text).join('\n')).join('\n\n');
 return {prefix,items,schema,digest,preview};
}
function select(prepared,allowed){
 if(!prepared)return null;
 const wanted=new Set(allowed),items=prepared.items.filter(x=>wanted.has(x.criterionId));
 const text=prepared.prefix+JSON.stringify(items);
 if(!items.length||Buffer.byteLength(text,'utf8')>MAX_INPUT_BYTES)return null;
 return {text,schema:prepared.schema,items};
}
function configured(env=process.env,now=Date.now()){
 return env.VERCEL_ENV==='production'&&env.OPENAI_EVAL_FALLBACK_ENABLED==='true'&&env.OPENAI_EVAL_KEY_LIMIT_USD==='5'&&env.OPENAI_EVAL_BUDGET_MODE==='one-time-v1'&&!!env.OPENAI_EVAL_FALLBACK_KEY;
}
function filterReply(raw,selected){
 const data=JSON.parse(raw);
 if(!Array.isArray(data.assessments))throw Error('invalid fallback response');
 // Never credit a passage the reviewer did not approve or that the provider
 // did not receive. Missing/unsubstantiated results stay pending for Gemini.
 const valid=data.assessments.flatMap(row=>{
  const item=selected.items.find(x=>x.criterionId===row?.criterionId);
  if(!item||!Array.isArray(row.checks)||data.assessments.filter(x=>x?.criterionId===row.criterionId).length!==1)return [];
  const ids=new Set(item.passages.map(x=>x.passage));
  const checks=row.checks.filter(c=>ids.has(c.passage)&&[1,2,3,4,5].includes(c.level)&&Number.isInteger(c.index)&&['practice','plan','outcome'].includes(c.kind)&&typeof c.explanation==='string')
   .map(c=>({level:c.level,index:c.index,passage:c.passage,kind:c.kind,explanation:redact(c.explanation).slice(0,600)}));
  if(!checks.length)return [];
  return [{criterionId:item.criterionId,proposal:Math.min(5,Math.max(1,Number(row.proposal)||1)),reason:redact(row.reason).slice(0,1500),checks}];
 });
 return JSON.stringify({assessments:valid});
}
async function callOpenAI(selected,{fetcher=fetch,env=process.env,now=Date.now(),budget}={}){
 if(!selected||!configured(env,now))return {status:412,reason:'fallback_disabled'};
 // Mandatory persistent reservation; fail closed when exhausted or unavailable.
 const reservation=await budget?.reserve?.();if(!reservation)return {status:402,reason:'budget_unavailable_or_exhausted'};
 try{
  const response=await fetcher('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_EVAL_FALLBACK_KEY,'Content-Type':'application/json'},signal:AbortSignal.timeout(22000),body:JSON.stringify({model:MODEL,input:selected.text,reasoning:{effort:'low'},max_output_tokens:MAX_OUTPUT,store:false,text:{format:{type:'json_schema',name:'advisory_rubric',strict:true,schema:selected.schema}}})});
  if(!response.ok)return {status:response.status,reason:'provider_unavailable'};
  const data=await response.json();
  await budget.settle(reservation,data.usage);
  if(data.status!=='completed'||data.output?.some(x=>x.type==='message'&&x.content?.some(c=>c.type==='refusal')))return {status:502,reason:'incomplete'};
  const answer=(data.output||[]).filter(x=>x.type==='message').flatMap(x=>x.content||[]).filter(c=>c.type==='output_text').map(c=>c.text).join('');
  if(!answer)return {status:502,reason:'empty'};
  return {status:200,answer:filterReply(answer,selected),usage:{input:Number(data.usage?.input_tokens)||0,output:Number(data.usage?.output_tokens)||0}};
 }catch(_){return {status:503,reason:'provider_unavailable'};}
}
// The live synthetic probe proves the exact trial credential, not just key
// presence. No real record or teacher message is passed to this probe.
function keyTag(secret,env=process.env){return crypto.createHmac('sha256',secret).update('openai-eval:'+String(env.OPENAI_EVAL_FALLBACK_KEY||'')).digest('hex');}
function issueProof(secret,role,env=process.env,now=Date.now()){
 const body=Buffer.from(JSON.stringify({tag:keyTag(secret,env),role,exp:now+86400000})).toString('base64url');
 return body+'.'+crypto.createHmac('sha256',secret).update(body).digest('base64url');
}
function verifyProof(token,secret,role,env=process.env,now=Date.now()){
 try{if(!configured(env,now)||!secret)return false;const [body,sig,...rest]=String(token||'').split('.');const expected=crypto.createHmac('sha256',secret).update(body).digest('base64url');if(rest.length||!sig||sig.length!==expected.length||!crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(expected)))return false;const p=JSON.parse(Buffer.from(body,'base64url').toString());return p.tag===keyTag(secret,env)&&p.role===role&&p.exp>now;}catch(_){return false;}
}
// A server-issued ticket binds the reviewed, redacted payload to the exact
// record, mode, authenticated role, configured key and expiry; no paid probe.
function issueReviewTicket(secret,role,recordId,mode,digest,env=process.env,now=Date.now()){
 if(!secret||!configured(env,now))return '';
 const body=Buffer.from(JSON.stringify({role,recordId,mode,digest,tag:keyTag(secret,env),exp:now+900000})).toString('base64url');
 return body+'.'+crypto.createHmac('sha256',secret).update('review:'+body).digest('base64url');
}
function verifyReviewTicket(token,secret,role,recordId,mode,digest,env=process.env,now=Date.now()){
 try{
  if(!secret||!configured(env,now))return false;
  const [body,sig,...rest]=String(token||'').split('.');
  const expected=crypto.createHmac('sha256',secret).update('review:'+body).digest('base64url');
  if(rest.length||!sig||sig.length!==expected.length||!crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(expected)))return false;
  const p=JSON.parse(Buffer.from(body,'base64url').toString());
  return p.role===role&&p.recordId===recordId&&p.mode===mode&&p.digest===digest&&p.tag===keyTag(secret,env)&&p.exp>now;
 }catch(_){return false;}
}
async function syntheticProbe(options){
 const work=[{c:{id:'c_plc',title:'التفاعل مع المجتمع المهني'},results:[{name:'synthetic',ok:true,visual:true,summary:'يوثق التقرير تنفيذ زيارة تبادلية بين المعلمين وتبادل الملاحظات والتغذية الراجعة لتحسين الدرس.'}]}];
 const selected=select(prepare(work,[]),['c_plc']);const result=await callOpenAI(selected,options);
 if(result.status!==200)return {ok:false,status:result.status};
 const parsed=engine.parseRubricReply(work,result.answer),a=parsed.get('c_plc')?.semanticAssessment;
 return {ok:!!a&&a.checks.length>0,status:result.status,usage:result.usage||null};
}
module.exports={MODEL,MAX_INPUT_BYTES,redact,prepare,select,configured,callOpenAI,filterReply,keyTag,issueProof,verifyProof,issueReviewTicket,verifyReviewTicket,syntheticProbe};

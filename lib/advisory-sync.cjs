const {CRITERIA}=require('./leadership-scope.cjs');
const IDS=new Set(CRITERIA.map(([id])=>id));
const sourceKey=results=>{
 const raw=JSON.stringify((results||[]).map(r=>[r?.name,r?.ok===true,r?.visual===true,String(r?.summary||'')]));
 let h=2166136261;for(let i=0;i<raw.length;i++){h^=raw.charCodeAt(i);h=Math.imul(h,16777619);}
 return raw.length+':'+(h>>>0).toString(16);
};
const str=x=>typeof x==='string'?x:'';
const reject=(m,status=409)=>{throw Object.assign(Error(m),{status});};
const frozen=r=>r?.workflowStatus==='approved'||r?.workflowStatus==='submitted'||r?.reviewSession?.acknowledged===true||Object.values(r?.reportSignatures||{}).some(Boolean);
const fileKey=files=>JSON.stringify((files||[]).map(a=>[str(a.name),str(a.evidenceId),str(a.origin),str(a.groupId)||str(a.name)]));
function cleanFiles(files,teacher){
 if(!Array.isArray(files)||files.length>250)reject('مرفقات التقدير غير صالحة.',400);
 return files.map(f=>{
  if(!str(f?.name)||f.name.length>500||(f.teacherId&&f.teacherId!==teacher))reject('هوية الشاهد غير مطابقة.',400);
  return {name:f.name,evidenceId:str(f.evidenceId),origin:str(f.origin),groupId:str(f.groupId)||f.name,teacherId:teacher,mimeType:str(f.mimeType),sizeBytes:Number(f.sizeBytes)||0,revision:str(f.revision).slice(0,160),digest:str(f.digest).slice(0,160),external:!!f.external,includedInFinal:f.includedInFinal!==false,base64:'',sourceUrl:''};
 });
}
function cleanAnalysis(a,files,allowPending=false){
 if(!a||!Array.isArray(a.results)||a.results.length!==files.length||a.totalEvidence!==files.length||!files.length||!a.results.some(r=>r?.ok===true&&r.visual===true))reject('القراءات المحفوظة غير مطابقة للشواهد.',400);
 const results=a.results.map((r,i)=>{
  if(r?.name!==files[i].name||typeof r.summary!=='string'||r.summary.length>30000)reject('ملخص القراءة غير صالح.',400);
  return {name:r.name,ok:r.ok===true,visual:r.visual===true,...(r.ok!==true&&r.pending===true?{pending:true}:{}),summary:r.summary,score:Number.isInteger(r.score)&&r.score>=1&&r.score<=5?r.score:null,reason:str(r.reason).slice(0,4000)};
 });
 const s=a.semanticAssessment;
 if(!s&&allowPending)return {mode:'vision',totalEvidence:files.length,visualCount:results.filter(r=>r.ok&&r.visual).length,textCount:results.filter(r=>r.ok&&!r.visual).length,failedCount:results.filter(r=>!r.ok).length,results,summary:str(a.summary).slice(0,300000),reason:'قراءات محفوظة بانتظار التقدير',suggestedScore:null,auditVersion:4,at:str(a.at).slice(0,100)};
 if(![4,5,6,7,8].includes(s?.version)||s.sourceKey!==sourceKey(results)||!Array.isArray(s.checks)||s.checks.length>70||![null,1,2,3,4,5].includes(s.proposal))reject('نتيجة التقدير لا تطابق ملخص القراءة.',400);
 const checks=s.checks.map(k=>{
  if(![1,2,3,4,5].includes(k?.level)||!Number.isInteger(k.index)||!Number.isInteger(k.file)||!results[k.file-1]?.ok||!results[k.file-1]?.visual||typeof k.quote!=='string'||k.quote.length>650)reject('مرجع سند التقدير غير صالح.',400);
  return {level:k.level,index:k.index,file:k.file,quote:k.quote,kind:str(k.kind),typed:k.typed===true,reviewOnly:k.reviewOnly===true,supported:k.supported===true,environmentPreparation:k.environmentPreparation===true,explanation:str(k.explanation).slice(0,600),requirement:str(k.requirement).slice(0,500)};
 });
 const semanticAssessment={version:s.version,sourceKey:s.sourceKey,proposal:s.proposal,reason:str(s.reason).slice(0,1500),providerReason:str(s.providerReason).slice(0,1500),checks,returnedChecks:Number(s.returnedChecks)||0,responseState:str(s.responseState)};
 return {mode:'vision',totalEvidence:files.length,visualCount:results.filter(r=>r.ok&&r.visual).length,textCount:results.filter(r=>r.ok&&!r.visual).length,failedCount:results.filter(r=>!r.ok).length,results,semanticAssessment,summary:str(a.summary).slice(0,300000),reason:str(a.reason).slice(0,6000),suggestedScore:Number.isInteger(a.suggestedScore)&&a.suggestedScore>=1&&a.suggestedScore<=5?a.suggestedScore:null,auditVersion:4,at:str(a.at).slice(0,100)};
}
// Reference metadata is not an attachment. The server never visits a URL,
 // signs it, sends it to an AI model or treats it as a scoring input.
function cleanReferenceSnapshot(snapshot){
 if(snapshot===undefined||snapshot===null)return null;
 if(!Array.isArray(snapshot.entries)||snapshot.entries.length>500||typeof snapshot.importedAt!=='string'||!Number.isFinite(Date.parse(snapshot.importedAt))||Date.parse(snapshot.importedAt)>Date.now()+300000)reject('بيانات الروابط غير صالحة.',400);
 const seen=new Set(),entries=snapshot.entries.map(x=>{
  const id=str(x?.id),name=str(x?.name).slice(0,500),criterionId=str(x?.criterionId),host=/^[a-z0-9.-]{1,253}$/i.test(str(x?.host))?str(x.host).toLowerCase():'';
  if(!id||id.length>160||seen.has(id)||!name||(!IDS.has(criterionId)&&criterionId!=='__unmatched__')||!['generic','manual','blocked'].includes(x?.status))reject('مرجع الرابط غير صالح.',400);
  seen.add(id);const status=['faq.whatsapp.com','help.whatsapp.com'].includes(host)?'generic':x.status;
  let url='';if(status==='manual'&&x.url)try{const u=new URL(x.url);const allowed=['drive.google.com','docs.google.com','onedrive.live.com','1drv.ms'].includes(host)||/^[a-z0-9-]+\.sharepoint\.com$/.test(host);
   if(allowed&&u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.href.length<=4096&&u.hostname.toLowerCase()===host)url=u.href;
  }catch(_){}
  return {id,name,criterionId,host,status,url};
 });
 return {importedAt:new Date(snapshot.importedAt).toISOString(),entries};
}
function cleanPayload(record,{allowPending=false}={}){
 if(!record||typeof record.id!=='string'||record.id.length>160||!record.id||!str(record.waedTeacherId)||!str(record.name)||!['midyear','final'].includes(record.stage)||frozen(record))reject('سجل الاسترشاد غير صالح أو مقفل.',400);
 const attachments={},aiAnalyses={};
 for(const [id,files] of Object.entries(record.attachments||{})){if(IDS.has(id))attachments[id]=cleanFiles(files,record.waedTeacherId);}
 for(const [id,a] of Object.entries(record.aiAnalyses||{})){if(!IDS.has(id)||!attachments[id])reject('معيار غير صالح.',400);aiAnalyses[id]=cleanAnalysis(a,attachments[id],allowPending);}
 if(!Object.keys(aiAnalyses).length)reject('لا توجد نتائج استرشادية صالحة.',400);
 return {id:record.id,waedTeacherId:record.waedTeacherId,name:record.name.slice(0,240),subject:str(record.subject).slice(0,240),academicYear:str(record.academicYear),stage:record.stage,attachments,aiAnalyses,...(record.stage==="midyear"&&record.waedReferenceSnapshot?{waedReferenceSnapshot:cleanReferenceSnapshot(record.waedReferenceSnapshot)}:{})};
}
// New readings may fill previously unread positions, but never replace a successful reading.
function extendsReadings(old,newer){
 if(!Array.isArray(old)||!Array.isArray(newer)||old.length!==newer.length)return false;
 return old.every((r,i)=>r?.name===newer[i]?.name&&(!r.ok||newer[i].ok===true&&r.visual===newer[i].visual&&r.summary===newer[i].summary&&(r.score??null)===(newer[i].score??null)&&String(r.reason||'')===String(newer[i].reason||'')));
}
function mergeAdvisory(existing,incoming){
 const next={...existing,aiAnalyses:{...(existing.aiAnalyses||{})}};let changed=0;const conflicts=[];
 const refs=incoming.waedReferenceSnapshot;
 if(refs&&!frozen(existing)&&existing.stage==='midyear'&&String(refs.importedAt)>String(existing.waedReferenceSnapshot?.importedAt||'')){next.waedReferenceSnapshot=refs;changed++;}
 for(const [id,a] of Object.entries(incoming.aiAnalyses)){
  const old=existing.aiAnalyses?.[id],prior=old?.semanticAssessment;
  if(fileKey(existing.attachments?.[id])!==fileKey(incoming.attachments[id])){conflicts.push(id);continue;}
  if(old?.openaiVisual?.sourceKey===sourceKey(old.results)&&old.openaiVisual.fileKey===fileKey(incoming.attachments[id]))continue;
  if(old?.results?.length&&sourceKey(old.results)!==sourceKey(a.results)){
   if(!extendsReadings(old.results,a.results)||!a.results.some((v,i)=>v.ok&&!old.results[i].ok)){conflicts.push(id);continue;}
   // Reset source-bound assessments/confirmations when new content is read.
   next.aiAnalyses[id]=a;changed++;continue;
  }
  // A remote confirmed second opinion is not replaced by a same-source
  // stale browser assessment, regardless of the caller's policy revision.
  if(old?.openaiSecondOpinion?.outcome==='grade-supported'&&old.openaiSecondOpinion.sourceKey===sourceKey(old.results))continue;
  if(!a.semanticAssessment){
   if(old?.results?.length)continue;
   next.aiAnalyses[id]=a;changed++;continue;
  }
  if(prior?.sourceKey===a.semanticAssessment.sourceKey&&prior.version>=a.semanticAssessment.version)continue;
  // Preserve other analysis fields (including legacy audit information), but only
  // replace the explicitly sanitized advisory fields for the same reading.
  next.aiAnalyses[id]={...old,...a};changed++;
 }
 return {next,changed,conflicts};
}
// Match stable evidence identities, not filenames alone or temporary signed URLs.
function confirmYearEvidence(incoming,data,year){
 if(data?.ok===false||data?.teacher?.id!==incoming.waedTeacherId||!Array.isArray(data.items))return false;
 if(data.academicYear&&String(data.academicYear)!==year)return false;
 const evidence=new Map();
 for(const item of data.items)for(const f of Array.isArray(item.files)?item.files:[]){
  const id=str(f.id||f.evidenceId||f.evidence_id),name=str(f.title||f.name||f.fileName||f.file_name);
  if(id&&name){if(evidence.has(id)&&evidence.get(id)!==name)return false;evidence.set(id,name);}
 }
 const files=Object.keys(incoming.aiAnalyses).flatMap(id=>incoming.attachments[id]||[]);
 return files.length>0&&files.every(f=>f.evidenceId&&evidence.get(f.evidenceId)===f.name);
}
module.exports={sourceKey,fileKey,frozen,cleanPayload,mergeAdvisory,confirmYearEvidence,cleanReferenceSnapshot,extendsReadings};

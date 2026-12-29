const crypto=require('node:crypto');
const {CRITERIA,normalizeYear,academicYear}=require('./leadership-scope.cjs');
const ids=new Set(CRITERIA.map(([id])=>id));
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=(message,status=409)=>{throw Object.assign(new Error(message),{status})};
const finalId=(teacher,year)=>'final_'+crypto.createHash('sha256').update(String(teacher)+'|'+normalizeYear(year)).digest('hex').slice(0,32);
const text=(x,n=240)=>typeof x==='string'?x.slice(0,n):'';
const numeric=x=>Number.isInteger(x)&&x>=1&&x<=5?x:null;
function validateFinalResponse(data,teacher,year){
  if(data?.ok!==true||data.schema!==1||data.stage!=='final'||data.academicYear!==year||
    data.teacher?.id!==teacher||!UUID.test(data.finalEvaluationId||'')||!UUID.test(data.archiveId||'')||
    data.archiveState!=='sealed'||!Number.isFinite(Date.parse(data.archivedAt))||!Array.isArray(data.items))
    fail('لم يثبت اكتمال أرشفة المراجعة في واعد؛ ابدأ المرحلة النهائية من واعد في موعدها.',409);
  const seen=new Set(),groups=new Set(),attachments={},unmatched=[];
  for(const g of data.items){
    if((!ids.has(g.criterionId)&&g.criterionId!=='__unmatched__')||groups.has(g.criterionId)||!Array.isArray(g.files))fail('بيانات شواهد النهائي غير متسقة.',502);
    groups.add(g.criterionId);
    for(const f of g.files){
      if(!UUID.test(f.evidenceId||'')||seen.has(f.evidenceId)||!['midyear','final'].includes(f.origin)||!f.name||typeof f.name!=='string')fail('هوية الشواهد النهائية غير متسقة.',502);
      seen.add(f.evidenceId);
      // References only; signed URLs are temporary and never stored in a historical record.
      const row={evidenceId:f.evidenceId,name:text(f.name),origin:f.origin,mimeType:text(f.mimeType,100),teacherId:teacher,external:!!f.external,includedInFinal:f.includedInFinal!==false};
      if(g.criterionId==='__unmatched__')unmatched.push(row);else (attachments[g.criterionId]??=[]).push(row);
    }
  }
  if(CRITERIA.some(([id])=>!groups.has(id)))fail('جسر واعد لم يعرض المعايير الأحد عشر كاملة.',502);
  const actual=[...Object.values(attachments).flat(),...unmatched],old=actual.filter(f=>f.origin==='midyear').length,newCount=actual.length-old;
  if(!Number.isSafeInteger(data.priorCount)||!Number.isSafeInteger(data.finalCount)||data.priorCount!==old||data.finalCount!==newCount)fail('عدد الشواهد النهائية غير مطابق للمصدر.',502);
  return {attachments,unmatched,old,newCount,archiveId:data.archiveId,archivedAt:data.archivedAt,finalEvaluationId:data.finalEvaluationId};
}
async function readFinalWaed(teacher,year=academicYear(),env=process.env,fetcher=fetch){
 if(!UUID.test(teacher)||!env.WAED_BRIDGE_URL||!env.WAED_SYNC_SECRET)fail('ربط التقييم النهائي غير مهيأ.',503);
 let response,data;try{response=await fetcher(env.WAED_BRIDGE_URL,{method:'POST',headers:{'Content-Type':'application/json','x-sync-key':env.WAED_SYNC_SECRET},body:JSON.stringify({action:'get_teacher_final_evidence',teacherId:teacher,academicYear:year}),signal:AbortSignal.timeout(20000)});data=await response.json()}catch{fail('تعذر الاتصال بأرشيف واعد.',503)}
 if(!response.ok)fail('لم يفتح التقييم النهائي المؤرشف في واعد أو تعذر قراءته.',response.status===404||response.status===409?409:503);
 return {data,...validateFinalResponse(data,teacher,year)};
}
function makeFinalRecord(parent,archive,year,now=new Date()){
 const r=parent.record_json||{},teacher=r.waedTeacherId,id=finalId(teacher,year),y=normalizeYear(year);
 if(!UUID.test(teacher||'')||parent.stage!=='midyear'||normalizeYear(r.academicYear)!==y)fail('يلزم سجل نصف سنوي محفوظ للمعلم والعام الحالي.');
 if(!CRITERIA.every(([cid])=>numeric(r.scores?.[cid])!==null))fail('استكمل درجات المراجعة النصف سنوية واحفظها قبل بدء السجل النهائي.');
 const prev=r.midyearBaselines?.[y],notes=r.reportIdentity||{};
 // Capture the actual saved grade values at transition, preserve any earlier
 // independent baseline in its original source record unchanged.
 const baseline={schema:1,year:y,recordId:id,teacherId:teacher,capturedAt:now.toISOString(),name:text(parent.teacher_name),subject:text(parent.subject),rows:CRITERIA.map(([cid,,weight])=>{
  const old=(archive.attachments[cid]||[]).filter(x=>x.origin==='midyear');
  return {id:cid,weight,score:numeric(r.scores[cid]),advisoryScore:null,confidence:null,evidenceCount:old.length,evidenceNames:old.map(x=>x.name),reason:''};
 }),notes:{teacher:text(notes.teacherFeedback,2000),evaluator:text(notes.evaluatorFeedback,2000),support:text(notes.schoolSupport,2000)}};
 return {id,name:text(parent.teacher_name),subject:text(parent.subject),waedTeacherId:teacher,academicYear:year,modelKey:'teacher',stage:'final',workflowStatus:'draft',scores:{},attachments:Object.fromEntries(Object.entries(archive.attachments).map(([key,files])=>[key,files.filter(f=>f.includedInFinal)])),unmatchedEvidence:archive.unmatched.filter(f=>f.includedInFinal),aiAnalyses:{},reportIdentity:{evaluatorName:text(notes.evaluatorName),evaluatorRole:text(notes.evaluatorRole),principalName:text(notes.principalName)},reportSignatures:{},midyearBaselines:{[y]:baseline},finalParentRecordId:parent.id,finalArchiveId:archive.archiveId,finalWaedEvaluationId:archive.finalEvaluationId,finalArchivedAt:archive.archivedAt,createdAt:now.toISOString()};
}
module.exports={finalId,validateFinalResponse,readFinalWaed,makeFinalRecord};

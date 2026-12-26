// Professional growth records are separate from scores, review signatures and approval.
const crypto=require('node:crypto');
const {CRITERIA,normalizeYear,getRecordTeacher}=require('./leadership-scope.cjs');
const review=require('./review-report.cjs');
const STEPS=['practice','peer','training'];
const STATUS=['pending','doing','done'];
const IMPACT=['unmeasured','observed','followup'];
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status})};
const text=(v,n=800)=>typeof v==='string'?v.trim().slice(0,n):'';
const empty=()=>({practice:'pending',peer:'pending',training:'pending',impact:'unmeasured',note:''});
function planKey(row){
 const s=row?.record_json?.reviewSession;
 if(row?.workflow_status!=='approved'||!review.valid(row)||!getRecordTeacher(row)||!normalizeYear(row.record_json?.academicYear))return null;
 if(!CRITERIA.every(([id])=>s.plan.filter(p=>p?.id===id).length===1))return null;
 return crypto.createHash('sha256').update(JSON.stringify([row.id,getRecordTeacher(row),normalizeYear(row.record_json.academicYear),s.documentedAt,s.digest,s.plan])).digest('hex');
}
function state(row){
 const key=planKey(row);if(!key)return null;
 const stored=row.record_json.professionalProgress;
 const matches=stored?.schema===1&&stored.planKey===key;
 const entries=Object.fromEntries(CRITERIA.map(([id])=>[id,{...empty(),...(matches?stored.entries?.[id]||{}:{})}]));
 return {teacherSubmissions:matches?stored.teacherSubmissions||{}:{},planKey:key,revision:matches&&Number.isSafeInteger(stored.revision)?stored.revision:0,entries,plan:row.record_json.reviewSession.plan.map(p=>({id:p.id,title:p.title,due:p.due,practice:p.practice,peer:p.peer,training:p.training,indicator:p.indicator,support:p.support}))};
}
function update(row,body,session,now=new Date()){
 const prior=state(row);if(!prior)fail('تتاح متابعة التنفيذ بعد توثيق الخطة واعتمادها فقط.');
 if(body.planKey!==prior.planKey||body.expectedRevision!==prior.revision)fail('تغيّرت الخطة أو المتابعة؛ حدّث البيانات قبل الحفظ.');
 const id=body.criterionId;if(!CRITERIA.some(([k])=>k===id))fail('عنصر غير معروف.',400);
 const value=body.entry||{};
 if(!STEPS.every(k=>STATUS.includes(value[k]))||!IMPACT.includes(value.impact))fail('حالة متابعة غير صالحة.',400);
 const note=text(value.note);
 if((STEPS.some(k=>value[k]==='done')||value.impact!=='unmeasured')&&!note)fail('أضف وصفًا موجزًا لشاهد الإنجاز أو نتيجة قياس الأثر قبل الحفظ.',400);
 const entry={...Object.fromEntries(STEPS.map(k=>[k,value[k]])),impact:value.impact,note,updatedAt:now.toISOString(),updatedBy:text(session.name,180)};
 return {schema:1,planKey:prior.planKey,revision:prior.revision+1,entries:{...prior.entries,[id]:entry},teacherSubmissions:prior.teacherSubmissions};
}
// Teacher self-reports are never treated as verified execution or impact.
function teacherUpdate(row,body,meta,now=new Date()){
 const prior=state(row);if(!prior)fail('الخطة غير متاحة.');
 if(body.planKey!==prior.planKey||body.expectedRevision!==prior.revision)fail('تغيّرت بيانات المتابعة؛ حدّث الصفحة قبل الحفظ.');
 const id=body.criterionId;if(!CRITERIA.some(([k])=>k===id))fail('عنصر غير معروف.',400);
 const v=body.entry||{};if(!STEPS.every(k=>STATUS.includes(v[k])))fail('حالة غير صالحة.',400);
 const note=text(v.note),support=text(v.support,500),old=prior.teacherSubmissions[id]||{},files=[...(old.files||[])];
 if(meta&&!files.some(f=>f.id===meta.id)){if(files.length>=3)fail('الحد الأقصى ثلاثة شواهد لكل هدف.',400);files.push(meta);}
 if(STEPS.some(k=>v[k]==='done')&&!note&&!files.length)fail('أضف وصف الإنجاز أو شاهدًا قبل الإرسال.',400);
 const submission={...Object.fromEntries(STEPS.map(k=>[k,v[k]])),note,support,files,submittedAt:now.toISOString(),reviewedAt:null};
 return {schema:1,planKey:prior.planKey,revision:prior.revision+1,entries:prior.entries,teacherSubmissions:{...prior.teacherSubmissions,[id]:submission}};
}
function reviewSubmission(row,body,session,now=new Date()){
 const prior=state(row),id=body.criterionId;
 if(!prior||body.planKey!==prior.planKey||body.expectedRevision!==prior.revision||!prior.teacherSubmissions[id])fail('تغيرت إفادة المعلم؛ حدّث البيانات.');
 const old=prior.teacherSubmissions[id],feedback=text(body.feedback,500);
 if(!feedback)fail('أضف تغذية راجعة موجزة للمعلم.',400);
 const reviewed={...old,reviewedAt:now.toISOString(),feedback,reviewedBy:text(session.name,180)};
 return {schema:1,planKey:prior.planKey,revision:prior.revision+1,entries:prior.entries,teacherSubmissions:{...prior.teacherSubmissions,[id]:reviewed}};
}
function teacherProjection(row,archived=false){
 const s=state(row);if(!s)return null;
 return {planKey:s.planKey,revision:s.revision,archived,plan:s.plan,entries:Object.fromEntries(Object.entries(s.entries).map(([id,v])=>[id,{...Object.fromEntries(STEPS.map(k=>[k,v[k]])),impact:v.impact,note:v.note}])),teacherSubmissions:s.teacherSubmissions};
}
function findFile(row,id,fileId){
 const s=state(row);if(!s||!CRITERIA.some(([k])=>k===id))fail('الشاهد غير متاح.',404);
 const meta=s.teacherSubmissions[id]?.files?.find(x=>x.id===fileId);if(!meta)fail('الشاهد غير متاح.',404);
 return {planKey:s.planKey,meta};
}
function summary(row,today){
 const s=state(row);if(!s)return null;
 const values=Object.values(s.entries);
 const done=values.reduce((n,p)=>n+STEPS.filter(k=>p[k]==='done').length,0);
 const active=values.filter(p=>STEPS.some(k=>p[k]!=='pending')).length;
 const observed=values.filter(p=>p.impact==='observed').length;
 const overdue=s.plan.filter(p=>p.due&&p.due<today&&STEPS.some(k=>s.entries[p.id][k]!=='done')).length;
 const followup=values.filter(p=>p.impact==='followup').length;
 return {done,total:33,active,observed,overdue,followup,pendingTeacher:Object.values(s.teacherSubmissions).filter(x=>!x.reviewedAt).length,supportRequests:Object.values(s.teacherSubmissions).filter(x=>x.support&&!x.reviewedAt).length,needsSupport:s.plan.filter(p=>s.entries[p.id].impact==='followup').map(p=>p.id)};
}
function dashboard(snapshot,role,rows,today){
 const {scopedRoster}=require('./leadership-scope.cjs'),roster=scopedRoster(snapshot,role),year=normalizeYear(snapshot.year);
 return roster.map(t=>{const candidates=rows.filter(r=>getRecordTeacher(r)===t.id&&r.stage==='midyear'&&r.model_key==='teacher'&&normalizeYear(r.record_json?.academicYear)===year);
  const row=candidates.length===1?candidates[0]:null,stats=row?summary(row,today):null;
  return {teacherId:t.id,name:t.name,subject:t.subject,status:candidates.length>1?'duplicate':stats?'ready':'waiting',...(stats||{})};
 });
}
module.exports={planKey,state,update,summary,dashboard,teacherUpdate,teacherProjection,reviewSubmission,findFile};

// Professional growth records are separate from scores, review signatures and approval.
const crypto=require('node:crypto');
const {CRITERIA,normalizeYear,getRecordTeacher}=require('./leadership-scope.cjs');
const review=require('./review-report.cjs');
const measurement=require('./professional-impact.cjs');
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
 const entry={...Object.fromEntries(STEPS.map(k=>[k,value[k]])),impact:value.impact,note,...(prior.entries[id].measurement?{measurement:prior.entries[id].measurement}:{}),updatedAt:now.toISOString(),updatedBy:text(session.name,180)};
 return {schema:1,planKey:prior.planKey,revision:prior.revision+1,entries:{...prior.entries,[id]:entry},teacherSubmissions:prior.teacherSubmissions};
}
// Structured measurements belong to the approved plan revision; no score or activity is inferred.
function saveMeasurement(row,body,session,now=new Date()){
 const prior=state(row);if(!prior)fail('قياس الأثر متاح بعد توثيق الخطة واعتمادها فقط.');
 if(body.planKey!==prior.planKey||body.expectedRevision!==prior.revision)fail('تغيّرت الخطة أو المتابعة؛ حدّث البيانات قبل الحفظ.');
 const id=body.criterionId;if(!CRITERIA.some(([k])=>k===id))fail('عنصر غير معروف.',400);
 const entry=prior.entries[id],next=measurement.save(entry.measurement,body.measurement,session,now);
 return {schema:1,planKey:prior.planKey,revision:prior.revision+1,entries:{...prior.entries,[id]:{...entry,measurement:next}},teacherSubmissions:prior.teacherSubmissions};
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
 const values=Object.values(s.entries),subs=Object.values(s.teacherSubmissions);
 const methods=Object.fromEntries(STEPS.map(k=>[k,{done:values.filter(p=>p[k]==='done').length,reported:subs.filter(p=>p[k]==='done').length,total:s.plan.length}]));
 const objectives=s.plan.map(p=>{const v=s.entries[p.id],sub=s.teacherSubmissions[p.id],done=STEPS.filter(k=>v[k]==='done').length;
  const measured=measurement.result(v.measurement);
  return {id:p.id,due:p.due,done,total:STEPS.length,measurementStatus:measured.status,measurementDue:measured.status==='awaiting'&&!!p.due&&p.due<today,observed:v.impact==='observed',followup:v.impact==='followup',overdue:!!p.due&&p.due<today&&done<STEPS.length,pendingTeacher:!!sub&&!sub.reviewedAt,supportRequest:!!sub?.support&&!sub.reviewedAt};
 });
 const impactCounts=Object.fromEntries(['not_set','awaiting','achieved','improved','unchanged','regressed'].map(k=>[k,objectives.filter(o=>o.measurementStatus===k).length]));
 return {measurement:impactCounts,measurementDue:objectives.filter(o=>o.measurementDue).length,done:objectives.reduce((n,p)=>n+p.done,0),total:s.plan.length*STEPS.length,active:values.filter(p=>STEPS.some(k=>p[k]!=='pending')).length,observed:objectives.filter(p=>p.observed).length,overdue:objectives.filter(p=>p.overdue).length,followup:objectives.filter(p=>p.followup).length,pendingTeacher:objectives.filter(p=>p.pendingTeacher).length,supportRequests:objectives.filter(p=>p.supportRequest).length,needsSupport:objectives.filter(p=>p.followup).map(p=>p.id),reported:Object.values(methods).reduce((n,m)=>n+m.reported,0),methods,objectives,lastUpdate:values.flatMap(p=>[p.updatedAt,p.measurement?.updatedAt]).concat(subs.flatMap(p=>[p.submittedAt,p.reviewedAt])).filter(v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(v)).sort().at(-1)||null};
}
// Read-only, criterion-level signals. Never expose the source scores, analyses,
// notes, evidence filenames or quotes to the school-wide assistant.
function assistantSignals(row,today,stats){
 const r=row?.record_json;
 if(!r||!['draft','returned','submitted','approved'].includes(row.workflow_status))return {signals:[],mentorCriteria:[]};
 const signals=[],mentorCriteria=[],documented=review.valid(row)&&CRITERIA.every(([id])=>r.reviewSession.plan.filter(p=>p?.id===id).length===1);
 // An invalid approved record cannot fall back to draft guidance.
 if(row.workflow_status==='approved'&&!stats)return {signals,mentorCriteria};
 if(documented){
  const entries=stats?state(row).entries:{},objectives=stats?.objectives||[];
  for(const [id] of CRITERIA){
   const p=r.reviewSession.plan.find(x=>x.id===id),o=objectives.find(x=>x.id===id),entry=entries[id];
   const reasons=[];
   if(o?.followup||o?.measurementStatus==='regressed'||o?.measurementDue)reasons.push('followup');
   if(o?.supportRequest)reasons.push('support');
   if(o?.overdue)reasons.push('overdue');
   if(Number.isInteger(p.score)&&Number.isInteger(p.target)&&p.target>p.score&&(!o||o.done<o.total||!o.observed))reasons.push('target');
   if(reasons.length)signals.push({id,source:stats?'approved':'documented',reasons});
   if(stats&&entry?.practice==='done'&&entry.impact==='observed'&&!o?.followup&&!o?.supportRequest&&!o?.overdue&&!reasons.length)mentorCriteria.push(id);
  }
  return {signals,mentorCriteria};
 }
 if(!['draft','returned'].includes(row.workflow_status))return {signals,mentorCriteria};
 const engine=require('./advisory-engine.cjs');
 for(const [id,title,weight] of CRITERIA){
  const grade=r.scores?.[id];
  if(Number.isInteger(grade)&&grade>=1&&grade<=5){
   if(grade<=2)signals.push({id,source:'draft',reasons:['draft_need']});
   continue; // Never infer a shortfall from a conflicting advisory result.
  }
  const c={id,title,weight},a=engine.currentAnalysis(r,c);
  if(!a?.results?.length||!a.results.some(x=>x?.ok===true&&x.visual===true))continue;
  // Only a source-matched, supported cached assessment may suggest a topic.
  // Missing evidence, generic provisional grades and raw quotes are excluded.
  // A narrowly validated cachedLow observation remains a preliminary discussion topic.
  try{const v=engine.displayAdvisory(r,a,c);if((v?.kind==='supported'||v?.kind==='provisional'&&v.cachedLow===true)&&Number.isInteger(v.score)&&v.score>=1&&v.score<=2)signals.push({id,source:'cached',reasons:['cached_need']});}catch{/* fail closed on legacy assessment shape */}
 }
 return {signals,mentorCriteria};
}
function dashboard(snapshot,role,rows,today){
 const {directory}=require('./leadership-scope.cjs'),roster=directory(snapshot,role),year=normalizeYear(snapshot.year);
 return roster.map(t=>{const relevant=rows.filter(r=>getRecordTeacher(r)===t.id&&r.stage==='midyear'&&r.model_key==='teacher'),candidates=relevant.filter(r=>normalizeYear(r.record_json?.academicYear)===year),legacy=relevant.filter(r=>!normalizeYear(r.record_json?.academicYear));
  const row=candidates.length===1&&!legacy.length?candidates[0]:null,stats=row?summary(row,today):null;
  return {teacherId:t.id,name:t.name,subject:t.subject,reviewer:t.reviewer,status:candidates.length>1||legacy.length>1?'duplicate':legacy.length?'year_unknown':stats?'ready':'waiting',...(stats?{recordId:row.id,...stats}:{}),...assistantSignals(row,today,stats)};
 });
}
module.exports={planKey,state,update,saveMeasurement,summary,dashboard,teacherUpdate,teacherProjection,reviewSubmission,findFile,assistantSignals};

// Read-only governance of cloud record metadata. Nothing is approved or re-scored.
const {CRITERIA,normalizeYear,getRecordTeacher}=require('./leadership-scope.cjs');
const report=require('./review-report.cjs');
const advisory=require('./advisory-engine.cjs');
const grade=v=>Number.isInteger(v)&&v>=1&&v<=5;
const text=v=>typeof v==='string'&&v.trim().length>0;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const crit=CRITERIA.map(([id,title,weight])=>({id,title,weight}));
const flag=(code,kind,count)=>({code,kind,...(count===undefined?{}:{count})});
const current=(r,year,stage)=>((r.model_key||r.record_json?.modelKey||'teacher')==='teacher')&&((r.stage||r.record_json?.stage||'midyear')===stage)&&normalizeYear(r.record_json?.academicYear)===year;
function planIssues(r,today){
 const s=r.reviewSession,flags=[];
 const signatures=r.reportSignatures||{},evaluator=r.reportIdentity?.evaluatorName;
 const sig=(k,name)=>{const x=signatures[k];return text(name)&&x?.signer===name&&text(x.fingerprint)&&typeof x.image==='string'&&x.image.length<=500000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(x.image);};
 if(!sig('teacher',r.name)||!sig('evaluator',evaluator)||signatures.teacher?.fingerprint!==signatures.evaluator?.fingerprint)flags.push(flag('signatures','pending'));
 if(!s||s.acknowledged!==true||!date(s.meetingDate)||s.meetingDate>today){flags.push(flag('review_missing','pending'));return flags;}
 if(!['strengths','improvements','recommendations','schoolSupport'].every(k=>text(s.notes?.[k])))flags.push(flag('notes_incomplete','pending'));
 const plan=Array.isArray(s.plan)?s.plan:[],issues=crit.filter(c=>{
  const entries=plan.filter(x=>x?.id===c.id),p=entries[0],score=r.scores?.[c.id];
  return entries.length!==1||!grade(score)||p.score!==score||!grade(p.target)||p.target<score||!date(p.due)||p.due<=s.meetingDate||!['practice','peer','training','indicator','support'].every(k=>text(p[k]));
 }).length;
 if(issues||plan.length!==crit.length)flags.push(flag('plan_incomplete','pending',issues||1));
 return flags;
}
function concentration(values){
 const valid=values.filter(grade);if(valid.length<5)return false;
 return Math.max(...[1,2,3,4,5].map(x=>valid.filter(v=>v===x).length))/valid.length>=.8;
}
function qualityFor(t,row,stage,today){
 const flags=[];
 if(t.subjectSource==='missing'||!text(t.subject)||['غير محدد','غير معروف','—','-'].includes(t.subject))flags.push(flag('subject_missing','verify'));
 if(t.subjectConflict)flags.push(flag('subject_conflict',t.subjectSource==='manual'?'notice':'verify'));
 if(['غير موزع','توزيع متعارض','مراجع غير مصنف'].includes(t.reviewer))flags.push(flag('assignment','verify'));
 if(['duplicate','year_unknown'].includes(t.status))flags.push(flag(t.status,'verify'));
 if(!row){if(!['duplicate','year_unknown'].includes(t.status))flags.push(flag('no_record','pending'));return {id:t.id,name:t.name,subject:t.subject,reviewer:t.reviewer,state:flags.some(f=>f.kind==='verify')?'verify':'pending',flags,workflow:null,hasRecord:false};}
 const r=row.record_json||{},wf=row.workflow_status||r.workflowStatus||'draft';
 const scores=crit.map(c=>r.scores?.[c.id]),rated=scores.filter(grade).length;
 if(rated!==crit.length)flags.push(flag('scores_missing','pending',crit.length-rated));
 if(rated!==t.rated||wf!==t.workflow)flags.push(flag('score_metadata_conflict','verify'));
 if(Number.isInteger(t.covered)&&t.covered<crit.length)flags.push(flag('evidence_missing','notice',crit.length-t.covered));
 if(concentration(scores))flags.push(flag('official_repetition','notice'));
 // Advisory estimates are optional discussion indicators only. The existing deterministic
 // engine operates on saved reading summaries; no files, network, AI or grade writes.
 let advisoryScores=[],advisoryUnavailable=0,stale=0,unable=0;
 for(const c of crit){
  const a=r.aiAnalyses?.[c.id];if(!a)continue;
  try{const currentAnalysis=advisory.currentAnalysis(r,c);if(!currentAnalysis){stale++;continue;}
   if(!currentAnalysis.results?.some(x=>x?.ok===true&&x?.visual===true))continue;
   const v=advisory.displayAdvisory({...r,workflowStatus:wf},currentAnalysis,c)?.score;
   if(grade(v))advisoryScores.push(v);else advisoryUnavailable++;
  }catch{unable++;}
 }
 if(stale)flags.push(flag('stale_readings','notice',stale));
 if(advisoryUnavailable)flags.push(flag('advisory_unresolved','notice',advisoryUnavailable));
 if(unable)flags.push(flag('advisory_unchecked','notice',unable));
 if(concentration(advisoryScores))flags.push(flag('advisory_repetition','notice'));
 if(stage==='midyear'){
  const reviewFlags=planIssues(r,today);flags.push(...reviewFlags);
  if(r.reviewSession?.acknowledged===true){let valid=false;try{valid=report.valid({...row,stage:row.stage||stage,model_key:row.model_key||'teacher'});}catch{}if(!valid)flags.push(flag('review_integrity','verify'));}
  if(wf==='approved'&&(r.teacherRelease?.schema!==1||r.teacherRelease?.digest!==r.reviewSession?.digest))flags.push(flag('release_unverified','verify'));
 }else if(['submitted','approved'].includes(wf)&&!r.finalArchiveId)flags.push(flag('final_archive_unverified','verify'));
 if(!['draft','returned','submitted','approved'].includes(wf))flags.push(flag('workflow_unknown','verify'));
 if(['submitted','approved'].includes(wf)&&flags.some(f=>f.kind==='pending'))flags.push(flag('workflow_incomplete','verify'));
 const state=flags.some(f=>f.kind==='verify')?'verify':flags.some(f=>f.kind==='pending')?'pending':wf==='approved'?'approved':'ready';
 return {id:t.id,name:t.name,subject:t.subject,reviewer:t.reviewer,state,flags,workflow:wf,hasRecord:true,recordId:String(row.id||''),rated,advisoryCount:advisoryScores.length};
}
function build(dataset,rows,today){
 const year=normalizeYear(dataset.academicYear),stage=dataset.stage;
 const byTeacher=new Map(dataset.teachers.map(t=>[String(t.id),[]])),auditIds=new Map();
 for(const r of rows){const id=getRecordTeacher(r);if(!byTeacher.has(id)||!current(r,year,stage))continue;byTeacher.get(id).push(r);
  const recordId=String(r.id||'');if(recordId&&/^[A-Za-z0-9_-]{1,200}$/.test(recordId))auditIds.set(recordId,id);}
 const quality=dataset.teachers.map(t=>{const records=byTeacher.get(String(t.id))||[];return qualityFor(t,records.length===1&&!['duplicate','year_unknown','no_record'].includes(t.status)?records[0]:null,stage,today);});
 return {quality,auditIds};
}
const clip=(v,max)=>typeof v==='string'?v.slice(0,max):'';
async function audit(query,ids){
 if(!ids.size)return {status:'ok',events:[],limit:100};
 try{
  const keys=[...ids.keys()],events=[];
  for(let i=0;i<keys.length;i+=40){
   const list=keys.slice(i,i+40);const rows=await query('eval_audit_logs?record_id=in.('+list.map(encodeURIComponent).join(',')+')&select=id,record_id,action,actor_name,actor_role,created_at&order=created_at.desc&limit=100');
   if(!Array.isArray(rows))throw Error('invalid audit');
   for(const r of rows){const teacherId=ids.get(String(r.record_id));if(!teacherId||!Number.isFinite(Date.parse(r.created_at)))continue;events.push({teacherId,action:clip(r.action,70),actor:clip(r.actor_name,180),role:clip(r.actor_role,60),at:r.created_at});}
  }
  return {status:'ok',events:events.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,100),limit:100};
 }catch{return {status:'unavailable',events:[],limit:100};}
}
module.exports={build,qualityFor,planIssues,concentration,audit};

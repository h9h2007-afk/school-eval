// Read-only longitudinal projection, restricted to one verified Waed identity.
// No evidence file retrieval, signatures, signed links, advisory grades or private raw notes.
const {CRITERIA,normalizeYear,performanceBand,directory,assertTeacherScope,getRecordTeacher,scopeError}=require('./leadership-scope.cjs');
const review=require('./review-report.cjs'),growth=require('./professional-development.cjs'),impact=require('./professional-impact.cjs'),{finalId}=require('./final-continuity.cjs');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text=(v,n=600)=>typeof v==='string'?v.trim().slice(0,n):'';
const round=v=>Math.round(v*100)/100;
const date=v=>typeof v==='string'&&v.length<40&&Number.isFinite(Date.parse(v))?v:null;
function explicitYear(raw){
 const s=String(raw||'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
 const hits=s.match(/\b1[345]\d{2}\b/g)||[],year=normalizeYear(raw);
 return year&&hits.length>0&&hits.length<=2&&(hits.length===1||Number(hits[1])===Number(year)+1)?year:'';
}
const grade=v=>Number.isInteger(v)&&v>=1&&v<=5;
function scoresOf(r){
 const values=Object.fromEntries(CRITERIA.map(([id])=>[id,r.scores?.[id]]));
 return Object.values(values).every(grade)?values:null;
}
function exactPlan(row,scores){
 try{
  if(!review.valid(row))return false;
  const plan=row.record_json.reviewSession.plan;
  return CRITERIA.every(([id,,weight])=>{const found=plan.filter(p=>p?.id===id);return found.length===1&&found[0].weight===weight&&found[0].score===scores[id]&&grade(found[0].target)&&found[0].target>=scores[id];});
 }catch{return false;}
}
function verifiedFinal(row,group,teacher,year){
 const r=row.record_json,parents=group?.midyear||[],p=parents[0];
 if(parents.length!==1||row.id!==finalId(teacher,year)||r.finalParentRecordId!==p.id||!UUID.test(r.finalArchiveId||'')||!UUID.test(r.finalWaedEvaluationId||'')||!date(r.finalArchivedAt))return false;
 const baseline=r.midyearBaselines?.[year];
 return baseline?.schema===1&&baseline.teacherId===teacher&&baseline.year===year&&baseline.recordId===row.id&&Array.isArray(baseline.rows)&&baseline.rows.length===CRITERIA.length&&CRITERIA.every(([id,,weight])=>baseline.rows.filter(x=>x?.id===id&&x.weight===weight&&grade(x.score)).length===1);
}
function planProjection(row,today){
 const s=row.record_json.reviewSession,progress=growth.state(row),summary=growth.summary(row,today);
 if(!progress||!summary)return null;
 return {meetingDate:text(s.meetingDate,20),notes:Object.fromEntries(['strengths','improvements','recommendations','schoolSupport'].map(k=>[k,text(s.notes?.[k],2000)])),
  execution:{done:summary.done,total:summary.total,observed:summary.observed,overdue:summary.overdue,measurement:summary.measurement,measurementDue:summary.measurementDue||0},
  objectives:s.plan.map(p=>{const v=progress.entries[p.id],m=impact.read(v?.measurement),result=impact.result(m);
   return {id:p.id,target:p.target,due:text(p.due,20),practice:text(p.practice),peer:text(p.peer),training:text(p.training),indicator:text(p.indicator),support:text(p.support,300),
    done:['practice','peer','training'].filter(k=>v?.[k]==='done').length,qualitative:['observed','followup','unmeasured'].includes(v?.impact)?v.impact:'unmeasured',
    measurement:m?{unit:m.unit,baseline:m.baseline,target:m.target,latest:result.lastValue??null,status:result.status,count:result.count,lastDate:result.lastDate||null}:null};
  })};
}
function projectStage(rows,stage,group,teacher,year,today){
 if(!rows?.length)return {stage,status:'absent'};
 if(rows.length!==1)return {stage,status:'duplicate',count:rows.length};
 const row=rows[0],r=row.record_json||{},status=row.workflow_status;
 if(r.id!==row.id||r.stage&&r.stage!==stage||r.modelKey&&r.modelKey!=='teacher')return {stage,status:'unverified'};
 if(status!=='approved')return {stage,status:['draft','returned','submitted'].includes(status)?status:'unverified'};
 const scores=scoresOf(r),approvedAt=date(row.approved_at);
 if(!scores||!approvedAt||approvedAt.slice(0,10)>today||!(stage==='midyear'?exactPlan(row,scores):verifiedFinal(row,group,teacher,year)))return {stage,status:'unverified'};
 const weighted=round(CRITERIA.reduce((sum,[id,,w])=>sum+scores[id]*w/100,0)),stored=row.weighted_score;
 if(stored!==null&&stored!==undefined&&(!Number.isFinite(Number(stored))||Math.abs(Number(stored)-weighted)>.011))return {stage,status:'unverified'};
 const result={stage,status:'approved',approvedAt,subject:text(row.subject||r.subject,180),weighted,band:performanceBand(weighted,11,11),scores};
 if(stage==='midyear'){try{result.plan=planProjection(row,today);}catch{result.plan=null;}}
 return result;
}
function pair(a,b,kind){
 return {kind,stage:b.stage,fromYear:a.year,toYear:b.year,from:a.weighted,to:b.weighted,delta:round(b.weighted-a.weighted),
  elements:CRITERIA.map(([id])=>({id,from:a.scores[id],to:b.scores[id],delta:b.scores[id]-a.scores[id]}))};
}
function build(teacher,currentYear,rows,today){
 const grouped=new Map(),unknown={year:0,stage:0};const current=normalizeYear(currentYear);
 for(const row of rows){
  if(getRecordTeacher(row)!==teacher.id||row.model_key!=='teacher')continue;
  const y=explicitYear(row.record_json?.academicYear);
  if(!y||Number(y)>Number(current)){unknown.year++;continue;}
  if(!['midyear','final'].includes(row.stage)){unknown.stage++;continue;}
  if(!grouped.has(y))grouped.set(y,{midyear:[],final:[]});
  grouped.get(y)[row.stage].push(row);
 }
 const years=[...grouped.entries()].sort(([a],[b])=>b.localeCompare(a)).map(([year,g])=>({year,stages:['midyear','final'].map(stage=>projectStage(g[stage],stage,g,teacher.id,year,today))}));
 const compared=[];
 for(const stage of ['midyear','final']){
  const available=years.flatMap(y=>y.stages.filter(s=>s.stage===stage&&s.status==='approved').map(s=>({...s,year:y.year})));
  if(available.length>=2)compared.push(pair(available[1],available[0],'annual'));
 }
 // Same-year midyear to final is explicitly separate from comparisons across years.
 const within=years.find(y=>y.stages.every(s=>s.status==='approved'));
 if(within)compared.push(pair({...within.stages[0],year:within.year},{...within.stages[1],year:within.year},'within'));
 return {teacher:{id:teacher.id,name:teacher.name,subject:teacher.subject,reviewer:teacher.reviewer},academicYear:currentYear,asOf:today,criteria:CRITERIA.map(([id,title,weight])=>({id,title,weight})),years,unknown,comparisons:compared};
}
async function load(query,snapshot,role,id,today){
 const roster=directory(snapshot,role),allowed=new Set(roster.map(t=>t.id));
 assertTeacherScope(allowed,id);if(!UUID.test(id))throw scopeError('هوية المعلم غير صالحة.',400);
 const teacher=roster.find(t=>t.id===id);
 // Database query is already identity-filtered. Full stored JSON is used server-side
 // solely for validating the existing documented review digest; never return it.
 const rows=await query('eval_records?model_key=eq.teacher&record_json->>waedTeacherId=eq.'+encodeURIComponent(id)+'&select=id,stage,model_key,workflow_status,subject,weighted_score,approved_at,record_json&order=id.asc&limit=120');
 if(!Array.isArray(rows)||rows.length>=120)throw scopeError('تعذر التحقق من اكتمال السجل التاريخي؛ اطلب مراجعة الأرشيف.',503);
 return build(teacher,snapshot.year,rows,today);
}
module.exports={load,build,explicitYear,scoresOf};

const {CRITERIA,normalizeYear}=require('./leadership-scope.cjs');
const IDS=new Set(CRITERIA.map(x=>x[0]));
const valid=v=>Number.isInteger(v)&&v>=1&&v<=5;
const error=(message,status=409)=>Object.assign(new Error(message),{status});
function canEdit(row){const r=row?.record_json||{};return !!row&&row.model_key==='teacher'&&row.stage==='midyear'&&['draft','returned'].includes(row.workflow_status)&&!Object.values(r.reportSignatures||{}).some(Boolean)&&!r.reviewSession;}
function reconcile(row,incoming,teacher,year){
 if(!canEdit(row))throw error('السجل ليس مسودة قابلة للتعديل أو سبق توثيق المراجعة أو توقيعها.');
 const r=row.record_json||{},supplied=incoming?.scores;
 if(!teacher||r.waedTeacherId!==teacher.id||incoming.teacherId!==teacher.id||normalizeYear(r.academicYear)!==normalizeYear(year)||normalizeYear(incoming.academicYear)!==normalizeYear(year))throw error('تعذر مطابقة هوية المعلم أو العام الدراسي.');
 if(!supplied||typeof supplied!=='object'||Array.isArray(supplied)||Object.entries(supplied).some(([k,v])=>!IDS.has(k)||!valid(v)))throw error('درجات المسودة غير صالحة.',400);
 const base=incoming.baseScores&&typeof incoming.baseScores==='object'?incoming.baseScores:{},scores={...(r.scores||{})},conflicts=[],changedIds=[];
 for(const [id,local] of Object.entries(supplied)){
  const cloud=valid(scores[id])?scores[id]:null;
  if(cloud===local)continue;
  if(cloud===null||valid(base[id])&&base[id]===cloud){scores[id]=local;changedIds.push(id);}
  else conflicts.push({id,cloud,local});
 }
 const authoritative=typeof teacher.subject==='string'&&teacher.subject.trim()&&teacher.subject!=='غير محدد'?teacher.subject.trim():null;
 const subject=authoritative||r.subject||row.subject||'',name=teacher.name||r.name||row.teacher_name||'';
 const changed=changedIds.length>0||subject!==String(r.subject||'')||subject!==String(row.subject||'')||name!==String(r.name||'')||name!==String(row.teacher_name||'');
 const next={...r,scores,subject,name};delete next.draftScoreSyncBase;delete next.draftScoreSyncConflicts;
 return {next,changed,changedIds,conflicts,subjectSource:authoritative?(teacher.subjectSource==='manual'?'manual':'waed'):subject?'record':'missing'};
}
module.exports={valid,canEdit,reconcile};

// Read-only analysis of the current, scoped cloud records. Never returns quotes or file names.
const {CRITERIA,normalizeYear,getRecordTeacher}=require('./leadership-scope.cjs');
const engine=require('./advisory-engine.cjs');
const criteria=CRITERIA.map(([id,title,weight])=>({id,title,weight}));
const current=(r,year,stage)=>((r.model_key||r.record_json?.modelKey||'teacher')==='teacher')&&((r.stage||r.record_json?.stage||'midyear')===stage)&&normalizeYear(r.record_json?.academicYear)===year;
function build(dataset,rows){
 const year=normalizeYear(dataset.academicYear),stage=dataset.stage;
 const byId=new Map(dataset.teachers.map(t=>[String(t.id),[]]));
 const archived=new Set();
 for(const r of rows){const id=getRecordTeacher(r);if(!byId.has(id))continue;
  if(r.stage==='final'&&normalizeYear(r.record_json?.academicYear)===year&&r.record_json?.finalArchiveId&&r.record_json?.finalParentRecordId)archived.add(String(r.record_json.finalParentRecordId));
  if(current(r,year,stage))byId.get(id).push(r);
 }
 const result=dataset.teachers.map(t=>{
  const candidates=byId.get(String(t.id))||[];
  if(candidates.length!==1||['duplicate','year_unknown','no_record'].includes(t.status))return {id:String(t.id),status:t.status==='no_record'?'no_record':'identity_unverified',criteria:[]};
  const row=candidates[0],rec={...row.record_json,id:row.id,workflowStatus:row.workflow_status||row.record_json?.workflowStatus||'draft'};
  // The historical parent is never re-estimated when an archived successor exists.
  const isArchived=archived.has(String(row.id));
  if(isArchived)return {id:String(t.id),status:'archived',criteria:[]};
  return {id:String(t.id),status:'checked',criteria:criteria.map(c=>{
   try{const a=engine.currentAnalysis(rec,c),grade=engine.displayAdvisory(rec,a,c);return engine.fairnessAudit(rec,a,c,grade);}
   catch{return {id:c.id,status:'error',score:null,kind:'none',opportunity:null,levels:[]};}
  })};
 });
 return {status:'ready',stage,teachers:result};
}
module.exports={build};

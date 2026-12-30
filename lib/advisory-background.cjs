const {CRITERIA,normalizeYear,getRecordTeacher}=require('./leadership-scope.cjs');
const {frozen}=require('./advisory-sync.cjs');
const {cachedReconciliationWork,displayAdvisory,currentAnalysis}=require('./advisory-engine.cjs');
const {finalId}=require('./final-continuity.cjs');
const {safeEqual}=require('./leadership-scope.cjs');
const draftSync=require('./draft-sync.cjs');
const cronAuthorized=(header,secret)=>typeof secret==='string'&&secret.length>=32&&safeEqual(header,'Bearer '+secret);
const ids=CRITERIA.map(([id,title,weight])=>({id,title,weight}));
function reconcileRecord(record){
 const work=cachedReconciliationWork(record);
 if(!work.length)return {next:record,changed:0};
 const next={...record,aiAnalyses:{...record.aiAnalyses}};
 for(const {c,a,next:assessment} of work){
  const updated={...a,semanticAssessment:assessment};delete updated.semanticFailure;
  const estimate=displayAdvisory(next,updated,c);
  updated.suggestedScore=estimate?.score??null;
  updated.reason=estimate?.reason||updated.reason;
  updated.summary=String(a.summary||'').split('\n\nمبرر الدرجة الاسترشادية:')[0]+'\n\nمبرر الدرجة الاسترشادية: '+updated.reason+'\nتظل الدرجة الرسمية بيد المقوّم.';
  next.aiAnalyses[c.id]=updated;
 }
 return {next,changed:work.length};
}
// Every invocation is read-only unless a current, unique, unlocked cloud record
// has a provable correction. Optimistic concurrency never overwrites a newer row.
async function runBackground({query,snapshot,scope,now=()=>Date.now()}){
 const start=now(),year=normalizeYear(snapshot.year);
 if(!year||!(scope instanceof Set))throw Error('Invalid background scope');
 const stats={teachers:scope.size,records:0,cached:0,graded:0,changedRecords:0,changedCriteria:0,metadataChanged:0,locked:0,ambiguous:0,conflicts:0,errors:0,pending:0};
 const rows=await query('eval_records?select=id,stage,model_key,workflow_status,version,updated_at,teacher_name,subject,record_json&order=id.asc&limit=500');
 if(!Array.isArray(rows)||rows.length>=500)throw Error('Background record safety limit exceeded');
 const scoped=rows.filter(row=>scope.has(getRecordTeacher(row))&&row.model_key==='teacher');
 const archived=new Set(scoped.filter(row=>row.stage==='final').map(row=>row.record_json?.finalParentRecordId).filter(Boolean));
 const key=row=>getRecordTeacher(row)+'|'+row.stage;
 const groups=new Map();
 for(const row of scoped){const y=normalizeYear(row.record_json?.academicYear);if(y&&y!==year)continue;const k=key(row);groups.set(k,(groups.get(k)||0)+1);}
 for(const row of scoped){
  const record=row.record_json||{},y=normalizeYear(record.academicYear);if(y!==year)continue;
  stats.records++;
  if(groups.get(key(row))!==1||!['midyear','final'].includes(row.stage)||record.id!==row.id||record.stage!==row.stage){stats.ambiguous++;continue;}
  const r={...record,workflowStatus:row.workflow_status};
  const analyses=ids.map(c=>[c,currentAnalysis(r,c)]).filter(([,a])=>a?.results?.some(x=>x.ok===true&&x.visual===true));
  stats.cached+=analyses.length;
  if(!['draft','returned'].includes(row.workflow_status)||frozen(record)||frozen(r)||archived.has(row.id)||record.autoEvidence?.state==='reading'||['queued','running','waiting'].includes(record.advisoryQueue?.state)){stats.locked++;continue;}
  for(const [c,a] of analyses)if(displayAdvisory(r,a,c)?.score!=null)stats.graded++;
  if(now()-start>45000){stats.pending++;continue;}
  try{
   const {next,changed}=reconcileRecord(r);
   const teacher=(snapshot.roster||[]).find(t=>t.id===getRecordTeacher(row));
   const meta=teacher&&draftSync.canEdit(row)?draftSync.reconcile(row,{teacherId:teacher.id,academicYear:record.academicYear,scores:{}},teacher,snapshot.year):null;
   if(!changed&&!meta?.changed)continue;
   // The final may have been created since the initial snapshot.
   if(row.stage==='midyear'){
    const final=await query('eval_records?id=eq.'+encodeURIComponent(finalId(getRecordTeacher(row),year))+'&select=id,record_json&limit=1');
    if(!Array.isArray(final))throw Error('Invalid archive lookup');
    if(final[0]?.record_json?.finalParentRecordId===row.id){stats.locked++;continue;}
   }
   if(!Number.isSafeInteger(row.version)||row.version<1||!row.updated_at){stats.conflicts++;continue;}
   const version=row.version+1;
   const body={record_json:{...record,...(meta?.changed?{name:meta.next.name,subject:meta.next.subject}:{}),aiAnalyses:next.aiAnalyses,version},...(meta?.changed?{teacher_name:meta.next.name,subject:meta.next.subject}:{}),version,last_modified_by:'المزامنة السحابية الآلية',last_modified_role:'system'};
   const saved=await query('eval_records?id=eq.'+encodeURIComponent(row.id)+'&version=eq.'+row.version+'&workflow_status=eq.'+encodeURIComponent(row.workflow_status)+'&updated_at=eq.'+encodeURIComponent(row.updated_at),{method:'PATCH',body:JSON.stringify(body)});
   if(!Array.isArray(saved)||saved.length!==1){stats.conflicts++;continue;}
   stats.changedRecords++;stats.changedCriteria+=changed;if(meta?.changed)stats.metadataChanged++;
  }catch(_){stats.errors++;}
 }
 return stats;
}
module.exports={reconcileRecord,runBackground,cronAuthorized};


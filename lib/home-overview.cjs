// One verified directory and one evaluation read per home snapshot.
// Independent metadata sources may fail without hiding the rest of the school.
const {leadershipDataset,directory,scopeError}=require('./leadership-scope.cjs');
const professional=require('./professional-development.cjs');
const workspace=require('./review-workspace.cjs');
const learning=require('./professional-learning.cjs');
const followup=require('./weekly-followup.cjs');
const isolate=async fn=>{try{return {status:'ready',data:await fn()}}catch{return {status:'unavailable'}}};
async function load(query,snapshot,actor,now=new Date()){
 // Validate role/assignment before any record or school settings lookups.
 directory(snapshot,actor.role);
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const records=query('eval_records?select=id,stage,model_key,workflow_status,rating_band,version,record_json&order=updated_at.desc&limit=500');
 const metadata=Promise.all([isolate(()=>workspace.load(query,snapshot,actor)),isolate(()=>learning.load(query,snapshot,actor)),isolate(()=>followup.load(query,snapshot,actor))]);
 const rows=await records;
 if(!Array.isArray(rows)||rows.length>=500)throw scopeError('تعذر التحقق من جميع سجلات التقويم الحالية.',503);
 const leadership=leadershipDataset(snapshot,actor.role,rows,'midyear');
 const growth=await isolate(()=>({academicYear:snapshot.year,asOf:today,scope:actor.role,teachers:professional.dashboard(snapshot,actor.role,rows,today)}));
 const [review,programs,log]=await metadata;
 return {schema:1,leadership,sources:{growth,workspace:review,learning:programs,followup:log},checkedAt:now.toISOString()};
}
module.exports={load};


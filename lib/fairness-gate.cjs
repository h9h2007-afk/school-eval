const crypto=require('node:crypto');
const engine=require('./advisory-engine.cjs');
const {CRITERIA}=require('./leadership-scope.cjs');
const assurance=require('../fairness-assurance.js');
const criteria=CRITERIA.map(([id,title])=>({id,title}));
function check(row){
 const r={...row.record_json,id:row.id,workflowStatus:row.workflow_status||row.record_json?.workflowStatus||'draft'};
 const audit=criteria.map(c=>{try{const a=engine.currentAnalysis(r,c);return engine.fairnessAudit(r,a,c,engine.displayAdvisory(r,a,c));}catch{return {id:c.id,status:'error'};}});
 const scores=Object.fromEntries(criteria.map(c=>[c.id,Number(r.scores?.[c.id])]));
 const m=assurance.assess(criteria,scores,audit,r.reviewSession?.acknowledged===true);
 const version=Number(row.version),fingerprint=crypto.createHash('sha256').update(JSON.stringify([String(row.id),version,m])).digest('hex');
 return {...m,version,fingerprint};
}
function verify(row,input,actor,now=new Date()){
 const m=check(row),fail=message=>{throw Object.assign(Error(message),{status:409});};
 if(!m.reviewed)fail('وثّق المراجعة مع المعلم قبل فحص العدالة والانتقال.');
 if(m.missing)fail('أكمل الدرجات اليدوية لجميع العناصر بعد المراجعة.');
 if(input?.acknowledged!==true||input.version!==m.version||input.fingerprint!==m.fingerprint)fail('فحص العدالة غير مؤكد أو تغير السجل؛ أعد الفحص من النسخة السحابية الحالية.');
 const reason=typeof input.reason==='string'?input.reason.trim():'';
 if(m.flagged&&(reason.length<10||reason.length>2000))fail('اكتب مبررًا مهنيًا يغطي العناصر التي تحتاج مراجعة (١٠–٢٠٠٠ حرف).');
 return {schema:1,version:m.version,fingerprint:m.fingerprint,actor:String(actor.name||'').slice(0,200),role:String(actor.role||''),at:now.toISOString(),reason:m.flagged?reason:'',flagged:m.rows.filter(r=>r.flags.length).map(r=>({id:r.id,flags:r.flags}))};
}
module.exports={check,verify};

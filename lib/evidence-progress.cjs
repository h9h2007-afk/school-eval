// Read only Waed evidence manifest metadata; never download files or infer grades.
const {CRITERIA,normalizeYear}=require('./leadership-scope.cjs');
const norm=s=>String(s||'').replace(/[\u064b-\u065f\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,' ').trim();
const aliases=new Map(CRITERIA.flatMap(([id,title])=>[[id,id],[norm(title),id]]));
for(const [name,id] of [['إعداد وتنفيذ خطة التعلم','c_lesson_plan'],['توظيف تقنيات ووسائل التعلم المناسبة','c_tech'],['تهيئة بيئة تعليمية','c_environment']])aliases.set(norm(name),id);
function unknown(id){return {id,status:'unknown',covered:null,fileCount:null,referenceCount:null,missing:[],checkedAt:new Date().toISOString()};}
function summarize(id,body,year,expected){
 if(!body||body.ok===false||body.success===false||body.error||String(body.teacher?.id||'')!==id||!Array.isArray(body.items)||body.academicYear&&normalizeYear(body.academicYear)!==normalizeYear(year))return unknown(id);
 const covered=new Set(),ids=new Set();let files=0,refs=0,unmatched=0,latest='';
 const observe=f=>{const date=String(f.updated_at||f.updatedAt||f.created_at||f.createdAt||'');if(/^\d{4}-\d{2}-\d{2}T/.test(date)&&Number.isFinite(Date.parse(date))&&(!latest||Date.parse(date)>Date.parse(latest)))latest=date;};
 for(const g of body.items){
  if(!Array.isArray(g?.files)||body.schema===2&&!Array.isArray(g.references))return unknown(id);
  const cid=aliases.get(String(g.criterionId||g.criterion_id||g.id||''))||aliases.get(norm(g.criterionTitle||g.criterion_title||g.title||g.name));
  for(const f of g.files){
   if(!f||typeof f!=='object')return unknown(id);
   const key=String(f.id||f.evidenceId||f.evidence_id||'').trim();
   if(!key||ids.has(key))return unknown(id);ids.add(key);files++;observe(f);
   const own=aliases.get(String(f.criterionId||f.criterion_id||''))||aliases.get(norm(f.criterionTitle||f.criterion_title));
   if(own||cid)covered.add(own||cid);else unmatched++;
  }
  for(const f of g.references||[]){
   const key=String(f?.id||'').trim();if(!key||ids.has(key))return unknown(id);ids.add(key);refs++;observe(f);
  }
 }
 if(body.schema===2){const s=body.evidenceSummary;if(!s||!['total','fileCount','referenceCount','unavailableCount'].every(k=>Number.isInteger(s[k])&&s[k]>=0)||s.total!==s.fileCount+s.referenceCount+s.unavailableCount||s.fileCount!==files||s.referenceCount!==refs||s.unavailableCount||expected!=null&&expected!==s.total)return unknown(id);}
 else if(expected==null||expected!==files+refs)return unknown(id);
 const missing=CRITERIA.filter(([cid])=>!covered.has(cid)).map(([cid])=>cid);
 return {id,status:covered.size===CRITERIA.length?'complete':files||refs?'partial':'empty',covered:covered.size,fileCount:files,referenceCount:refs,unmatched,missing,lastUploadAt:latest||null,checkedAt:new Date().toISOString()};
}
module.exports={summarize,unknown};

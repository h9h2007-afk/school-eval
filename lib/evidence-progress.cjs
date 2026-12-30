// Read only Waed evidence manifest metadata; never download files or infer grades.
const {CRITERIA,normalizeYear}=require('./leadership-scope.cjs');
const norm=s=>String(s||'').replace(/[\u064b-\u065f\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,' ').trim();
const aliases=new Map(CRITERIA.flatMap(([id,title])=>[[id,id],[norm(title),id]]));
for(const [name,id] of [['إعداد وتنفيذ خطة التعلم','c_lesson_plan'],['توظيف تقنيات ووسائل التعلم المناسبة','c_tech'],['تهيئة بيئة تعليمية','c_environment']])aliases.set(norm(name),id);
function unknown(id,reason='manifest_invalid',expected=null){return {id,status:'unknown',covered:null,fileCount:null,referenceCount:null,missing:[],reason,reportedTotal:Number.isInteger(expected)&&expected>=0?expected:null,checkedAt:new Date().toISOString()};}
// Older and schema-2 versions of the official bridge provide only a signed
// storage URL, not an evidence ID. Deduplicate on its stable object pathname
// (never the expiring query token), without downloading or returning the URL.
function fileIdentity(f,origin){
 const id=String(f.id||f.evidenceId||f.evidence_id||'').trim();
 if(id)return 'id:'+id;
 try{
  const u=new URL(String(f.signedUrl||f.sourceUrl||f.url||''));
  const prefix='/storage/v1/object/sign/teacher-review-evidence/';
  if(u.protocol!=='https:'||u.username||u.password||!u.pathname.startsWith(prefix)||u.pathname.length<=prefix.length||origin&&u.origin!==origin)return '';
  return 'storage:'+u.origin+decodeURIComponent(u.pathname);
 }catch{return '';}
}
function summarize(id,body,year,expected,origin,groups=Object.create(null)){
 if(!body||body.ok===false||body.success===false||body.error)return unknown(id,'bridge_unavailable',expected);
 if(String(body.teacher?.id||'')!==id||body.academicYear&&normalizeYear(body.academicYear)!==normalizeYear(year))return unknown(id,'identity_mismatch',expected);
 if(!Array.isArray(body.items))return unknown(id,'manifest_invalid',expected);
 const covered=new Set(),ids=new Set();let files=0,refs=0,rawFiles=0,rawRefs=0,unmatched=0,limited=false,latest='';
 const observe=f=>{const date=String(f.updated_at||f.updatedAt||f.created_at||f.createdAt||'');if(/^\d{4}-\d{2}-\d{2}T/.test(date)&&Number.isFinite(Date.parse(date))&&(!latest||Date.parse(date)>Date.parse(latest)))latest=date;};
 for(const g of body.items){
  if(!Array.isArray(g?.files)||body.schema===2&&!Array.isArray(g.references)){limited=true;continue;}
  const cid=aliases.get(String(g.criterionId||g.criterion_id||g.id||''))||aliases.get(norm(g.criterionTitle||g.criterion_title||g.title||g.name));
  for(const f of g.files){
   rawFiles++;
   if(!f||typeof f!=='object'){limited=true;continue;}
   const identity=fileIdentity(f,origin);
   const own=aliases.get(String(f.criterionId||f.criterion_id||''))||aliases.get(norm(f.criterionTitle||f.criterion_title)),criterion=own||cid;
   // An existing object can legitimately be attached to several criteria.
   // Reject only a duplicate entry in the same group or duplicate explicit ID.
   const key=identity?.startsWith('storage:')?String(criterion||'unclassified')+'|'+identity:identity;
   if(!key||ids.has(key)){limited=true;continue;}
   ids.add(key);files++;observe(f);if(criterion){covered.add(criterion);(groups[criterion]??=[]).push(f);}else unmatched++;
  }
  for(const f of g.references||[]){
   rawRefs++;const raw=String(f?.id||'').trim(),key=raw?'id:'+raw:'';
   if(!key||ids.has(key)){limited=true;continue;}ids.add(key);refs++;observe(f);
  }
 }
 limited=limited||unmatched>0;
 if(body.schema===2){
  const s=body.evidenceSummary;
  if(!s||!['total','fileCount','referenceCount','unavailableCount'].every(k=>Number.isInteger(s[k])&&s[k]>=0)||s.total!==s.fileCount+s.referenceCount+s.unavailableCount)return unknown(id,'manifest_invalid',expected);
  limited=limited||s.fileCount!==rawFiles||s.referenceCount!==rawRefs||s.unavailableCount>0||expected!=null&&expected!==s.total;
 }else limited=limited||expected==null||expected!==rawFiles+rawRefs;
 if(limited&&!files&&!refs)return unknown(id,'metadata_incomplete',expected);
 const unconfirmed=CRITERIA.filter(([cid])=>!covered.has(cid)).map(([cid])=>cid);
 const criterionCounts=Object.fromEntries(CRITERIA.map(([cid])=>[cid,groups[cid]?.length||0]));
 const inventory=require('./waed-inventory.cjs').index(groups,Object.keys(criterionCounts));
 return {id,criterionCounts,inventory,status:covered.size===CRITERIA.length?'complete':files||refs?'partial':'empty',covered:covered.size,fileCount:files,referenceCount:refs,unmatched,limited,reportedTotal:Number.isInteger(expected)?expected:null,missing:limited?[]:unconfirmed,unconfirmed:limited?unconfirmed:[],lastUploadAt:latest||null,checkedAt:new Date().toISOString()};
}
module.exports={summarize,unknown};


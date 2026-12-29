// Only an authoritative Waed manifest may admit new attachments to existing
// editable records. Never remove existing evidence or write official grades.
const scope=require('./leadership-scope.cjs');
const sync=require('./advisory-sync.cjs');
const inc=require('../evidence-incremental.js');
const norm=x=>String(x||'').replace(/[\u064b-\u065f\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,' ').trim();
const alias=new Map(scope.CRITERIA.flatMap(([id,title])=>[[id,id],[norm(title),id]]));
for(const [name,id] of [['إعداد وتنفيذ خطة التعلم','c_lesson_plan'],['توظيف تقنيات ووسائل التعلم المناسبة','c_tech'],['تهيئة بيئة تعليمية','c_environment']])alias.set(norm(name),id);
const criterion=g=>alias.get(String(g?.criterionId||g?.criterion_id||g?.id||''))||alias.get(norm(g?.criterionTitle||g?.criterion_title||g?.title||g?.name));
const fid=f=>String(f?.evidenceId||f?.evidence_id||f?.id||'').trim();
const fname=f=>String(f?.title||f?.name||f?.fileName||f?.file_name||'').trim();
function plan(existing,incoming,manifest,year){
 if(!existing||sync.frozen(existing)||existing.reviewSession?.acknowledged||existing.stage!=='midyear'||incoming.stage!=='midyear'||existing.id!==incoming.id||existing.waedTeacherId!==incoming.waedTeacherId||manifest?.ok===false||manifest?.success===false||String(manifest?.teacher?.id||'')!==incoming.waedTeacherId||!Array.isArray(manifest.items)||manifest.academicYear&&scope.normalizeYear(manifest.academicYear)!==scope.normalizeYear(year))return {next:existing,changed:0};
 const map=new Map(),duplicates=new Set();
 for(const g of manifest.items)for(const f of Array.isArray(g.files)?g.files:[]){
  const id=fid(f);if(!id)continue;if(map.has(id))duplicates.add(id);map.set(id,{cid:criterion({...g,...(f.criterionId?{criterionId:f.criterionId}:{})}),name:fname(f),raw:f});
 }
 const next={...existing,attachments:{...existing.attachments},aiAnalyses:{...existing.aiAnalyses}};
 let changed=0;
 for(const [cid,files] of Object.entries(incoming.attachments||{})){
  const old=existing.attachments?.[cid]||[];
  if(sync.fileKey(old)===sync.fileKey(files))continue;
  const oldMap=new Map(old.map(f=>[fid(f),f])),newSet=new Set(files.map(fid));
  if(oldMap.has('')||newSet.has('')||oldMap.size!==old.length||newSet.size!==files.length||old.some(f=>!newSet.has(fid(f))))continue;
  // Old and new IDs must remain in the same official criterion. No renames,
  // changes of identity, unclassified links or silent deletions.
  if(!files.every(f=>{const m=map.get(fid(f)),o=oldMap.get(fid(f));return m&&!duplicates.has(fid(f))&&m.cid===cid&&m.name===f.name&&(!o||o.name===f.name&&inc.same(o,f));}))continue;
  const complete=files.map(f=>oldMap.get(fid(f))||f);
  next.attachments[cid]=complete;
  const r=inc.reconcile(old,complete,existing.aiAnalyses?.[cid]);if(r.analysis)next.aiAnalyses[cid]=r.analysis;else delete next.aiAnalyses[cid];
  changed++;
 }
 return {next,changed};
}
module.exports={plan};

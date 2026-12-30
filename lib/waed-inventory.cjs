// Metadata only. Signed access tokens and source names stay out of the dashboard.
const {createHash}=require('node:crypto');
const str=x=>String(x??'').trim();
const id=f=>str(f.evidenceId||f.evidence_id||f.id);
function object(f,origin){
 try{
  const u=new URL(f.signedUrl||f.sourceUrl||f.url),prefix='/storage/v1/object/sign/teacher-review-evidence/';
  if(u.protocol!=='https:'||u.username||u.password||origin&&origin!==u.origin||!u.pathname.startsWith(prefix)||u.pathname.length<=prefix.length)return '';
  return u.origin+decodeURIComponent(u.pathname);
 }catch{return '';}
}
const digest=f=>str(f.sha256||f.digest||f.checksum);
const revision=f=>str(f.revision||f.version||f.updated_at||f.updatedAt);
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function signature(files){
 const keys=files.map(f=>f&&(id(f)?'id:'+id(f):object(f)));
 return keys.every(Boolean)&&new Set(keys).size===keys.length?hash(keys.sort()):null;
}
function index(groups,ids){
 return Object.fromEntries(ids.map(cid=>[cid,signature(groups?.[cid]||[])]));
}
function append(record,groups,origin){
 const next={...record,attachments:{...record.attachments},aiAnalyses:{...record.aiAnalyses}},changes={},blocked=[];
 for(const [cid,files] of Object.entries(groups)){
  const old=record.attachments?.[cid]||[],a=record.aiAnalyses?.[cid];
  if(!files.length||files.length<=old.length)continue;
  const maybe=(f,g)=>!!(id(f)&&id(f)===id(g)||object(f)&&object(f)===object(g,origin));
  const matched=new Set();
  const name=f=>str(f.title||f.name||f.fileName||f.file_name);
  const mime=f=>str(f.mimeType||f.mime_type).toLowerCase(),size=f=>Number(f.sizeBytes||f.size_bytes||0);
  // Use legacy titles only to exclude already represented rows from additions.
  // Never bind a new ID or a reading to the legacy row.
  const legacy=(f,g)=>!id(f)&&!object(f)&&name(f)&&name(f)===name(g)&&
    old.filter(x=>name(x)===name(f)).length===1&&files.filter(x=>name(x)===name(f)).length===1&&
    (!mime(f)||!mime(g)||mime(f)===mime(g))&&(!size(f)||!size(g)||size(f)===size(g));
  const ok=old.every(f=>{
   const found=files.filter(g=>maybe(f,g)||legacy(f,g));if(found.length!==1||matched.has(found[0]))return false;
   const g=found[0];matched.add(g);
   return !(id(f)&&id(g)&&id(f)!==id(g)||object(f)&&object(f)!==object(g,origin)||digest(f)&&digest(f)!==digest(g)||revision(f)&&revision(f)!==revision(g));
  });
  const fresh=files.filter(f=>!matched.has(f));
  if(!ok||!signature(files)||!fresh.length||new Set(files.map(f=>object(f,origin))).size!==files.length||
     files.some(f=>!object(f,origin)||f.teacherId&&String(f.teacherId)!==record.waedTeacherId)||
     fresh.some(f=>(record.unmatchedEvidence||[]).some(g=>maybe(g,f)||name(g)===name(f)))||
     (a&&(!Array.isArray(a.results)||a.totalEvidence!==old.length||a.results.length!==old.length||a.results.some((v,i)=>v?.name!==(old[i].name||'شاهد '+(i+1)))))){
    blocked.push(cid);continue;
  }
  const additions=fresh.map((f,i)=>({name:str(f.title||f.name||f.fileName||f.file_name)||'شاهد '+(old.length+i+1),teacherId:record.waedTeacherId,evidenceId:id(f),sourceUrl:new URL(f.signedUrl||f.sourceUrl||f.url).origin+new URL(f.signedUrl||f.sourceUrl||f.url).pathname,storagePath:str(f.storagePath||f.storage_path||f.path),sizeBytes:Number(f.sizeBytes||f.size_bytes)||0,mimeType:str(f.mimeType||f.mime_type),digest:digest(f),revision:revision(f)}));
  next.attachments[cid]=old.concat(additions);
  if(a)next.aiAnalyses[cid]=require('../evidence-incremental.js').resumable(next.attachments[cid],a,[]);
  changes[cid]=additions;
 }
 return {next,changes,blocked};
}
module.exports={index,append,signature};

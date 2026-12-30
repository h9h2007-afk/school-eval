// Pure, conservative per-witness cache reconciliation. No network or grade writes.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.EvidenceIncremental=api;})(typeof globalThis==='object'?globalThis:this,function(){
 const str=x=>String(x??'').trim();
 const name=(f,i)=>f?.name||('شاهد '+(i+1));
 const pending=(f,i)=>({name:name(f,i),ok:false,visual:false,pending:true,summary:'شاهد جديد أو متغير بانتظار القراءة'});
 function objectKey(f){
  try{
   const u=new URL(f.sourceUrl||f.signedUrl||f.signed_url||f.fileUrl||f.url);
   const prefix='/storage/v1/object/sign/teacher-review-evidence/';
   if(u.protocol==='https:'&&!u.username&&!u.password&&u.pathname.startsWith(prefix)&&u.pathname.length>prefix.length)return u.origin+u.pathname;
  }catch{}
  return '';
 }
 const key=f=>str(f?.evidenceId)?'id:'+str(f.evidenceId):objectKey(f);

 const fields=['storagePath','revision','digest','sizeBytes','mimeType','origin','extractedText'];
 // Waed IDs, not names, establish identity. Known metadata differences invalidate
 // the match. Stable Waed IDs are used for legacy files without revision metadata.
 function same(a,b){
  if(!key(a)||key(a)!==key(b)||str(a.name)!==str(b.name))return false;
  if(a.teacherId&&b.teacherId&&String(a.teacherId)!==String(b.teacherId))return false;
  if(objectKey(a)&&objectKey(b)&&objectKey(a)!==objectKey(b))return false;
  for(const k of fields){
   const av=str(a[k]),bv=str(b[k]);
   if(av&&bv&&av!==bv)return false;
  }
  return true;
 }
 function counts(files,results){return {totalEvidence:files.length,visualCount:results.filter(x=>x.ok&&x.visual).length,textCount:results.filter(x=>x.ok&&!x.visual).length,failedCount:results.filter(x=>!x.ok&&!x.pending).length};}
 function analysis(files,results){
  const c=counts(files,results);
  return {mode:c.visualCount?'vision':'text_or_meta',...c,results,summary:'القراءات المحفوظة: '+(c.visualCount+c.textCount)+' من '+files.length+'؛ الشواهد الجديدة بانتظار القراءة والتقدير.',suggestedScore:null,reason:'تغيّرت مجموعة الشواهد؛ يلزم استكمال القراءة والتقدير الاسترشادي.',checks:[],auditInput:null,semanticAssessment:null,auditVersion:4,at:new Date().toISOString()};
 }
 function reconcile(oldFiles=[],newFiles=[],oldAnalysis=null){
  const oldValid=!!oldFiles.length&&oldAnalysis?.totalEvidence===oldFiles.length&&Array.isArray(oldAnalysis.results)&&oldAnalysis.results.length===oldFiles.length&&oldAnalysis.results.every((r,i)=>r?.name===name(oldFiles[i],i));
  if(!newFiles.length)return {analysis:null,retained:0,pending:0,changed:!!oldFiles.length};
  const oldCounts=new Map(),newCounts=new Map();
  for(const f of oldFiles)oldCounts.set(key(f),(oldCounts.get(key(f))||0)+1);
  for(const f of newFiles)newCounts.set(key(f),(newCounts.get(key(f))||0)+1);
  const matches=newFiles.map(f=>oldFiles.findIndex(o=>!!key(f)&&oldCounts.get(key(f))===1&&newCounts.get(key(f))===1&&same(o,f)));
  const unchanged=oldFiles.length===newFiles.length&&matches.every((i,j)=>i===j);
  if(unchanged&&oldValid)return {analysis:oldAnalysis,retained:oldAnalysis.results.filter(x=>x.ok).length,pending:oldAnalysis.results.filter(x=>x.pending).length,changed:false};
  const results=newFiles.map((f,i)=>oldValid&&matches[i]>=0?{...oldAnalysis.results[matches[i]],name:name(f,i)}:pending(f,i));
  return {analysis:analysis(newFiles,results),retained:results.filter(x=>x.ok).length,pending:results.filter(x=>x.pending).length,changed:!unchanged};
 }
 function indexes(files,a,newOnly=false){return files.map((_,i)=>i).filter(i=>a?.results?.[i]?.ok!==true&&(!newOnly||!a||a.results[i]?.pending===true));}
 function resumable(files,previous,done){return analysis(files,files.map((f,i)=>done[i]||previous?.results?.[i]||pending(f,i)));}
 return {same,reconcile,indexes,resumable};
});


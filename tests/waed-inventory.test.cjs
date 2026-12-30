const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const scope=require('../lib/leadership-scope.cjs'),inv=require('../lib/waed-inventory.cjs'),progress=require('../lib/evidence-progress.cjs');
const ids=scope.CRITERIA.map(x=>x[0]),origin='https://example.org',year='1448',teacherId='t';
const file=i=>({name:'ملف'+i,sourceUrl:origin+'/storage/v1/object/sign/teacher-review-evidence/'+i+'?token=secret'});
const files=Array.from({length:23},(_,i)=>file(i));
const before=Object.fromEntries(ids.map((id,i)=>[id,i===10?[]:[files[i],...(i<4?[files[i+10]]:[])]]));
const items=ids.map((id,i)=>({criterionId:id,files:[...before[id],...(i<8?[files[14+i]]:i===10?[files[22]]:[])]}));
const manifest={teacher:{id:teacherId},academicYear:year,items};
const groups={},live=progress.summarize(teacherId,manifest,year,23,origin,groups);
const record={waedTeacherId:teacherId,academicYear:year,attachments:before,scores:{c_duties:4},aiAnalyses:Object.fromEntries(ids.slice(0,10).map(id=>[id,{totalEvidence:before[id].length,results:before[id].map(x=>({name:x.name,ok:true,visual:true,summary:'محفوظ'}))}]))};
const s=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const compare=new Function(s.slice(s.indexOf('    function waedInventoryChanges'),s.indexOf('    function inventoryEditable'))+'return waedInventoryChanges')();
const d={criteria:ids.map(id=>({id,title:id}))},t={savedEvidenceCount:Object.fromEntries(ids.map(id=>[id,before[id].length])),savedInventory:inv.index(before,ids)};
test('23 vs 14 attachments and one uncovered criterion',()=>{
 assert.equal(live.covered,11);assert.equal(live.fileCount,23);assert.equal(compare(d,t,live).length,9);
 assert.equal(compare(d,t,live).at(-1).id,'c_assessment');assert(!JSON.stringify(live).includes('secret'));
});
test('append only new, preserve readings and official grades, repeat is a no-op',()=>{
 const baseline=JSON.stringify(record),{next,changes}=inv.append(record,groups,origin);
 assert.equal(JSON.stringify(record),baseline);assert.deepEqual(next.scores,record.scores);assert.equal(Object.values(changes).flat().length,9);
 assert.equal(Object.values(next.aiAnalyses).flatMap(x=>x.results).filter(x=>x.ok).length,14);
 assert(!JSON.stringify(changes).includes('secret'));assert.equal(Object.keys(inv.append(next,groups,origin).changes).length,0);
});
test('signed link rotation does not change identity',()=>assert.equal(inv.signature([file(0)]),inv.signature([{...file(0),sourceUrl:file(0).sourceUrl.split('?')[0]+'?token=next'}])));
test('equal counts do not hide substitutions',()=>{const keys={...t.savedInventory,c_plc:inv.signature([file(77),file(78)])};assert.equal(compare(d,t,{...live,inventory:keys,criterionCounts:t.savedEvidenceCount})[0].id,'c_plc')});
test('wrong year, wrong teacher, uncertain totals never qualify',()=>{
 for(const p of [progress.summarize('w',manifest,year,23,origin),progress.summarize(teacherId,manifest,'1449',23,origin),progress.summarize(teacherId,manifest,year,24,origin)])assert.equal(compare(d,t,p),null);
});
test('foreign origin, missing old file, duplicate or stale version blocked',()=>{
 for(const files of [[file(2),file(10),file(11)],[file(0),file(10),file(10)],[file(0),file(10),{...file(8),sourceUrl:'https://example.com/file'}]])assert.equal(inv.append(record,{c_duties:files},origin).blocked[0],'c_duties');
 const old={...record,attachments:{c_duties:[{...file(0),revision:'1'}]},aiAnalyses:{}};
 assert.equal(inv.append(old,{c_duties:[{...file(0),revision:'2'},file(1)]},origin).blocked.length,1);
});
test('cloud action cannot change approved, out-of-scope, stale, duplicate or archived records',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../api/cloud.js'),'utf8');
 const start=source.indexOf("    if(action==='append_waed_inventory')"),end=source.indexOf("    if(action==='sync_draft_scores')",start);
 assert(start>0&&end>start);
 let calls=0;
 const run=new Function('opts','scope',`return (async()=>{
 const action='append_waed_inventory',body={teacherId:'t',recordId:'r',academicYear:'1448',version:1},cfg={},session={role:'student_vp'},specialtySnapshot=async()=>({year:'1448'}),teacherScopeIds=()=>new Set(opts.out?[]:['t']),{normalizeYear,getRecordTeacher,assertTeacherScope}=scope;
 const row={id:'r',record_json:{academicYear:'1448',waedTeacherId:'t'},version:opts.stale?2:1},sbFetch=async()=>opts.duplicate?[row,row]:[row],draftSync={canEdit:()=>!opts.locked},durable={active:()=>false},parentIsArchived=async()=>opts.archive,res={status:n=>({json:()=>n})},fetch=()=>{throw Error('unexpected fetch')};
 `+source.slice(start,end)+'})()');
 for(const opt of [{locked:true},{archive:true},{duplicate:true},{stale:true}])assert.equal(await run(opt,scope),409);
 await assert.rejects(run({out:true},scope));
});
test('a legacy unique filename only excludes an existing row, never relinks its analysis',()=>{
 const old={name:'ملف0',sizeBytes:100},one={...file(0),sizeBytes:100};
 const r={attachments:{c_plc:[old]},aiAnalyses:{c_plc:{totalEvidence:1,results:[{name:old.name,ok:true}]}}};
 const p=inv.append(r,{c_plc:[one,file(1)]},origin);
 assert.equal(p.changes.c_plc.length,1);assert.equal(p.next.attachments.c_plc[0],old);assert.equal(p.next.aiAnalyses.c_plc.results[0].ok,true);
 for(const files of [[one,{...file(1),name:old.name}],[{...one,sizeBytes:200},file(1)]])assert.equal(inv.append(r,{c_plc:files},origin).blocked.length,1);
});
test('year-scoped bridge can omit echo but never supply conflicting year; compare and swap updates only attachments and cache',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../api/cloud.js'),'utf8');
 const start=source.indexOf("    if(action==='append_waed_inventory')"),end=source.indexOf("    if(action==='sync_draft_scores')",start);
 const run=new Function('scope','waedInventory','waedProgress','manifest','record','inventory','saved',`return (async()=>{
 const action='append_waed_inventory',body={teacherId:'t',recordId:'r',academicYear:'1448',version:1,expected:23,inventory},cfg={},session={role:'student_vp'},academicYear=()=>'1448',specialtySnapshot=async()=>({year:'1448'}),teacherScopeIds=()=>new Set(['t']),{normalizeYear,getRecordTeacher,assertTeacherScope}=scope,leadershipScope=scope;
 const row={id:'r',record_json:record,version:1,workflow_status:'draft'},sbFetch=async(cfg,path,opt)=>{if(opt){saved.push(JSON.parse(opt.body));}return [row]},draftSync={canEdit:()=>true},durable={active:()=>false},parentIsArchived=async()=>false,res={status:n=>({json:()=>n})},process={env:{WAED_BRIDGE_URL:'https://example.org',WAED_SYNC_SECRET:'mock'}},writeAuditLog=async()=>{},fetch=async(url,opts)=>({ok:JSON.parse(opts.body).academicYear==='1448',json:async()=>manifest});
 `+source.slice(start,end)+'})()');
 const saved=[];
 for(const [echo,code] of [['1449',409],[undefined,200]])assert.equal(await run(scope,inv,progress,{...manifest,ok:true,academicYear:echo},record,live.inventory,saved),code);
 assert.equal(saved.length,1);assert.deepEqual(saved[0].record_json.scores,record.scores);assert.equal(saved[0].version,2);
});
const inc=require('../evidence-incremental.js');
const plan=new Function('EvidenceIncremental','TEACHER_CRITERIA',s.slice(s.indexOf('    function sameReadingFile'),s.indexOf('    function liveAdvisory'))+s.slice(s.indexOf('    function freshEvidencePlan'),s.indexOf('    async function smartEvidenceAnalysis'))+'return freshEvidencePlan')(inc,d.criteria);
test('only nine unread files qualify, repeated planning after success is empty',()=>{
 const {next}=inv.append(record,groups,origin);
 assert.equal(plan(next).total,9);
 for(const c of plan(next).work){
  const f=next.attachments[c.id],a=next.aiAnalyses[c.id];
  next.aiAnalyses[c.id]=inc.resumable(f,a,f.map(x=>({name:x.name,ok:true,visual:true})));
 }
 assert.equal(plan(next).total,0);assert.deepEqual(next.scores,record.scores);
});
test('new only excludes failed files and blocks conflicting readings',()=>{
 const r=structuredClone(record);
 r.aiAnalyses[ids[0]].results[0].ok=false;
 assert.equal(plan(r).total,0);
 r.aiAnalyses[ids[1]].results[0].name='غير مطابق';
 assert.equal(plan(r).blocked,1);assert.equal(plan(r).total,0);
});
test('legacy signed objects retain readings on token rotation and reorder',()=>{
 const f=before[ids[0]],a=record.aiAnalyses[ids[0]];
 const fresh=f.slice().reverse().map(x=>({...x,sourceUrl:x.sourceUrl.replace('secret','new')}));
 const out=inc.reconcile(f,[...fresh,file(99)],a);
 assert.equal(out.retained,2);assert.equal(out.pending,1);assert.deepEqual(inc.indexes([...fresh,file(99)],out.analysis,true),[2]);
});
test('no identity from titles, duplicate paths, foreign teacher or revised files',()=>{
 const f=file(1);
 for(const g of [{name:f.name},{...f,teacherId:'b'},{...f,revision:'2'},{...f,sourceUrl:f.sourceUrl.replace('example.org','other.org')}])assert(!inc.same({...f,teacherId:'a',revision:'1'},g));
 assert.equal(inc.reconcile([f],[f,f],{totalEvidence:1,results:[{name:f.name,ok:true}]}).retained,0);
});

const test=require('node:test'),assert=require('node:assert/strict');
const auto=require('../lib/automatic-evidence.cjs'),scope=require('../lib/leadership-scope.cjs');
const year=scope.academicYear(),teacher='teacher-1',origin='https://example.org',cid='c_duties';
const old={name:'قديم',sourceUrl:origin+'/storage/v1/object/sign/teacher-review-evidence/old?token=1',teacherId:teacher};
const fresh={name:'جديد',sourceUrl:origin+'/storage/v1/object/sign/teacher-review-evidence/new?token=2',teacherId:teacher,mimeType:'image/jpeg'};
const snapshot={year,roster:[{id:teacher}]};
function fixture(){
 let row={id:'r',stage:'midyear',model_key:'teacher',workflow_status:'draft',version:1,updated_at:'2026-12-30',record_json:{id:'r',stage:'midyear',academicYear:year,waedTeacherId:teacher,scores:{[cid]:4},attachments:{[cid]:[old]},aiAnalyses:{[cid]:{totalEvidence:1,results:[{name:old.name,ok:true,visual:true,summary:'قراءة سابقة مؤكدة'}]}}}};
 const sent=[],downloads=[],requests=[];
 const query=async(path,opt)=>{
  if(opt){const patch=JSON.parse(opt.body);assert(path.includes('version=eq.'+row.version));row={...row,...patch};return [structuredClone(row)];}
  if(path.includes('stage=eq.midyear'))return [structuredClone(row)];
  if(path.includes('id=eq.r&'))return [structuredClone(row)];
  return [];
 };
 const env={WAED_BRIDGE_URL:origin+'/functions/v1/eval-sync',WAED_SYNC_SECRET:'test'};
 const manifest={ok:true,schema:2,teacher:{id:teacher},items:[{criterionId:cid,files:[old,fresh],references:[]}],evidenceSummary:{total:2,fileCount:2,referenceCount:0,unavailableCount:0}};
 const fetcher=async(url,opt)=>{if(url===env.WAED_BRIDGE_URL)return Response.json(manifest);downloads.push(url);return new Response(Buffer.from([255,216,255,217]),{headers:{'content-type':'image/jpeg'}});};
 const args={query,roster:async()=>snapshot,send:async(m)=>sent.push(m),provider:async(body)=>{requests.push(body);return {status:200,answer:JSON.stringify({summary:'التزم المعلم بالمواعيد وأدى واجباته الأساسية',reason:'ممارسة موثقة'})}},fetcher,env};
 return {args,sent,downloads,requests,get row(){return row},set row(v){row=v}};
}
test('daily scan selects only scoped unique editable records',async()=>{
 const f=fixture();assert.equal(await auto.scan({query:f.args.query,snapshot,send:f.args.send}),1);
 f.row.workflow_status='approved';assert.equal(await auto.scan({query:f.args.query,snapshot,send:f.args.send}),0);
});
test('automatic pipeline downloads only new file once and queues affected criterion',async()=>{
 const f=fixture(),message={kind:'auto-evidence',recordId:'r',day:'2026-12-30',step:0};
 assert.equal((await auto.consume({...f.args,message})).state,'queued');
 assert.deepEqual(f.downloads,[fresh.sourceUrl]);assert.equal(f.requests.length,1);
 assert.equal(f.row.record_json.aiAnalyses[cid].results[0].summary,'قراءة سابقة مؤكدة');
 assert.equal(f.row.record_json.aiAnalyses[cid].results[1].ok,true);assert.equal(f.row.record_json.scores[cid],4);
 assert.equal((await auto.consume({...f.args,message})).state,'recovered_next');assert.equal(f.requests.length,1);
 assert.equal((await auto.consume({...f.args,message:f.sent[0]})).state,'estimating');
 assert.deepEqual(Object.keys(f.row.record_json.advisoryQueue.sources),[cid]);assert.equal(f.requests.length,1);
 assert.equal(f.row.workflow_status,'draft');
});
test('provider failure preserves prior reading and does not retry it automatically',async()=>{
 const f=fixture();f.args.provider=async()=>({status:429});const message={kind:'auto-evidence',recordId:'r',day:'2026-12-30',step:0};
 assert.equal((await auto.consume({...f.args,message})).state,'attention');assert.equal(f.sent.length,0);
 assert.equal((await auto.consume({...f.args,message:{...message,day:'2026-12-31'}})).state,'unchanged');
 assert.equal(f.downloads.length,1);assert.equal(f.row.record_json.scores[cid],4);
});
test('signed record, conflicting evidence and duplicates are excluded',async()=>{
 const f=fixture();f.row.record_json.reviewSession={acknowledged:true};
 assert.equal((await auto.consume({...f.args,message:{kind:'auto-evidence',recordId:'r',day:'2026-12-30',step:0}})).state,'locked');
 assert.equal(f.downloads.length,0);
 const r={...f.row.record_json,attachments:{[cid]:[{...fresh,sourceUrl:fresh.sourceUrl.split('?')[0],revision:'1'}]},aiAnalyses:{}};
 assert.equal(auto.nextFile(r,{[cid]:[{...fresh,revision:'2'}]},origin),null);
});
test('lost next-message publication is repaired on delivery replay without rereading',async()=>{
 const f=fixture(),message={kind:'auto-evidence',recordId:'r',day:'2026-12-30',step:0};
 await assert.rejects(auto.consume({...f.args,message,send:async()=>{throw Error('delivery uncertain')}}));
 assert.equal(f.requests.length,1);assert.equal(f.row.record_json.aiAnalyses[cid].results[1].ok,true);
 assert.equal((await auto.consume({...f.args,message})).state,'recovered_next');assert.equal(f.requests.length,1);
 const next=f.sent[0];
 await assert.rejects(auto.consume({...f.args,message:next,send:async()=>{throw Error('delivery uncertain')}}));
 const id=f.row.record_json.advisoryQueue.id;
 assert.equal((await auto.consume({...f.args,message:next})).state,'recovered_estimate');
 assert.equal(f.sent.at(-1).jobId,id);assert.equal(f.requests.length,1);
});
test('scope-specific metadata inspection never queues or downloads and excludes unassigned records',async()=>{
 const f=fixture();const denied=new Set(['different']);
 assert.deepEqual(await auto.scan({query:f.args.query,snapshot,allowed:denied,inspect:true,day:'2026-12-30'}),{eligible:0,checked:0,scheduled:'2026-12-30'});
 assert.equal(await auto.scan({query:f.args.query,snapshot,allowed:denied,send:f.args.send}),0);
 assert.equal((await auto.scan({query:f.args.query,snapshot,allowed:new Set([teacher]),inspect:true})).eligible,1);
 assert.equal(f.sent.length,0);assert.equal(f.downloads.length,0);
});
test('failure after a successful new reading still schedules synthesis, never a second file read',async()=>{
 const f=fixture(),message={kind:'auto-evidence',recordId:'r',day:'2026-12-30',step:0};
 const first=await auto.consume({...f.args,message});assert.equal(first.state,'queued');
 const r=f.row.record_json;r.autoEvidence.finalizeOnly=true;r.autoEvidence.lastStatus=429;
 const replay=await auto.consume({...f.args,message});assert.equal(replay.state,'recovered_next');assert.equal(f.sent.at(-1).finalizeOnly,true);
 const downloads=f.downloads.length;
 const result=await auto.consume({...f.args,message:f.sent.at(-1),fetcher:async()=>{throw Error('manifest should not be needed')}});
 assert.equal(result.state,'estimating');assert.equal(f.downloads.length,downloads);assert.equal(f.row.record_json.autoEvidence.partial,true);
});

test('current manifest retains matching observations, drops removed and never matches by name',()=>{
 const {row}=fixture(),r=row.record_json;
 const before=JSON.stringify(r);
 const p=auto.planCurrent(r,{[cid]:[fresh,old]},origin);
 assert.equal(p.kept,1);assert.equal(p.pending,1);assert.equal(p.next.aiAnalyses[cid].results[1].summary,r.aiAnalyses[cid].results[0].summary);
 assert.deepEqual(auto.planCurrent(p.next,{[cid]:[old,fresh]},origin).changed,[]);
 const replaced=auto.planCurrent(r,{[cid]:[{...fresh,name:old.name}]},origin);
 assert.equal(replaced.kept,0);assert.equal(replaced.pending,1);
 const removed=auto.planCurrent(r,{},origin);
 assert(!removed.next.attachments[cid]);assert(!removed.next.aiAnalyses[cid]);assert.equal(removed.archive[cid].analysis.results[0].ok,true);
 assert.deepEqual(removed.next.scores,r.scores);assert.equal(JSON.stringify(r),before);
 assert.throws(()=>auto.planCurrent(r,{[cid]:[old,old]},origin));assert.throws(()=>auto.planCurrent(r,{[cid]:[{...old,teacherId:'other'}]},origin));
});
test('signed URL rotation and renamed stable file never trigger provider',()=>{
 const r=fixture().row.record_json;
 const p=auto.planCurrent(r,{[cid]:[{...old,sourceUrl:old.sourceUrl.replace('token=1','token=2')}]},origin);
 assert.deepEqual(p.changed,[]);assert.equal(auto.planCurrent(r,{[cid]:[{...old,name:'renamed'}]},origin).kept,1);
 r.attachments[cid]=[{...old,revision:'1'}];assert.equal(auto.planCurrent(r,{[cid]:[{...old,revision:'2'}]},origin).kept,0);
});
test('sync delivery archives before update, replays idempotently without fetching bytes or model',async()=>{
 const f=fixture(),history=[],query=(path,o)=>path.startsWith('eval_evidence_history')?(o?history.push(JSON.parse(o.body)):history):f.args.query(path,o);
 await auto.scan({snapshot,query,send:f.args.send});
 const message=f.sent[0];assert(message.syncOnly);
 const opts={...f.args,query,message};
 assert.equal((await auto.consume(opts)).state,'synced');
 assert.equal(history[0].archived[cid].analysis.results[0].ok,true);
 assert.equal((await auto.consume(opts)).state,'unchanged');assert.equal(history.length,1);
 assert.equal(f.requests.length+f.downloads.length,0);
});
test('failed archive or incomplete response leaves draft intact',async()=>{
 const f=fixture(),before=JSON.stringify(f.row);
 await assert.rejects(auto.synchronize({...f.args,row:f.row,snapshot,role:'principal',query:(path,o)=>{if(path.startsWith('eval_evidence_history'))throw Error('offline');return f.args.query(path,o)}}));
 await assert.rejects(auto.synchronize({...f.args,row:f.row,snapshot,role:'principal',fetcher:async()=>Response.json({ok:true,schema:2,items:[],teacher:{id:teacher},evidenceSummary:{total:1,fileCount:0,referenceCount:0,unavailableCount:1}})}));
 assert.equal(JSON.stringify(f.row),before)
});
test('removed attachment restored from archive without any provider',async()=>{
 const f=fixture(),history=[],query=(p,o)=>p.startsWith('eval_evidence_history')?(o?history.push(JSON.parse(o.body)):history):f.args.query(p,o);
 const apply=files=>auto.synchronize({...f.args,query,row:f.row,snapshot,role:'principal',fetcher:async()=>Response.json({teacher:{id:teacher},ok:true,schema:2,items:[{criterionId:cid,files,references:[]}],evidenceSummary:{fileCount:files.length,total:files.length,referenceCount:0,unavailableCount:0}})});
 assert.equal((await apply([])).state,'synced');assert(!f.row.record_json.aiAnalyses[cid]);
 assert.equal((await apply([old])).state,'synced');assert.equal(f.row.record_json.aiAnalyses[cid].results[0].ok,true);assert.equal(f.row.record_json.scores[cid],4);
});
test('first upload creates a single draft, without scores, approval, downloads or jobs',async()=>{
 const f=fixture();let saved;
 const args={...f.args,teacherId:teacher,year:scope.normalizeYear(year),verifyCode:'test',snapshot:{year,roster:[{id:teacher,name:'test'}]},query:async(path,opt)=>{
 if(!opt)return saved?[{academicYear:year}]:[];
 assert.equal(opt.method,'POST');assert(!saved);saved=JSON.parse(opt.body);return [saved]}};
 assert.equal(await auto.firstDraft(args),'created');
 assert.equal(await auto.firstDraft(args),'existing');
 assert.equal(saved.workflow_status,'draft');assert.equal(saved.record_json.attachments[cid].length,2);
 assert.deepEqual(saved.record_json.scores,{});assert.deepEqual(saved.record_json.aiAnalyses,{});
 assert(!saved.record_json.advisoryQueue);assert.equal(f.requests.length+f.downloads.length+f.sent.length,0);
 await assert.rejects(auto.firstDraft({...args,teacherId:'another'}));
 await assert.rejects(auto.firstDraft({...args,year:'1447'}));
});
test('no draft for empty inventory or incomplete source',async()=>{
 const f=fixture(),body={schema:2,ok:true,teacher:{id:teacher},items:[],evidenceSummary:{fileCount:0,referenceCount:0,unavailableCount:0,total:0}};
 const args={...f.args,teacherId:teacher,year:scope.normalizeYear(year),snapshot:{year,roster:[{id:teacher,name:'test'}]},query:async(p,o)=>{assert(!o);return []},fetcher:async()=>Response.json(body)};
 assert.equal(await auto.firstDraft(args),'empty');body.evidenceSummary.total=1;await assert.rejects(auto.firstDraft(args));
});
function eventFixture(){
 const f=fixture(),history=[];
 const query=(p,o)=>p.startsWith('eval_evidence_history')?(o?history.push(JSON.parse(o.body)):history):f.args.query(p,o);
 const apply=(files,extra={})=>auto.evidenceEvent({...f.args,teacherId:teacher,year:scope.normalizeYear(year),snapshot,query,fetcher:async()=>Response.json({teacher:{id:teacher},ok:true,schema:2,items:[{criterionId:cid,files,references:[]}],evidenceSummary:{fileCount:files.length,total:files.length,referenceCount:0,unavailableCount:0}}),...extra});
 return {f,history,apply};
}
test('events add, rename, replace, remove last, replay and restore without analysis',async()=>{
 const {f,history,apply}=eventFixture();
 assert.equal(await apply([old,fresh]),'synced');
 assert.equal(await apply([{...old,name:'renamed'},fresh]),'synced');
 assert.equal(f.row.record_json.aiAnalyses[cid].results[0].ok,true);
 assert.equal(await apply([{...fresh,name:old.name}]),'synced');
 assert.equal(f.row.record_json.aiAnalyses[cid].results[0].pending,true);
 assert.equal(await apply([]),'synced');assert.equal(await apply([]),'unchanged');
 assert.equal(history.length,4);assert(!f.row.record_json.attachments[cid]);
 assert.equal(await apply([old]),'synced');assert(f.row.record_json.aiAnalyses[cid].results[0].ok);
 assert.equal(f.row.record_json.scores[cid],4);assert.equal(f.sent.length+f.downloads.length+f.requests.length,0);
});
test('event rejects wrong year, ambiguous records and conflicts, protects approval',async()=>{
 const {f,apply}=eventFixture();
 await assert.rejects(apply([],{year:'1446'}));
 await assert.rejects(apply([],{query:async()=>[f.row,f.row]}));
 await assert.rejects(apply([],{query:async(p,o)=>o?[]:f.args.query(p,o)}),/retry/);
 f.row.workflow_status='approved';assert.equal(await apply([]),'protected');assert(f.row.record_json.attachments[cid]);
});
test('SHA-256 baseline, same-name same-size overwrite, replay and restoration',async()=>{
 const {f,apply,history}=eventFixture();
 let body='abc';
 const fetcher=async url=>url===f.args.env.WAED_BRIDGE_URL?Response.json({teacher:{id:teacher},ok:true,schema:2,items:[{criterionId:cid,files:[{...old,signedUrl:old.sourceUrl}],references:[]}],evidenceSummary:{fileCount:1,total:1,referenceCount:0,unavailableCount:0}}):new Response(body,{headers:{etag:'"tag"'}});
 const run=()=>apply([],{fetcher,receipt:[]});
 f.row.record_json.advisoryConfirmations={[cid]:true};
 const r=()=>f.row.record_json;
 assert.equal(await run(),'synced');
 assert.equal(r().attachments[cid][0].digest,'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
 assert.equal(r().advisoryConfirmations[cid],true);assert.equal(history.length,0);
 assert.equal(await run(),'unchanged');body='abd';
 assert.equal(await run(),'synced');assert(r().aiAnalyses[cid].results[0].pending);
 assert.equal(history[0].archived[cid].analysis.results[0].ok,true);
 assert.equal(await run(),'unchanged');body='abc';assert.equal(await run(),'synced');
 assert.equal(r().aiAnalyses[cid].results[0].ok,true);
 assert.equal(f.requests.length+f.sent.length,0);
});
test('truncated storage response cannot establish a fingerprint',async()=>{
 await assert.rejects(auto.fingerprints({a:[{...old,signedUrl:old.sourceUrl}]},origin,async()=>new Response('xx',{headers:{'Content-Length':'3'}}),[]),/incomplete/);
});
test('whole estimate requires the exact digest multiset and restores indexed audit order',async()=>{
 const {f,apply,history}=eventFixture();
 const file=(name,key)=>({name,teacherId:teacher,sourceUrl:origin+'/storage/v1/object/sign/teacher-review-evidence/'+name,digest:key.repeat(64)});
 const a=file('first','a'),b=file('second','b'),x=file('extra','a');
 const r=f.row.record_json;r.attachments[cid]=[a,b];
 r.aiAnalyses[cid]={summary:'full summary',totalEvidence:2,suggestedScore:3,auditInput:{index:1},results:[a,b].map(v=>({name:v.name,ok:true,visual:true,sourceIdentity:{digest:v.digest}}))};
 const analysis=()=>f.row.record_json.aiAnalyses[cid];
 await apply([a]);assert.equal(analysis().suggestedScore,null);
 await apply([a,x]);assert.equal(analysis().suggestedScore,null);
 await apply([b,a,x]);assert.equal(analysis().suggestedScore,null);
 await apply([b,{...a,name:'renamed'}]);
 assert.equal(analysis().summary,'full summary');assert.equal(analysis().suggestedScore,3);
 assert.deepEqual(analysis().auditInput,{index:1});
 assert.deepEqual(analysis().results.map(x=>x.name),['renamed','second']);
 assert.deepEqual(f.row.record_json.attachments[cid].map(x=>x.digest),[a.digest,b.digest]);
 assert.equal(f.row.record_json.scores[cid],4);assert.deepEqual(f.row.record_json.waedSync.restored,[cid]);
 assert.equal(f.requests.length+f.sent.length,0);assert.equal(history.length,4);
});
test('do not restore a full summary from a missing or contradictory fingerprint',async()=>{
 const {f,apply,history}=eventFixture(),file={...old,digest:'a'.repeat(64)};
 f.row.record_json.attachments[cid]=[file];Object.assign(f.row.record_json.aiAnalyses[cid],{summary:'original',suggestedScore:3});
 await apply([]);history[0].archived[cid].analysis.results[0].sourceIdentity={digest:'b'.repeat(64)};
 await apply([file]);assert.equal(f.row.record_json.aiAnalyses[cid].suggestedScore,null);
});
test('legacy timeline requires human review and preserves official scores',()=>{
 const {row}=fixture(),digest='b'.repeat(64);
 const r=auto.planCurrent({...row.record_json,attachments:{},aiAnalyses:{}},{[cid]:[{...old,digest}]},origin).next;
 const v={files:[{...old,sourceUrl:""}],analysis:{...row.record_json.aiAnalyses[cid],at:'2026-12-01'}};
 const m={digest,at:v.analysis.at,created:'2026-11-01',modified:'2026-11-02',version:'v',level:'timeline'};
 const h={archived:{[cid]:v},record_version:1,storage_matches:{[cid]:[m]}};
 assert(auto.legacyMatch(r,h,cid,0).canReview);
 assert(!auto.acceptLegacy(r,h,cid,0,'c'.repeat(64),'tester'));
 const restored=auto.acceptLegacy(r,h,cid,0,digest,'tester');
 assert(restored.aiAnalyses[cid].results[0].ok);
 assert.equal(restored.aiAnalyses[cid].results[0].historicalReview.actor,'tester');
 assert.equal(restored.aiAnalyses[cid].suggestedScore,null);
 assert.deepEqual(restored.scores,row.record_json.scores);
 assert(!auto.acceptLegacy(restored,h,cid,0,digest,'tester'));
 assert(!r.aiAnalyses[cid].results[0].ok);
 m.modified='2026-12-02';assert(!auto.acceptLegacy(r,h,cid,0,digest,'tester'));
 m.modified=m.created;m.level='ambiguous';assert(!auto.acceptLegacy(r,h,cid,0,digest,'tester'));
 m.level='timeline';assert(!auto.acceptLegacy({...r,waedTeacherId:'another'},h,cid,0,digest,'tester'));
});

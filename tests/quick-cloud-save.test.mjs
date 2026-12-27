import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const cloud=fs.readFileSync(new URL('../api/cloud.js',import.meta.url),'utf8');
const source=html.slice(html.indexOf('    let teacherSaveRunning='),html.indexOf('    async function syncDraftScoresAndSubjects'));
function setup({status=200,conflicts=[],online=true,locked=false}={}){
 const a={id:'a',name:'A',waedTeacherId:'ta',academicYear:'1448',scores:{x:4},draftScoreSyncBase:{x:3},workflowStatus:locked?'approved':'draft'};
 const b={id:'b',name:'B',waedTeacherId:'tb',academicYear:'1448',scores:{x:2},workflowStatus:'draft'};
 const state={roster:[a,b],currentTeacher:a,cloud:{token:'test'},activeTab:'eval'};
 const requests=[],notices=new Map();
 const ctx=vm.createContext({state,navigator:{onLine:online},TEACHER_CRITERIA:[{id:'x'}],editableDraft:r=>r.workflowStatus==='draft',manualGradeMap:r=>({...r.scores}),batchScopeReady:()=>true,batchRecordInScope:()=>true,batchRecords:()=>[...new Map([...state.roster,state.currentTeacher].map(r=>[r.id,r])).values()],draftSyncRunning:false,activeAnalysis:null,advisoryCloudRunning:false,reviewBusy:false,clearTimeout:()=>{},setTimeout:()=>1,guidedSaveText:()=>{},persistLocal:()=>true,syncTopSummary:()=>{},renderRosterSelect:()=>{},document:{getElementById:()=>null},renderActiveTab:()=>{},fetch:async(_u,opts)=>{requests.push(JSON.parse(opts.body));return {ok:status===200,status,json:async()=>({ok:status===200,scores:{x:4},version:2,conflicts,error:'failed'})};}});
 vm.runInContext(source+'\nthis.queue=queueTeacherGradeSave;this.flush=flushTeacherGradeSave;this.notices=teacherSaveNotices;',ctx);
 return {a,b,state,requests,ctx};
}
test('single changed draft is saved without pull, evidence or other teacher',async()=>{
 const t=setup();t.ctx.queue(t.a);await t.ctx.flush();
 assert.equal(t.requests.length,1);assert.equal(t.requests[0].action,'sync_draft_scores');assert.equal(t.requests[0].recordId,'a');assert.deepEqual(t.requests[0].scores,{x:4});assert.equal(t.a.pendingCloudGradeSave,false);assert.equal(t.b.scores.x,2);
});
test('offline keeps pending and sends nothing; switching teacher does not lose queued draft',async()=>{
 const t=setup({online:false});t.ctx.queue(t.a);await t.ctx.flush();assert.equal(t.requests.length,0);assert.equal(t.a.pendingCloudGradeSave,true);
 t.ctx.navigator.onLine=true;t.state.currentTeacher=t.b;await t.ctx.flush();assert.equal(t.requests[0].recordId,'a');assert.equal(t.state.currentTeacher.id,'b');
});
test('conflict is visible and no blind automatic retry',async()=>{
 const t=setup({conflicts:[{id:'x',local:4,cloud:2}]});t.ctx.queue(t.a);await t.ctx.flush();await t.ctx.flush();assert.equal(t.requests.length,1);assert.match(t.ctx.notices.get('a'),/تعارض/);assert.equal(t.a.pendingCloudGradeSave,true);
});
test('locked record not queued; expired and absent records remain local',async()=>{
 const t=setup({locked:true});t.ctx.queue(t.a);await t.ctx.flush();assert.equal(t.requests.length,0);
 for(const status of [401,404,409]){const t=setup({status});t.ctx.queue(t.a);await t.ctx.flush();assert.equal(t.a.pendingCloudGradeSave,true);assert.equal(t.requests.length,1);}
});
test('one-click full save uses explicit target and server rejects stale writes',()=>{
 assert.match(html,/id="teacherCloudSaveButton" onclick="cloudSyncCurrentRecord\(true\)"/);
 assert.match(html,/action:'upsert_record',record:snapshot,quickSave:quick/);
 assert.match(cloud,/body.quickSave===true&&existing&&Number\(incoming.version\)!==Number\(existing.version\)/);
 assert.match(cloud,/existing&&\(body.quickSave===true\|\|reviewReport.isMid/);
 assert.match(cloud,/else if\(body.quickSave===true\)await sbFetch\(cfg,'eval_records',\{method:'POST'/);
});

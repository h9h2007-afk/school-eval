import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const workflow=html.slice(html.indexOf('    let unifiedAnalysisBusy=false;'),html.indexOf('    function analyzeAllCriteria()'));
const action=html.slice(html.indexOf('    function teacherAdvisoryAction(r){'),html.indexOf('    function renderTeacherAdvisoryHeader()'));
function setup({locked=false,queued=false,cloud=true,missing=[],pending=[],cancelled=false,change=false}={}){
 const logs=[],record={id:'r',waedTeacherId:'teacher',academicYear:'1448',stage:'midyear'};
 const state={currentTeacher:record,activeTab:'eval',cloud:{token:'test-token'}};
 const c=vm.createContext({state,activeAnalysis:null,durableBusy:false,advisoryCloudRunning:false,evidenceRefreshBusy:false,
 queueActive:()=>queued,canAnalyzeEvidence:()=>!locked&&!queued,batchRecordInScope:()=>cloud,
 switchTab:t=>{state.activeTab=t;},renderActiveTab:()=>{},showToast:()=>{},showExistingAdvisory:()=>logs.push('view'),
 refreshDurableQueue:async()=>logs.push('track'),importWaedTeacher:async(_id,_name,_subject,opts)=>{logs.push(['manifest',opts.auto,opts.refreshOnly]);if(change)state.currentTeacher={...record,id:'other'};},
 missingAnalysisCriteria:()=>missing,pendingSemanticWork:()=>pending,
 runEvidenceAnalysis:async (work,opts)=>{logs.push(['read',work.length,opts.retryOnly,opts.queueAfter]);return {cancelled};},
 previewOpenAITrial:async mode=>logs.push(['preview',mode]),reAuditScores:async()=>logs.push('gemini')});
 vm.runInContext(workflow+action,c);
 return {logs,run:()=>vm.runInContext('smartEvidenceAnalysis()',c),label:()=>vm.runInContext('teacherAdvisoryAction(state.currentTeacher).label',c)};
}
test('single primary invokes incremental reading then reviewed, Gemini-first fallback',async()=>{
 const f=setup({missing:['unread'],pending:['saved']});assert.equal(f.label(),'تحديث التحليل الذكي');await f.run();
 assert.deepEqual(f.logs,[['manifest',false,true],['read',1,true,true],['preview','fallback']]);
});
test('cached readings skip file reads; no work produces result view only',async()=>{
 const f=setup({pending:['saved']});await f.run();assert.deepEqual(f.logs,[['manifest',false,true],['preview','fallback']]);
 const g=setup();await g.run();assert.deepEqual(g.logs,[['manifest',false,true],'view']);
});
test('locked, queued, cancelled, changed teacher and local records protect existing data',async()=>{
 for(const [opts,expected] of [[{locked:true},['view']],[{queued:true},['track','view']],[{cancelled:true,missing:[1],pending:[1]},[['manifest',false,true],['read',1,true,true]]],[{change:true,pending:[1]},[['manifest',false,true]]],[{cloud:false,pending:[1]},['gemini']]]){const f=setup(opts);await f.run();assert.deepEqual(f.logs,expected);}
});
test('all technical controls collapsed, batch accessible on teachers, raw visual not used by single action',()=>{
 const section=html.slice(html.indexOf('const visualAuditSummary ='),html.indexOf('root.innerHTML = visualAuditSummary'));
 assert.equal((section.match(/onclick="smartEvidenceAnalysis\(\)"/g)||[]).length,1);
 assert.match(section,/<details class="smart-analysis-advanced">[\s\S]*?إعادة تحليل جميع العناصر/);
 assert.doesNotMatch(section,/switchTab\('batch'\)/);
 assert.match(html,/state.activeTab==='teachers'\?'<button class="secondary-button" data-guided-action="batch">التقدير الجماعي والرقابة/);
 assert.doesNotMatch(workflow,/previewOpenAIVisual|analyzeAllCriteria\(/);
});

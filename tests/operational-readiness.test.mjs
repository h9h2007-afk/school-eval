import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import guided from '../guided-workflow.js';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
test('report preview closes edit forms and keeps review route separate',()=>{
 const controls={reportSignatureEditor:{open:true},reviewWorkflowPanel:{open:true},reportModal:{scrollTop:250}};let opens=0;
 const start=html.indexOf('function guidedReportEntry(){'),end=html.indexOf('function guidedReviewEntry(){',start);
 vm.runInNewContext(html.slice(start,end)+';guidedReportEntry();',{guidedCurrent:()=>true,openReport:()=>opens++,document:{getElementById:id=>controls[id]}});
 assert.equal(opens,1);assert.equal(controls.reportSignatureEditor.open,false);assert.equal(controls.reviewWorkflowPanel.open,false);assert.equal(controls.reportModal.scrollTop,0);
 assert.match(html,/if\(from==='reports'\)guidedReportEntry\(\);\s*else if/);
});
test('only failed metadata rows show isolated retry; no retry for pending and confirmed',()=>{
 const data={academicYear:'1448هـ',criteria:[],teachers:['a','b','c','d'].map(id=>({id,name:id,subject:'رياضيات',status:'no_record'}))};
 const markup=guided.progressPanel(data,{a:{status:'unknown',covered:null,reason:'bridge_unavailable'},b:{status:'complete',covered:11,fileCount:11,referenceCount:0},d:{status:'partial',covered:3,limited:true,fileCount:3,referenceCount:0}}, {},{});
 assert.match(markup,/data-progress-retry="a"/);assert.match(markup,/data-progress-retry="d"/);assert.doesNotMatch(markup,/data-progress-retry="[bc]"/);
 assert.match(guided.progressPanel(data,{a:{status:'unknown',covered:null}}, {},{busy:true}),/data-progress-retry="a" disabled/);
});
test('targeted retry preserves other teacher statuses, only requests authorized id, and never imports or analyzes',async()=>{
 const d={academicYear:'1448هـ',teachers:[{id:'a'},{id:'b'}]};
 const prior={key:'scope',records:{a:{status:'unknown',covered:null},b:{status:'complete',covered:11}},busy:false,checkedAt:'2026-12-28T10:00:00Z'};
 const calls=[];const context={state:{activeTab:'home',cloud:{token:'fixture'}},evidenceProgressData:prior,evidenceProgressEpoch:0,batchScopeReady:()=>true,evidenceProgressKey:()=> 'scope',currentEvidenceProgress:()=>context.evidenceProgressData,paintEvidenceProgress:()=>{},academicYearKey:x=>x,AbortSignal,fetch:async(url,opts)=>{calls.push([url,JSON.parse(opts.body)]);return {ok:true,json:async()=>({ok:true,academicYear:d.academicYear,rows:[{id:'a',status:'partial',covered:1}]})}}};
 const start=html.indexOf('async function loadEvidenceProgress('),end=html.indexOf('function printEvidenceProgress()',start);
 vm.runInNewContext(html.slice(start,end),context);
 await context.loadEvidenceProgress(d,true,'outside');assert.equal(calls.length,0);
 await context.loadEvidenceProgress(d,true,'a');assert.deepEqual(calls,[['/api/waed',{action:'evidence_progress',teacherIds:['a']}]]);
 assert.equal(context.evidenceProgressData.records.a.covered,1);assert.equal(context.evidenceProgressData.records.b.covered,11);assert.equal(context.evidenceProgressData.checkedAt,prior.checkedAt);assert.equal(context.evidenceProgressData.busy,false);
});

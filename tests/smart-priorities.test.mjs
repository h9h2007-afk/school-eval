import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),g=require('../guided-workflow.js'),{CRITERIA,leadershipDataset}=require('../lib/leadership-scope.cjs');
const teacher=(x={})=>({id:'a',name:'معلم',subject:'رياضيات',status:'partial',workflow:'draft',rated:5,covered:5,cached:5,fullyRead:5,savedEvidenceCount:Object.fromEntries(CRITERIA.map(([k],i)=>[k,i<5?1:0])),...x});
const live=(coverage,files=coverage)=>({status:coverage===11?'complete':coverage?'partial':'empty',covered:coverage,fileCount:files,referenceCount:0,limited:false});
test('priorities are exclusive and respect locks, documentation and conflicts before upload',()=>{
 const list=[teacher({id:'a',workflow:'approved'}),teacher({id:'b',status:'duplicate',workflow:'approved'}),teacher({id:'c',workflow:'submitted'}),teacher({id:'d',workflow:'returned'}),teacher({id:'e',rated:11,readiness:'documented'}),teacher({id:'f',rated:11}),teacher({id:'g',fullyRead:2}),teacher({id:'h'}),teacher({id:'i',status:'no_record',covered:0,rated:0}),teacher({id:'j',status:'no_record',covered:0,rated:0}),teacher({id:'k',status:'no_record',covered:0,rated:0})];
 const records={a:live(11),b:live(11),c:live(11),d:live(11),e:live(11),f:live(5),i:live(2),j:live(0)};
 const result=g.priorityRows({teachers:list},records),byId=Object.fromEntries(result.rows.map(t=>[t.id,t.task]));
 assert.equal(result.total,11);assert.equal(result.rows.length,10);assert.equal(result.counts.approved,1);
 assert.deepEqual(byId,{b:'conflict',c:'approval',d:'returned',e:'submit',i:'sync',g:'read',h:'rate',f:'review',j:'evidence',k:'verify'});
 assert.equal(Object.values(result.counts).reduce((a,b)=>a+b,0),list.length);
});
test('counts signal possible mismatch, never assert new files or treat unknown as no evidence',()=>{
 assert.equal(g.priorityTask(teacher(),live(5,8)),'sync');
 assert.equal(g.priorityTask(teacher(),live(5)),'evidence');
 assert.equal(g.priorityTask(teacher({status:'no_record',covered:0}),{status:'unknown',covered:null}),'verify');
 assert.equal(g.priorityTask(teacher({workflow:'approved'}),live(11)),'approved');
 assert.equal(g.priorityTask(teacher({fullyRead:3}),{status:'unknown'}),'read');
});
test('smart card shows truthful source and status, honors role and escapes markup',()=>{
 const t=teacher({name:'<img src=x onerror=alert(1)>',reviewDocumented:false});
 const card=g.smartTeacherCard(t,live(5),{priority:true});assert.doesNotMatch(card,/<img/);
 assert.match(card,/رفع من واعد/);assert.match(card,/قراءة مكتملة/);assert.match(card,/درجات مدخلة/);
 assert.match(g.smartTeacherCard(t,{status:'unknown'},{priority:true}),/شواهد محفوظة/);
 assert.doesNotMatch(g.smartTeacherCard(teacher({workflow:'approved',reviewDocumented:false}),null),/المراجعة: موثقة/);
 assert.match(g.priorityPanel({teachers:[teacher({workflow:'submitted'})]}, {},{user:{role:'principal'}}),/طلبات اعتماد/);
 assert.match(g.priorityPanel({teachers:[teacher({workflow:'submitted'})]}, {},{user:{role:'student_vp'}}),/بانتظار المدير/);
});
test('complete reading requires every saved file to have a verified visual result',()=>{
 const id='t1',snapshot={year:'1448/1449هـ',roster:[{id,name:'Teacher',subject:'Math',assignments:[]}]};
 const cid=CRITERIA[0][0],row={id:'r',stage:'midyear',model_key:'teacher',workflow_status:'draft',record_json:{waedTeacherId:id,academicYear:'1448هـ',attachments:{[cid]:[{name:'a'},{name:'b'}]},aiAnalyses:{[cid]:{totalEvidence:2,results:[{name:'a',ok:true,visual:true},{name:'b',ok:false,visual:false}]}}}};
 let result=leadershipDataset(snapshot,'principal',[row]).teachers[0];assert.equal(result.cached,1);assert.equal(result.fullyRead,0);
 row.record_json.aiAnalyses[cid].results[1]={name:'b',ok:true,visual:true};result=leadershipDataset(snapshot,'principal',[row]).teachers[0];assert.equal(result.fullyRead,1);assert.equal(result.reviewDocumented,false);
});
test('opening task is explicit and avoids auto analysis and approvals',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/guidedOpenTeacher\(id,\{priority:true,task\}\)/);
 assert.match(html,/!options.priority&&\(kind==='read'\|\|kind==='rate'\)/);
 assert.match(html,/if\(options.priority\)\{const auto=document.getElementById\('waedAutoAdvisory'\);if\(auto\)auto.checked=false/);
 assert.match(html,/paintPriorityCenter\(\)/);
});

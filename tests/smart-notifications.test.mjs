import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),N=require('../smart-notifications.js'),G=require('../guided-workflow.js');
const teacher=(id='a',x={})=>({id,name:'معلم '+id,rated:4,status:'partial',workflow:'draft',...x});
const live=(files=2,refs=0,x={})=>({status:'partial',fileCount:files,referenceCount:refs,limited:false,lastUploadAt:'2026-12-20T10:00:00Z',...x});
const data=(...teachers)=>({teachers,academicYear:'1448',criteria:[]});
test('first verified check seeds comparison without claiming new uploads',()=>{
 const d=data(teacher()),r={a:live()},base=N.observe(d,r);
 assert.deepEqual(N.build(d,r,null,base),[]);
 const next={a:live(3)};
 assert.equal(N.build(d,next,null,N.observe(d,next,base))[0].kind,'uploads');
 assert.equal(N.build(d,next,null,N.observe(d,next,base,true)).length,0);
});
test('partial or failed evidence response cannot generate change or overwrite confirmed baseline',()=>{
 const d=data(teacher()),base=N.observe(d,{a:live(2)});
 for(const r of [{a:live(99,0,{limited:true})},{a:{status:'unknown'}},{}]){
  assert.equal(N.build(d,r,null,base).length,0);
  assert.deepEqual(N.observe(d,r,base,true),base);
 }
});
test('later metadata timestamp is an update, not confirmed new upload',()=>{
 const d=data(teacher()),base=N.observe(d,{a:live()});
 assert.equal(N.build(d,{a:live(2,0,{lastUploadAt:'2026-12-21T10:00:00Z'})},null,base)[0].kind,'updated');
 assert.equal(N.build(d,{a:live(1)},null,base).length,0);
});
test('workflow changes and current work reflect cloud stage, approval only observed',()=>{
 const old=data(teacher('a'),teacher('b'),teacher('c'),teacher('d'),teacher('e'),teacher('f')),base=N.observe(old,{});
 const d=data(teacher('a',{workflow:'submitted'}),teacher('b',{workflow:'returned'}),teacher('c',{rated:11}),teacher('d',{readiness:'documented'}),teacher('e',{workflow:'approved'}),teacher('f',{status:'duplicate',workflow:'approved'}));
 const rows=N.build(d,{},null,base);assert.equal(rows.length,5);
 assert.deepEqual(new Set(rows.map(x=>x.kind)),new Set(['approval','returned','review','submit','approved']));
 assert.ok(rows.every(x=>x.fresh));
 const acknowledged=N.build(d,{},null,N.observe(d,{},base,true));assert.equal(acknowledged.length,4);assert.ok(acknowledged.every(x=>!x.fresh));
});
test('growth alerts include approved, in-scope teachers only, and combine objectives',()=>{
 const d=data(teacher('a',{workflow:'approved'}),teacher('b'),teacher('c',{workflow:'approved',status:'year_unknown'}));
 const growth={teachers:['a','b','c','outside'].map(teacherId=>({teacherId,status:'ready',overdue:2,pendingTeacher:1,supportRequests:1,followup:1}))};
 const rows=N.build(d,{},growth,N.observe(d,{}));assert.equal(rows.length,1);assert.equal(rows[0].id,'a');assert.match(rows[0].message,/أهداف متأخرة/);assert.match(rows[0].message,/طلبات دعم/);
});
test('scope pruning, no names or grades in baselines, escaped and compact display',()=>{
 const d=data(teacher('a',{name:'<img src=x>',rated:11})),base=N.observe(d,{a:live()},{outside:{e:{files:2},w:'draft'}});
 assert.deepEqual(Object.keys(base),['a']);assert.doesNotMatch(JSON.stringify(base),/img|rated|score/);
 const alerts=N.build(d,{},null,base);assert.doesNotMatch(N.render(alerts,{expanded:true}),/<img/);
 assert.doesNotMatch(N.render(alerts),/notification-row/);
 assert.match(G.home(d,{notifications:true}),/notificationCenterHost/);
});
test('read only integration refreshes on foreground, routes without AI and validates plan scope',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/reviewCall\('professional_dashboard'\)/);
 assert.match(html,/g.scope!==state.cloud.user\?\.role/);
 assert.match(html,/document.addEventListener\('visibilitychange',refreshHomeNotifications\)/);
 assert.match(html,/guidedOpenTeacher\(id,\{priority:true,notificationGrowth:true\}\)/);
 assert.match(html,/if\(options.notificationGrowth\)return switchTab\('idp'\)/);
 assert.match(html,/if\(target==='evidence'\)return scrollEvidenceTeacher\(id\)/);
 assert.match(html,/reviewCall\('save_notification_baseline'/);assert.doesNotMatch(html,/eval-notifications-v1:/);
});
test('meeting reminders only use confirmed cloud appointments, never mark review done',()=>{
 const d=data(teacher('a')),s={rows:{a:{day:'2027-01-17',time:'08:00',duration:20}}},base=N.observe(d,{});
 assert.equal(N.build(d,{},null,base,s,'2027-01-17T07:00')[0].kind,'meeting-today');
 assert.equal(N.build(d,{},null,base,s,'2027-01-17T08:21')[0].kind,'meeting-overdue');
 assert.equal(N.build(d,{},null,base,null,'2027-01-17T08:21').length,0);
 const done=data(teacher('a',{reviewDocumented:true}));
 assert.equal(N.build(done,{},null,N.observe(done,{}),s,'2027-01-17T08:21').length,0);
});

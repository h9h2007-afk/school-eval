import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import center from '../leadership-center.js';import guided from '../guided-workflow.js';
const now=new Date('2026-12-28T06:30:00Z');
const teacher=(id,x={})=>({id,name:id,subject:'رياضيات',status:'partial',workflow:'draft',rated:5,covered:5,fullyRead:5,...x});
const proof=(covered,fileCount=covered,referenceCount=0)=>({status:covered===11?'complete':fileCount||referenceCount?'partial':'empty',covered,fileCount,referenceCount,limited:false});
const slot=(day,time='10:00')=>({day,time,duration:20});
test('Saudi date/time, confirmed today, elapsed meeting, seven-day boundary',()=>{
 assert.equal(center.clock(now),'2026-12-28T09:30');
 const data={teachers:[teacher('a'),teacher('b'),teacher('c'),teacher('d'),teacher('e',{workflow:'approved'}),teacher('f',{readiness:'documented'})]};
 const m=center.build(data,{schedule:{rows:{a:slot('2026-12-28','09:00'),b:slot('2026-12-28'),c:slot('2027-01-04'),d:slot('2027-01-05'),e:slot('2026-12-28'),f:slot('2026-12-28')}},evidenceStatus:'loading'},'student_vp',now);
 const meetings=m.tasks.filter(t=>t.kind==='meeting');assert.deepEqual(meetings.map(t=>[t.id,t.timing]),[['a','late'],['b','today'],['c','week'],['d','later']]);assert.ok(center.select(m,'today').some(t=>t.id==='a'));assert.equal(center.select(m,'week').length,1);
});
test('confirmed upload differs from unknown and from partial metadata and references',()=>{
 const data={teachers:[teacher('a'),teacher('b'),teacher('c'),teacher('d'),teacher('e'),teacher('f',{workflow:'approved'}),teacher('g',{status:'duplicate'})]};
 const records={a:proof(8),b:{status:'unknown'},c:{...proof(1),limited:true},d:proof(0,0,2),e:proof(0),f:proof(3)};
 const m=center.build(data,{records,evidenceStatus:'ready'},'principal',now);
 assert.equal(m.verified,4);assert.equal(m.needsVerification,3);
 assert.deepEqual(m.tasks.filter(t=>t.category==='evidence').map(t=>t.id),['a','d','e']);
 assert.match(m.tasks.find(t=>t.id==='d'&&t.kind==='evidence').message,/روابط/);
 assert.ok(m.tasks.some(t=>t.id==='b'&&t.kind==='verify'));assert.ok(!m.tasks.some(t=>t.id==='b'&&t.kind==='evidence'));assert.ok(!m.tasks.some(t=>t.id==='f'));
});
test('principal sees actionable approval; deputy sees read-only waiting, no reapproval for locked rows',()=>{
 const data={teachers:[teacher('a',{workflow:'submitted'}),teacher('b',{workflow:'returned'}),teacher('c',{workflow:'approved'})]};
 const a=center.build(data,{},'principal',now),b=center.build(data,{},'student_vp',now);
 assert.equal(a.tasks.find(t=>t.id==='a').timing,'urgent');assert.equal(b.tasks.find(t=>t.id==='a').timing,'backlog');assert.ok(!b.tasks.some(t=>t.id==='c'));
});
test('only authorized approved growth signals and programs with all IDs in scope; weekly goals from stored dates',()=>{
 const data={teachers:[teacher('a',{workflow:'approved'}),teacher('b'),teacher('c',{workflow:'approved'})]};
 const growth={teachers:[{teacherId:'a',status:'ready',supportRequests:2,overdue:1,objectives:[{due:'2027-01-02',done:0,total:3}]},{teacherId:'b',status:'ready',supportRequests:3},{teacherId:'c',status:'waiting',supportRequests:3},{teacherId:'outside',status:'ready',supportRequests:9}]};
 const learning={programs:[{id:'p1',title:'برنامج',participants:['a'],status:'planned',plannedDate:'2026-12-28'},{id:'p2',title:'خاص',participants:['a','outside'],status:'active',plannedDate:'2026-12-28'},{id:'p3',title:'ملغى',participants:['a'],status:'canceled',plannedDate:'2026-12-28'},{id:'p4',title:'أثر',participants:['a'],status:'completed',measurement:{},impactResult:{status:'awaiting'}},{id:'p5',title:'خاص',participants:['a'],mentor:'outside',status:'planned',plannedDate:'2026-12-28'}]};
 const m=center.build(data,{growth,learning},'student_vp',now);
 assert.deepEqual(m.tasks.filter(t=>t.category==='growth').map(t=>t.id),['a','p1','a','p4']);
 assert.equal(m.tasks.find(t=>t.kind==='growth-due').timing,'week');assert.equal(m.tasks.find(t=>t.kind==='growth').timing,'late');
});
test('partial sources clearly labelled and hostile markup escaped; current home details preserved',()=>{
 const data={teachers:[teacher('<img>')]};const m=center.build(data,{evidenceStatus:'ready'},'principal',now);
 const html=center.render(m,{filter:'all',status:{evidence:'unavailable',growth:'loading',schedule:'ready',learning:'ready'}});
 assert.match(html,/لم يكتمل التحقق/);assert.doesNotMatch(html,/<img>/);assert.match(html,/&lt;img&gt;/);
 const home=guided.home(data,{notifications:true});assert.match(home,/dailyLeadershipHost/);assert.match(home,/<details class="card" id="detailedPriorities">/);assert.match(home,/notificationCenterHost/);
});
test('integration reads authorized sources, guards session and opens with explicit non-automatic priority path',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');assert.match(html,/reviewCall\('professional_learning'\)/);assert.match(html,/guidedDataset\(\)!==d\|\|session!==guidedScope\(\)/);assert.match(html,/guidedOpenTeacher\(id,\{priority:true,task:task\.action\}\)/);assert.match(html,/LeadershipCenter\.build\(d/);
});

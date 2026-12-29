import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import ui from '../weekly-followup.js';import center from '../leadership-center.js';import cloud from '../lib/weekly-followup.cjs';
const now=new Date('2026-12-28T06:30:00Z');
const t=(id,x={})=>({id,name:id,subject:'رياضيات',status:'partial',workflow:'draft',rated:5,covered:5,fullyRead:5,...x});
const data={academicYear:'1448/1449هـ',scope:'وكيل شؤون الطلاب',teachers:[t('أ'),t('ب'),t('ج',{workflow:'approved'}),t('د',{workflow:'submitted'}),t('<script>')]};
const proof=(covered)=>({status:covered===11?'complete':covered?'partial':'empty',covered,fileCount:covered,referenceCount:0,limited:false});
const records={'أ':proof(5),'ب':{status:'unknown'},'د':proof(3),'<script>':proof(0)};
const growth={teachers:[{teacherId:'ج',status:'ready',done:11,total:33,supportRequests:1,overdue:1,objectives:[]},{teacherId:'outside',status:'ready',done:33,total:33,supportRequests:3}]};
const learning={programs:[{id:'p',participants:['ج'],status:'completed',impactResult:{count:1}},{id:'hidden',participants:['outside'],status:'completed',impactResult:{count:1}}]};
const status={evidence:'ready',schedule:'ready',growth:'ready',learning:'ready',followup:'ready'};
test('only confirmed evidence, actual meeting, approved plan; unknown and pending approval have no teacher reminder',()=>{
 const m=center.build(data,{records,evidenceStatus:'ready',schedule:{rows:{'أ':{day:'2026-12-30',time:'10:00',duration:20}}},growth,learning},'student_vp',now);
 const r=ui.build(data,m,{growth,learning,status});
 assert.deepEqual(r.reminders.map(x=>x.id),['أ','ج','<script>']);
 assert.deepEqual(r.reminders[0].topics,['evidence','meeting']);
 assert.match(r.reminders[0].text,/10:00/);assert.doesNotMatch(r.reminders[0].text,/درجة|5\/11/);
 assert.equal(r.summary.plans,1);assert.equal(r.summary.done,11);assert.equal(r.summary.total,33);assert.equal(r.summary.programs,1);assert.equal(r.summary.measured,1);
 assert.ok(r.partial);
 const html=ui.render(r,{selected:'<script>',open:true});assert.doesNotMatch(html,/<script>/);assert.match(html,/&lt;script&gt;/);
 const p=ui.print(r);assert.doesNotMatch(p,/<script>/);assert.match(p,/لا يمثل حصرًا/);assert.match(p,/البيانات غير مكتملة/);
});
test('unavailable sources are not reported as zero and no fake contact or numeric data',()=>{
 const m=center.build(data,{},'principal',now),r=ui.build(data,m,{status:{evidence:'loading',growth:'unavailable',learning:'unavailable'}});
 assert.equal(r.summary.plans,null);assert.equal(r.summary.programs,null);assert.equal(r.reminders.length,0);assert.match(ui.summaryText(r),/غير متاح/);assert.match(ui.render(r),/لم|غير مكتملة/);
});
const snapshot={year:'1448/1449هـ',roster:[{id:'a',name:'أ',subject:'رياضيات',assignments:[{id:'u',label:'وكيل شؤون الطلاب',roles:['admin']}]},{id:'b',name:'ب',subject:'رياضيات',assignments:[{id:'v',label:'وكيل الصف الأول',roles:['first_grade_deputy']}]}]};
const vp={role:'student_vp',name:'وكيل'},first={role:'first_grade_vp',name:'وكيل أول'},principal={role:'principal',name:'مدير'};
function mock(){let row;const paths=[];const query=async(path,opts={})=>{paths.push(path);assert.match(path,/^eval_school_settings/);if(!opts.method)return row?[structuredClone(row)]:[];const body=JSON.parse(opts.body);if(opts.method==='POST'&&row)return [];if(opts.method==='PATCH'&&!path.endsWith('eq.'+row.school_meta.version))return [];row={...row,...body};return [structuredClone(row)];};return {query,paths};}
test('explicit log cloud persistence, scoped visibility, concurrency, no grades or sending',async()=>{
 const {query,paths}=mock(),body={academicYear:snapshot.year,version:0,teacherId:'a',topics:['evidence','meeting'],confirmed:true};
 await assert.rejects(cloud.save(query,snapshot,vp,{...body,confirmed:false}),{status:400});
 await assert.rejects(cloud.save(query,snapshot,vp,{...body,teacherId:'b'}),{status:403});
 await assert.rejects(cloud.save(query,snapshot,vp,{...body,topics:['approved']}),{status:400});
 const r=await cloud.save(query,snapshot,vp,body,now);assert.equal(r.version,1);assert.equal(r.rows.a[0].at,now.toISOString());assert.equal(r.rows.a[0].role,'student_vp');assert.equal(Object.keys((await cloud.load(query,snapshot,first)).rows).length,0);assert.equal((await cloud.load(query,snapshot,principal)).rows.a.length,1);
 await assert.rejects(cloud.save(query,snapshot,vp,body,now),{status:409});
 await cloud.save(query,snapshot,principal,{...body,version:1},new Date(now.getTime()+60000));assert.equal((await cloud.load(query,snapshot,vp)).rows.a.length,2);assert.ok(paths.every(x=>x.startsWith('eval_school_settings')));
});
test('manual communication recorded separately from message generation, print and copy',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),api=fs.readFileSync(new URL('../api/cloud.js',import.meta.url),'utf8');
 assert.match(html,/reviewCall\('record_weekly_followup'/);assert.match(html,/confirmed:true/);assert.match(html,/navigator.clipboard.writeText/);assert.match(html,/print-weekly-followup/);assert.match(api,/weeklyFollowup\.save\(query,snapshot,session,body\)/);
});

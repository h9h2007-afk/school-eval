import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),W=require('../lib/review-workspace.cjs'),S=require('../review-schedule.js');
const snapshot={year:'1448/1449هـ',roster:[
 {id:'a',name:'A',subject:'رياضيات',assignments:[{id:'deputy1',label:'وكيل شؤون الطلاب',roles:['admin']}]},
 {id:'b',name:'B',subject:'فيزياء',assignments:[{id:'deputy1',label:'وكيل شؤون الطلاب',roles:['admin']}]},
 {id:'c',name:'C',subject:'كيمياء',assignments:[{id:'deputy2',label:'شؤون تعليمية',roles:['staff_performance_deputy']}]}
]};
const vp={role:'student_vp',name:'وكيل'},other={role:'vice_principal',name:'وكيل آخر'},principal={role:'principal',name:'مدير'};
const teachers=snapshot.roster.map(t=>({id:t.id,name:t.name,reviewer:t.assignments[0].label,workflow:'draft',status:'partial',rated:9}));
const slot={day:'2027-01-17',time:'08:00',duration:20};
const body=(teacherId,version=0,extra={})=>({teacherId,version,academicYear:'1448',slot,...extra});
// In-memory PostgREST contract: independent rows with compare-and-swap.
function db(){
 const map=new Map();const clone=v=>JSON.parse(JSON.stringify(v));const log=[];
 const query=async(path,options={})=>{
  log.push(path);assert.match(path,/^eval_school_settings\?/);
  if(options.method==='POST'){const p=JSON.parse(options.body);if(map.has(p.id))return [];map.set(p.id,p);return [clone(p)];}
  const id=path.match(/id=eq\.([^&]+)/)?.[1],row=map.get(id);
  if(options.method==='PATCH'){
   const ver=Number(path.match(/version=eq\.(\d+)/)?.[1]);if(!row||row.school_meta.version!==ver)return [];
   Object.assign(row,JSON.parse(options.body));return [clone(row)];
  }
  return row?[clone(row)]:[];
 };
 return {query,map,log};
}
test('cloud notification markers are shared by devices of the verified role; other roles remain isolated',async()=>{
 const {query}=db();const init=await W.load(query,snapshot,vp);
 assert.equal(init.notice.version,0);
 const saved=await W.saveNotice(query,snapshot,vp,{academicYear:'1448',version:0,rows:{a:{e:{files:3,refs:1,latest:null,untrusted:'x'},w:'draft',score:5},c:{e:{files:5,refs:0},w:'approved'}}});
 assert.equal(saved.version,1);assert.deepEqual(Object.keys(saved.rows),['a']);
 const second=await W.load(query,snapshot,{...vp,name:'اسم عرض آخر'});assert.deepEqual(second.notice.rows.a,saved.rows.a);assert.equal(second.notice.version,1);
 assert.equal((await W.load(query,snapshot,other)).notice.version,0);
 assert.equal((await W.load(query,snapshot,principal)).notice.version,0);
 await assert.rejects(W.saveNotice(query,snapshot,vp,{academicYear:'1448',version:0,rows:{}}),e=>e.status===409);
 assert.equal((await W.load(query,snapshot,vp)).notice.rows.a.e.files,3);
});
test('calendar is shared and scoped; principal sees the same appointments, other deputy cannot access them',async()=>{
 const {query}=db();
 const first=await W.saveSchedule(query,snapshot,vp,body('a'),teachers);assert.equal(first.version,1);
 assert.equal((await W.load(query,snapshot,principal)).schedule.rows.a.time,'08:00');
 assert.equal((await W.load(query,snapshot,other)).schedule.rows.a,undefined);
 await assert.rejects(W.saveSchedule(query,snapshot,other,body('a',1),teachers),e=>e.status===403);
 await assert.rejects(W.saveSchedule(query,snapshot,vp,body('b',0),teachers),e=>e.status===409);
 await assert.rejects(W.saveSchedule(query,snapshot,vp,body('b',1),teachers),e=>e.status===409);
 const second=await W.saveSchedule(query,snapshot,other,body('c',1),teachers);assert.equal(second.version,2);
 const third=await W.saveSchedule(query,snapshot,vp,body('b',2,{slot:{...slot,time:'08:20'}}),teachers);assert.equal(third.version,3);
 assert.deepEqual(Object.keys((await W.load(query,snapshot,principal)).schedule.rows).sort(),['a','b','c']);
 const cancelled=await W.saveSchedule(query,snapshot,vp,body('a',3,{cancel:true}),teachers);assert.equal(cancelled.rows.a,undefined);
 assert.equal((await W.load(query,snapshot,principal)).schedule.rows.a,undefined);
});
test('reject invalid dates, school times and already documented or locked workflows',async()=>{
 const {query}=db(),window=W.dateWindow('1448/1449هـ');assert.deepEqual(window,{from:'2027-01-17',to:'2027-02-11'});assert.equal(W.dateWindow('1449'),null);
 for(const invalid of [{...slot,day:'2027-01-22'},{...slot,day:'2027-01-16'},{...slot,time:'13:00'},{...slot,day:'2027-02-30'}])assert.throws(()=>W.validateSlot(invalid,window));
 for(const flags of [{reviewDocumented:true},{workflow:'approved'},{workflow:'submitted'},{status:'duplicate'}]){
  await assert.rejects(W.saveSchedule(query,snapshot,vp,body('a'),teachers.map(t=>t.id==='a'?{...t,...flags}:t)),e=>e.status===409);
 }
});
test('suggestion avoids existing appointments and weekends, never changes cloud state',()=>{
 const data={teachers},schedule={rows:{a:slot},window:W.dateWindow('1448')};
 assert.deepEqual(S.suggest(data,schedule,'b',20,'2027-01-17T07:00'),{...slot,time:'08:20'});
 assert.deepEqual(S.suggest(data,schedule,'c',20,'2027-01-17T07:00'),slot);
 assert.equal(S.suggest(data,schedule,'a',20,'2027-02-12T07:00'),null);
 assert.equal(S.status(teachers[0],slot,'2027-01-17T08:05'),'scheduled');
 assert.equal(S.status(teachers[0],slot,'2027-01-17T08:21'),'overdue');
 assert.equal(S.status({...teachers[0],reviewDocumented:true},slot),'done');
 assert.equal(S.status({...teachers[0],workflow:'approved'},slot),'locked');
});
test('rendered calendar safe, read-only status, explicit cloud save only',()=>{
 const d={teachers:teachers.map(t=>({...t,name:'<script>alert(1)</script>'}))},schedule={rows:{a:slot},window:W.dateWindow('1448')};
 const markup=S.render(d,schedule,{expanded:true,form:{id:'a',...slot}});assert.doesNotMatch(markup,/<script>/);assert.match(markup,/حفظ الموعد سحابيًا/);
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),api=fs.readFileSync(new URL('../api/cloud.js',import.meta.url),'utf8');
 assert.match(html,/reviewCall\('review_workspace'\)/);assert.match(html,/reviewCall\('save_review_appointment'/);assert.match(html,/reviewCall\('save_notification_baseline'/);assert.doesNotMatch(html,/eval-notifications-v1:/);
 assert.match(api,/reviewWorkspace.saveSchedule/);assert.match(api,/reviewWorkspace.saveNotice/);
});

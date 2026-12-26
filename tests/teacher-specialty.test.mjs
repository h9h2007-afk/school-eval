import test from 'node:test';
import assert from 'node:assert/strict';
import specialty from '../lib/teacher-specialty.cjs';
import scope from '../lib/leadership-scope.cjs';
import draft from '../lib/draft-sync.cjs';
const year='1448/1449هـ',uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const reviewers=[{id:uid(100),label:'وكيل شؤون الطلاب',roles:['admin']},{id:uid(101),label:'وكيل الصف الأول',roles:['first_grade_deputy']},{id:uid(102),label:'وكيل الشؤون التعليمية',roles:['staff_performance_deputy']}];
const roster=Array.from({length:40},(_,i)=>({id:uid(i+1),name:'معلم '+i,subject:i===0?'رياضيات':'غير محدد',assignments:[reviewers[i<13?0:i<25?1:2]]}));
const snapshot={year,roster};
const actor={name:'Synthetic',role:'principal'};
function fixture(){
 const rows=new Map(),calls=[];
 const query=async(path,opt)=>{
  calls.push(path);assert.match(path,/^eval_school_settings\?/);
  if(!opt)return [...rows.values()].filter(r=>path.includes(r.id));
  const body=JSON.parse(opt.body);
  if(opt.method==='POST'){if(rows.has(body.id))return [];rows.set(body.id,body);return [body];}
  const id=path.match(/id=eq\.([^&]+)/)[1],v=+path.match(/version=eq\.(\d+)/)[1];
  if(rows.get(id)?.school_meta.version!==v)return [];
  const next={...rows.get(id),...body};rows.set(id,next);return [next];
 };
 return {rows,query,calls};
}
test('all 40 specialties saved independently; no evidence, grades or primary settings accessed',async()=>{
 const f=fixture(),snap=await specialty.load(f.query,snapshot,'principal');
 const result=await specialty.save(f.query,snap,'principal',roster.map((t,i)=>({id:t.id,subject:['رياضيات','فيزياء','لغة عربية'][i%3],version:0})),actor);
 assert.equal(result.filter(r=>r.ok).length,40);
 const next=await specialty.load(f.query,snapshot,'principal');
 assert.equal(scope.directory(next,'principal').filter(t=>t.subjectSource==='manual').length,40);
 assert.equal(scope.leadershipDataset(next,'principal',[]).teachers.filter(t=>t.subjectSource==='manual').length,40);
 assert.equal(f.rows.has('main'),false);
 assert.ok(f.calls.every(p=>!p.includes('eval_records')));
});
test('blank source retains manual, conflicting source flagged, explicit Waed choice releases override',async()=>{
 const f=fixture(),s=await specialty.load(f.query,snapshot,'principal');
 await specialty.save(f.query,s,'principal',[{id:uid(2),subject:'فيزياء',version:0}],actor);
 const changed={...snapshot,roster:roster.map(t=>t.id===uid(2)?{...t,subject:'أحياء'}:t)};
 const next=await specialty.load(f.query,changed,'principal'),t=next.roster[1];
 assert.equal(t.subject,'فيزياء');assert.equal(t.subjectConflict,true);assert.equal(t.waedSubject,'أحياء');
 const blank=await specialty.load(f.query,snapshot,'principal');assert.equal(blank.roster[1].subject,'فيزياء');
 assert.equal((await specialty.save(f.query,next,'principal',[{id:t.id,useWaed:true,version:1}],actor))[0].ok,true);
 assert.equal((await specialty.load(f.query,changed,'principal')).roster[1].subject,'أحياء');
});
test('deputy cannot write out-of-scope or mixed batch; stale writes do not overwrite',async()=>{
 const f=fixture(),s=await specialty.load(f.query,snapshot,'student_vp');
 assert.equal(scope.directory(s,'student_vp').length,13);
 await assert.rejects(specialty.save(f.query,s,'student_vp',[{id:uid(1),subject:'أحياء',version:0},{id:uid(14),subject:'أحياء',version:0}],actor),/خارج النطاق/);
 assert.equal(f.rows.size,0);
 await specialty.save(f.query,s,'student_vp',[{id:uid(1),subject:'أحياء',version:0}],actor);
 assert.equal((await specialty.save(f.query,s,'student_vp',[{id:uid(1),subject:'فيزياء',version:0}],actor))[0].conflict,true);
 assert.equal((await specialty.load(f.query,snapshot,'student_vp')).roster[0].subject,'أحياء');
 await assert.rejects(specialty.save(f.query,s,'student_vp',[{id:uid(1),subject:'غير محدد',version:0}],actor));
});
test('manual specialty used in draft, never alters grades or prior signed review',()=>{
 const t=specialty.resolve(roster[0],{manualSubject:'أحياء',version:1});
 const row={model_key:'teacher',stage:'midyear',workflow_status:'draft',record_json:{waedTeacherId:t.id,academicYear:year,scores:{c_duties:5},attachments:{c_duties:[{name:'saved'}]},aiAnalyses:{c_duties:{cached:true}},subject:'رياضيات'}};
 const r=draft.reconcile(row,{teacherId:t.id,academicYear:year,scores:{}},t,year);
 assert.equal(r.subjectSource,'manual');assert.equal(r.next.subject,'أحياء');
 for(const k of ['scores','attachments','aiAnalyses'])assert.deepEqual(r.next[k],row.record_json[k]);
 assert.throws(()=>draft.reconcile({...row,record_json:{...row.record_json,reviewSession:{}}},{teacherId:t.id,academicYear:year,scores:{}},t,year));
});

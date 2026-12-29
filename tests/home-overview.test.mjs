import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import overview from '../lib/home-overview.cjs';
const teacher=(id,role,label,reviewer)=>({id,name:id,subject:'رياضيات',assignments:[{id:reviewer,label,roles:[role]}]});
const snapshot={year:'1448/1449هـ',roster:[teacher('a','admin','وكيل شؤون الطلاب','u'),teacher('b','first_grade_deputy','وكيل الصف الأول','v'),teacher('c','staff_performance_deputy','وكيل الشؤون التعليمية','w')]};
const now=new Date('2026-12-28T09:00:00Z');
const all=[{id:'ra',stage:'midyear',model_key:'teacher',workflow_status:'draft',record_json:{waedTeacherId:'a',academicYear:'1448هـ',scores:{},attachments:{},aiAnalyses:{},secret:'never expose'}},{id:'rb',stage:'midyear',model_key:'teacher',workflow_status:'draft',record_json:{waedTeacherId:'b',academicYear:'1448هـ',scores:{},attachments:{},aiAnalyses:{}}}];
const mock=(fail='')=>{const paths=[];return {paths,query:async(path,opts={})=>{paths.push(path);assert.equal(opts.method,undefined);if(fail&&path.includes(fail))throw Error('private source failure');return path.startsWith('eval_records')?all:[];}}};
test('one evaluation read supplies both projections; four roles see only authorized scope; no writes or raw records',async()=>{
 for(const [role,ids] of [['principal',['a','b','c']],['student_vp',['a']],['first_grade_vp',['b']],['vice_principal',['c']]]){
  const {query,paths}=mock();const r=await overview.load(query,snapshot,{role,name:'actor'},now);
  assert.equal(r.schema,1);assert.deepEqual(r.leadership.teachers.map(t=>t.id),ids);
  assert.deepEqual(r.sources.growth.data.teachers.map(t=>t.teacherId),ids);
  assert.equal(paths.filter(p=>p.startsWith('eval_records')).length,1);assert.equal(paths.length,5);
  assert.ok(paths.every(p=>/^(eval_records|eval_school_settings)/.test(p)));
  assert.ok(Object.values(r.sources).every(s=>s.status==='ready'));assert.doesNotMatch(JSON.stringify(r),/never expose/);
 }
});
test('independent source failure is explicit, other sources still ready; no error details leak',async()=>{
 const {query}=mock('weekly_followup_v1');const r=await overview.load(query,snapshot,{role:'principal'},now);
 assert.equal(r.sources.followup.status,'unavailable');assert.equal(r.sources.learning.status,'ready');assert.equal(r.sources.growth.status,'ready');assert.equal(r.leadership.teachers.length,3);assert.doesNotMatch(JSON.stringify(r),/private source failure/);
});
test('ambiguous assignment fails closed before database reads; record failure fails whole snapshot',async()=>{
 const {query,paths}=mock();await assert.rejects(overview.load(query,{...snapshot,roster:[...snapshot.roster,teacher('d','admin','وكيل شؤون الطلاب','another')]},{role:'student_vp'},now),{status:403});assert.equal(paths.length,0);
 await assert.rejects(overview.load(mock('eval_records').query,snapshot,{role:'principal'},now));
});
test('bounded evaluation response rejects truncation',async()=>{await assert.rejects(overview.load(async p=>p.startsWith('eval_records')?Array(500).fill(all[0]):[],snapshot,{role:'principal'},now),{status:503});});
test('integration uses combined snapshot, legacy fallback only on missing route, stale authorization cleared, print bypasses evidence rendering',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),api=fs.readFileSync(new URL('../api/cloud.js',import.meta.url),'utf8');
 assert.match(html,/reviewCall\('home_overview'\)/);assert.match(html,/if\(!combined\)\{void loadNotificationGrowth/);assert.match(html,/إجراء غير معروف/);assert.match(html,/if\(tab===state.activeTab&&key===guidedScope\(\)\)renderGuidedView/);assert.match(html,/print-weekly-followup'\)\|\|document.body.classList.contains\('print-evidence-progress'\)\)return/);assert.match(api,/homeOverview.load\(query,snapshot,session\)/);
});

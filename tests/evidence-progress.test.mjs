import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs';
const require=createRequire(import.meta.url),p=require('../lib/evidence-progress.cjs'),g=require('../guided-workflow.js'),{CRITERIA}=require('../lib/leadership-scope.cjs');
const id='teacher-a',year='1448/1449هـ';
const manifest=(items,overrides={})=>({teacher:{id},academicYear:year,items,...overrides});
const group=(cid,i=1)=>({criterionId:cid,files:[{id:'f'+i}]});
test('eleven distinct Waed criteria complete, regardless of grades or local imports',()=>{
 const result=p.summarize(id,manifest(CRITERIA.map(([cid],i)=>group(cid,i))),year,11);
 assert.equal(result.status,'complete');assert.equal(result.covered,11);assert.equal(result.missing.length,0);
 assert.equal(p.summarize(id,manifest([group('c_duties'),group('c_duties',2)]),year,2).covered,1);
});
test('verified zero distinct from failures, missing totals, wrong year and duplicates',()=>{
 assert.equal(p.summarize(id,manifest([]),year,0).status,'empty');
 for(const body of [null,manifest([],{teacher:{id:'other'}}),manifest([],{academicYear:'1447هـ'}),manifest([group('c_duties'),group('c_plc')])])assert.equal(p.summarize(id,body,year,0).status,'unknown');
 assert.equal(p.summarize(id,manifest([]),year,null).status,'unknown');
});
test('schema 2 links are separate; missing or unavailable files do not imply zero',()=>{
 const body=manifest([{criterionId:'c_duties',files:[],references:[{id:'r1'}]}],{schema:2,evidenceSummary:{total:1,fileCount:0,referenceCount:1,unavailableCount:0}});
 const v=p.summarize(id,body,year,1);assert.equal(v.status,'partial');assert.equal(v.referenceCount,1);assert.equal(v.covered,0);
 assert.equal(p.summarize(id,{...body,evidenceSummary:{total:2,fileCount:0,referenceCount:1,unavailableCount:1}},year,2).status,'unknown');
 assert.equal(p.summarize(id,manifest([group('c_duties')]),year,2).status,'unknown');
});
test('ordering and filtering do not conflate uploads, analysis, scores or unknown',()=>{
 const d={teachers:[{id:'a',name:'A',subject:'علوم',rated:0},{id:'b',name:'B',subject:'رياضيات',rated:11},{id:'c',name:'C',subject:'علوم',rated:11}]};
 const records={a:{status:'complete',covered:11},b:{status:'empty',covered:0},c:{status:'unknown',covered:null}};
 assert.deepEqual(g.progressRows(d,records).rows.map(x=>x.id),['a','b','c']);
 assert.deepEqual(g.progressRows(d,records,{order:'asc'}).rows.map(x=>x.id),['b','a','c']);
 assert.equal(g.progressRows(d,records,{subject:'علوم'}).counts.unknown,1);
 assert.deepEqual(g.progressRows(d,records,{status:'empty'}).rows.map(x=>x.id),['b']);
 const markup=g.progressPanel({...d,criteria:CRITERIA.map(([id,title])=>({id,title})),academicYear:year},records);
 assert.match(markup,/متابعة إنجاز المعلمين/); assert.match(markup,/عدم التحقق لا يعني عدم الرفع/);
});
test('metadata batch validates scope even for principal and sends no files, URLs or scores',()=>{
 const api=fs.readFileSync(new URL('../api/waed.js',import.meta.url),'utf8');
 const body=api.slice(api.indexOf("if(action==='evidence_progress')"),api.indexOf("if (action === 'list_teachers'"));
 assert.match(body,/teacherScopeIds\(snapshot,session.role\)/);assert.match(body,/assertTeacherScope\(allowed,id\)/);
 assert.match(body,/ids.length>8/);assert.match(body,/action:'get_teacher_evidence'/);assert.doesNotMatch(body,/fetch_file|arrayBuffer|Gemini|OpenAI|upsert|\.scores/);
});

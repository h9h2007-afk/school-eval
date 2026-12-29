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
 for(const body of [null,manifest([],{teacher:{id:'other'}}),manifest([],{academicYear:'1447هـ'})])assert.equal(p.summarize(id,body,year,0).status,'unknown');
 assert.equal(p.summarize(id,manifest([]),year,null).status,'unknown');
});
test('schema 2 links are separate; missing or unavailable files do not imply zero',()=>{
 const body=manifest([{criterionId:'c_duties',files:[],references:[{id:'r1'}]}],{schema:2,evidenceSummary:{total:1,fileCount:0,referenceCount:1,unavailableCount:0}});
 const v=p.summarize(id,body,year,1);assert.equal(v.status,'partial');assert.equal(v.referenceCount,1);assert.equal(v.covered,0);
 const limited=p.summarize(id,{...body,evidenceSummary:{total:2,fileCount:0,referenceCount:1,unavailableCount:1}},year,2);assert.equal(limited.status,'partial');assert.equal(limited.limited,true);
 const partial=p.summarize(id,manifest([group('c_duties')]),year,2);assert.equal(partial.status,'partial');assert.equal(partial.limited,true);assert.equal(partial.missing.length,0);assert.equal(partial.unconfirmed.length,10);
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

test('actual Waed manifest shape: signed URLs with no evidence ID, including all eleven criteria',()=>{
 const origin='https://school.example.com',prefix=origin+'/storage/v1/object/sign/teacher-review-evidence/';
 const items=CRITERIA.map(([cid,title],i)=>({criterionKey:'uuid-'+i,criterionTitle:title,files:[{name:'ملف',mimeType:'application/pdf',signedUrl:prefix+'review/file-'+i+'.pdf?token=temporary'}]}));
 const v=p.summarize(id,manifest(items),year,11,origin);
 assert.equal(v.status,'complete');assert.equal(v.covered,11);assert.equal(v.fileCount,11);assert.equal(v.limited,false);assert.doesNotMatch(JSON.stringify(v),/temporary|signedUrl|school.example/);
 assert.equal(p.summarize(id,manifest(items),year,14,origin).status,'complete');
 assert.equal(p.summarize(id,manifest(items),year,14,origin).limited,true);
 assert.equal(p.summarize(id,manifest(items),year,11,'https://other.example.com').status,'unknown');
 const duplicate=p.summarize(id,manifest([{...items[0],files:[items[0].files[0],{...items[0].files[0],signedUrl:prefix+'review/file-0.pdf?token=renewed'}]}]),year,2,origin);assert.equal(duplicate.status,'partial');assert.equal(duplicate.fileCount,1);assert.equal(duplicate.limited,true);
});
test('schema 2 signed file manifest and unavailable files show only verified coverage',()=>{
 const origin='https://school.example.com',files=[{name:'شاهد',signedUrl:origin+'/storage/v1/object/sign/teacher-review-evidence/review/a.pdf?token=abc'}];
 const body=manifest([{criterionTitle:'إعداد وتنفيذ خطة التعلم',files,references:[]}],{schema:2,evidenceSummary:{total:2,fileCount:1,referenceCount:0,unavailableCount:1}});
 const result=p.summarize(id,body,year,2,origin);
 assert.equal(result.status,'partial');assert.equal(result.covered,1);assert.equal(result.limited,true);assert.equal(result.unconfirmed.includes('c_lesson_plan'),false);assert.equal(result.missing.length,0);
});

test('reused uploaded file across two criteria is confirmed, malformed third does not hide both',()=>{
 const origin='https://school.example.com',url=origin+'/storage/v1/object/sign/teacher-review-evidence/review/a.pdf?token=test';
 const body=manifest([{criterionId:'c_duties',files:[{signedUrl:url}]},{criterionId:'c_plc',files:[{signedUrl:url}]},{criterionId:'c_parents',files:[{name:'missing'}]}]);
 const v=p.summarize(id,body,year,3,origin);assert.equal(v.covered,2);assert.equal(v.fileCount,2);assert.equal(v.limited,true);
 assert.equal(v.unconfirmed.includes('c_duties'),false);
});
test('saved coverage shows full and partial results without treating them as live Waed verification',()=>{
 const counts=Object.fromEntries(CRITERIA.map(([id],i)=>[id,i<5?2:0]));
 const d={teachers:[{id:'a',name:'A',status:'complete',covered:11,cached:11,savedEvidenceCount:Object.fromEntries(CRITERIA.map(([id])=>[id,2]))},{id:'b',name:'B',status:'partial',covered:5,cached:5,savedEvidenceCount:counts},{id:'c',name:'C',status:'duplicate',covered:11}],criteria:CRITERIA.map(([id,title])=>({id,title})),academicYear:year};
 const live={a:p.unknown('a','timeout',22),b:p.unknown('b','bridge_unavailable',10),c:p.unknown('c')};
 const result=g.progressRows(d,live);assert.equal(result.counts.saved,2);assert.equal(result.counts.complete,0);assert.equal(result.counts.unknown,1);
 assert.equal(result.rows[0].progress.covered,11);assert.equal(result.rows[0].progress.source,'cloud');assert.equal(result.rows[1].progress.covered,5);
 assert.equal(result.rows[1].progress.savedMissing.length,6);
 const html=g.progressPanel(d,live);assert.match(html,/مكتمل وفق السجل المحفوظ/);assert.match(html,/استكمال جزئي وفق السجل المحفوظ/);assert.match(html,/انتهت مهلة جلب بيان الشواهد/);
 const fresh=g.progressRows(d,{...live,a:{status:'complete',covered:11,fileCount:22,referenceCount:0}});assert.equal(fresh.counts.complete,1);assert.equal(fresh.counts.saved,1);
});
test('metadata timeouts are reported and retried without rerunning all teachers',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/i\+=4\)await retrieve/);
 assert.match(html,/retry\.slice\(i,i\+2\)\.map\(id=>retrieve\(\[id\]\)\)/);
 const api=fs.readFileSync(new URL('../api/waed.js',import.meta.url),'utf8');
 assert.match(api,/timeout=32000/);assert.match(api,/reason:\['TimeoutError','AbortError'\]/);
});

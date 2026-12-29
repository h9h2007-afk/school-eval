import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const C=require('../growth-continuity.js');
const D=require('../growth-dashboard.js');
const criteria=[{id:'c_assessment',title:'تنويع أساليب التقويم'},{id:'c_analysis',title:'تحليل النتائج'}];
const base={teacherId:'t1',recordId:'r1',name:'معلم',subject:'رياضيات',reviewer:'وكيل',status:'ready',done:2,total:3,measurement:{},objectives:[{id:'c_assessment',done:2,total:3}]};
test('unapproved, disputed and unknown never imply execution or impact',()=>{
 for(const [status,expected] of [['waiting','review'],['duplicate','verify'],['year_unknown','verify'],['unknown','unconfirmed']]){
  const row=C.build([{...base,status,overdue:8,supportRequests:4}])[0];
  assert.equal(row.key,expected);assert.equal(row.recordId,null);assert.equal(row.objective,'');
 }
});
test('each verified plan has one prioritized and evidence-based proposal',()=>{
 const row={...base,supportRequests:1,pendingTeacher:1,measurementDue:1,overdue:1,objectives:[{id:'c_analysis',supportRequest:true}]};
 const result=C.build([row],criteria);
 assert.equal(result.length,1);assert.equal(result[0].key,'support');assert.equal(result[0].objective,'تحليل النتائج');
 assert.equal(C.actionFor({...base,pendingTeacher:1,overdue:1}),'feedback');
 assert.equal(C.actionFor({...base,measurementDue:1}),'measure');
 assert.equal(C.actionFor({...base,measurement:{regressed:1}}),'measure');
 assert.equal(C.actionFor({...base,overdue:1}),'late');
 assert.equal(C.actionFor(base),'execute');
});
test('completion is not impact; missing totals remain unconfirmed',()=>{
 assert.equal(C.actionFor({...base,done:3,measurement:{awaiting:1}}),'measure');
 assert.equal(C.actionFor({...base,done:3}),'reflect');
 assert.equal(C.actionFor({...base,done:undefined,total:undefined}),'unconfirmed');
 assert.equal(C.actionFor({...base,total:0,done:0}),'unconfirmed');
});
test('scope is filtered upstream and grouping is a partition without mutating records',()=>{
 const rows=[base,{...base,teacherId:'t2',name:'آخر',subject:'فيزياء',status:'waiting'}],copy=structuredClone(rows);
 const filtered=D.select(rows,{subject:'رياضيات'});
 const items=C.build(filtered,criteria);
 assert.equal(items.length,1);assert.equal(C.counts(items).reduce((a,x)=>a+x.count,0),1);
 assert.deepEqual(rows,copy);
 assert.doesNotMatch(C.render(filtered,criteria),/فيزياء/);
});
test('print is aggregate only and excludes unapproved measurements',()=>{
 const row={...base,name:'<script>secret</script>',measurement:{achieved:1}};
 const other={...base,status:'waiting',name:'PRIVATE',measurement:{achieved:900},done:800,total:900};
 const d={academicYear:'1448',asOf:'now',teachers:[row,other]};
 const html=C.print(d,[row,other],criteria,'<unsafe>');
 assert.doesNotMatch(html,/secret|PRIVATE|900|٩٠٠|<unsafe>/);
 assert.match(html,/&lt;unsafe&gt;/);assert.match(html,/١ \/ ٢/);assert.match(html,/١ \/ ١/);
});
test('HTML escaped, no write or AI calls and only approved plans expose followup',()=>{
 const html=C.render([{...base,name:'<img onerror=evil>',teacherId:'" onfocus="evil',recordId:'"x'}, {...base,status:'waiting',teacherId:'waiting',recordId:'blocked'}],criteria);
 assert.doesNotMatch(html,/<img|data-growth-record="blocked"/);
 assert.match(html,/data-growth-history="waiting"/);
 assert.match(html,/&lt;img/);
 const src=readFileSync(new URL('../growth-continuity.js',import.meta.url),'utf8');
 assert.doesNotMatch(src,/\bfetch\s*\(|localStorage|reviewCall|\bXMLHttpRequest\b/);
});
test('integration uses filtered dataset, checks latest scoped dashboard, and isolates printing',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/GrowthContinuity\.render\(assistantRows,TEACHER_CRITERIA\)/);
 assert.match(html,/growthDashboard===d&&d\.scopeKey===currentGrowthDashboardScope\(\)/);
 assert.match(html,/assistantRows\.some\(t=>t\.teacherId===b\.dataset\.growthHistory\)/);
 assert.match(html,/GrowthContinuity\.print\(d,assistantRows,TEACHER_CRITERIA,scope\)/);
 assert.match(html,/body\.print-growth-continuity>\*:not\(#growthContinuityPrint\)/);
});

test('continuity and assistant remain independent dashboard sections',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.equal((html.match(/\.growth-school > \.leadership-cards/g)||[]).length,2);
});

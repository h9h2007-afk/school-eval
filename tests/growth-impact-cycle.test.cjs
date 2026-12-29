const {test}=require('node:test'),assert=require('node:assert/strict');
const G=require('../growth-dashboard.js');
const criteria=[{id:'a',title:'اختبار أ'},{id:'b',title:'اختبار ب'}];
const obj=(id,measurementStatus,done=0,extra={})=>({id,total:3,done,measurementStatus,...extra});
const ready=(objectives,extra={})=>({status:'ready',teacherId:'t',recordId:'r',name:'معلم تجريبي',subject:'علوم',objectives,...extra});
test('approved-plan cycle distinguishes completed activities from measured outcome',()=>{
 const rows=[ready([obj('a','not_set',3),obj('b','awaiting',3)])];let s=G.impactCycle(rows,criteria);
 assert.equal(s.counts.baseline,1);assert.equal(s.counts.awaiting,1);assert.equal(s.measured,0);assert.equal(s.total,2);
});
test('measurement can exist before completion, action still asks for completion',()=>{
 const s=G.impactCycle([ready([obj('a','achieved',1),obj('b','regressed',3)])],criteria);
 assert.equal(s.measured,2);assert.equal(s.counts.achieved,1);assert.equal(s.items[0].id,'b');assert.match(s.items[1].action,/استكمل الأنشطة/);
});
test('support and pending reports precede measurement and execution',()=>{
 const s=G.impactCycle([ready([obj('a','awaiting',3,{measurementDue:true}),obj('b','not_set',0,{supportRequest:true})])],criteria);
 assert.equal(s.items[0].id,'b');assert.equal(s.items[1].priority,3);
});
test('unapproved plans and conflicts cannot count even when provided fabricated objectives',()=>{
 const rows=[ready([obj('a','achieved',3)],{status:'waiting'}),ready([obj('a','achieved',3)],{status:'duplicate'})];
 const s=G.impactCycle(rows,criteria);assert.equal(s.total,0);assert.equal(s.measured,0);assert.equal(s.waiting,1);assert.equal(s.conflicts,1);
 assert.match(G.cycleMarkup(rows,criteria),/لا توجد خطط معتمدة/);
});
test('unavailable or conflicting goal metadata remains unknown rather than zero',()=>{
 const s=G.impactCycle([ready([obj('a','achieved',3),obj('a','regressed',3)])],criteria);assert.equal(s.counts.unknown,2);assert.equal(s.measured,0);
 assert.equal(G.cycleStage(obj('b','not_set',4)),'unknown');
});
test('read-only projection with escaped values and targeted authorized objective links',()=>{
 const rows=[ready([obj('a','improved',2),obj('b','unchanged',3)],{name:'<img src=x>',recordId:'r" onmouseover="'})];const before=JSON.stringify(rows);
 const markup=G.cycleMarkup(rows,criteria,true);assert.equal(JSON.stringify(rows),before);assert.doesNotMatch(markup,/<img src=x>/);
 assert.match(markup,/data-growth-objective="a"/);assert.match(markup,/r&quot; onmouseover=&quot;/);
 assert.doesNotMatch(G.cycleMarkup(rows,criteria,false),/data-growth-record/);
});
test('render uses scoped filtered results for cycle, no unrelated teacher or score data',()=>{
 const rows=[ready([obj('a','achieved',3)],{subject:'علوم',name:'ألف'}),ready([obj('a','regressed',3)],{subject:'رياضيات',name:'باء'})];
 const markup=G.render({teachers:rows,academicYear:'1448'},{subject:'علوم'},criteria,{canOpen:true});
 const part=markup.slice(markup.indexOf('id="impactJourney"'),markup.indexOf('class="card impact-board"'));
 assert.match(part,/ألف/);assert.doesNotMatch(part,/باء/);assert.match(part,/لا تُحسب الأهداف غير المقاسة ضعفًا/);
});

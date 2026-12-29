const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const h=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const src=h.slice(h.indexOf('    function verifiedProfessionalRequirements'),h.indexOf('    function professionalDraft'))+h.slice(h.indexOf('    function meetingModel'),h.indexOf('    function renderReviewPanel'));
const {meetingModel,meetingMinutes,meetingCards}=new Function('TeacherReviewUI','SCORE_REQUIREMENTS',src+';return {meetingModel,meetingMinutes,meetingCards}')({subjectProfile:()=>({activity:'النمذجة الجزيئية'})},{c_plc:{4:['نقل الخبرات'],5:['قيادة المبادرات']}});
test('dialogue is linked to subject, citation and current rubric',()=>{
 const rows=[{c:{id:'c_plc',title:'المجتمع المهني'},sc:3,files:[{}],a:{results:[{ok:true,visual:true}]},adv:{checks:[{file:1,supported:true,requirement:'تبادل الخبرة'}]}}];
 const m=meetingModel(rows,[{id:'c_plc',practice:'زيارة زميل'}],'الكيمياء');
 assert.match(m.focus[0].question,/تبادل الخبرة.*النمذجة الجزيئية/);assert.match(m.strengths[0],/الشاهد ١/);
 assert.match(m.focus[0].path,/نقل الخبرات/);assert.match(m.focus[0].extension,/قيادة المبادرات/);
 const cards=meetingCards(m,'الكيمياء',String,true);assert.equal(cards.match(/<article/g).length,4);assert.match(cards,/mgDiscussion/);assert.doesNotMatch(meetingCards(m,'الكيمياء',String,false),/mgDiscussion/);
});
test('minutes retain typed content without attributing suggestions to the teacher',()=>{
 assert.equal(meetingMinutes('','',''),'');const m=meetingMinutes('قديم','ناقشنا الملاحظة','');
 assert.equal(m,'قديم\nملخص الحوار — ناقشنا الملاحظة');assert.equal(meetingMinutes(m,'ناقشنا الملاحظة',''),m);
 assert.match(meetingMinutes('','','زيارة'),/الإجراء والمسؤول — زيارة/);
});

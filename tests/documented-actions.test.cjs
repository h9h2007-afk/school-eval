const test=require('node:test'),assert=require('node:assert/strict'),E=require('../lib/advisory-engine.cjs');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const cases={
 c_plc:'يقدم الشاهد استمارة زيارة تبادلية بين معلم ومعلم آخر تتضمن تبادلاً للخبرات ومناقشة أساليب التدريس مع توثيق بصري للزيارة.',
 c_environment:'يثبت الشاهد وجود بطاقة توثيق تهيئة الصف وتنظيم المقاعد والوسائل وبيئة صفية آمنة مع صور توثيقية للصف الدراسي.',
 c_tech:'يثبت الشاهد استخدام منصة مدرستي في رصد الواجبات والأنشطة وتصحيحها، ولكنه لا يثبت تنوعها.',
 c_lesson_plan:'يثبت الشاهد وجود خطة توزيع منهج تتضمن أسابيع دراسية وموضوعات مقسمة لكل أسبوع.'
};
function grade(id,summary){
 const a={results:[{name:'doc',ok:true,visual:true,summary}],totalEvidence:1};
 const r={workflowStatus:'draft',scores:{},attachments:{[id]:[{name:'doc'}]},aiAnalyses:{[id]:a}};
 const g=E.displayAdvisory(r,a,{id});assert.deepEqual(r.scores,{});return g;
}
for(const [id,s] of Object.entries(cases))test(id+' documented action',()=>{
 const g=grade(id,s);assert.equal(g?.score,3);assert.equal(g.kind,'provisional');assert.equal(g.practice.file,1);
 assert.equal(grade(id,'لا يثبت الشاهد '+s.split('الشاهد ')[1])?.score,null);
});
test('no grade from unrelated activity',()=>assert.equal(grade('c_improve_results','يظهر الشاهد صوراً لنشاط صفي ولا يثبت تقديم دعم إضافي للمتعثرين.')?.score,null));
test('background refresh protects readings and cannot trigger AI',()=>{
 const loses=new Function(html.slice(html.indexOf('    function wouldLoseReadings'),html.indexOf('    async function importWaedTeacher'))+';return wouldLoseReadings')();
 const old={results:[{ok:true}]};assert.ok(loses(old,null));assert.ok(loses(old,{results:[{ok:false}]}));assert.ok(!loses(old,old));
 assert.match(html,/if\(options.refreshOnly&&wouldLoseReadings/);assert.match(html,/r.subject,\{auto:manual,refreshOnly:true\}/);
});

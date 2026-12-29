const test=require('node:test'),assert=require('node:assert/strict'),E=require('../lib/advisory-engine.cjs');
const report='يوثق الشاهد تقريراً لاجتماع أولياء الأمور (الجمعية العمومية) يتضمن جدول الأعمال، نسب الحضور، مناقشة التحصيل والسلوك، نتائج قياس رضا أولياء الأمور، والتوصيات المرتبطة بالشراكة الأسرية، بالإضافة إلى صور توثيقية للاجتماع.';
function grade(summary){
 const name='محاضر اللقاءات الدورية والتقارير المرسلة للأسر',id='c_parents';
 const a={results:[{name,summary,ok:true,visual:true}],totalEvidence:1};
 const rec={workflowStatus:'draft',scores:{},attachments:{[id]:[{name}]},aiAnalyses:{[id]:a}};
 const g=E.displayAdvisory(rec,a,{id});assert.deepEqual(rec.scores,{});return g;
}
test('attendance and discussion in documented minutes establish content only',()=>{
 const g=grade(report);assert.equal(g.score,3);assert.equal(g.kind,'provisional');assert.deepEqual(g.missing,['تواصل منتظم عند الحاجة']);assert.match(g.checks[0].quote,/مناقشة التحصيل/);
});
for(const s of ['جدول الأعمال، مناقشة التحصيل والسلوك','دعوة لاجتماع أولياء الأمور لمناقشة التحصيل والسلوك','يوثق الشاهد تقرير اجتماع أولياء الأمور يتضمن جدول الأعمال ومناقشة التحصيل والسلوك فقط.','لا يثبت الشاهد عقد الاجتماع.'])test(s,()=>assert.equal(grade(s)?.score??null,null));
test('negation and plans do not establish content',()=>{
 for(const s of ['لم تتم مناقشة','توصيات بشأن مناقشة','ينبغي مناقشة'])assert.equal(grade(report.replace('مناقشة',s))?.score??null,null);
});
test('saved details prefer actual per-file reading over stale pending text',()=>{
 const h=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const details=new Function(h.slice(h.indexOf('    function savedReadingDetails'),h.indexOf('    function autoAdvisoryState'))+';return savedReadingDetails')();
 const text=details({summary:'بانتظار القراءة',results:[{ok:true,summary:report}]});
 assert.ok(text.includes(report));assert.ok(!text.includes('بانتظار'));
});

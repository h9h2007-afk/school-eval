const test=require('node:test'),assert=require('node:assert/strict'),E=require('../lib/advisory-engine.cjs');
const text='يُثبت الشاهد تنفيذ اجتماع جمعية عمومية لأولياء الأمور تضمن عرضاً لأهداف المدرسة، استعراضاً لمستوى التحصيل والانضباط، ومناقشة قنوات التواصل وقياس رضا أولياء الأمور عبر استبانة وتحليل للنتائج والخروج بتوصيات تطويرية. لا يثبت الشاهد وجود شراكة مستدامة طويلة الأمد أو مبادرات مبتكرة تتجاوز الاجتماع الدوري الحالي، كما يفتقر إلى تقديم أدلة على تكرار هذه الممارسات بشكل دوري أو وجود شراكة أسرية منظمة ومستمرة خارج إطار اللقاءات المباشرة.';
function score(summary){
 const name='doc',id='c_parents',a={results:[{name,summary,ok:true,visual:true}],totalEvidence:1};
 return E.displayAdvisory({workflowStatus:'draft',attachments:{[id]:[{name}]},aiAnalyses:{[id]:a}},a,{id});
}
test('executed association meeting gives information but does not prove recurrence',()=>{
 const g=score(text);assert.equal(g.score,3);assert.deepEqual(g.missing,['تواصل منتظم عند الحاجة']);
 assert.equal(score(text.replace('تنفيذ','خطة لعقد'))?.score??null,null);
});

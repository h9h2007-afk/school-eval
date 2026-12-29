const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict'),test=require('node:test');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),ui=require('../fairness-ui.js');
const src=html.slice(html.indexOf('    function advisoryStatusLabel('),html.indexOf('    function autoAdvisoryState('));
const label=vm.runInNewContext(src+'\nadvisoryStatusLabel');
test('all missing-grade states have meaningful labels rather than ambiguous text',()=>{
 const cases=[
 [{hasFiles:false},'لا شواهد'],
 [{hasFiles:true,hasAnalysis:false},'بانتظار التحليل'],
 [{hasFiles:true,hasAnalysis:false,busy:true},'جارٍ التحليل'],
 [{hasFiles:true,hasAnalysis:true,partial:true},'شاهد جزئي'],
 [{hasFiles:true,hasAnalysis:true,visual:true},'استكمال التقدير'],
 [{hasFiles:true,hasAnalysis:true,visual:true,failed:true},'استكمال التقدير'],
 [{hasFiles:true,hasAnalysis:true,semanticDone:true},'مراجعة مطلوبة'],
 [{hasFiles:true,hasAnalysis:true,visualDone:true},'مراجعة مطلوبة'],
 [{hasFiles:true,hasAnalysis:true,locked:true},'سجل محفوظ'],
 [{hasFiles:true,hasAnalysis:true,read:true},'استكمال القراءة']
 ];
 for(const [args,expected] of cases){const d=label(args);assert.equal(d.label,expected);assert(!/غير محددة|^\d/.test(d.label));assert(d.note);}
});
test('numeric scores stay exact without modifying underlying data',()=>{
 for(let score=1;score<=5;score++){const x={adv:{score,kind:'supported',confidence:90},hasFiles:true,hasAnalysis:true};const before=JSON.stringify(x);assert.equal(label(x).label,score+'/5');assert.equal(JSON.stringify(x),before);}
});
test('advisory overview and report presentation remove ambiguous words',()=>{assert(!html.includes('غير محددة'));assert(!ui.decisionModel({status:'checked',score:null},{}).title.includes('لا تحدد درجة الآن'));});
test('missing semantic audit instructs to reuse saved readings; no inferred grade',()=>{const d=ui.decisionModel({status:'no_semantic',score:null},{});assert.equal(d.grade,null);assert.match(d.title,/القراءات المحفوظة/);assert.match(d.action,/راجع النتيجة مع المعلم/);});

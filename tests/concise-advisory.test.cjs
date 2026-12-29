const test=require('node:test'),assert=require('node:assert/strict'),UI=require('../fairness-ui.js');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const label=new Function('FairnessUI','reportNumber',html.slice(html.indexOf('    function advisoryStatusLabel'),html.indexOf('    function autoAdvisoryState'))+';return advisoryStatusLabel')(UI,n=>n.toLocaleString('ar-SA'));
test('inline scripts parse',()=>{for(const [,s] of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))if(s.trim())new Function(s)});
test('descriptor independent of support tier',()=>{
 for(const kind of ['supported','provisional'])for(let score=1;score<=5;score++){
 const adv={score,kind,checks:[{requirement:'معلومات واضحة'}]};
 const card=label({adv});assert.equal(card.note,['','غير مرضٍ','بحاجة إلى تطوير','وافق التوقعات','تخطى التوقعات','مثالي'][score]);
 const body=UI.decision({score,kind,status:'checked',levels:[{level:score+1,missing:['تواصل دوري']}]},adv);
 assert.match(body,/معلومات واضحة/);assert.doesNotMatch(body,/مراجعة مطلوبة|أولية للمناقشة|ناقش الدرجة|اسأل المعلم/);
 assert.equal(body.includes('تواصل دوري'),score<5);
 }});
test('insufficient evidence and processing errors differ',()=>{
 const a={hasAnalysis:true,hasFiles:true};
 for(const key of ['partial','visualDone','semanticDone'])assert.equal(label({...a,[key]:true}).label,'الشواهد غير كافية للتقدير');
 assert.equal(label({...a,failed:true,visual:true}).label,'استكمال التقدير');
 assert.equal(UI.decision({status:'checked',score:null},{}),'');
 assert.match(UI.decision({status:'conflict'},{}),/تعارض/);
});
test('escape saved practice and omit repeated prompts',()=>{
 const result=UI.decision({score:3,status:'checked',levels:[]},{practice:{quote:'<img onerror=x>'}});
 assert.doesNotMatch(result,/<img/);assert.match(result,/&lt;img/);
});

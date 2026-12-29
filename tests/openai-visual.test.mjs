import test from 'node:test';
import assert from 'node:assert/strict';
import visual from '../lib/openai-visual.cjs';
import sync from '../lib/advisory-sync.cjs';
import engine from '../lib/advisory-engine.cjs';
const c={id:'c_duties',title:'أداء الواجبات الوظيفية'};
const mime='image/png',data=Buffer.from('89504e470d0a1a0a00000000','hex').toString('base64');
const f=(name)=>({name,evidenceId:name});
const read=(name,summary,score=null)=>({name,summary,score,ok:true,visual:true,reason:'ممارسة مثبتة'});
function fixture(){
 return {id:'r',workflowStatus:'draft',stage:'midyear',scores:{c_duties:4},attachments:{c_duties:[f('a'),f('b')],c_plc:[f('c')],c_lesson_plan:[f('d')]},aiAnalyses:{c_duties:{totalEvidence:2,results:[read('a','صورة عامة لمستند'),{name:'b',ok:false,visual:false,summary:'تعذر'}]},c_plc:{totalEvidence:1,results:[read('c','يوثق المحضر مشاركة المعلم في لقاء مهني مع الزملاء لتحسين الدرس.',3)]}}};
}
test('only missing or ungraded evidence, prioritizing unread, excluding already graded and absent files',()=>{
 const r=fixture();assert.equal(engine.displayAdvisory(r,r.aiAnalyses.c_plc,{id:'c_plc'})?.score,3);
 const items=visual.candidates(r);assert.deepEqual(items.map(x=>[x.id,x.index]),[['c_duties',1],['c_lesson_plan',0]]);
 const input=items.map(x=>({...x,mime,data}));
 assert.equal(visual.validate(r,input).length,2);
 assert.throws(()=>visual.validate(r,[{...input[0],index:0}]));
 assert.throws(()=>visual.validate(r,[input[0],input[0]]));
 assert.throws(()=>visual.validate(r,[{...input[0],data:'YQ=='}]));
});
test('actual new reading gives evidence-based preliminary grade, preserves manual scores and prior evidence, and survives stale sync',()=>{
 const r=fixture(),items=visual.validate(r,visual.candidates(r).map(x=>({...x,mime,data})));
 const v=visual.apply(r,items,[{key:'c_duties:1',summary:'يوثق السجل تنفيذ المعلم الحصص المسندة والمناوبة المدرسية.',score:3,reason:'سجل تنفيذ الحصص والمناوبة'}]);
 assert.equal(v.read,1);assert.equal(v.grades,1);
 const a=v.next.aiAnalyses.c_duties;
 assert.equal(engine.displayAdvisory(v.next,a,c).score,3);
 assert.deepEqual(v.next.scores,r.scores);assert.deepEqual(v.next.aiAnalyses.c_plc,r.aiAnalyses.c_plc);
 assert.deepEqual(a.openaiVisual.priorAnalysis,r.aiAnalyses.c_duties);
 assert.equal(a.results[0].summary,r.aiAnalyses.c_duties.results[0].summary);
 assert.equal(sync.mergeAdvisory(v.next,{attachments:r.attachments,aiAnalyses:r.aiAnalyses}).changed,0);
});
test('failed provider or no concrete practice leaves grade blank; actual image request contains no filename or names',async()=>{
 const r=fixture(),items=visual.validate(r,[{...visual.candidates(r)[0],mime,data}]);
 const env={VERCEL_ENV:'production',OPENAI_EVAL_FALLBACK_ENABLED:'true',OPENAI_EVAL_KEY_LIMIT_USD:'1',OPENAI_EVAL_FALLBACK_KEY:'synthetic',OPENAI_EVAL_TRIAL_UNTIL:new Date(Date.now()+60000).toISOString()};
 let requests=0;
 const out=await visual.callVisual(items,['Synthetic Teacher'],{env,fetcher:async(_url,opts)=>{
  requests++;const b=JSON.parse(opts.body);assert.equal(b.store,false);assert.equal(b.input[0].content.at(-1).type,'input_image');assert(!JSON.stringify(b).includes('Synthetic Teacher'));
  return {ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({readings:[{key:'c_duties:1',readable:true,summary:'صورة عامة لمستند دون تفسير أو توثيق محدد.',proposal:3,reason:'مستند عام'}]})}]}]})};
 }});
 assert.equal(requests,1);const result=visual.apply(r,items,out.readings);assert.equal(result.grades,0);
 assert.equal(visual.apply(r,items,[]).read,0);
 assert.deepEqual(visual.apply(r,items,[]).next.aiAnalyses,r.aiAnalyses);
});

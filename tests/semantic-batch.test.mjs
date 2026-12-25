import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const js=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
const ctx=vm.createContext({console,Intl,URL,Date,Response,Uint8Array,setTimeout,clearTimeout,window:{location:{origin:'https://fixture.invalid'},addEventListener(){},confirm:()=>true},document:{addEventListener(){},getElementById:()=>null},localStorage:{setItem(){},getItem(){return null}},fetch:()=>{throw Error('no network')}});
vm.runInContext(js,ctx);const run=s=>vm.runInContext(s,ctx);
const fixtures={
 c_duties:['أنجز المعلم حصصه المسندة ومهام المدرسة.','يوثق سجل الدوام حضور المعلم قبل بداية الدوام في كل يوم.'],
 c_plc:['شارك المعلم في لقاءات مهنية أسبوعية خلال عدة أسابيع.','قدم المعلم لزملائه طرقًا مجربة وتبادل الأدوات معهم.'],
 c_parents:['أرسل المعلم تحديثات للأسر في مواعيد شهرية متتابعة.','يوضح التقرير للأسر مستوى أداء أبنائهم والخطوات اللاحقة.'],
 c_strategies:['نفذ المعلم تعلمًا نشطًا ومجموعات نقاش ملائمة لهدف الدرس.','يوثق سجل التنفيذ تطبيق هذه الممارسات في حصص متعددة.'],
 c_improve_results:['قدم المعلم جلسات علاجية موثقة للطلاب المتعثرين.','حدد هدف تحسين إتقان المهارة في البرنامج العلاجي.'],
 c_lesson_plan:['أعد المعلم تحضيرًا يحدد نواتج قابلة للقياس.','أعد أنشطة متمايزة تتناسب مع القدرات المختلفة في التحضير.','يوثق توزيع المنهج على أسابيع الفصل وتغطية الموضوعات.'],
 c_tech:['استخدم أدوات رقمية في حصص متعددة على مدار أسابيع.','وظف برنامج المحاكاة لنقل المفهوم العلمي إلى تجربة تفاعلية.'],
 c_environment:['توثق ملاحظة صفية نشاط الطلاب ومشاركتهم في بيئة منظمة.','طبق المعلم أنشطة متنوعة تراعي الفروق الفردية.'],
 c_classroom_mgmt:['نظم المعلم زمن الحصة وانتقال الطلاب بين المهام.','وجه المتعلمين لتطبيق قواعد الصف في ملاحظة صفية.'],
 c_analysis:['حلل المعلم درجات الطلاب واستخرج المهارات التي تحتاج دعمًا.','استخدم جدول بيانات ومخططًا إحصائيًا لمقارنة مستويات الطلاب.'],
 c_assessment:['أعد المعلم قوائم رصد وسلّم تقدير بمعايير تصحيح محددة.','طبق أداة تقويم مرتبطة بنواتج التعلم وقياس إتقان المهارة.']
};
function setup(data=fixtures){
  ctx.data=data;
  run(`const rec=newBlankTeacherRecord();rec.name='Synthetic';rec.id='synthetic';state.cloud.token='role-session';state.currentTeacher=rec;
    for(const [id,summaries] of Object.entries(data)){rec.scores[id]=4;rec.attachments[id]=summaries.map((_,i)=>({name:'synthetic '+i}));rec.aiAnalyses[id]={auditVersion:4,totalEvidence:summaries.length,results:summaries.map((summary,i)=>({name:'synthetic '+i,ok:true,visual:true,summary,score:null})),auditInput:{checks:[]},summary:'قراءات محفوظة'};}
  `.replace('const rec=','var rec='));
}
function response(data=fixtures){
  return {assessments:Object.entries(data).map(([criterionId,summaries])=>({criterionId,proposal:3,reason:'ممارسات موثقة في الملاحظات، والتحقق النهائي بيد المقوّم.',checks:summaries.map((quote,i)=>({level:3,index:i+1,file:i+1,supported:true,quote,explanation:'يوثق الاقتباس الممارسة المعنية بالشرط مباشرة.'}))}))};
}
function mock(raw,fail=false){const calls=[];ctx.fetch=async(url,options)=>{calls.push({url,data:JSON.parse(options.body),headers:options.headers});return fail?new Response(JSON.stringify({error:'unavailable'}),{status:429}):new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(raw)}]}}]}),{status:200});};return calls;}
test('one cached synthesis evaluates all 11 semantic criteria without per-file uploads or official changes',async()=>{
  setup();let calls=mock(response());
  await run('reAuditScores()');
  assert.equal(calls.length,1);assert.equal(calls[0].headers.Authorization,'Bearer role-session');assert.equal(calls[0].data.contents[0].parts.length,1);assert(!calls[0].data.contents[0].parts[0].inlineData);
  assert.equal(run("TEACHER_CRITERIA.filter(c=>liveAdvisory(state.currentTeacher,c)?.score===3).length"),11);
  assert.equal(run("Object.values(state.currentTeacher.scores).every(s=>s===4)"),true);
  await run('reAuditScores()');assert.equal(calls.length,1);
});
test('negative, filename, unrelated certificate, fabricated excerpt and duplicate citation cannot make a fully supported grade',()=>{
  setup({c_duties:['حضر المعلم دورة التطوير المهني.','لا يثبت التقرير التزام المعلم بالمواعيد.']});
  ctx.raw={criterionId:'c_duties',proposal:3,reason:'اقتراح',checks:[
    {level:3,index:1,file:1,quote:'حضر المعلم دورة التطوير المهني.',explanation:'تفسير غير مرتبط بالممارسات الوظيفية',supported:true},
    {level:3,index:2,file:2,quote:'التزام المعلم بالمواعيد.',explanation:'استنتاج غير مثبت في الشاهد',supported:true}]};
  assert.equal(run("materializeSemanticAssessment(TEACHER_CRITERIA[0],raw,state.currentTeacher.aiAnalyses.c_duties.results)"),null);
  setup({c_plc:['شارك المعلم في لقاء مهني مع زملائه وتبادل الخبرات.']});
  ctx.raw={criterionId:'c_plc',proposal:3,reason:'مشاركة مباشرة',checks:[1,2].map(index=>({level:3,index,file:1,passage:1,supported:true,explanation:'ذات المقطع لا يثبت شرطين مستقلين'}))};
  run("state.currentTeacher.aiAnalyses.c_plc.semanticAssessment=materializeSemanticAssessment(TEACHER_CRITERIA[1],raw,state.currentTeacher.aiAnalyses.c_plc.results)");
  assert.equal(run("liveAdvisory(state.currentTeacher,TEACHER_CRITERIA[1]).score"),null);
  assert.equal(run("displayAdvisory(state.currentTeacher,currentAnalysis(state.currentTeacher,TEACHER_CRITERIA[1]),TEACHER_CRITERIA[1]).kind"),'provisional');
});
test('numbered source citations resolve actual text despite harmless diacritics; reject fabricated quote',()=>{
  setup({c_plc:fixtures.c_plc});
  ctx.raw={criterionId:'c_plc',proposal:3,reason:'مشاركة حقيقية وتبادل معرفة.',checks:[{level:3,index:1,file:1,passage:1,supported:true,explanation:'يدل السجل على تكرار اللقاءات'},{level:3,index:2,file:2,passage:2,supported:true,explanation:'يثبت نقل المعرفة بين الزملاء'}]};
  run("state.currentTeacher.aiAnalyses.c_plc.semanticAssessment=materializeSemanticAssessment(TEACHER_CRITERIA[1],raw,state.currentTeacher.aiAnalyses.c_plc.results)");
  assert.equal(run("liveAdvisory(state.currentTeacher,TEACHER_CRITERIA[1]).score"),3);
  run("state.currentTeacher.aiAnalyses.c_plc.results[0].summary='ملخص جديد'");assert.equal(run("currentSemanticAssessment(state.currentTeacher.aiAnalyses.c_plc,TEACHER_CRITERIA[1])"),null);
});
test('provider failure preserves all cached readings and official score; no fake completed status',async()=>{
  setup({c_plc:fixtures.c_plc});const before=run('JSON.stringify(state.currentTeacher)');const calls=mock({},true);
  await run('reAuditScores()');assert.equal(calls.length,1);assert.equal(run('JSON.stringify(state.currentTeacher)'),before);
});
test('old signed policy 6 remains unchanged even if a new semantic result is available',()=>{
  setup({c_plc:fixtures.c_plc});run("state.currentTeacher.advisoryPolicyVersion=6;state.currentTeacher.workflowStatus='approved'");
  const before=run("reportFingerprint(state.currentTeacher,reportIdentity(state.currentTeacher))");
  ctx.raw=response({c_plc:fixtures.c_plc}).assessments[0];
  run("state.currentTeacher.aiAnalyses.c_plc.semanticAssessment=materializeSemanticAssessment(TEACHER_CRITERIA[1],raw,state.currentTeacher.aiAnalyses.c_plc.results)");
  assert.equal(run("reportFingerprint(state.currentTeacher,reportIdentity(state.currentTeacher))"),before);
});

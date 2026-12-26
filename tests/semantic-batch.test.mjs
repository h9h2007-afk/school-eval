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
  return {assessments:Object.entries(data).map(([criterionId,summaries])=>({criterionId,proposal:3,reason:'ممارسات موثقة في الملاحظات، والتحقق النهائي بيد المقوّم.',checks:summaries.map((quote,i)=>({level:3,index:i+1,file:i+1,supported:true,kind:criterionId==='c_lesson_plan'||criterionId==='c_improve_results'&&i===1?'plan':'practice',quote,explanation:'يوثق الاقتباس الممارسة المعنية بالشرط مباشرة.'}))}))};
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
  assert.equal(run("materializeSemanticAssessment(TEACHER_CRITERIA[0],raw,state.currentTeacher.aiAnalyses.c_duties.results).responseState"),"unverified");
  setup({c_plc:['شارك المعلم في لقاء مهني مع زملائه وتبادل الخبرات.']});
  ctx.raw={criterionId:'c_plc',proposal:3,reason:'مشاركة مباشرة',checks:[1,2].map(index=>({level:3,index,file:1,passage:1,supported:true,explanation:'ذات المقطع لا يثبت شرطين مستقلين'}))};
  run("state.currentTeacher.aiAnalyses.c_plc.semanticAssessment=materializeSemanticAssessment(TEACHER_CRITERIA[1],raw,state.currentTeacher.aiAnalyses.c_plc.results)");
  assert.equal(run("liveAdvisory(state.currentTeacher,TEACHER_CRITERIA[1]).score"),null);
  assert.equal(run("displayAdvisory(state.currentTeacher,currentAnalysis(state.currentTeacher,TEACHER_CRITERIA[1]),TEACHER_CRITERIA[1]).kind"),'provisional');
});
test('numbered source citations resolve actual text despite harmless diacritics; reject fabricated quote',()=>{
  setup({c_plc:fixtures.c_plc});
  ctx.raw={criterionId:'c_plc',proposal:3,reason:'مشاركة حقيقية وتبادل معرفة.',checks:[{level:3,index:1,file:1,passage:1,supported:true,kind:'practice',explanation:'يدل السجل على تكرار اللقاءات'},{level:3,index:2,file:2,passage:2,supported:true,kind:'practice',explanation:'يثبت نقل المعرفة بين الزملاء'}]};
  run("state.currentTeacher.aiAnalyses.c_plc.semanticAssessment=materializeSemanticAssessment(TEACHER_CRITERIA[1],raw,state.currentTeacher.aiAnalyses.c_plc.results)");
  assert.equal(run("liveAdvisory(state.currentTeacher,TEACHER_CRITERIA[1]).score"),3);
  run("state.currentTeacher.aiAnalyses.c_plc.results[0].summary='ملخص جديد'");assert.equal(run("currentSemanticAssessment(state.currentTeacher.aiAnalyses.c_plc,TEACHER_CRITERIA[1])"),null);
});
test('provider failure preserves all cached readings and official score; no fake completed status',async()=>{
  setup({c_plc:fixtures.c_plc});const before=run('JSON.stringify([state.currentTeacher.scores,state.currentTeacher.aiAnalyses.c_plc.results])');const calls=mock({},true);
  await run('reAuditScores()');assert.equal(calls.length,1);assert.equal(run('JSON.stringify([state.currentTeacher.scores,state.currentTeacher.aiAnalyses.c_plc.results])'),before);assert(run("state.currentTeacher.aiAnalyses.c_plc.semanticFailure.message.includes('Gemini')"));
});
test('old signed policy 6 remains unchanged even if a new semantic result is available',()=>{
  setup({c_plc:fixtures.c_plc});run("state.currentTeacher.advisoryPolicyVersion=6;state.currentTeacher.workflowStatus='approved'");
  const before=run("reportFingerprint(state.currentTeacher,reportIdentity(state.currentTeacher))");
  ctx.raw=response({c_plc:fixtures.c_plc}).assessments[0];
  run("state.currentTeacher.aiAnalyses.c_plc.semanticAssessment=materializeSemanticAssessment(TEACHER_CRITERIA[1],raw,state.currentTeacher.aiAnalyses.c_plc.results)");
  assert.equal(run("reportFingerprint(state.currentTeacher,reportIdentity(state.currentTeacher))"),before);
});
test('curriculum distribution document is valid partial planning proof even without action vocabulary',()=>{
  const summary='يثبت الشاهد وجود خطة توزيع منهج لمادة العلوم تتضمن توزيع المحتوى على الأسابيع الدراسية، ولكنه لا يثبت وجود أهداف واضحة ومحددة تراعي الفروق الفردية داخل خطط الدروس التفصيلية.';
  setup({c_lesson_plan:[summary]});
  ctx.raw={criterionId:'c_lesson_plan',proposal:0,reason:'يثبت توزيع المحتوى الزمني، ولا يثبت أهداف الدرس أو مراعاة الفروق.',checks:[{level:3,index:3,passage:1,kind:'plan',explanation:'وثيقة التوزيع تثبت تغطية المحتوى على أسابيع الفصل الدراسي.'}]};
  run("state.currentTeacher.aiAnalyses.c_lesson_plan.semanticAssessment=materializeSemanticAssessment(TEACHER_CRITERIA.find(c=>c.id==='c_lesson_plan'),raw,state.currentTeacher.aiAnalyses.c_lesson_plan.results)");
  const result=JSON.parse(run("JSON.stringify(displayAdvisory(state.currentTeacher,currentAnalysis(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id==='c_lesson_plan')),TEACHER_CRITERIA.find(c=>c.id==='c_lesson_plan')))"));
  assert.equal(result.score,3);assert.equal(result.kind,'provisional');assert.equal(result.checks.length,1);assert.equal(result.missing.length,2);assert.equal(run("state.currentTeacher.scores.c_lesson_plan"),4);
  assert.equal(run("liveAdvisory(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id==='c_lesson_plan')).score"),null);
});
test('plan cannot be substituted for evidence of actual duty execution or measured outcomes',()=>{
  setup({c_duties:['وثيقة خطة توزيع المهام المدرسية خلال الفصل.']});
  ctx.raw={criterionId:'c_duties',proposal:3,reason:'خطة فقط',checks:[{level:3,index:1,passage:1,kind:'plan',explanation:'الوثيقة تخطيط فقط'}]};
  assert.equal(run("materializeSemanticAssessment(TEACHER_CRITERIA[0],raw,state.currentTeacher.aiAnalyses.c_duties.results).responseState"),"unverified");
});
test('partial provider response retries only missing criteria within three-request budget',async()=>{
  const data={c_plc:fixtures.c_plc,c_tech:fixtures.c_tech,c_parents:fixtures.c_parents};
  setup(data);const calls=[];
  ctx.fetch=async(url,opts)=>{const req=JSON.parse(opts.body);const items=JSON.parse(req.contents[0].parts[0].text.split('بيانات القراءة المحفوظة: ').pop());calls.push(items.map(i=>i.criterionId));
    const choose=calls.length===1?items.slice(0,1):items;
    const raw=response(Object.fromEntries(choose.map(i=>[i.criterionId,data[i.criterionId]])));
    return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(raw)}]}}]}),{status:200});
  };
  await run('reAuditScores()');
  assert.equal(calls.length,3);
  assert.deepEqual(calls[0],['c_plc','c_parents','c_tech']);
  assert.deepEqual(calls.slice(1).flat(),['c_parents','c_tech']);
  assert.equal(run("TEACHER_CRITERIA.filter(c=>currentSemanticAssessment(state.currentTeacher.aiAnalyses[c.id],c)?.version===4).length"),3);
});
test('signed policy v7 keeps the original v1 assessment and signature after v2 is introduced',()=>{
  setup({c_plc:fixtures.c_plc});
  ctx.raw=response({c_plc:fixtures.c_plc}).assessments[0];
  run("state.currentTeacher.aiAnalyses.c_plc.semanticAssessment=materializeSemanticAssessmentV1(TEACHER_CRITERIA[1],raw,state.currentTeacher.aiAnalyses.c_plc.results);state.currentTeacher.advisoryPolicyVersion=7");
  assert.equal(run("liveAdvisory(state.currentTeacher,TEACHER_CRITERIA[1]).score"),3);
  const fingerprint=run("reportFingerprint(state.currentTeacher,reportIdentity(state.currentTeacher))");
  run(`state.currentTeacher.reportSignatures.teacher={signer:state.currentTeacher.name,image:'data:image/png;base64,AA==',fingerprint:'${fingerprint}'}`);
  assert(run("!!signatureCurrent(state.currentTeacher,'teacher',reportIdentity(state.currentTeacher))"));
  assert.equal(run("currentAdvisoryPolicy(state.currentTeacher).advisoryPolicyVersion"),7);
});
test('actual assessment report with proposed next steps is retained as partial proof, not a failed response',()=>{
  const summary='يوضح المحتوى تقريرًا لتحليل نتائج اختبار مادة العلوم متضمنًا توزيع الدرجات، المؤشرات الإحصائية، وخطة علاجية وتنشيطية للطلاب، بالإضافة إلى آلية تنفيذ ومتابعة مقترحة. ولا يثبت المحتوى استخدام أدوات تقويم متعددة أخرى غير الاختبار.';
  setup({c_assessment:[summary]});
  ctx.raw={criterionId:'c_assessment',proposal:3,reason:'الاختبار وتحليل النتائج يثبتان استخدام أداة للتقويم؛ تنوع الأدوات لم يثبت.',checks:[
    {level:3,index:1,passage:1,kind:'practice',explanation:'يوثق التقرير اختبارًا وتحليل درجات فعلية'},
    {level:3,index:2,passage:1,kind:'outcome',explanation:'تحليل الدرجات من الاختبار'}]};
  run("state.currentTeacher.aiAnalyses.c_assessment.semanticAssessment=materializeSemanticAssessment(TEACHER_CRITERIA.find(c=>c.id==='c_assessment'),raw,state.currentTeacher.aiAnalyses.c_assessment.results)");
  assert.equal(run("currentSemanticAssessment(state.currentTeacher.aiAnalyses.c_assessment,TEACHER_CRITERIA.find(c=>c.id==='c_assessment')).responseState"),'grounded');
  const result=JSON.parse(run("JSON.stringify(displayAdvisory(state.currentTeacher,currentAnalysis(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id==='c_assessment')),TEACHER_CRITERIA.find(c=>c.id==='c_assessment')))"));
  assert.equal(result.score,3);assert.equal(result.kind,'provisional');assert.equal(run("state.currentTeacher.scores.c_assessment"),4);
});
test('a valid returned row with incorrect references is recorded as unverified without retries or fabricated score',async()=>{
  setup({c_plc:fixtures.c_plc});const fake={assessments:[{criterionId:'c_plc',proposal:4,reason:'مقترح غير موثق',checks:[{level:3,index:1,passage:999,kind:'practice',explanation:'مرجع غير موجود'}]}]};let calls=mock(fake);
  await run('reAuditScores()');
  assert.equal(calls.length,1);assert.equal(run("state.currentTeacher.aiAnalyses.c_plc.semanticAssessment.responseState"),'unverified');
  await run('reAuditScores()');assert.equal(calls.length,1);
  assert.equal(run("state.currentTeacher.scores.c_plc"),4);
});
test('teacher reports in all modes omit internal advisory results and reasons',()=>{
 setup({c_plc:fixtures.c_plc});ctx.raw=response({c_plc:fixtures.c_plc}).assessments[0];
 ctx.raw.reason='INTERNAL ADVISORY 3/5';
 run("state.currentTeacher.aiAnalyses.c_plc.semanticAssessment=materializeSemanticAssessment(TEACHER_CRITERIA[1],raw,state.currentTeacher.aiAnalyses.c_plc.results)");
 assert.equal(run("liveAdvisory(state.currentTeacher,TEACHER_CRITERIA[1]).score"),3);
 run("state.currentTeacher.midyearBaselines={[academicYearKey(state.schoolMeta.academicYear)]:createMidyearBaseline(state.currentTeacher)}");
 for(const mode of ['summary','detailed','development','comparison']){
  const markup=run("buildReportMarkup(state.currentTeacher,'"+mode+"')");
  assert(!markup.includes('استرشادي'),mode);assert(!markup.includes('INTERNAL ADVISORY'),mode);
  assert(!markup.includes('مؤشر السند'),mode);
 }
 assert.equal(run("state.currentTeacher.scores.c_plc"),4);
});
test('provider auth error kept distinct from school auth error; cached readings unchanged',async()=>{
 setup({c_plc:fixtures.c_plc});
 ctx.fetch=async()=>new Response(JSON.stringify({error:{code:'PROVIDER_AUTH_FAILED'}}),{status:502});
 await run('reAuditScores()');
 assert(run("state.currentTeacher.aiAnalyses.c_plc.semanticFailure.message.includes('خدمة الذكاء الاصطناعي')"));
 assert.equal(run("pendingSemanticWork(state.currentTeacher).length"),1);
 assert.equal(run("state.currentTeacher.aiAnalyses.c_plc.results.length"),2);
 assert.equal(run("state.currentTeacher.scores.c_plc"),4);
});

test('actual environment reading yields only a provisional preparation estimate, never implementation credit',()=>{
 setup({c_environment:['يظهر المحتوى تقريراً لتحليل أنماط تعلم الطلاب باستخدام مقياس (VARK)، ويتضمن توزيعاً إحصائياً للأنماط (بصري، سمعي، حركي، قرائي) مع وضع منهجية للتحليل وإجراءات مقترحة للتدريس المتمايز بناءً على هذه النتائج. ما لا يثبته المحتوى هو التطبيق الفعلي لهذه الإجراءات داخل البيئة الصفية أو أثرها على انضباط وتفاعل الطلاب.']});
 ctx.raw={criterionId:'c_environment',proposal:0,reason:'لا توجد أدلة على التنفيذ',checks:[]};
 run("var envc=TEACHER_CRITERIA.find(c=>c.id==='c_environment');var enva=state.currentTeacher.aiAnalyses.c_environment;enva.semanticAssessment=materializeSemanticAssessment(envc,raw,enva.results)");
 assert.equal(run("displayAdvisory(state.currentTeacher,enva,envc).score"),3);
 assert.equal(run("displayAdvisory(state.currentTeacher,enva,envc).kind"),'provisional');
 assert.equal(run("liveAdvisory(state.currentTeacher,envc).score"),null);
 assert.equal(run("state.currentTeacher.scores.c_environment"),4);
});
test('explicit observed levels 1 or 2 are provisional; missing documents cannot earn a low grade',()=>{
 for(const [level,quote] of [[1,'رصدت متابعة ميدانية إهمال الواجبات الوظيفية وتأخر الحصص دون مبرر.'],[2,'وثقت متابعة ميدانية مشاركة متقطعة ومحدودة في لقاء مهني مع الزملاء.']]){
  const id=level===1?'c_duties':'c_plc';setup({[id]:[quote]});
  ctx.id=id;ctx.raw={criterionId:id,proposal:level,reason:'ملاحظة مباشرة',checks:[{level,index:1,file:1,quote,kind:'practice',explanation:'الملاحظة الميدانية تسجل ممارسة مرتبطة بالمعيار'}]};
  run("var tc=TEACHER_CRITERIA.find(c=>c.id===id);var ta=state.currentTeacher.aiAnalyses[id];ta.semanticAssessment=materializeSemanticAssessment(tc,raw,ta.results)");
  assert.equal(run("displayAdvisory(state.currentTeacher,ta,tc).score"),level);
  assert.equal(run("displayAdvisory(state.currentTeacher,ta,tc).kind"),'provisional');
  assert.equal(run("state.currentTeacher.scores[id]"),4);
 }
 setup({c_plc:['لا يثبت الشاهد التعاون مع الزملاء أو المشاركة المنتظمة.']});
 ctx.raw={criterionId:'c_plc',proposal:1,reason:'نقص',checks:[{level:1,index:1,file:1,quote:'لا يثبت الشاهد التعاون مع الزملاء أو المشاركة المنتظمة.',kind:'practice',explanation:'غياب الشاهد'}]};
 assert.equal(run("materializeSemanticAssessment(TEACHER_CRITERIA[1],raw,state.currentTeacher.aiAnalyses.c_plc.results).checks.length"),0);
});
test('complete level 4 or 5 distinguishes higher documented practices without defaulting to 3',()=>{
 for(const [level,quotes] of [[4,['نظم المعلم أنشطة مهنية للزملاء في المدرسة.','قدم المعلم ورش نقل الخبرات لفريق المادة.','طور المعلم حلولًا مشتركة مع الزملاء وطبقها.']],[5,['قاد المعلم مبادرات مهنية واعتمد الزملاء الأدوات التي طورها.','وثقت مقارنة نتائج تطبيق الزملاء نقل أثر المشاركة وتحسن الممارسات.']]]){
  setup({c_plc:quotes});ctx.raw={criterionId:'c_plc',proposal:level,reason:'موثق',checks:quotes.map((quote,i)=>({level,index:i+1,file:i+1,quote,kind:level===5&&i===1?'outcome':'practice',explanation:'توثق القراءة الشرط المتعلق بالمستوى'}))};
  run("var pc=TEACHER_CRITERIA[1];var pa=state.currentTeacher.aiAnalyses.c_plc;pa.semanticAssessment=materializeSemanticAssessment(pc,raw,pa.results)");
  assert.equal(run("liveAdvisory(state.currentTeacher,pc).score"),level);
  assert.equal(run("state.currentTeacher.scores.c_plc"),4);
 }
});

test('cached observable parent communication and learner analysis still receive provisional baseline when model omits baseline checks',()=>{
 const readings={
 c_parents:'يظهر الشاهد تقرير اجتماع لأولياء الأمور، والإجراءات والتنفيذ (عرض مستوى التحصيل، استقبال الاستفسارات)، وصورة توثيقية للقاء.',
 c_analysis:'يقدم المعلم تحليلاً شاملاً لنتائج المتعلمين يشمل توزيع المستويات، ومتوسط الأداء، وتحديد احتياجات الطلاب.'
 };
 for(const [id,quote] of Object.entries(readings)){
  setup({[id]:[quote]});ctx.id=id;ctx.raw={criterionId:id,proposal:4,reason:'ممارسات فعلية',checks:[]};
  run("var rc=TEACHER_CRITERIA.find(c=>c.id===id);var ra=state.currentTeacher.aiAnalyses[id];ra.semanticAssessment=materializeSemanticAssessment(rc,raw,ra.results)");
  assert.equal(run("displayAdvisory(state.currentTeacher,ra,rc).score"),3);
  assert.equal(run("displayAdvisory(state.currentTeacher,ra,rc).kind"),'provisional');
  assert.equal(run("state.currentTeacher.scores[id]"),4);
 }
});

function batchSetup(){
  run(`state.cloud={...state.cloud,token:'role-session',user:{role:'evaluator'},scopeValidated:true,allowedTeacherIds:['a','b','c','d']};
    batchFilter.stage='midyear';batchFilter.search='';batchFilter.onlyPending=false;
    var makeBatchRec=(id,quotes,status='draft')=>{const r=newBlankTeacherRecord();r.id=id;r.waedTeacherId=id;r.name='Teacher '+id;r.workflowStatus=status;r.scores.c_plc=2;
    r.attachments.c_plc=quotes.map((q,i)=>({name:'evidence '+i}));if(quotes.length)r.aiAnalyses.c_plc={totalEvidence:quotes.length,results:quotes.map((summary,i)=>({name:'evidence '+i,visual:true,ok:true,summary})),summary:'cached'};
    return r;};
    var ra=makeBatchRec('a',['شارك المعلم في لقاءات مهنية أسبوعية خلال عدة أسابيع.','قدم المعلم لزملائه طرقًا مجربة وتبادل الأدوات معهم.']);
    var rb=makeBatchRec('b',['نظم المعلم أنشطة مهنية للزملاء في المدرسة.','قدم المعلم ورش نقل الخبرات لفريق المادة.','طور المعلم حلولًا مشتركة مع الزملاء وطبقها.']);
    state.roster=[ra,rb,makeBatchRec('c',[]),makeBatchRec('d',['سجل معتمد'],'approved'),makeBatchRec('outside',['لا يرسل'])];state.currentTeacher=JSON.parse(JSON.stringify(ra));`);
}
test('batch uses only cached scoped editable records; separate teacher scores and no repeat requests',async()=>{
  batchSetup();
  const before=run('JSON.stringify(state.roster.map(r=>[r.scores,r.attachments,Object.values(r.aiAnalyses).map(a=>a.results)]))');
  const calls=[];
  ctx.fetch=async(url,opts)=>{const req=JSON.parse(opts.body);calls.push({url,req});
    const items=JSON.parse(req.contents[0].parts[0].text.split('بيانات القراءة المحفوظة: ').pop());
    assert.equal(items.length,1);assert.equal(req.contents[0].parts.length,1);assert(!req.contents[0].parts[0].inlineData);
    assert.equal(items[0].criterionId,'c_plc');const level=calls.length===1?3:4;
    const quotes=level===3?fixtures.c_plc:['نظم المعلم أنشطة مهنية للزملاء في المدرسة.','قدم المعلم ورش نقل الخبرات لفريق المادة.','طور المعلم حلولًا مشتركة مع الزملاء وطبقها.'];
    const raw={assessments:[{criterionId:'c_plc',proposal:level,reason:'موثق',checks:quotes.map((quote,i)=>({level,index:i+1,file:i+1,quote,kind:'practice',explanation:'يوثق الشرط'}))}]};
    return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(raw)}]}}]}));
  };
  assert.equal(run('batchViewRows().length'),4);
  await run('runBatchAdvisory(true)');
  assert.equal(calls.length,2);
  assert.equal(run('batchRecordSummary(state.roster[0]).criteria[1].score'),3);
  assert.equal(run('batchRecordSummary(state.roster[1]).criteria[1].score'),4);
  assert.equal(run('batchRecordSummary(state.currentTeacher).criteria[1].score'),3);
  assert.equal(run('JSON.stringify(state.roster.map(r=>[r.scores,r.attachments,Object.values(r.aiAnalyses).map(a=>a.results)]))'),before);
  assert.equal(run('batchRun.success'),2);
  await run('runBatchAdvisory(true)');assert.equal(calls.length,2);
});
test('batch stops at provider quota without altering next teacher',async()=>{
  batchSetup();const calls=mock({},true);await run('runBatchAdvisory(true)');
  assert.equal(calls.length,1);assert.equal(run('!!state.roster[1].aiAnalyses.c_plc.semanticAssessment'),false);
  assert.equal(run('batchRecordSummary(state.roster[1]).pending'),1);
  assert.equal(run('activeAnalysis'),null);
});
test('batch aborts on revoked session without committing responses',async()=>{
  batchSetup();ctx.fetch=async()=>{run("state.cloud.token='changed'");return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(response({c_plc:fixtures.c_plc}))}]}}]}));};
  await run('runBatchAdvisory(true)');assert.equal(run('!!state.currentTeacher.aiAnalyses.c_plc.semanticAssessment'),false);assert.equal(run('activeAnalysis'),null);
});
test('batch flags uniform grades without altering them and renders dashboard controls',()=>{
  batchSetup();setup(fixtures);ctx.raw=response();run("for(const row of raw.assessments){const c=TEACHER_CRITERIA.find(x=>x.id===row.criterionId);const a=state.currentTeacher.aiAnalyses[c.id];a.semanticAssessment=materializeSemanticAssessment(c,row,a.results)}");
  assert.equal(run('batchRecordSummary(state.currentTeacher).uniform'),true);
  assert.equal(run('batchRecordSummary(state.currentTeacher).distribution[2]'),11);
  assert.match(html,/استكمال التقدير الجماعي من القراءات المحفوظة/);
});
test('dashboard renders scoped teacher names and actionable controls',()=>{
  batchSetup();const root={innerHTML:''};const prev=ctx.document.getElementById;
  ctx.document.getElementById=id=>id==='tabContent'?root:null;
  try{run("state.activeTab='batch';renderBatchDashboard()");assert.match(root.innerHTML,/Teacher a/);assert.doesNotMatch(root.innerHTML,/Teacher outside/);assert.match(root.innerHTML,/توزيع الدرجات الاسترشادية/);assert.match(root.innerHTML,/onclick="runBatchAdvisory\(\)" /);assert.match(root.innerHTML,/بانتظار التقدير/);}
  finally{ctx.document.getElementById=prev;run("state.activeTab='eval'");}
});

const reconcileFixture={
 c_parents:['يوثق التقرير التواصل المنتظم عند الحاجة من خلال إشعار ولي الأمر بدرجات الاختبارات والواجبات.','يثبت الشاهد إرسال الخطة الأسبوعية لولي الأمر بشكل واضح في بداية كل أسبوع.'],
 c_assessment:['يوثق الشاهد استخدام أدوات تقويم متنوعة ومناسبة مثل سلالم التقدير وقوائم الرصد في حصص مادة دراسية.','أظهر التقرير استخدام أدوات تقويم عبر منصة تعليمية مع تقديم تغذية راجعة لتعزيز نواتج التعلم وتصحيح المفاهيم.']
};
test('reconcile missing baseline from two independent cached facts without adopting unsupported Gemini higher narrative',()=>{
 for(const [id,quotes] of Object.entries(reconcileFixture)){
  setup({[id]:quotes});ctx.id=id;ctx.raw={criterionId:id,proposal:4,reason:'ادعاء تحقق المستوى الرابع دون اقتباسات',checks:[]};
  run("var rc=TEACHER_CRITERIA.find(c=>c.id===id);var aa=state.currentTeacher.aiAnalyses[id];aa.semanticAssessment=materializeSemanticAssessmentV4(rc,raw,aa.results)");
  assert.equal(run("displayAdvisory(state.currentTeacher,aa,rc).score"),null);
  assert.equal(run("cachedReconciliationWork(state.currentTeacher).length"),1);
  const before=run("JSON.stringify([state.currentTeacher.scores,aa.results,state.currentTeacher.attachments])");
  run("aa.semanticAssessment=cachedReconciliationWork(state.currentTeacher)[0].next");
  assert.equal(run("currentSemanticAssessment(aa,rc).version"),6);
  assert.equal(run("displayAdvisory(state.currentTeacher,aa,rc).score"),3);
  assert.equal(run("displayAdvisory(state.currentTeacher,aa,rc).kind"),id==='c_parents'?'supported':'provisional');
  assert.equal(run("displayAdvisory(state.currentTeacher,aa,rc).reason.includes('ادعاء تحقق المستوى الرابع')"),false);
  assert.equal(run("currentSemanticAssessment(aa,rc).providerReason"),ctx.raw.reason);
  assert.equal(run("pendingSemanticWork(state.currentTeacher).length"),0);
  assert.equal(run("JSON.stringify([state.currentTeacher.scores,aa.results,state.currentTeacher.attachments])"),before);
 }
});
test('reconciliation does not use future plans, negative findings, mere model claims, or unrelated evidence',()=>{
 for(const [id,quotes] of Object.entries({
 c_parents:['خطة تواصل منتظم عند الحاجة من خلال إشعار ولي الأمر بدرجات الاختبارات، دون تنفيذ مثبت.','لا يثبت الشاهد إرسال الخطة الأسبوعية لولي الأمر بشكل واضح في بداية كل أسبوع.'],
 c_assessment:['سوف يتم استخدام أدوات تقويم متنوعة ومناسبة مثل سلالم التقدير وقوائم الرصد.','شهادة حضور دورة تدريبية عن أدوات التقويم.']
 })){
 setup({[id]:quotes});ctx.id=id;ctx.raw={criterionId:id,proposal:5,reason:'جميع الشروط متحققة',checks:[]};
 run("var rc=TEACHER_CRITERIA.find(c=>c.id===id);var aa=state.currentTeacher.aiAnalyses[id];aa.semanticAssessment=materializeSemanticAssessment(rc,raw,aa.results)");
 assert.equal(run("displayAdvisory(state.currentTeacher,aa,rc).score"),null);
 assert.equal(run("cachedReconciliationWork(state.currentTeacher).length"),0);
 }
});
test('explicit scoped local reconciliation skips frozen records and makes no network requests',()=>{
 batchSetup();ctx.f=reconcileFixture;run(`for(const r of [state.roster[0],state.roster[1],state.roster[3],state.roster[4]]){
  for(const [id,quotes] of Object.entries(f)){
   const c=TEACHER_CRITERIA.find(c=>c.id===id);
   r.attachments[id]=quotes.map((q,i)=>({name:'evidence '+i}));
   const results=quotes.map((summary,i)=>({name:'evidence '+i,visual:true,ok:true,summary}));
   r.aiAnalyses[id]={totalEvidence:results.length,results,semanticAssessment:materializeSemanticAssessmentV4(c,{criterionId:id,proposal:4,reason:'اقتراح أعلى',checks:[]},results)};
  }
 }state.currentTeacher=JSON.parse(JSON.stringify(state.roster[0]));`);
 let calls=0;ctx.fetch=()=>{calls++;throw Error('no network permitted');};
 const before=run("JSON.stringify([state.roster[3],state.roster[4],state.roster.map(r=>r.scores)])");
 run('reconcileCachedBatch()');
 assert.equal(calls,0);
 assert.equal(run("state.roster[0].aiAnalyses.c_parents.semanticAssessment.version"),6);
 assert.equal(run("state.roster[1].aiAnalyses.c_assessment.semanticAssessment.version"),6);
 assert.equal(run("state.currentTeacher.aiAnalyses.c_parents.semanticAssessment.version"),6);
 assert.equal(run("JSON.stringify([state.roster[3],state.roster[4],state.roster.map(r=>r.scores)])"),before);
 run('reconcileCachedBatch()');assert.equal(calls,0);
});
test('does not equate tracking once or feedback to students with ongoing tracking or subsequent teaching changes',()=>{
 const id='c_assessment',quotes=[
  'يوثق التقرير استخدام أدوات تقويم متنوعة ومناسبة مثل سلالم التقدير وقوائم الرصد.',
  'أظهر التقرير استخدام أدوات تقويم عبر منصة تعليمية مع تقديم تغذية راجعة لتعزيز نواتج التعلم وتصحيح المفاهيم.',
  'يعرض التقرير بيانات تحليلية لمستويات الأداء مما يعكس تتبع التقدم.'
 ];setup({[id]:quotes});ctx.id=id;ctx.raw={criterionId:id,proposal:4,reason:'تحسين التدريس وتتبعه مثبتان',checks:[
 {level:4,index:1,file:2,quote:quotes[1],kind:'practice',explanation:'أدوات وارتباط بالنواتج'},
 {level:4,index:2,file:3,quote:quotes[2],kind:'practice',explanation:'تتبع التقدم'},
 {level:4,index:3,file:2,quote:'مع تقديم تغذية راجعة لتعزيز نواتج التعلم وتصحيح المفاهيم',kind:'practice',explanation:'تحسين التدريس'}
 ]};
 run("var rc=TEACHER_CRITERIA.find(c=>c.id===id);var aa=state.currentTeacher.aiAnalyses[id];aa.semanticAssessment=materializeSemanticAssessmentV5(rc,raw,aa.results)");
 assert.equal(run("currentSemanticAssessment(aa,rc).version"),5);
 assert.equal(run("cachedReconciliationWork(state.currentTeacher).length"),1);
 run("aa.semanticAssessment=cachedReconciliationWork(state.currentTeacher)[0].next");
 assert.equal(run("currentSemanticAssessment(aa,rc).version"),6);
 assert.equal(run("displayAdvisory(state.currentTeacher,aa,rc).score"),3);
 assert.equal(run("currentSemanticAssessment(aa,rc).checks.some(k=>k.level===4&&[2,3].includes(k.index))"),false);
 assert.equal(run("assessmentHigherProof({level:4,index:3,quote:'عدل المعلم طريقة التدريس بناء على نتائج التقويم الموثقة'})"),true);
});
test('cloud advisory automatic reconciliation syncs both stages and never sends official fields or file payloads',async()=>{
 batchSetup();ctx.f=reconcileFixture;run(`for(const [i,r] of [state.roster[0],state.roster[1]].entries()){
 r.stage=i?'final':'midyear';r.academicYear='1448هـ';
 const id=i?'c_assessment':'c_parents',quotes=f[id],c=TEACHER_CRITERIA.find(c=>c.id===id);
 r.attachments[id]=quotes.map((q,j)=>({name:'synthetic '+j,teacherId:r.waedTeacherId,evidenceId:'fixture '+j,base64:'PRIVATE_BYTES',sourceUrl:'https://example.invalid/private'}));
 const results=quotes.map((summary,j)=>({name:'synthetic '+j,visual:true,ok:true,summary}));
 r.aiAnalyses[id]={totalEvidence:results.length,results,semanticAssessment:materializeSemanticAssessmentV4(c,{criterionId:id,proposal:4,reason:'اقتراح أعلى',checks:[]},results)};
 }state.currentTeacher=JSON.parse(JSON.stringify(state.roster[0]));`);
 const calls=[];
 ctx.fetch=async(url,opt)=>{const body=JSON.parse(opt.body);calls.push(body);assert.equal(url,'/api/cloud');if(body.action==='pull_all')return Response.json({ok:true,scopeTeacherIds:['a','b','c','d'],records:[]});
 assert.equal(body.action,'sync_advisory');assert(!('scores' in body.record));assert(!JSON.stringify(body).includes('PRIVATE_BYTES'));assert(!JSON.stringify(body).includes('example.invalid/private'));return Response.json({ok:true,changed:1,conflicts:[],aiAnalyses:body.record.aiAnalyses});
 };
 await run('syncAllAdvisoryCloud()');
 assert.equal(calls.filter(c=>c.action==='sync_advisory').length,2);
 assert.equal(run('state.roster[0].aiAnalyses.c_parents.semanticAssessment.version'),6);
 assert.equal(run('state.roster[1].aiAnalyses.c_assessment.semanticAssessment.version'),6);
 assert.equal(run('state.roster[0].scores.c_plc'),2);
 assert.match(run('advisoryCloudStatus'),/2 سجل مؤكد/);
});
test('legacy year confirmation affects only the chosen editable record',()=>{
 batchSetup();run(`for(const r of [state.roster[0],state.roster[1]]){r.academicYear='';const c=TEACHER_CRITERIA.find(c=>c.id==='c_plc'),a=r.aiAnalyses.c_plc;a.semanticAssessment=materializeSemanticAssessmentV4(c,{criterionId:c.id,proposal:3,reason:'تجريبي',checks:[]},a.results);}state.currentTeacher=JSON.parse(JSON.stringify(state.roster[0]));state.schoolMeta.academicYear='1448هـ';`);
 const before=run('JSON.stringify(state.roster.map(x=>x.scores))');run("confirmLegacyAdvisoryYear('a')");
 assert.equal(run('state.roster[0].academicYear'),'1448هـ');assert.equal(run('state.currentTeacher.academicYear'),'1448هـ');assert.equal(run('state.roster[1].academicYear'),'');assert.equal(run('JSON.stringify(state.roster.map(x=>x.scores))'),before);
});
test('40 synthetic teachers × 11 criteria resume after provider outage without reading files or changing official grades',async()=>{
 setup();batchSetup();ctx.data=fixtures;
 run(`state.cloud.allowedTeacherIds=Array.from({length:40},(_,i)=>'test-'+i);
 state.roster=state.cloud.allowedTeacherIds.map((id,i)=>{const r=newBlankTeacherRecord();r.id=id;r.waedTeacherId=id;r.name='Synthetic '+i;r.workflowStatus='draft';
 for(const [cid,summaries] of Object.entries(data)){r.scores[cid]=i%5+1;r.attachments[cid]=summaries.map((_,j)=>({name:'synthetic '+j}));r.aiAnalyses[cid]={auditVersion:4,totalEvidence:summaries.length,results:summaries.map((summary,j)=>({name:'synthetic '+j,ok:true,visual:true,summary,score:null})),auditInput:{checks:[]},summary:'cached'};}return r;});
 state.currentTeacher=JSON.parse(JSON.stringify(state.roster[0]));`);
 assert.equal(run('batchViewRows().length'),40);
 const frozen=run('JSON.stringify(state.roster.map(r=>[r.scores,r.attachments,Object.values(r.aiAnalyses).map(a=>a.results),r.workflowStatus]))');
 let calls=0,failed=false;ctx.fetch=async(url,opts)=>{
  const req=JSON.parse(opts.body);assert.equal(url,'/api/gemini');assert.equal(req.contents[0].parts.length,1);assert(!req.contents[0].parts[0].inlineData);
  const items=JSON.parse(req.contents[0].parts[0].text.split('بيانات القراءة المحفوظة: ').pop());assert.equal(items.length,11);
  calls++;if(calls===6&&!failed){failed=true;return new Response(JSON.stringify({error:{code:'PROVIDER_UNAVAILABLE'}}),{status:503});}
  return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(response())}]}}]}),{status:200});
 };
 await run('runBatchAdvisory(true)');assert.equal(calls,6);assert.equal(run('batchRun.success'),55);
 await run('runBatchAdvisory(true)');assert.equal(calls,41);
 assert.equal(run('batchViewRows().reduce((n,r)=>n+r.complete,0)'),440);assert.equal(run('batchViewRows().reduce((n,r)=>n+r.graded,0)'),440);
 assert.equal(run('JSON.stringify(state.roster.map(r=>[r.scores,r.attachments,Object.values(r.aiAnalyses).map(a=>a.results),r.workflowStatus]))'),frozen);
 await run('runBatchAdvisory(true)');assert.equal(calls,41);
});
test('cached peer visit with documented exchange merits 3 provisional; generic attendance and planned visit do not',()=>{
 const direct='يوضح الشاهد قيام المعلم بزيارة تبادلية لزميل وتوثيق تبادل الملاحظات والتغذية الراجعة حول سير الحصة وأساليب التدريس. لا يثبت الشاهد تكرار هذه العملية بانتظام على مستوى أوسع أو المشاركة في مجتمعات تعلم مهنية مستمرة.';
 const attendance='يثبت الشاهد حضور لقاء تعريفي لمنسوبي المدرسة في بداية العام الدراسي. لا يثبت ممارسات محددة تتعلق بتبادل المعرفة.';
 setup({c_plc:[attendance,direct,'يوثق الشاهد حضور المعلم لقاء تعريفيا داخل المدرسة.','صورة غلاف في التعليم.']});
 ctx.raw={criterionId:'c_plc',proposal:0,reason:'السند يحتاج مراجعة',checks:[],responseState:'unverified'};
 run("var pc=TEACHER_CRITERIA.find(c=>c.id==='c_plc');var pa=currentAnalysis(state.currentTeacher,pc);pa.semanticAssessment=materializeSemanticAssessmentV4(pc,raw,pa.results)");
 const original=run('JSON.stringify([state.currentTeacher.scores,state.currentTeacher.attachments,pa.results])');
 assert.equal(run('displayAdvisory(state.currentTeacher,pa,pc).score'),null);
 assert.equal(run('cachedReconciliationWork(state.currentTeacher).length'),1);
 run('pa.semanticAssessment=cachedReconciliationWork(state.currentTeacher)[0].next');
 const graded=JSON.parse(run('JSON.stringify(displayAdvisory(state.currentTeacher,pa,pc))'));
 assert.equal(graded.score,3);assert.equal(graded.kind,'provisional');assert.deepEqual(graded.missing,['مشاركة منتظمة']);assert.equal(graded.checks[0].file,2);
 assert.equal(run('pa.semanticAssessment.version'),7);assert.equal(run('liveAdvisory(state.currentTeacher,pc).score'),null);
 assert.equal(run('JSON.stringify([state.currentTeacher.scores,state.currentTeacher.attachments,pa.results])'),original);
 assert.equal(run('cachedReconciliationWork(state.currentTeacher).length'),0);
 for(const summary of [attendance,'خطة مقترحة لقيام المعلم بزيارة تبادلية لزميل وتوثيق تبادل الملاحظات والتغذية الراجعة حول سير الحصة.','لا يثبت الشاهد قيام المعلم بزيارة تبادلية لزميل وتوثيق تبادل الملاحظات والتغذية الراجعة.','شهادة حضور دورة عن الزيارات التبادلية وتبادل الملاحظات والتغذية الراجعة.','يوضح الشاهد قيام المعلم بزيارة تبادلية لزميل فقط.']){
  setup({c_plc:[summary]});run("pa=currentAnalysis(state.currentTeacher,pc);pa.semanticAssessment=materializeSemanticAssessmentV4(pc,raw,pa.results)");
  assert.equal(run('cachedReconciliationWork(state.currentTeacher).length'),0);
  assert.equal(run('displayAdvisory(state.currentTeacher,pa,pc).score'),null);
 }
 setup({c_plc:[direct]});run("pa=currentAnalysis(state.currentTeacher,pc);pa.semanticAssessment=materializeSemanticAssessmentV4(pc,raw,pa.results);state.currentTeacher.workflowStatus='approved'");
 assert.equal(run('cachedReconciliationWork(state.currentTeacher).length'),0);
 assert.equal(run('displayAdvisory(state.currentTeacher,pa,pc).score'),null);
});
test('composite rubric recognizes different demonstrated strategies across saved files, not regularity or technology alone',()=>{
 const s1='يوثق مثال اختباري استخدام التعلم بالأقران داخل الفصل في نشاط قراءة. لا يثبت انتظام التطبيق.';
 const s2='يوثق مثال اختباري استخدام المعلم شاشة تفاعلية لعرض رسم تعليمي. لا يثبت تنوع الاستراتيجيات.';
 const s3='يوثق مثال اختباري تنفيذ درس في العلوم باستخدام التعلم الرقمي، وتفاعل الطلاب مع الاختبار. لا يثبت انتظام الاستراتيجيات.';
 const s4='يوثق مثال اختباري تطبيق استراتيجية الطالب المعلم في درس العلوم حيث يقوم الطالب بتوضيح تجربة. لا يثبت انتظام التطبيق.';
 setup({c_strategies:[s1,s2,s3,s4]});ctx.raw={criterionId:'c_strategies',proposal:0,reason:'needs review',checks:[],responseState:'unverified'};
 run("var cc=TEACHER_CRITERIA.find(c=>c.id==='c_strategies');var aa=currentAnalysis(state.currentTeacher,cc);aa.semanticAssessment=materializeSemanticAssessmentV4(cc,raw,aa.results)");
 assert.equal(run('displayAdvisory(state.currentTeacher,aa,cc).score'),null);
 const prior=run('JSON.stringify([state.currentTeacher.scores,state.currentTeacher.attachments,aa.results])');
 run('aa.semanticAssessment=cachedReconciliationWork(state.currentTeacher)[0].next');
 assert.equal(run('aa.semanticAssessment.version'),8);assert.equal(run('displayAdvisory(state.currentTeacher,aa,cc).score'),3);
 assert.equal(run('displayAdvisory(state.currentTeacher,aa,cc).kind'),'provisional');assert.equal(run('liveAdvisory(state.currentTeacher,cc).score'),null);
 assert.equal(run('JSON.stringify([state.currentTeacher.scores,state.currentTeacher.attachments,aa.results])'),prior);
 assert.equal(run('aa.semanticAssessment.checks[1].file'),4);
 assert.equal(run('cachedReconciliationWork(state.currentTeacher).length'),0);
 for(const arr of [[s1,s2],[s1,s1],[s2,s3],['خطة مقترحة لاستخدام التعلم بالأقران داخل الفصل الدراسي.',s4],[s1,'لا يثبت الشاهد تطبيق الطالب المعلم في درس التاريخ.']]){
  setup({c_strategies:arr});run("aa=currentAnalysis(state.currentTeacher,cc);aa.semanticAssessment=materializeSemanticAssessmentV4(cc,raw,aa.results)");
  assert.equal(run('cachedReconciliationWork(state.currentTeacher).length'),0);
 }
});
test('remedial composite supports provisional 4 only with diagnosis, actual report, dated monitoring and before-after improvement across files',()=>{
 const chart='يوثق سجل محاكاة مقارنة متوسط الدرجات قبل وبعد الخطة العلاجية في مادة افتراضية مع تحسن ملحوظ. لا يثبت ارتباط التحسن بجميع إجراءات التدخل.';
 const report='يوثق تقرير اصطناعي لخطة علاجية تتضمن تحديد نقاط الضعف، وطرق وأساليب العلاج، والإجراءات العلاجية، ونتيجة التحسن (جيدة). الشاهد يثبت وجود تشخيص للمستوى وخطط علاجية ومتابعة.';
 const monitoring='في نموذج اصطناعي يظهر تشخيص، وإجراءات علاجية مقترحة، ومتابعة تاريخية، وتدوين للملاحظات حول تحسن أداء المتعلمين. لا يثبت الشاهد الاستدامة.';
 setup({c_improve_results:[chart,report,monitoring]});ctx.raw={criterionId:'c_improve_results',proposal:0,reason:'ورد وصف للتحسن',checks:[]};
 run("cc=TEACHER_CRITERIA.find(c=>c.id==='c_improve_results');aa=currentAnalysis(state.currentTeacher,cc);aa.semanticAssessment=materializeSemanticAssessmentV4(cc,raw,aa.results)");
 assert.equal(run('displayAdvisory(state.currentTeacher,aa,cc).score'),null);
 const prior=run('JSON.stringify([state.currentTeacher.scores,state.currentTeacher.attachments,aa.results])');
 assert.equal(run('cachedReconciliationWork(state.currentTeacher).length'),1);
 run('aa.semanticAssessment=cachedReconciliationWork(state.currentTeacher)[0].next');
 assert.equal(run('aa.semanticAssessment.version'),8);
 assert.equal(run('displayAdvisory(state.currentTeacher,aa,cc).score'),4);assert.equal(run('displayAdvisory(state.currentTeacher,aa,cc).kind'),'provisional');
 assert.equal(run('liveAdvisory(state.currentTeacher,cc).score'),null);assert.equal(run('aa.semanticAssessment.checks.filter(x=>x.level===4).length'),4);
 assert.equal(run('JSON.stringify([state.currentTeacher.scores,state.currentTeacher.attachments,aa.results])'),prior);
 for(const arr of [[chart],[report,monitoring],[chart,report],[chart.replace('تحسن ملحوظ','تراجع في الأداء'),report,monitoring],[chart,report.replace('ونتيجة التحسن (جيدة)','ومؤشر التحسن المتوقع'),monitoring],[chart,report,'خطة متابعة مقترحة للطلاب وتدوين للملاحظات.']]){
  setup({c_improve_results:arr});run("aa=currentAnalysis(state.currentTeacher,cc);aa.semanticAssessment=materializeSemanticAssessmentV4(cc,raw,aa.results)");
  assert.equal(run('cachedReconciliationWork(state.currentTeacher).length'),0);
 }
 setup({c_improve_results:[chart,report,monitoring]});run("aa=currentAnalysis(state.currentTeacher,cc);aa.semanticAssessment=materializeSemanticAssessmentV4(cc,raw,aa.results);state.currentTeacher.workflowStatus='approved'");
 assert.equal(run('cachedReconciliationWork(state.currentTeacher).length'),0);
});

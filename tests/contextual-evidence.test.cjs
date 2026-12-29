const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict'),test=require('node:test'),Module=require('node:module');
const root=path.join(__dirname,'..'),extra='\n;globalThis.contextTest={contextualPractice,contextualPolicy,facetPolicy,facetDeniesActual,environmentPolicy,environmentMediaPractice,currentAdvisoryPolicy,displayAdvisory,fairnessAudit};';
const f=path.join(root,'lib/advisory-engine.cjs'),m=new Module(f,module);m.filename=f;m.paths=module.paths;m._compile(fs.readFileSync(f,'utf8')+extra,f);
const server=globalThis.contextTest,html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const browser=vm.createContext({console,Intl,URL,Date,setTimeout,clearTimeout,setInterval:()=>0,clearInterval(){},window:{addEventListener(){}},document:{addEventListener(){},getElementById:()=>null},localStorage:{setItem(){},getItem(){return null}},fetch:()=>{throw Error('no network')}});
vm.runInContext([...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n')+extra,browser);
// Entirely fictional fixtures: no real teacher record, file name or private data.
const examples={
 c_duties:'يسجل التقرير تغطية حصص الانتظار ضمن تكليفات المعلم المدرسية.',
 c_plc:'يوثق التقرير مشاركة المعلم في زيارات تبادلية مع فريق التخصص وتبادل الخبرات والحلول المهنية.',
 c_parents:'يوثق سجل المعلم إرسال رسائل توضيحية إلى أولياء الأمور عن تحصيل الطلاب.',
 c_strategies:'يوضح التقرير تطبيق التعلم التعاوني في دروس المعلم خلال الفصل.',
 c_improve_results:'يوضح تقرير نتائج الاختبارات ارتفاع متوسط تحصيل الطلاب بعد تطبيق برنامج علاجي.',
 c_lesson_plan:'يوثق التقرير إعداد خطة درس للمعلم تشمل أهدافًا وأنشطة تقويمية.',
 c_tech:'يوثق التقرير استخدام السبورة التفاعلية في شرح المعلم للمفهوم.',
 c_environment:'يوثق التقرير تطبيق المعلم أنشطة متمايزة تراعي الفروق الفردية بين الطلاب.',
 c_classroom_mgmt:'يرصد التقرير تنظيم وقت الحصة وتوجيه الطلاب لاتباع القواعد الصفية ضمن عمل المعلم.',
 c_analysis:'يتضمن تقرير المعلم تصنيف مستويات الطلاب وفق نتائج الطلاب.',
 c_assessment:'يوثق تقرير المعلم إعداد اختبار تحصيلي لقياس مهارات الطلاب.'
};
function setup(id,rows,opts={}){
 const c={id},results=rows.map((summary,i)=>({name:'fiction '+i,summary,ok:true,visual:true}));
 const a={results,totalEvidence:results.length,auditInput:{checks:[]},auditVersion:4};
 const rec={workflowStatus:'draft',scores:{[id]:2},attachments:{[id]:results.map(r=>({name:r.name}))},aiAnalyses:{[id]:a},...opts};
 return {c,a,rec};
}
for(const [side,e] of [['server',server],['browser',browser.contextTest]]){
 for(const [id,summary] of Object.entries(examples))test(side+' '+id+' contextual practice recognized without making it a verified condition',()=>{
  const {c,a,rec}=setup(id,[summary]);const before=JSON.stringify(rec);
  const p=e.contextualPractice(a,c);assert(p.length,summary);assert.equal(p[0].reviewOnly,true);assert.equal(p[0].supported,false);
  const g=e.displayAdvisory(rec,a,c);assert(g?.score>=3&&g.score<=5);assert.equal(JSON.stringify(rec),before);
  if(g?.cumulativePractice){assert.equal(g.kind,'provisional');assert.equal(g.score,3);assert.equal(g.confidence,null);}
 });
 for(const [id,summary] of Object.entries(examples))test(side+' '+id+' rejects prospective, negated and other-teacher claims',()=>{
  const {c,a}=setup(id,['سوف يتم: '+summary,'لا يثبت الشاهد: '+summary,'مثال افتراضي لمعلمة أخرى: '+summary,'تقرير لمعلم آخر: '+summary]);
  assert.equal(e.contextualPractice(a,c).length,0);
 });
 test(side+' report records actual remedial result, but no quantified magnitude or causal proof',()=>{
  const {c,a,rec}=setup('c_improve_results',[examples.c_improve_results]);const p=e.contextualPractice(a,c);
  assert.equal(p[0].stage,'reported_outcome');const g=e.displayAdvisory(rec,a,c);assert.equal(g.score,3);assert.equal(g.kind,'provisional');assert.notEqual(e.fairnessAudit(rec,a,c,g).opportunity,5);
 });
 test(side+' needs diagnosis plus a described teaching procedure does not alone prove environmental implementation',()=>{
  const {c,a}=setup('c_environment',['يوضح تقرير المعلم استخدام استبيان لتحديد أنماط تعلم الطلاب، مع ذكر إجراءات تدريس متباينة حسب الأنماط.']);
  assert.equal(e.contextualPractice(a,c).length,0);
 });
 test(side+' report of growth activities without participation or execution is not enough',()=>{
  const {c,a}=setup('c_plc',['يوضح تقرير النمو المهني للمعلم محاور تبادل الخبرات مع الزملاء في ورشة مقترحة.']);
  assert.equal(e.contextualPractice(a,c).length,0);
 });
 test(side+' explicit nonexecution defeats otherwise affirmative wording',()=>{
  const {c,a}=setup('c_tech',[examples.c_tech+'، لكن لا يثبت الشاهد التطبيق الفعلي للوسيلة.']);
  assert.equal(e.contextualPractice(a,c).length,0);
 });
 test(side+' policy 13 frozen records and acknowledged reviews unchanged, new drafts use 14',()=>{
  for(const opts of [{workflowStatus:'approved',advisoryPolicyVersion:13},{workflowStatus:'submitted',advisoryPolicyVersion:13},{reportSignatures:{teacher:{name:'fiction'}},advisoryPolicyVersion:13},{reviewSession:{acknowledged:true},advisoryPolicyVersion:13}]){
   const {c,a,rec}=setup('c_improve_results',[examples.c_improve_results],opts);assert.equal(e.currentAdvisoryPolicy(rec).advisoryPolicyVersion,13);assert.equal(e.contextualPolicy(rec),false);assert.equal(e.displayAdvisory(rec,a,c)?.score??null,null);
  }
  assert.equal(e.currentAdvisoryPolicy({workflowStatus:'draft',advisoryPolicyVersion:13}).advisoryPolicyVersion,16);
 });
 test(side+' duplicate summaries, failed reads, stale attachment and explicit conflict',()=>{
  const {c,a,rec}=setup('c_tech',[examples.c_tech,examples.c_tech]);assert.equal(e.contextualPractice(a,c).length,1);
  a.results[0].ok=false;a.results[1].visual=false;assert.equal(e.contextualPractice(a,c).length,0);a.results[0].ok=true;a.results[1].visual=true;
  rec.attachments[c.id][0].name='changed';assert.equal(e.displayAdvisory(rec,a,c),null);
 });
}

for(const [side,e] of [['server',server],['browser',browser.contextTest]]){
  for(const [id,summary] of Object.entries(examples))test(side+' '+id+' positive practice survives limitation of recurrence, not a higher-tier proof',()=>{
    const {c,a,rec}=setup(id,[summary.replace(/\.$/,'')+'، لا يثبت الشاهد انتظام التنفيذ الفعلي على امتداد الفصل.']);
    assert(e.contextualPractice(a,c,true).length);const g=e.displayAdvisory(rec,a,c);
    assert(g?.score>=3);if(g.cumulativePractice){assert.equal(g.kind,'provisional');assert.equal(g.score,3);}
  });
  test(side+' classroom technology includes named collaboration tools and teaching purposes',()=>{
    const {c,a,rec}=setup('c_tech',[
      'توضح الوثيقة تفعيل المعلم لوحات النقاش في منصة مدرستي لتنمية مهارات التواصل ضمن التعلم التعاوني، لا يثبت الشاهد تكرار التطبيق الفعلي خلال الفصل.',
      'يظهر التقرير استخدام المعلم منصة Padlet للتعلم النشط والتفاعل مع المحتوى، ولا يثبت انتظام الاستخدام أو أثره المستدام.'
    ]);
    const g=e.displayAdvisory(rec,a,c);
    assert.equal(e.contextualPractice(a,c,true).length,2);assert.equal(g.score,3);assert.equal(g.kind,'provisional');assert.equal(g.practiceEvidence.length,2);
    assert.equal(e.fairnessAudit(rec,a,c,g).opportunity,null);assert.equal(rec.scores.c_tech,2);assert(g.missing.includes('استخدام منتظم'));
  });
  test(side+' actual-use denial blocks supplementary credit even if impact is also denied',()=>{
    for(const tail of ['لا يثبت الشاهد الاستخدام الفعلي أو أثره.','لا يثبت الشاهد التطبيق الفعلي.','لم يستخدم المعلم الأداة مع الطلاب.']){
      const {c,a}=setup('c_tech',['يوضح التقرير استخدام المعلم منصة Padlet للتعلم النشط. '+tail]);
      assert.equal(e.facetDeniesActual(a.results[0].summary),true);assert.equal(e.contextualPractice(a,c,true).length,0);
    }
  });
  test(side+' tutorial, hypothetical use, and unexecuted tool plan are not positive evidence',()=>{
    for(const summary of [
      'يوضح التقرير شرح كيفية استخدام المعلم منصة Padlet للتعلم النشط.',
      'يظهر التقرير أن المعلم يخطط لاستخدام منصة Padlet للتفاعل مع الطلاب.',
      'يعرض التقرير مثالا افتراضيا لاستخدام المعلم منصة Padlet للتعلم النشط.'
    ]){const {c,a}=setup('c_tech',[summary]);assert.equal(e.contextualPractice(a,c,true).length,0);}
  });
  test(side+' historic policy 14 remains fixed on signed or approved records',()=>{
    for(const opts of [{workflowStatus:'approved'},{workflowStatus:'submitted'},{reportSignatures:{teacher:{name:'fiction'}}},{reviewSession:{acknowledged:true}}]){
      const {c,a,rec}=setup('c_tech',['يوضح التقرير استخدام المعلم منصة Padlet للتعلم النشط.'],{...opts,advisoryPolicyVersion:14});
      assert.equal(e.facetPolicy(rec),false);assert.equal(e.currentAdvisoryPolicy(rec).advisoryPolicyVersion,14);assert.equal(e.displayAdvisory(rec,a,c)?.score??null,null);
    }
  });
}

for(const [side,e] of [['server',server],['browser',browser.contextTest]]){
  const supportive='يوثق التقرير استخدام مواد تعليمية متنوعة مثل صور ومقاطع مرئية وعروض تقديمية لدعم فهم الطلاب ومراعاة الفروق الفردية وتقديم تغذية راجعة، لا يثبت الشاهد أثرًا مستدامًا أو مبادرات مدرسية.';
  test(side+' learning-supportive multimedia practice is retained even if the sentence omits the teacher noun',()=>{
    const {c,a,rec}=setup('c_environment',[supportive,'يوضح تقرير المعلم تحليل أنماط تعلم الطلاب وذكر إجراءات تدريس متباينة وفق الاحتياجات.']);
    const before=JSON.stringify(rec),p=e.environmentMediaPractice(a,c),g=e.displayAdvisory(rec,a,c);
    assert.equal(p.length,1);assert.equal(p[0].file,1);assert.equal(p[0].supported,false);assert.equal(p[0].reviewOnly,true);
    assert.equal(g.score,3);assert.equal(g.kind,'provisional');assert.equal(g.confidence,null);assert.equal(e.fairnessAudit(rec,a,c,g).opportunity,null);
    assert.equal(JSON.stringify(rec),before);
  });
  test(side+' diagnostics or descriptions, unimplemented plans and other teachers cannot replace classroom practice',()=>{
    for(const summary of [
      'يوضح التقرير استخدام استبيان لقياس أنماط تعلم الطلاب وتصنيفهم وذكر مواد تعليمية متنوعة لدعم فهم الطلاب مثل الصور.',
      'يوضح التقرير خطة لاستخدام وسائل تعليمية متنوعة مثل الفيديو لدعم فهم الطلاب ومراعاة الفروق الفردية.',
      'يوضح التقرير استخدام مواد تعليمية مختلفة مع الطلاب لدى معلم آخر لدعم فهم الطلاب وعروض تقديمية.',
      'يوضح التقرير كيفية استخدام مواد تعليمية متنوعة مثل الصور لدعم فهم الطلاب.',
      'يوثق التقرير استخدام الطلاب وسائل تعليمية متنوعة مثل الفيديو لدعم فهم الطلاب دون بيان ممارسة المعلم.',
      'يوضح التقرير استخدام مواد تعليمية متنوعة لتعزيز فهم الطلاب مثل الصور. لا يثبت الشاهد الاستخدام الفعلي.',
      supportive+' لا يثبت التقرير استخدام المصادر مع الطلاب.'
    ]){const {c,a}=setup('c_environment',[summary]);assert.equal(e.environmentMediaPractice(a,c).length,0,summary);}
  });
  test(side+' environment evidence is not counted under a different criterion and unread/changed files cannot receive a recommendation',()=>{
    const {c,a,rec}=setup('c_environment',[supportive,supportive]);assert.equal(e.environmentMediaPractice(a,c).length,1);
    assert.equal(e.environmentMediaPractice(a,{id:'c_tech'}).length,0);
    a.results[0].ok=false;a.results[1].visual=false;assert.equal(e.environmentMediaPractice(a,c).length,0);
    a.results[0].ok=true;a.results[1].visual=true;rec.attachments[c.id][0].name='changed';assert.equal(e.displayAdvisory(rec,a,c),null);
  });
  test(side+' signed, submitted and approved records retain historical policy 15',()=>{
    for(const opts of [{workflowStatus:'approved'},{workflowStatus:'submitted'},{reportSignatures:{teacher:{name:'fiction'}}},{reviewSession:{acknowledged:true}}]){
      const {c,a,rec}=setup('c_environment',[supportive],{...opts,advisoryPolicyVersion:15});
      assert.equal(e.environmentPolicy(rec),false);assert.equal(e.currentAdvisoryPolicy(rec).advisoryPolicyVersion,15);assert.equal(e.displayAdvisory(rec,a,c)?.score??null,null);
    }
  });
}

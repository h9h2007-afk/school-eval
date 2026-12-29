// Internal decision aid, not part of any teacher-facing or printable report.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FairnessUI=api;})(globalThis,function(){
 const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const n=v=>new Intl.NumberFormat('ar-SA').format(v);
 const labels={no_evidence:'لا شواهد محفوظة لهذا العنصر',stale:'قراءات غير مطابقة للمرفقات الحالية أو غير موجودة',not_read:'لا قراءة بصرية ناجحة',no_semantic:'لا يوجد تدقيق دلالي حديث مطابق للمصدر؛ لا يمكن الجزم باستحقاق المستوى الأعلى',conflict:'ملاحظات متعارضة؛ تحتاج مراجعة المقوّم',error:'تعذر فحص العنصر',no_record:'لا سجل سحابي مطابق',identity_unverified:'هوية السجل أو عامه تحتاج تحققًا',archived:'سجل مؤرشف — لا يعاد تقديره'};
 // Evaluator-only, read-only decision projection. Never promotes a higher
 // discussion indicator to a recommendation, nor modifies a grade.
 const descriptors=['','غير مرضٍ','بحاجة إلى تطوير','وافق التوقعات','تخطى التوقعات','مثالي'];
 const questions={
  'تواصل منتظم عند الحاجة':'هل توجد رسائل أو لقاءات موثّقة في تواريخ مختلفة تُظهر متابعة الأسرة عند الحاجة؟',
  'معلومات واضحة':'ما المعلومات التي وصلت إلى الأسرة عن التحصيل أو المواظبة أو إجراءات الدعم؟',
  'تحليلات وتوصيات':'هل قدم المعلم تحليلات فردية لمستوى الطلاب وتوصيات واضحة لأسرهم؟',
  'شراكة أسرية':'هل نفذ المعلم إجراءات مشتركة مع الأسر لمعالجة ضعف التحصيل أو السلوك؟',
  'تواصل دوري':'هل يوجد سجل يثبت التواصل الدوري مع أولياء الأمور؟',
  'تنويع فعال':'هل توجد ملاحظة صفية أو نتيجة فعلية تثبت فاعلية الاستراتيجيات المتنوعة؟',
  'مراعاة الفروق':'هل توضح الشواهد كيف راعى المعلم احتياجات المتعلمين والفروق بينهم؟',
  'مشاركة الممارسات':'هل شارك المعلم ممارساته التدريسية مع زملائه فعليًا؟',
  'انتظام التطبيق':'هل يوجد توثيق لتكرار التطبيق على امتداد الفترة المقيمة؟',
  'مشاركة منتظمة':'هل توجد قراءات موثقة تؤكد انتظام المشاركة المهنية؟',
  'تنظيم أنشطة مهنية':'ما الدور الفعلي للمعلم في تنظيم النشاط المهني، وليس حضوره أو تقديمه فقط؟',
  'نقل الخبرات':'هل توجد شواهد على نقل الخبرة للزملاء؟',
  'حلول مشتركة':'هل توصل المعلم مع الزملاء إلى حلول محددة أو نفذها معهم؟',
  'مبادرة':'ما المبادرة التي نفذها المعلم خارج أداء المهام الاعتيادية؟',
  'دعم الزملاء':'هل توجد ممارسة فعلية تدعم الزملاء؟',
  'حلول استباقية':'ما الإجراء الاستباقي الذي اتخذه المعلم لمعالجة مشكلة؟',
  'تحسن ملحوظ':'ما نتيجة القياس الموثق قبل التدخل وبعده؟',
  'تحسن مستدام':'هل استمر التحسن وفق قياسات متتابعة؟',
  'أثر مستدام':'هل يوجد قياس متتابع يثبت استمرار الأثر؟',
  'ابتكار متبنى':'ما الابتكار الذي نُفذ وتبنّاه الآخرون فعلًا؟'
 };
 const unique=items=>[...new Set((Array.isArray(items)?items:[]).filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim()))];
 function decisionModel(c,estimate){
  const status=c?.status||'no_evidence',score=Number.isInteger(c?.score)&&c.score>=1&&c.score<=5?c.score:null;
  const kind=c?.kind,locked=c?.locked===true,grade=score==null?'':n(score)+' من ٥';
  const missing=unique(estimate?.missing),proof=unique((estimate?.checks||[]).filter(k=>k?.supported!==false&&k?.reviewOnly!==true).map(k=>k.requirement));
  const levels=Array.isArray(c?.levels)?c.levels:[];
  const m={tone:'neutral',title:'لا توصية رقمية',grade:null,descriptor:'',basis:'',why:'',questions:[],action:'',locked};
  const review=items=>unique(items).map(x=>questions[x]||'هل يوجد سند موثق لشرط: '+x+'؟');
  const next=score===3||score===4?levels.find(l=>l.level===score+1):null;
  if(status==='conflict'){
   return {...m,tone:'caution',title:locked?'سجل محفوظ؛ توجد ملاحظات متعارضة':'أجّل اعتماد التقدير',why:'توجد ملاحظات أداء متعارضة؛ لا يمكن حسم المستوى آليًا.',action:locked?'لا تغيّر السجل المحفوظ من هذه الخلاصة.':'ناقش الملاحظات المتعارضة مع المعلم وتحقق من سياقها قبل تثبيت الدرجة الرسمية.'};
  }
  if(['no_evidence','stale','not_read','error','no_record','identity_unverified','archived'].includes(status)){
   const action={no_evidence:'تحقق من وجود شواهد مناسبة للعنصر؛ غياب الشاهد لا يثبت ضعف الأداء.',stale:'تحقق من مطابقة القراءات للمرفقات الحالية قبل تحديد الدرجة.',not_read:'لا توجد قراءة بصرية ناجحة؛ تحقق من الشواهد المتاحة.',error:'حدّث البيانات قبل اتخاذ القرار.',no_record:'تحقق من وجود السجل السحابي الصحيح.',identity_unverified:'تحقق من هوية السجل وعامه الدراسي.',archived:'السجل مؤرشف؛ لا يعاد تقديره.'}[status];
   return {...m,title:locked?'سجل محفوظ — لا توصية جديدة':'لا يمكن تحديد الاستحقاق',why:labels[status],action:locked?'لا تغيّر السجل المحفوظ من هذه الخلاصة.':action};
  }
  if(score===null&&status==='no_semantic'&&!locked)return {...m,tone:'caution',title:'استكمل التقدير من القراءات المحفوظة',why:'لا يوجد تدقيق دلالي مطابق للمصدر بعد؛ لا يلزم إعادة قراءة الشواهد الناجحة.',action:'استخدم تحديث التحليل الذكي، ثم راجع النتيجة مع المعلم.'};
  if(score===null){
   const level4=levels.find(l=>l.level===4),indicators=unique(level4?.verifiedRequirements);
   return {...m,tone:'caution',title:locked?'سجل محفوظ — للعرض فقط':'مراجعة مطلوبة قبل تحديد الدرجة',basis:indicators.length?'مؤشرات مثبتة للمستوى ٤: '+indicators.join('، '):'',why:estimate?.practiceEvidence?.length?'توجد ممارسات إيجابية محفوظة تحتاج مناقشة سياقها؛ عدم اكتمال التوثيق لا يعني ضعف الأداء.':'لا يكفي السند الحالي لترجيح درجة؛ عدم كفاية التوثيق لا يعني ضعف الأداء.',questions:locked?[]:review(missing),action:locked?'لا تغيّر السجل المحفوظ من هذه الخلاصة.':missing.length?'تحقق من الشروط المذكورة مع المعلم.':'ناقش الشواهد الفعلية مع المعلم؛ لا تفترض درجة افتراضية.'};
  }
  const supported=kind==='supported',provisional=kind==='provisional';
  if(!supported&&!provisional)return {...m,title:'مراجعة مطلوبة قبل تحديد الدرجة',why:'حالة التقدير غير مكتملة.',action:'تحقق من سند الدرجة قبل المراجعة.'};
  const basis=proof.length?'السند: '+proof.join('، ')+'.':Array.isArray(estimate?.practiceEvidence)&&estimate.practiceEvidence.length?'ممارسة مثبتة في القراءة (لا تعني اكتمال الشرط): '+String(estimate.practiceEvidence[0].quote||'').slice(0,220):'';
  let why='',todo=[];
  if(provisional){
   why='هذا تقدير أولي، لم يثبت اكتمال شروطه.';
   if(missing.length)why+=' ما يحتاج إثباتًا: '+missing.join('، ')+'.';
   if(next&&next.missing?.length&&(c.opportunity>score||c.id==='c_parents'))why+=' لترجيح المستوى '+n(next.level)+' ما زال يلزم توثيق '+unique(next.missing).join('، ')+'.';
   todo=review(missing);
  }else if(next){
   const gaps=unique(next.missing);
   if(gaps.length){
    why='لا يكفي السند للمستوى '+n(next.level)+' حاليًا؛ لم يثبت: '+gaps.join('، ')+'.';
    todo=review(gaps);
   }else if(next.complete){
    why='تظهر شروط أعلى مكتملة في التدقيق، لكن الدرجة الحالية لم تُرفع؛ يلزم حسم سبب الاختلاف مع المقوّم.';
    todo=['هل تتطابق الشواهد مع الفترة والعنصر ويؤيدها سياق الممارسة الفعلية؟'];
   }else why='لم يتأكد اكتمال المستوى الأعلى.';
  }else if(score===5&&supported){
   why='أعلى مستوى استرشادي مدعوم في القراءة الحالية.';
  }else if(score<3){
   why='لا يُعتمد تقدير منخفض من نقص الشواهد؛ تحقق من ملاحظة الأداء نفسها ومدى تمثيلها للفترة.';
   todo=['هل القصور المذكور ملاحظة أداء فعلية موثقة وتمثل الفترة المقيمة؟'];
  }else if(status==='no_semantic'){
   why='لا يوجد تدقيق مكتمل للمستوى الأعلى؛ لا يمكن الجزم باستحقاقه من هذه القراءة.';
  }
  if(status==='no_semantic'&&score>=3&&!why)why='لم يكتمل التحقق من المستوى الأعلى.';
  if(score<3){why='يحتاج تقدير القصور إلى ملاحظة أداء فعلية موثقة؛ لا يُستنتج من نقص الشواهد.';todo=['هل القصور المذكور ملاحظة أداء فعلية موثقة وتمثل الفترة المقيمة؟'];}
  return {...m,tone:supported&&score>=3?'positive':'caution',supported,title:locked?'التقدير الاسترشادي المحفوظ':supported?'أوصي بالدرجة '+grade:'ناقش الدرجة '+grade+' أوليًا',grade,descriptor:descriptors[score],basis,why,questions:locked?[]:todo,action:locked?'للعرض فقط؛ لا تعديل للسجل من هذه الخلاصة.':supported?'ثبّت الدرجة الرسمية فقط بعد المراجعة مع المعلم.':'لا تثبّت الدرجة الرسمية قبل استكمال التحقق مع المعلم.'};
 }
 function decision(c,estimate){
  const m=decisionModel(c,estimate);
  const tone=m.tone==='positive'?'border-emerald-200 bg-emerald-50/70 text-emerald-950':m.tone==='caution'?'border-amber-200 bg-amber-50/70 text-amber-950':'border-slate-200 bg-white text-slate-800';
  return '<section class="rounded-xl border p-3 space-y-2 '+tone+'" aria-label="خلاصة القرار المهني">'+
   '<div class="flex flex-wrap items-center justify-between gap-2"><span class="text-xs font-bold">خلاصة القرار المهني</span>'+(m.grade?'<span class="text-xs font-bold">'+h(m.descriptor)+(m.locked?' · محفوظة':m.supported?' · استرشادية مدعومة':' · أولية للمناقشة')+'</span>':'')+'</div>'+
   '<p class="text-base font-extrabold leading-relaxed">'+h(m.title)+(m.locked&&m.grade?' · '+h(m.grade):'')+'</p>'+
   (m.basis?'<p class="text-sm leading-relaxed">'+h(m.basis)+'</p>':'')+
   (m.why?'<p class="text-sm leading-relaxed">'+h(m.why)+'</p>':'')+
   (m.questions.length?'<div class="border-t pt-2"><p class="font-bold text-sm">اسأل المعلم أثناء المراجعة:</p><ul class="list-disc list-inside space-y-1 text-sm leading-relaxed">'+m.questions.map(q=>'<li>'+h(q)+'</li>').join('')+'</ul></div>':'')+
   '<p class="text-xs leading-relaxed">'+h(m.action)+'</p></section>';
 }
 function details(c){
  if(!c)return '';
  if(c.status!=='checked'&&c.status!=='conflict')return '<p class="guided-caption">ذكاء الاستحقاق: '+h(labels[c.status]||'غير متحقق')+'.</p>';
  if(c.score===5&&!c.opportunity&&c.status==='checked')return '';
  return '<details class="mt-2 border-t pt-2"><summary class="cursor-pointer font-bold">'+(c.opportunity?'مؤشرات مستوى أعلى ('+n(c.opportunity)+') — للمناقشة فقط':'تدقيق استحقاق ٤ و٥')+'</summary><p class="guided-caption">'+(c.locked?'سجل محفوظ للعرض؛ لا تغييرات. ':'')+(c.score===3&&c.kind==='supported'?'الدرجة ٣ مدعومة وتبقى كذلك حتى اكتمال سند أعلى. ':c.score===3?'الدرجة ٣ أولية وليست حكمًا نهائيًا. ':'')+(c.status==='conflict'?h(labels.conflict)+'. ':'')+(c.calibrated?'معايرة السند المحفوظ: '+(c.previousScore==null?'ظهر تقدير كان بلا توصية رقمية':n(c.previousScore)+' ← '+n(c.score))+'؛ '+(c.kind==='supported'?'مدعوم استرشاديًا. ':'أولي للمناقشة. '):c.reprioritized?'أعاد المحرك ترجيح الاقتراح الأولي من '+n(c.providerProposal)+' إلى '+n(c.score)+' بعد تدقيق الشروط الأعلى. ':c.candidate?'توجد حقائق مستقلة تبرر مناقشة المستوى '+n(c.candidate)+' دون تغيير الدرجة المدعومة. ':'')+'الواجبات الاعتيادية ليست دليل تميز بذاتها؛ المؤشرات ليست درجات رسمية ولا تعني وجوب رفعها.</p>'+c.levels.map(l=>'<div class="mt-2"><strong>المستوى '+n(l.level)+' · '+n(l.verified)+' / '+n(l.total)+' شروط ذات سند متحقق</strong>'+(l.verifiedRequirements?.length?'<p>الشروط المثبتة: '+h(l.verifiedRequirements.join('، '))+'</p>':'')+(l.sourceReferences?.length?'<ul class="guided-caption">'+l.sourceReferences.map(k=>'<li>'+h(k.requirement)+' — الشاهد '+h(k.files.map(n).join('، '))+'</li>').join('')+'</ul>':'')+(l.discussionRequirements?.length?'<p>مؤشر للمناقشة (ليس شرطًا مكتملًا): '+h(l.discussionRequirements.join('، '))+'</p>':'')+(l.missing.length?'<p>ما يحتاج إثباتًا أو تحققًا: '+h(l.missing.join('، '))+'</p>':'<p>توفرت الشروط في التدقيق المحفوظ؛ تحقق من سياقها واكتمال القراءة.</p>')+'</div>').join('')+'</details>';
 }
 function summarize(data,filtered){
  if(data?.status!=='ready'||!Array.isArray(data.teachers))return null;
  const byId=new Map(data.teachers.map(t=>[String(t.id),t])),rows=(filtered||[]).map(t=>({teacher:t,audit:byId.get(String(t.id))||{status:'identity_unverified',criteria:[]}}));
  const all=rows.flatMap(x=>x.audit.criteria||[]),graded=all.filter(c=>Number.isInteger(c.score)&&c.score>=1&&c.score<=5),distribution=[1,2,3,4,5].map(v=>graded.filter(c=>c.score===v).length);
  const unknown=rows.filter(x=>x.audit.status!=='checked').length,unverified=all.filter(c=>c.status!=='checked').length;
  return {rows,distribution,graded:graded.length,thirdSupported:graded.filter(c=>c.score===3&&c.kind==='supported').length,thirdProvisional:graded.filter(c=>c.score===3&&c.kind==='provisional').length,opportunities:all.filter(c=>c.opportunity!=null).length,teachersWithOpportunities:rows.filter(r=>(r.audit.criteria||[]).some(c=>c.opportunity!=null)).length,reprioritized:all.filter(c=>c.reprioritized).length,calibrated:all.filter(c=>c.calibrated===true).length,recovered:all.filter(c=>c.calibrated===true&&c.previousScore==null&&c.score!=null).length,upgraded:all.filter(c=>c.calibrated===true&&Number.isInteger(c.previousScore)&&c.score>c.previousScore).length,unknown,unverified,checked:all.length-unverified};
 }
 
 // A read-only action list. A checked criterion is not necessarily numerically graded.
 function worklist(data,filtered){
  const r=summarize(data,filtered);if(!r)return null;
  const valid=c=>Number.isInteger(c?.score)&&c.score>=1&&c.score<=5;
  const records=r.rows.filter(x=>x.audit.status!=='checked');
  const missing=r.rows.flatMap(x=>x.audit.status==='checked'?(x.audit.criteria||[]).filter(c=>!valid(c)).map(c=>({...x,c})):[]);
  const higher=r.rows.flatMap(x=>x.audit.status==='checked'?(x.audit.criteria||[]).filter(c=>c.opportunity!=null).map(c=>({...x,c})):[]);
  return {matched:r.rows.length-records.length,records,missing,higher,checkedMissing:missing.filter(x=>x.c.status==='checked').length,uncheckedMissing:missing.filter(x=>x.c.status!=='checked').length};
 }
 const progressLabel=p=>!p?'لم يُفحص رفع الشواهد بعد':p.limited?'بيانات رفع جزئية مؤكدة':({complete:'رفع مكتمل في واعد',partial:'رفع جزئي في واعد',empty:'لم يظهر رفع مؤكد في واعد',unknown:'تعذر التحقق من واعد'})[p.status]||'تعذر التحقق من واعد';
 function worklistPanel(data,filtered,criteria,metadata={},busy=false,stage='midyear'){
  const w=worklist(data,filtered);if(!w)return '';
  const titles=new Map((criteria||[]).map(c=>[c.id,c.title]));
  const proof=c=>{const b=c.baseline;return b?'<p>شروط المستوى ٣ المثبتة: '+h(b.verifiedRequirements?.join('، ')||'لا شروط مثبتة')+'؛ ما يحتاج إثباتًا: '+h(b.missing?.join('، ')||'لا شروط ناقصة في التدقيق')+'</p>':'';};
  const who=x=>h(x.teacher.name)+' · '+h(x.teacher.reviewer||'');
  const item=x=>'<li class="border-b p-2"><strong>'+who(x)+' — '+h(titles.get(x.c.id)||x.c.id)+'</strong><p>'+h(labels[x.c.status]||'تدقيق محفوظ؛ لا درجة رقمية')+'</p>'+proof(x.c)+details(x.c)+'</li>';
  const higherItem=x=>'<li class="border-b p-2"><strong>'+who(x)+' — '+h(titles.get(x.c.id)||x.c.id)+'</strong><p>الاسترشادية: '+(Number.isInteger(x.c.score)?n(x.c.score)+' / ٥':'لا توصية رقمية')+' · مؤشر المستوى '+n(x.c.opportunity)+'؛ لا يعني استحقاقه الكامل.</p>'+proof(x.c)+details(x.c)+'</li>';
  const counts='<div class="leadership-filters"><span>سجلات دخلت التدقيق: <strong>'+n(w.matched)+'</strong></span><span>لم تدخل التدقيق: <strong>'+n(w.records.length)+'</strong></span><span>تدقيق مكتمل بلا درجة: <strong>'+n(w.checkedMissing)+'</strong></span><span>حالات أخرى بلا درجة: <strong>'+n(w.uncheckedMissing)+'</strong></span><span>مؤشرات أعلى: <strong>'+n(w.higher.length)+'</strong></span></div>';
  return '<section id="fairnessWorklist" class="border rounded-xl p-3 mt-3"><h4>قائمة معالجة عدالة التقويم</h4>'+counts+'<p class="guided-caption">قائمة متابعة لا تغيّر أي تقدير. قد يظهر العنصر في أكثر من قائمة. عدم وجود سجل مطابق لا يدل على عدم رفع الشواهد.</p>'+
   '<details open><summary>مطابقة السجلات ('+n(w.records.length)+')</summary>'+(stage==='midyear'&&w.records.some(x=>x.audit.status==='no_record')?'<button type="button" class="secondary-button" data-fairness-progress '+(busy?'disabled':'')+'>'+ (busy?'جارٍ فحص بيانات الرفع…':'تحقق من رفع الشواهد في واعد')+'</button><p class="guided-caption">فحص بيانات الرفع فقط؛ لا قراءة للملفات ولا إنشاء أو دمج للسجلات تلقائيًا.</p>':'')+
   (w.records.length?'<ul>'+w.records.map(x=>{const p=metadata[String(x.teacher.id)],status=x.audit.status;return '<li class="border-b p-2"><strong>'+who(x)+'</strong><p>'+h(labels[status]||'تعذر التحقق من السجل')+(status==='no_record'&&stage==='midyear'?' · '+h(progressLabel(p))+(p&&!p.limited&&Number.isInteger(p.covered)?' ('+n(p.covered)+' / ١١)':''):'')+'</p><p class="guided-caption">'+(status==='no_record'?'تحقق من ربط السجل الحالي بالمعرّف والعام والمرحلة قبل البدء بالتقييم.':status==='archived'?'سجل تاريخي للعرض فقط.':'تحقق من الهوية والعام؛ لا تدمج السجلات بالتخمين.')+'</p></li>';}).join('')+'</ul>':'<p>لا حالات مطابقة معلقة.</p>')+'</details>'+
   '<details><summary>عناصر بلا توصية رقمية ('+n(w.missing.length)+')</summary>'+(w.missing.length?'<ul>'+w.missing.map(item).join('')+'</ul>':'<p>لا عناصر بلا توصية ضمن السجلات المدققة.</p>')+'</details>'+
   '<details><summary>تدقيق مؤشرات ٤ و٥ ('+n(w.higher.length)+')</summary>'+(w.higher.length?'<ul>'+w.higher.map(higherItem).join('')+'</ul>':'<p>لا مؤشرات أعلى مكتشفة في النطاق.</p>')+'</details></section>';
 }
 function render(data,filtered,criteria,options={}){
  const r=summarize(data,filtered),titles=new Map((criteria||[]).map(c=>[c.id,c.title]));
  if(!r)return '<section class="card"><h3>ذكاء الاستحقاق وعدالة التقويم</h3><p role="status">تعذر تحميل التدقيق السحابي؛ حدّث البيانات. لا تُستنتج درجات أو احتياجات من غياب البيانات.</p></section>';
  const k=(title,value,sub)=>'<div class="leadership-card"><span>'+h(title)+'</span><strong>'+h(value)+'</strong><small>'+h(sub)+'</small></div>';
  const third=r.distribution[2],ratio=r.graded?Math.round(third/r.graded*100):null;
  const alert=r.graded>=5&&third/r.graded>=.8;
  return '<section class="card" id="fairnessPanel"><h3>ذكاء الاستحقاق وعدالة التقويم</h3><p class="guided-caption">تدقيق سحابي للقراءات المحفوظة فقط · النطاق المصفّى · لا يعيد القراءة أو يستخدم الذكاء الاصطناعي المدفوع.</p><div class="leadership-cards">'+k('تركيز المستوى الثالث',ratio===null?'—':n(ratio)+'٪',n(third)+' من '+n(r.graded)+' استرشادية محددة')+k('٣ مدعومة / أولية',n(r.thirdSupported)+' / '+n(r.thirdProvisional),'فصل المستحق عن المقترح')+k('مؤشرات مستوى أعلى',n(r.opportunities),n(r.teachersWithOpportunities)+' معلمًا؛ ليست درجات')+k('غير متحقق من العناصر',n(r.unverified),n(r.unknown)+' سجلًا خارج التدقيق بسبب حالة السجل')+'</div>'+
  (alert?'<p class="text-amber-700"><strong>تنبيه تركّز:</strong> معظم الدرجات الظاهرة هي ٣. راجع سند المعايير ومؤشرات ٤ و٥؛ ليس مطلوبًا توزيع مفروض للدرجات.</p>':'')+
  '<p>الاسترشادية ١ إلى ٥: '+r.distribution.map((v,j)=>n(j+1)+': '+n(v)).join(' · ')+' · ترجيحات أولية جديدة من السند المحفوظ: '+n(r.reprioritized)+' · العناصر التي اجتازت التدقيق الدلالي: '+n(r.checked)+'</p><p>نتائج المعايرة من القراءات المحفوظة: '+n(r.calibrated)+' · استدراك تقدير: '+n(r.recovered)+' · رفع ترجيح موثّق: '+n(r.upgraded)+'؛ لا تغيير للدرجات الرسمية.</p><details><summary>تفاصيل أسباب الاستحقاق حسب المعلم</summary>'+
  (r.rows.length?r.rows.map(({teacher,audit})=>'<details class="border-b p-3"><summary class="cursor-pointer font-bold">'+h(teacher.name)+' · '+h(teacher.subject||'')+' · '+(audit.status==='checked'?n(audit.criteria.filter(c=>c.opportunity!=null).length)+' مؤشرات أعلى':h(labels[audit.status]||'غير متحقق'))+'</summary>'+
   audit.criteria.map(c=>'<div class="border-b p-2"><strong>'+h(titles.get(c.id)||c.id)+' · '+(c.score===null?'—':n(c.score)+'/٥')+'</strong>'+details(c)+'</div>').join('')+'</details>').join(''):'<p>لا معلمين في النطاق المعروض.</p>')+
   '</details>'+worklistPanel(data,filtered,criteria,options.metadata,options.busy,options.stage)+'<p class="guided-caption">يفسر التدقيق ما أثبتته القراءات وما لم تثبته؛ لا يحكم على أداء المعلم من الشواهد الناقصة. تُراجع النتائج مع المعلم قبل الاعتماد.</p></section>';
 }
 return {decisionModel,decision,details,summarize,render,worklist,worklistPanel,progressLabel};
});

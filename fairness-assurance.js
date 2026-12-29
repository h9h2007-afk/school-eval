/* Advisory decision support only. No changes to evaluation scores, files or workflow. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FairnessAssurance=api;})(globalThis,function(){
 const grade=v=>Number.isInteger(v)&&v>=1&&v<=5?v:null;
 const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const n=v=>new Intl.NumberFormat('ar-SA',{maximumFractionDigits:2}).format(v);
 const messages={
  missing_official:'أكمل الدرجة اليدوية بعد مراجعة المعلم.',
  low_score:'الدرجة ١ أو ٢ تحتاج ملاحظة أداء فعلية تمثل الفترة؛ نقص التوثيق وحده ليس مبررًا.',
  missing_proof:'لا يوجد تدقيق مطابق للشواهد الحالية؛ تحقق من الأداء الفعلي، ولا تعتبر ذلك قصورًا.',
  conflict:'توجد أدلة متعارضة؛ ناقش سياقها مع المعلم.',
  provisional:'التقدير أولي للمناقشة؛ راجع سند الدرجة اليدوية.',
  no_rating:'لا يوجد اقتراح رقمي مسند؛ راجع الممارسة الفعلية.',
  lower:'الدرجة اليدوية أقل من التقدير المدعوم؛ تحقق من سبب الاختلاف.',
  higher:'الدرجة اليدوية أعلى من التقدير المدعوم؛ تحقق من السند الإضافي.',
  higher_provisional:'القراءات تقترح مستوى أعلى أوليًا؛ ناقش استحقاقه دون ترقية تلقائية.',
  higher_indicator:'توجد مؤشرات لمستوى أعلى؛ تحقق من اكتمال شروطه قبل الحسم.'
 };
 function assess(criteria,official,audit,reviewed=false){
  const byId=new Map((Array.isArray(audit)?audit:[]).map(x=>[x.id,x]));
  const rows=criteria.map(c=>{
   const f=byId.get(c.id),score=grade(official?.[c.id]),checked=f?.status==='checked',baseline=checked||f?.status==='no_semantic',adv=baseline?grade(f.score):null;
   const supported=baseline&&f.kind==='supported'&&adv!==null,provisional=baseline&&f.kind==='provisional'&&adv!==null;
   const opportunity=checked?grade(f.opportunity):null,flags=[];
   if(score===null)flags.push('missing_official');
   if(score!==null&&score<=2)flags.push('low_score');
   if(f?.status==='conflict')flags.push('conflict');
   else if(!checked)flags.push('missing_proof');
   else if(provisional)flags.push('provisional');
   else if(!supported)flags.push('no_rating');
   if(score!==null&&supported&&score!==adv)flags.push(score<adv?'lower':'higher');
   if(score!==null&&provisional&&score<adv)flags.push('higher_provisional');
   if(score!==null&&opportunity!==null&&opportunity>score)flags.push('higher_indicator');
   return {id:c.id,title:c.title||c.id,score,advisory:adv,kind:supported?'supported':provisional?'provisional':'none',opportunity,flags};
  });
  return {rows,reviewed:reviewed===true,flagged:rows.filter(r=>r.flags.length).length,missing:rows.filter(r=>r.score===null).length,aligned:rows.filter(r=>r.score!==null&&r.kind==='supported'&&r.advisory===r.score&&!r.flags.length).length};
 }
 function specialtyContext(subject){
  const s=String(subject||'').trim();
  if(!s||/^(غير محدد|غير معروف|—|-)$/.test(s))return 'التخصص يحتاج استكمالًا؛ ناقش ممارسات التدريس المناسبة للمادة.';
  if(/رياضيات|فيزياء|كيمياء|أحياء|علوم/.test(s))return 'ناقش التطبيقات والتجارب أو حل المشكلات وتحليل أخطاء الطلاب بحسب المادة.';
  if(/لغة|إنجليزي|عربي|English/i.test(s))return 'ناقش توظيف مهارات اللغة في مواقف فعلية وأثر التغذية الراجعة على تعلم الطلاب.';
  if(/حاسب|رقمي|تقنية/.test(s))return 'ناقش التطبيقات العملية ومشروعات الطلاب ومؤشرات تحقق المهارات الرقمية.';
  return 'ناقش الممارسات والتطبيقات ومؤشرات تعلم الطلاب الملائمة لطبيعة التخصص.';
 }
 function renderCheck(m,subject='',cloud=false){
  if(!m?.rows)return '<p>تعذر فحص العدالة؛ لا يُفترض أن السجل سليم.</p>';
  const pending=m.rows.filter(r=>r.flags.length);
  return '<details class="card mt-2"><summary class="cursor-pointer font-bold">ضمان عدالة التقويم — '+n(m.flagged)+' عناصر للمراجعة</summary><p class="guided-caption">'+(cloud?'النسخة السحابية المحفوظة':'السجل المعروض؛ قد يتضمن تعديلات محلية')+' · تنبيهات للمقوّم، وليست حكمًا على أداء المعلم. لا تغيّر أي درجة.</p><p>توافق مسند بلا تنبيه: '+n(m.aligned)+' · '+(m.reviewed?'المراجعة مع المعلم موثقة':'المراجعة مع المعلم لم توثّق بعد')+'</p><p>'+h(specialtyContext(subject))+' المعايير الوزارية ثابتة لجميع التخصصات.</p>'+
   (pending.length?'<ul class="space-y-2">'+pending.map(r=>'<li class="border-t pt-2"><strong>'+h(r.title)+' · اليدوية: '+(r.score==null?'بانتظار التقييم':n(r.score)+'/٥')+(r.advisory!=null?' · الاسترشادية: '+n(r.advisory)+'/٥':'')+'</strong><ul>'+r.flags.map(f=>'<li>'+h(messages[f])+'</li>').join('')+'</ul></li>').join('')+'</ul>':'<p>لم ترصد القواعد الحالية اختلافًا يحتاج تنبيهًا؛ لا يعد ذلك إثباتًا للعدالة الكاملة.</p>')+'</details>';
 }
 function calibration(dataset,teachers,min=3){
  if(dataset?.status!=='ready'||!Array.isArray(dataset.teachers))return {status:'unavailable',groups:[],comparisons:[]};
  const lookup=new Map(dataset.teachers.map(x=>[String(x.id),x])),cohorts=new Map(),groupMap=new Map();
  const assigned=/^(مدير المدرسة|وكيل الشؤون التعليمية|وكيل شؤون الطلاب|وكيل الصف الأول)$/;
  for(const t of teachers||[]){
   if(t.status!=='complete'||t.workflow!=='approved'||!assigned.test(t.reviewer||''))continue;
   const subject=String(t.subject||'').trim(),a=lookup.get(String(t.id));if(a?.status!=='checked'||!subject||/^(غير محدد|غير معروف|—|-)$/.test(subject))continue;
   const matched=(a.criteria||[]).filter(c=>c.status==='checked'&&c.kind==='supported'&&grade(c.score)!==null&&grade(t.scores?.[c.id])!==null);
   if(!matched.length)continue;
   let g=groupMap.get(t.reviewer);if(!g)groupMap.set(t.reviewer,g={reviewer:t.reviewer,teachers:new Set(),items:0,agreed:0});
   g.teachers.add(String(t.id));
   for(const c of matched){
    const difference=t.scores[c.id]-c.score;g.items++;if(difference===0)g.agreed++;
    const key=JSON.stringify([subject,c.id,c.score]);
    let by=cohorts.get(key);if(!by)cohorts.set(key,by=new Map());
    let sample=by.get(t.reviewer);if(!sample)by.set(t.reviewer,sample=new Map());sample.set(String(t.id),difference);
   }
  }
  const groups=[...groupMap.values()].map(g=>({reviewer:g.reviewer,teachers:g.teachers.size,items:g.items,agreed:g.agreed}));
  const comparisons=[];
  for(const [key,by] of cohorts){
   const [subject,criterion,advisory]=JSON.parse(key),samples=[...by.entries()].filter(([,s])=>s.size>=min);
   for(let i=0;i<samples.length;i++)for(let j=i+1;j<samples.length;j++){
    const [aa,a]=samples[i],[bb,b]=samples[j],mean=m=>[...m.values()].reduce((s,v)=>s+v,0)/m.size,delta=mean(a)-mean(b);
    comparisons.push({subject,criterion,advisory,a:aa,b:bb,countA:a.size,countB:b.size,gap:Math.abs(delta),review:Math.abs(delta)>=0.75});
   }
  }
  return {status:'ready',groups,comparisons};
 }
 function renderCalibration(data,teachers,criteria){
  const c=calibration(data,teachers),titles=new Map((criteria||[]).map(x=>[x.id,x.title]));
  const notes='مقارنة وصفية بين مجموعات التكليف، لا بين أشخاص ثبت أنهم أدخلوا الدرجات. تشمل المعتمد فقط مع تقدير استرشادي مدعوم؛ لا يثبت الاختلاف تحيزًا ولا يفرض توزيعًا.';
  if(c.status!=='ready')return '<p>تعذر تحميل بيانات المعايرة السحابية.</p>';
  return '<details class="card"><summary class="cursor-pointer font-bold">معايرة عدالة التقويم</summary><p>'+notes+'</p>'+
   (c.groups.length?'<div style="overflow:auto"><table class="leadership-table"><thead><tr><th>مجموعة التكليف</th><th>معلمون</th><th>عناصر قابلة للمقارنة</th><th>تطابق الدرجات</th></tr></thead><tbody>'+c.groups.map(g=>'<tr><td>'+h(g.reviewer)+'</td><td>'+n(g.teachers)+'</td><td>'+n(g.items)+'</td><td>'+n(g.agreed)+' / '+n(g.items)+'</td></tr>').join('')+'</tbody></table></div>':'<p>لا توجد تقييمات معتمدة ذات سند قابل للمقارنة في هذا النطاق.</p>')+
   (c.comparisons.length?'<p>مقارنات متجانسة: '+n(c.comparisons.length)+' · تحتاج مراجعة: '+n(c.comparisons.filter(x=>x.review).length)+'</p><ul>'+c.comparisons.filter(x=>x.review).map(x=>'<li>'+h(x.subject)+' · '+h(titles.get(x.criterion)||x.criterion)+' · استرشادية '+n(x.advisory)+' · '+h(x.a)+' / '+h(x.b)+' · فرق '+n(x.gap)+' · عينة '+n(x.countA)+' / '+n(x.countB)+'</li>').join('')+'</ul>':'<p>العينة المتجانسة غير كافية للمقارنة: يلزم ٣ معلمين على الأقل لكل مجموعة في نفس التخصص والعنصر والمستوى الاسترشادي.</p>')+'</details>';
 }
 return {assess,renderCheck,calibration,renderCalibration,specialtyContext,messages};
});

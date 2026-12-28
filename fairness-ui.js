// Internal decision aid, not part of any teacher-facing or printable report.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FairnessUI=api;})(globalThis,function(){
 const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const n=v=>new Intl.NumberFormat('ar-SA').format(v);
 const labels={no_evidence:'لا شواهد محفوظة لهذا العنصر',stale:'قراءات غير مطابقة للمرفقات الحالية أو غير موجودة',not_read:'لا قراءة بصرية ناجحة',no_semantic:'لا يوجد تدقيق دلالي حديث مطابق للمصدر؛ لا يمكن الجزم باستحقاق المستوى الأعلى',conflict:'ملاحظات متعارضة؛ تحتاج مراجعة المقوّم',error:'تعذر فحص العنصر',no_record:'لا سجل سحابي مطابق',identity_unverified:'هوية السجل أو عامه تحتاج تحققًا',archived:'سجل مؤرشف — لا يعاد تقديره'};
 function details(c){
  if(!c)return '';
  if(c.status!=='checked'&&c.status!=='conflict')return '<p class="guided-caption">ذكاء الاستحقاق: '+h(labels[c.status]||'غير متحقق')+'.</p>';
  if(c.score===5&&!c.opportunity&&c.status==='checked')return '';
  return '<details class="mt-2 border-t pt-2"><summary class="cursor-pointer font-bold">'+(c.opportunity?'مؤشرات مستوى أعلى ('+n(c.opportunity)+') — للمناقشة فقط':'تدقيق استحقاق ٤ و٥')+'</summary><p class="guided-caption">'+(c.locked?'سجل محفوظ للعرض؛ لا تغييرات. ':'')+(c.score===3&&c.kind==='supported'?'الدرجة ٣ مدعومة وتبقى كذلك حتى اكتمال سند أعلى. ':c.score===3?'الدرجة ٣ أولية وليست حكمًا نهائيًا. ':'')+(c.status==='conflict'?h(labels.conflict)+'. ':'')+(c.reprioritized?'أعاد المحرك ترجيح الاقتراح الأولي من '+n(c.providerProposal)+' إلى '+n(c.score)+' بعد تدقيق الشروط الأعلى. ':c.candidate?'توجد حقائق مستقلة تبرر مناقشة المستوى '+n(c.candidate)+' دون تغيير الدرجة المدعومة. ':'')+'الواجبات الاعتيادية ليست دليل تميز بذاتها؛ المؤشرات ليست درجات رسمية ولا تعني وجوب رفعها.</p>'+c.levels.map(l=>'<div class="mt-2"><strong>المستوى '+n(l.level)+' · '+n(l.verified)+' / '+n(l.total)+' شروط ذات سند متحقق</strong>'+(l.verifiedRequirements?.length?'<p>الشروط المثبتة: '+h(l.verifiedRequirements.join('، '))+'</p>':'')+(l.sourceReferences?.length?'<ul class="guided-caption">'+l.sourceReferences.map(k=>'<li>'+h(k.requirement)+' — الشاهد '+h(k.files.map(n).join('، '))+'</li>').join('')+'</ul>':'')+(l.discussionRequirements?.length?'<p>مؤشر للمناقشة (ليس شرطًا مكتملًا): '+h(l.discussionRequirements.join('، '))+'</p>':'')+(l.missing.length?'<p>ما يحتاج إثباتًا أو تحققًا: '+h(l.missing.join('، '))+'</p>':'<p>توفرت الشروط في التدقيق المحفوظ؛ تحقق من سياقها واكتمال القراءة.</p>')+'</div>').join('')+'</details>';
 }
 function summarize(data,filtered){
  if(data?.status!=='ready'||!Array.isArray(data.teachers))return null;
  const byId=new Map(data.teachers.map(t=>[String(t.id),t])),rows=(filtered||[]).map(t=>({teacher:t,audit:byId.get(String(t.id))||{status:'identity_unverified',criteria:[]}}));
  const all=rows.flatMap(x=>x.audit.criteria||[]),graded=all.filter(c=>Number.isInteger(c.score)&&c.score>=1&&c.score<=5),distribution=[1,2,3,4,5].map(v=>graded.filter(c=>c.score===v).length);
  const unknown=rows.filter(x=>x.audit.status!=='checked').length,unverified=all.filter(c=>c.status!=='checked').length;
  return {rows,distribution,graded:graded.length,thirdSupported:graded.filter(c=>c.score===3&&c.kind==='supported').length,thirdProvisional:graded.filter(c=>c.score===3&&c.kind==='provisional').length,opportunities:all.filter(c=>c.opportunity!=null).length,teachersWithOpportunities:rows.filter(r=>r.audit.criteria.some(c=>c.opportunity!=null)).length,reprioritized:all.filter(c=>c.reprioritized).length,unknown,unverified,checked:all.length-unverified};
 }
 function render(data,filtered,criteria){
  const r=summarize(data,filtered),titles=new Map((criteria||[]).map(c=>[c.id,c.title]));
  if(!r)return '<section class="card"><h3>ذكاء الاستحقاق وعدالة التقويم</h3><p role="status">تعذر تحميل التدقيق السحابي؛ حدّث البيانات. لا تُستنتج درجات أو احتياجات من غياب البيانات.</p></section>';
  const k=(title,value,sub)=>'<div class="leadership-card"><span>'+h(title)+'</span><strong>'+h(value)+'</strong><small>'+h(sub)+'</small></div>';
  const third=r.distribution[2],ratio=r.graded?Math.round(third/r.graded*100):null;
  const alert=r.graded>=5&&third/r.graded>=.8;
  return '<section class="card" id="fairnessPanel"><h3>ذكاء الاستحقاق وعدالة التقويم</h3><p class="guided-caption">تدقيق سحابي للقراءات المحفوظة فقط · النطاق المصفّى · لا يعيد القراءة أو يستخدم الذكاء الاصطناعي المدفوع.</p><div class="leadership-cards">'+k('تركيز المستوى الثالث',ratio===null?'—':n(ratio)+'٪',n(third)+' من '+n(r.graded)+' استرشادية محددة')+k('٣ مدعومة / أولية',n(r.thirdSupported)+' / '+n(r.thirdProvisional),'فصل المستحق عن المقترح')+k('مؤشرات مستوى أعلى',n(r.opportunities),n(r.teachersWithOpportunities)+' معلمًا؛ ليست درجات')+k('غير متحقق من العناصر',n(r.unverified),n(r.unknown)+' سجلًا خارج التدقيق بسبب حالة السجل')+'</div>'+
  (alert?'<p class="text-amber-700"><strong>تنبيه تركّز:</strong> معظم الدرجات الظاهرة هي ٣. راجع سند المعايير ومؤشرات ٤ و٥؛ ليس مطلوبًا توزيع مفروض للدرجات.</p>':'')+
  '<p>الاسترشادية ١ إلى ٥: '+r.distribution.map((v,j)=>n(j+1)+': '+n(v)).join(' · ')+' · ترجيحات أولية جديدة من السند المحفوظ: '+n(r.reprioritized)+' · العناصر التي اجتازت التدقيق الدلالي: '+n(r.checked)+'</p><details><summary>تفاصيل أسباب الاستحقاق حسب المعلم</summary>'+
  (r.rows.length?r.rows.map(({teacher,audit})=>'<details class="border-b p-3"><summary class="cursor-pointer font-bold">'+h(teacher.name)+' · '+h(teacher.subject||'')+' · '+(audit.status==='checked'?n(audit.criteria.filter(c=>c.opportunity!=null).length)+' مؤشرات أعلى':h(labels[audit.status]||'غير متحقق'))+'</summary>'+
   audit.criteria.map(c=>'<div class="border-b p-2"><strong>'+h(titles.get(c.id)||c.id)+' · '+(c.score===null?'—':n(c.score)+'/٥')+'</strong>'+details(c)+'</div>').join('')+'</details>').join(''):'<p>لا معلمين في النطاق المعروض.</p>')+
   '</details><p class="guided-caption">يفسر التدقيق ما أثبتته القراءات وما لم تثبته؛ لا يحكم على أداء المعلم من الشواهد الناقصة. تُراجع النتائج مع المعلم قبل الاعتماد.</p></section>';
 }
 return {details,summarize,render};
});

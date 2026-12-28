// Read-only follow-up recommendations from already authorized professional dashboard summaries.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.GrowthContinuity=api;})(typeof globalThis==='object'?globalThis:this,function(){
 const h=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
 const n=v=>new Intl.NumberFormat('ar-SA').format(v);
 const positive=v=>Number.isInteger(v)&&v>0;
 const actions=[
  ['verify','التحقق من السجل','تحقق من هوية السجل والعام قبل احتساب أي مؤشر.'],
  ['review','استكمال المراجعة','ناقش الخطة مع المعلم، ثم وثّقها وفق مسار الاعتماد المعمول به.'],
  ['support','مناقشة الدعم','ناقش الدعم المطلوب مع المعلم وحدد إجراءً مناسبًا وموعدًا متفقًا عليه.'],
  ['feedback','مراجعة إفادة المعلم','راجع الإفادة وقدّم تغذية راجعة دون اعتبارها إنجازًا موثقًا تلقائيًا.'],
  ['measure','متابعة قياس الأثر','راجع المؤشر وخط الأساس، ووثّق قياسًا لاحقًا مكافئًا مع المعلم.'],
  ['late','متابعة هدف متأخر','ناقش عائق التنفيذ واتفق على خطوة وموعد متابعة مناسبين.'],
  ['execute','استكمال التنفيذ','راجع الأنشطة المتبقية في الخطة المعتمدة واتفق على الخطوة التالية.'],
  ['reflect','مراجعة الاستدامة','ناقش أثر الأنشطة المكتملة واستمرارية الممارسة؛ لا تفترض تحقق المستهدف.'],
  ['unconfirmed','بيانات غير كافية','حدّث البيانات السحابية قبل اقتراح إجراء محدد.']
 ];
 const info=new Map(actions.map(([k,label,description],rank)=>[k,{key:k,label,description,rank}]));
 function actionFor(t){
  if(['duplicate','year_unknown'].includes(t.status))return 'verify';
  if(t.status==='waiting')return 'review';
  if(t.status!=='ready')return 'unconfirmed';
  if(positive(t.supportRequests)||positive(t.followup))return 'support';
  if(positive(t.pendingTeacher))return 'feedback';
  if(positive(t.measurementDue)||positive(t.measurement?.regressed))return 'measure';
  if(positive(t.overdue))return 'late';
  if(positive(t.total)&&Number.isInteger(t.done)&&t.done>=0&&t.done<t.total)return 'execute';
  if(positive(t.measurement?.awaiting))return 'measure';
  if(positive(t.total)&&t.done===t.total)return 'reflect';
  return 'unconfirmed';
 }
 function objectiveFor(t,key){
  if(t.status!=='ready')return null;
  const list=Array.isArray(t.objectives)?t.objectives:[];
  const match={support:o=>o.supportRequest||o.followup,feedback:o=>o.pendingTeacher,measure:o=>o.measurementDue||o.measurementStatus==='regressed'||o.measurementStatus==='awaiting',late:o=>o.overdue,execute:o=>positive(o.total)&&Number.isInteger(o.done)&&o.done>=0&&o.done<o.total,reflect:o=>o.observed||o.measurementStatus==='achieved'}[key];
  return match?list.find(match)||null:null;
 }
 function build(rows,criteria=[]){
  const list=Array.isArray(rows)?rows:[];
  return list.map(t=>{const action=info.get(actionFor(t)),objective=objectiveFor(t,action.key),title=criteria.find(c=>c.id===objective?.id)?.title||'';
   return {...action,teacherId:t.teacherId,recordId:t.status==='ready'?t.recordId:null,name:t.name||'غير محدد',subject:t.subject||'غير محدد',reviewer:t.reviewer||'غير محدد',objective:title};
  }).sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name,'ar'));
 }
 function counts(items){return actions.map(([key,label])=>({key,label,count:items.filter(x=>x.key===key).length})).filter(x=>x.count);}
 function render(rows,criteria=[]){
  const items=build(rows,criteria),groups=counts(items);
  return '<section class="card" id="growthContinuity"><div class="growth-heading"><div><h3>المتابعة المهنية المستمرة</h3><p>الإجراء التالي المقترح لكل معلم من بيانات المتابعة السحابية الحالية.</p></div><button type="button" class="secondary-button" data-growth-continuity-print '+(items.length?'':'disabled')+'>طباعة الملخص القيادي</button></div>'+
  (items.length?'<div class="leadership-cards">'+groups.map(g=>'<div class="leadership-card"><span>'+h(g.label)+'</span><strong>'+n(g.count)+'</strong><small>معلم</small></div>').join('')+'</div><details><summary>الإجراء التالي لكل معلم ('+n(items.length)+')</summary><div class="growth-table-scroll"><table class="leadership-table"><thead><tr><th>المعلم</th><th>الإجراء المقترح</th><th>المتابعة</th></tr></thead><tbody>'+items.map(x=>'<tr><td><strong>'+h(x.name)+'</strong><small class="growth-subject">'+h(x.subject)+' · '+h(x.reviewer)+'</small></td><td><strong>'+h(x.label)+'</strong>'+(x.objective?'<small class="growth-subject">'+h(x.objective)+'</small>':'')+'<p>'+h(x.description)+'</p></td><td>'+(x.recordId?'<button type="button" class="secondary-button" data-growth-record="'+h(x.recordId)+'">متابعة الخطة</button> ':'')+(x.teacherId?'<button type="button" class="secondary-button" data-growth-history="'+h(x.teacherId)+'">مقارنة الفترات</button>':'')+'</td></tr>').join('')+'</tbody></table></div></details>':'<p>لا توجد سجلات في العرض الحالي.</p>')+
  '<p class="guided-caption">إجراء إرشادي واحد لكل معلم بحسب الأولوية؛ لا يُعد درجة أو تكليفًا أو اعتمادًا. لا تُحسب الخطط غير المعتمدة ضمن الإنجاز أو الأثر.</p></section>';
 }
 function print(data,rows,criteria=[],scope=''){
  const items=build(rows,criteria),groups=counts(items),ready=rows.filter(t=>t.status==='ready'),sum=k=>ready.reduce((a,t)=>a+(Number.isInteger(t[k])&&t[k]>=0?t[k]:0),0),measured=ready.reduce((a,t)=>a+['achieved','improved','unchanged','regressed'].reduce((b,k)=>b+(positive(t.measurement?.[k])?t.measurement[k]:0),0),0),achieved=ready.reduce((a,t)=>a+(positive(t.measurement?.achieved)?t.measurement.achieved:0),0);
  return '<h1>مدرسة كعب بن عمرو الثانوية — الملخص القيادي للتطوير المهني</h1><p>العام الدراسي '+h(data.academicYear||'—')+' · '+h(scope)+' · البيانات حتى '+h(data.asOf||'—')+'</p><p>نطاق العرض: '+n(items.length)+' من '+n((data.teachers||[]).length)+' معلمًا مخوّلاً. التقرير حسب الفلاتر المختارة.</p><h2>تنفيذ الخطط والأثر</h2><table><tbody><tr><th>الخطط المعتمدة</th><td>'+n(ready.length)+' / '+n(items.length)+'</td><th>الأنشطة الموثقة</th><td>'+(sum('total')?n(sum('done'))+' / '+n(sum('total')):'—')+'</td></tr><tr><th>أهداف مقاسة رقميًا</th><td>'+(ready.length?n(measured):'—')+'</td><th>تحقق المستهدف</th><td>'+(measured?n(achieved)+' / '+n(measured):'—')+'</td></tr></tbody></table><h2>الإجراء التالي المقترح</h2><table><thead><tr><th>الإجراء</th><th>عدد المعلمين</th></tr></thead><tbody>'+groups.map(g=>'<tr><td>'+h(g.label)+'</td><td>'+n(g.count)+'</td></tr>').join('')+'</tbody></table><p>المؤشرات من الخطط المعتمدة فقط، والأعداد ليست درجات أداء. لا يعني غياب القياس ضعف الأداء. الملخص تجميعي للمناقشة، وليس اعتمادًا أو تكليفًا.</p><p>جميع الحقوق محفوظة © 2027 — وكيل شؤون الطلاب: أ/ حسن بن طالب آل هاشم</p>';
 }
 return {actionFor,build,counts,render,print};
});

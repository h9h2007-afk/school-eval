// Read-only workflow guidance: no writes, score changes, or AI requests.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.GuidedWorkflow=api;})(typeof globalThis==='object'?globalThis:this,function(){
 const h=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
 const n=v=>new Intl.NumberFormat('ar-SA').format(Number(v)||0);
 const norm=v=>String(v??'').toLowerCase().replace(/[\u064b-\u065f\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').trim();
 const STATES={conflict:'يحتاج تحققًا',import:'بانتظار الاستيراد',read:'استكمال الشواهد والتحليل',rate:'استكمال التقويم الرسمي',review:'بانتظار المراجعة مع المعلم',submit:'مراجعة موثقة · بانتظار الإرسال',approval:'بانتظار اعتماد المدير',approved:'معتمد',final:'التقييم النهائي',unknown:'حالة تحتاج تحديثًا'};
 function classify(t,stage='midyear'){
  if(['duplicate','year_unknown'].includes(t.status))return 'conflict';
  if(t.status==='no_record')return 'import';
  if(t.workflow==='approved')return 'approved';
  if(t.workflow==='submitted')return 'approval';
  if(t.workflow==='returned')return 'review';
  if(stage==='final')return t.rated===11?'final':t.covered===0||t.cached<t.covered?'read':'rate';
  if(t.readiness==='documented')return 'submit';
  if(t.rated===11)return 'review';
  if(!t.covered||t.cached<t.covered)return 'read';
  return 'rate';
 }
 const next=(status,principal,stage='midyear')=>({conflict:'تحقق من السجل',import:stage==='final'?'فتح سجل النهائي':'استيراد الشواهد',read:'فتح الشواهد والتحليل',rate:'إدخال الدرجات',review:'مراجعة التقرير',submit:'فتح المراجعة للإرسال',approval:principal?'مراجعة طلب الاعتماد':'عرض حالة الاعتماد',approved:'عرض التقرير المعتمد',final:'فتح التقرير النهائي',unknown:'فتح السجل'})[status]||'فتح السجل';
 function rows(teachers,stage){return (teachers||[]).map(t=>({...t,step:classify(t,stage)}));}
 function select(list,filter={},stage='midyear'){
  const q=norm(filter.search),status=filter.status||'all';return rows(list,stage).filter(t=>(!q||norm([t.name,t.subject,t.reviewer].join(' ')).includes(q))&&(!filter.subject||t.subject===filter.subject)&&(status==='all'||status==='work'&& !['approved','approval','conflict'].includes(t.step)||status===t.step));
 }
 function counts(list,stage){const v=rows(list,stage);return {total:v.length,work:v.filter(t=>!['approved','approval','conflict'].includes(t.step)).length,approval:v.filter(t=>t.step==='approval').length,approved:v.filter(t=>t.step==='approved').length,conflicts:v.filter(t=>t.step==='conflict').length};}
 function journey(meta){
  if(!meta?.named)return {steps:[],next:'choose',label:'اختر معلمًا أو استورد شواهده',hint:'ابدأ من قائمة المعلمين.'};
  const stage=meta.stage==='final'?'final':'midyear',reviewable=stage==='midyear'&&meta.linked&&meta.year;
  if(meta.archived)return {steps:[['السجل مؤرشف','done'],['عرض التقرير','current']],next:'report',label:'عرض التقرير المؤرشف',hint:'السجل للقراءة فقط.'};
  const rated=meta.rated===11,read=meta.files>0&&meta.read===meta.files,hasEvidence=meta.files>0,submitted=meta.workflow==='submitted',approved=meta.workflow==='approved',documented=!!meta.documented;
  const locked=submitted||approved;
  let nextAction,label,hint;
  if(approved){nextAction=reviewable?'report':'report';label='عرض التقرير المعتمد';hint=reviewable?'إصدار رابط المعلم من قسم المراجعة؛ التحقق من الاعتماد سحابي.':'السجل معتمد بحسب الحالة المحفوظة.';}
  else if(submitted){nextAction='review';label=meta.principal?'مراجعة طلب الاعتماد':'عرض حالة الاعتماد';hint='لا اعتماد تلقائي؛ تظل الدرجة ثابتة.';}
  else if(documented&&reviewable&&rated){nextAction='review';label='مراجعة الخطة والإرسال للاعتماد';hint='تحقق من الحالة السحابية قبل الإرسال.';}
  else if(rated){nextAction=reviewable?'review':'report';label=reviewable?'مناقشة النتائج والتوقيع':'معاينة التقرير';hint=reviewable?'راجع الخطة والتغذية الراجعة مع المعلم ثم وثّق الجلسة.':'التقرير للمعاينة؛ لا يمثل اعتمادًا.';}
  else if(!hasEvidence&&meta.linked){nextAction='import';label=stage==='final'?'تحديث شواهد النهائي':'استيراد الشواهد';hint='غياب الشواهد لا يثبت ضعف الأداء.';}
  else if(hasEvidence&&!read){nextAction='evidence';label='مراجعة الشواهد والقراءات';hint='استكمل المطلوب فقط؛ لا يبدأ تحليل تلقائي من هذه الصفحة.';}
  else{nextAction='evidence';label='مراجعة العناصر وإدخال الدرجات الرسمية';hint='التقدير الاسترشادي مستقل عن قرار المقوّم.';}
  const steps=[['ربط المعلم والشواهد',meta.linked&&hasEvidence?'done':!hasEvidence&&!locked?'current':'waiting'],['القراءات والاسترشاد',read?'done':locked||rated?'waiting':hasEvidence?'current':'waiting'],['الدرجات الرسمية',rated?'done':nextAction==='evidence'&&read?'current':'waiting']];
  if(reviewable)steps.push(['المراجعة مع المعلم',documented||locked?'done':rated?'current':'waiting'],['اعتماد المدير',approved?'done':submitted?'current':'waiting'],['التقرير ورابط المعلم',approved?'current':'waiting'],['متابعة التطوير',approved?'available':'waiting']);
  else steps.push(['معاينة التقرير',rated||locked?'current':'waiting']);
  return {steps,next:nextAction,label,hint};
 }
 function btn(action,label,primary=false,extra=''){return '<button type="button" class="'+(primary?'primary-button':'secondary-button')+'" data-guided-action="'+h(action)+'" '+extra+'>'+h(label)+'</button>';}
 function intro(user,year,resume){
  const title=user?.name?'مرحبًا، '+user.name:'مرحبًا بك';
  return '<section class="guided-welcome"><div><p>'+h(user?.roleLabel||'منصة التقويم والنمو المهني')+' · '+h(year||'')+'</p><h2>'+h(title)+'</h2><p>اختر معلمًا، واستكمل الخطوة التالية من المراجعة.</p></div><div class="guided-actions">'+(resume?btn('resume','متابعة آخر معلم',true):btn('teachers','قائمة المعلمين',true))+btn('import','استيراد من واعد')+'</div></section>';
 }
 function home(data,opts={}){
  const list=data?.teachers||[],c=counts(list,'midyear'),principal=opts.user?.role==='principal',k=(key,title,color)=>'<button type="button" class="guided-kpi '+color+'" data-guided-action="filter" data-status="'+key+'"><strong>'+n(c[key==='all'?'total':key])+'</strong><span>'+h(title)+'</span></button>';
  return intro(opts.user,opts.year,opts.resume)+(data?'<section class="card"><div class="guided-heading"><h3>مهامي ومتابعة المعلمين</h3>'+btn('refresh','تحديث')+'</div><p class="guided-caption">من بيانات المراجعة النصف سنوية السحابية في نطاقك، لا يشمل المسودات المحلية غير المزامنة.</p><div class="guided-kpis">'+k('all','المعلمون','')+k('work','قيد الاستكمال','')+k('approval',principal?'طلبات اعتماد':'بانتظار المدير','attention')+k('approved','معتمدة','success')+(c.conflicts?'<button class="guided-kpi attention" data-guided-action="filter" data-status="conflict"><strong>'+n(c.conflicts)+'</strong><span>تحتاج تحققًا</span></button>':'')+'</div></section>':'')+
   '<section class="guided-quick"><button type="button" data-guided-action="teachers"><span>المعلمون</span><small>السجل والشواهد والتقويم</small></button><button type="button" data-guided-action="reports"><span>التقارير</span><small>معاينة، طباعة، ملف الإنجاز</small></button><button type="button" data-guided-action="growth"><span>التطوير المهني</span><small>الخطط والمتابعة والمساعد الذكي</small></button><button type="button" data-guided-action="leadership"><span>مؤشرات المدرسة</span><small>مركز قيادة الأداء</small></button></section>'+
   '<details class="card guided-help"><summary>كيف أُنجز مراجعة معلم؟</summary><ol><li>اختر المعلم من القائمة أو استورد شواهده من واعد.</li><li>راجع الشواهد والقراءات المحفوظة، وأكمل الدرجات الرسمية.</li><li>ناقش التقرير والخطة معه ووقّعا ثم وثّق المراجعة.</li><li>أرسل المراجعة للمدير؛ بعد الاعتماد افتح التقرير ورابط المعلم.</li></ol></details>';
 }
 function table(data,filter={},opts={}){
  const stage=filter.stage||'midyear',list=data?.teachers||[],filtered=select(list,filter,stage),subjects=[...new Set(list.map(t=>t.subject).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
  const option=(v,l,current)=>'<option value="'+h(v)+'" '+(v===current?'selected':'')+'>'+h(l)+'</option>';
  const principal=opts.user?.role==='principal';
  return '<section class="card guided-teachers"><div class="guided-heading"><div><h3>'+h(opts.reports?'تقارير المعلمين':'المعلمون')+'</h3><p class="guided-caption">الحالة السحابية المؤكدة عند آخر تحديث</p></div><div class="guided-actions">'+btn('refresh','تحديث')+btn('import','استيراد من واعد',true)+'</div></div><div class="guided-filters"><label>بحث المعلم<input type="search" data-guided-filter="search" value="'+h(filter.search||'')+'" placeholder="الاسم أو التخصص"></label><label>المرحلة<select data-guided-filter="stage">'+option('midyear','المراجعة النصف سنوية',stage)+option('final','التقييم النهائي',stage)+'</select></label><label>التخصص<select data-guided-filter="subject">'+option('','الجميع',filter.subject||'')+subjects.map(s=>option(s,s,filter.subject)).join('')+'</select></label><label>الحالة<select data-guided-filter="status">'+option('all','جميع الحالات',filter.status||'all')+option('work','قيد الاستكمال',filter.status)+Object.entries(STATES).map(([k,v])=>option(k,v,filter.status)).join('')+'</select></label></div><p class="guided-caption">عرض '+n(filtered.length)+' من '+n(list.length)+' معلمًا.</p><div class="guided-list">'+filtered.map(t=>'<article class="guided-person"><div><strong>'+h(t.name)+'</strong><small>'+h(t.subject||'غير محدد')+' · '+h(t.reviewer||'غير موزع')+'</small></div><span class="guided-state '+(t.step==='approved'?'done':t.step==='approval'||t.step==='conflict'?'attention':'')+'">'+h(STATES[t.step]||'غير محدد')+'</span>'+btn('teacher',opts.reports&&t.step!=='import'&&t.step!=='conflict'?'عرض التقرير':next(t.step,principal,stage),true,'data-teacher="'+h(t.id)+'"')+'</article>').join('')+(!filtered.length?'<p>لا توجد نتائج مطابقة.</p>':'')+'</div></section>';
 }
 function renderJourney(meta){const j=journey(meta);return '<section class="card guided-journey"><div class="guided-heading"><div><h3>مسار تقويم '+h(meta?.name||'المعلم')+'</h3><p class="guided-caption">الخطوة التالية بحسب السجل المحفوظ على الجهاز؛ الاعتماد يتحقق من السحابة.</p></div>'+btn(j.next,j.label,true)+'</div><p>'+h(j.hint)+'</p>'+ (j.steps.length?'<ol class="guided-steps">'+j.steps.map(([label,status],i)=>'<li class="'+h(status)+'"><span>'+n(i+1)+'</span><small>'+h(label)+'</small></li>').join('')+'</ol>':'')+'<div class="guided-actions">'+btn('teachers','قائمة المعلمين')+btn('evidence','التقييم والشواهد')+btn('gaps','خطط التحسين')+btn('idp','متابعة الخطة')+btn('report','التقارير')+'</div><p id="guidedSaveStatus" class="guided-caption" role="status">الحفظ المحلي منفصل عن المزامنة السحابية.</p></section>';}
 return {classify,select,counts,journey,home,table,renderJourney};
});

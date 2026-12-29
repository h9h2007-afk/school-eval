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
 // One next action per teacher; never infer performance from upload or reading counts.
 const priorityOrder=['conflict','approval','returned','submit','sync','read','rate','review','evidence','verify'];
 const priorityLabels={conflict:'تحتاج مطابقة السجل',approval:'بانتظار المدير',returned:'معادة للمراجعة',submit:'جاهزة للإرسال',sync:'شواهد تحتاج الاستيراد أو المطابقة',read:'تحتاج استكمال القراءة',rate:'تحتاج استكمال الدرجات',review:'درجات مكتملة · مراجعة المعلم',evidence:'تحتاج استكمال الشواهد',verify:'تحتاج تحققًا من الرفع'};
 const countValid=v=>Number.isInteger(v)&&v>=0&&v<=11;
 function savedTotal(t){const v=Object.values(t.savedEvidenceCount||{});return v.length===11&&v.every(x=>Number.isInteger(x)&&x>=0)?v.reduce((a,b)=>a+b,0):null;}
 function priorityTask(t,raw){
  const kind=classify(t,'midyear'),live=raw&&['complete','partial','empty'].includes(raw.status)&&raw.covered!=null,stored=savedTotal(t);
  if(kind==='conflict')return 'conflict';
  if(kind==='approved')return 'approved';
  if(kind==='approval')return 'approval';
  if(t.workflow==='returned')return 'returned';
  if(kind==='submit')return 'submit';
  if(t.status==='no_record')return live?(raw.fileCount>0||raw.covered>0?'sync':raw.referenceCount>0?'verify':raw.limited?'verify':'evidence'):'verify';
  // A count difference is a prompt to compare, not proof of new or deleted files.
  if(t.workflow!=='returned'&&live&&(raw.covered>t.covered||stored!=null&&raw.fileCount>stored))return 'sync';
  if(kind==='review')return 'review';
  if(t.covered>0&&countValid(t.fullyRead)&&t.fullyRead<t.covered)return 'read';
  if(kind==='read'&&t.covered>0)return 'read';
  if(live&&!raw.limited&&raw.covered<11)return 'evidence';
  if(t.rated<11&&t.covered>0)return 'rate';
  return kind==='rate'?'rate':'verify';
 }
 function priorityRows(data,records){
  const list=(data?.teachers||[]).map(t=>({...t,task:priorityTask(t,records?.[t.id])}));
  const counts=Object.fromEntries([...priorityOrder,'approved'].map(k=>[k,0]));
  for(const t of list)counts[t.task]=(counts[t.task]||0)+1;
  return {counts,rows:list.filter(t=>t.task!=='approved').sort((a,b)=>priorityOrder.indexOf(a.task)-priorityOrder.indexOf(b.task)||a.name.localeCompare(b.name,'ar')),total:list.length};
 }
 function metric(label,value){
  const known=countValid(value),pct=known?Math.round(value*100/11):0;
  return '<div class="teacher-mini-metric"><span>'+h(label)+'</span><strong>'+(known?n(value)+' / ١١':'—')+'</strong><div class="progress-meter" aria-hidden="true"><i style="width:'+pct+'%"></i></div></div>';
 }
 function smartTeacherCard(t,raw,opts={}){
  const stage=opts.stage||'midyear',step=classify(t,stage),conflict=step==='conflict',noRecord=step==='import',known=!conflict&&!noRecord,live=stage==='midyear'&&raw&&['complete','partial','empty'].includes(raw.status)&&raw.covered!=null;
  const evidenceLabel=live?(raw.limited?'تغطية مؤكدة من واعد':'رفع من واعد'):'شواهد محفوظة';
  const coverage=live?raw.covered:known?t.covered:null;
  const reviewed=known?(t.reviewDocumented===true||t.readiness==='documented'?'موثقة':'غير موثقة في السجل'):'—';
  const approval=known?t.workflow==='approved'?'معتمد':t.workflow==='submitted'?'بانتظار المدير':'غير معتمد':'—';
  const task=opts.task||priorityTask(t,raw),priorityLabel=task==='approval'&&opts.principal?'طلبات اعتماد':priorityLabels[task];
  const actionLabel=task==='sync'?'فتح الشواهد للمطابقة':task==='verify'?'عرض حالة الرفع':task==='evidence'&&noRecord?'عرض حالة الرفع':task==='evidence'?'مراجعة الشواهد':task==='read'?'فتح الشواهد والقراءات':task==='rate'?'إدخال الدرجات':next(step,opts.principal,stage);
  const label=opts.reports&&!noRecord&&!conflict?'عرض التقرير':opts.priority?actionLabel:next(step,opts.principal,stage);
  return '<article class="teacher-smart-card"><div class="teacher-smart-head"><div class="teacher-smart-name"><strong>'+h(t.name)+'</strong><small>'+h(t.subject||'غير محدد')+' · '+h(t.reviewer||'غير موزع')+'</small></div><span class="guided-state '+(step==='approved'?'done':step==='approval'||conflict?'attention':'')+'">'+h(opts.priority?priorityLabel||STATES[step]:STATES[step])+'</span></div><div class="teacher-smart-metrics">'+metric(evidenceLabel,coverage)+metric('قراءة مكتملة',known?t.fullyRead:null)+metric('درجات مدخلة',known?t.rated:null)+'</div><div class="teacher-smart-foot"><small>المراجعة: '+h(reviewed)+' · الاعتماد: '+h(approval)+'</small>'+btn(opts.priority?'priority-teacher':'teacher',label,true,'data-teacher="'+h(t.id)+'"')+(opts.priority?'':btn('history','الذاكرة المهنية',false,'data-teacher="'+h(t.id)+'"'))+'</div></article>';
 }
 function priorityPanel(data,records,opts={}){
  if(!data)return '';
  const principal=opts.user?.role==='principal',summary=priorityRows(data,records),c=summary.counts,selected=opts.priorityFilter||'all',visible=summary.rows.filter(t=>selected==='all'||t.task===selected),shown=selected==='all'&&!opts.priorityExpanded?visible.slice(0,4):visible;
  const label=k=>k==='approval'&&principal?'طلبات اعتماد':priorityLabels[k];
  const k=(key,label,value)=>'<button type="button" class="guided-kpi priority-kpi" data-priority-status="'+h(key)+'" aria-pressed="'+String(selected===key)+'"><strong>'+n(value)+'</strong><span>'+h(label)+'</span></button>';
  return '<section class="card priority-center"><div class="guided-heading"><div><h3>مركز الأولويات الذكي</h3><p class="guided-caption">الخطوة التالية لكل معلم ضمن صلاحيتك · '+n(summary.total)+' معلمًا</p></div>'+btn('refresh','تحديث')+'</div><div class="guided-kpis priority-kpis">'+k('all','جميع الأولويات',summary.rows.length)+priorityOrder.filter(x=>c[x]>0||x==='approval').map(x=>k(x,label(x),c[x])).join('')+'</div><div class="priority-results" aria-live="polite"><div class="guided-heading"><h3>'+h(selected==='all'?'ابدأ من هنا':label(selected)||'الأولويات')+'</h3><small>'+n(visible.length)+' معلم · '+n(c.approved)+' معتمد</small></div><div class="teacher-smart-grid">'+shown.map(t=>smartTeacherCard(t,records?.[t.id],{principal,priority:true,task:t.task})).join('')+'</div>'+(!shown.length?'<p class="guided-caption">لا توجد مهام في هذه الأولوية.</p>':'')+(visible.length>shown.length?'<button type="button" class="secondary-button" data-priority-expand>عرض جميع الأولويات ('+n(visible.length)+')</button>':'')+'</div></section>';
 }
 function home(data,opts={}){
  return intro(opts.user,opts.year,opts.resume)+(data&&opts.notifications?'<div id="dailyLeadershipHost"></div><div id="notificationCenterHost"></div><div id="reviewScheduleHost"></div>':'')+(data?(opts.notifications?'<details class="card" id="detailedPriorities"><summary>تفاصيل الأولويات لكل معلم</summary><div id="priorityCenterHost">'+priorityPanel(data,opts.progressRecords||{},opts)+'</div></details>':'<div id="priorityCenterHost">'+priorityPanel(data,opts.progressRecords||{},opts)+'</div>'):'')+
   '<section class="guided-quick"><button type="button" data-guided-action="teachers"><span>المعلمون</span><small>السجل والشواهد والتقويم</small></button><button type="button" data-guided-action="reports"><span>التقارير</span><small>معاينة، طباعة، ملف الإنجاز</small></button><button type="button" data-guided-action="growth"><span>التطوير المهني</span><small>الخطط والمتابعة والمساعد الذكي</small></button><button type="button" data-guided-action="leadership"><span>مؤشرات المدرسة</span><small>مركز قيادة الأداء</small></button></section>'+
   '<details class="card guided-help"><summary>كيف أُنجز مراجعة معلم؟</summary><ol><li>اختر المعلم من القائمة أو استورد شواهده من واعد.</li><li>راجع الشواهد والقراءات المحفوظة، وأكمل الدرجات الرسمية.</li><li>ناقش التقرير والخطة معه ووقّعا ثم وثّق المراجعة.</li><li>أرسل المراجعة للمدير؛ بعد الاعتماد افتح التقرير ورابط المعلم.</li></ol></details>';
 }
 function table(data,filter={},opts={}){
  const stage=filter.stage||'midyear',list=data?.teachers||[],filtered=select(list,filter,stage),subjects=[...new Set(list.map(t=>t.subject).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
  const option=(v,l,current)=>'<option value="'+h(v)+'" '+(v===current?'selected':'')+'>'+h(l)+'</option>';
  const principal=opts.user?.role==='principal';
  return '<section class="card guided-teachers"><div class="guided-heading"><div><h3>'+h(opts.reports?'تقارير المعلمين':'المعلمون')+'</h3><p class="guided-caption">الحالة السحابية المؤكدة عند آخر تحديث</p></div><div class="guided-actions">'+btn('refresh','تحديث')+btn('import','استيراد من واعد',true)+'</div></div><div class="guided-filters"><label>بحث المعلم<input type="search" data-guided-filter="search" value="'+h(filter.search||'')+'" placeholder="الاسم أو التخصص"></label><label>المرحلة<select data-guided-filter="stage">'+option('midyear','المراجعة النصف سنوية',stage)+option('final','التقييم النهائي',stage)+'</select></label><label>التخصص<select data-guided-filter="subject">'+option('','الجميع',filter.subject||'')+subjects.map(s=>option(s,s,filter.subject)).join('')+'</select></label><label>الحالة<select data-guided-filter="status">'+option('all','جميع الحالات',filter.status||'all')+option('work','قيد الاستكمال',filter.status)+Object.entries(STATES).map(([k,v])=>option(k,v,filter.status)).join('')+'</select></label></div><p class="guided-caption">عرض '+n(filtered.length)+' من '+n(list.length)+' معلمًا.</p><div class="teacher-smart-grid">'+filtered.map(t=>smartTeacherCard(t,opts.progressRecords?.[t.id],{principal,stage,reports:opts.reports})).join('')+(!filtered.length?'<p>لا توجد نتائج مطابقة.</p>':'')+'</div></section>';
 }
 const progressLabels={complete:'مكتمل',partial:'قيد الاستكمال',empty:'لم يبدأ',unknown:'لم يتأكد',pending:'جارٍ التحقق',saved:'لم يتأكد من واعد'};
 // Cloud snapshots are not live Waed results. Show the confirmed stored
 // coverage immediately, but never turn it into current upload statistics.
 function resolveProgress(t,raw){
  const p=raw||{status:'pending',covered:null,missing:[]};
  if(!['unknown','pending'].includes(p.status)||['no_record','duplicate','year_unknown'].includes(t.status)||!Number.isInteger(t.covered)||t.covered<1||t.covered>11)return p;
  const map=t.savedEvidenceCount||{},values=Object.values(map),hasCount=values.length===11&&values.every(x=>Number.isInteger(x)&&x>=0)&&values.filter(x=>x>0).length===t.covered;
  return {...p,status:'saved',source:'cloud',covered:t.covered,fileCount:hasCount?values.reduce((a,b)=>a+b,0):null,referenceCount:null,missing:[],savedMissing:hasCount?Object.keys(map).filter(k=>map[k]===0):[],savedStatus:t.covered===11?'مكتمل وفق السجل المحفوظ':'استكمال جزئي وفق السجل المحفوظ',checking:p.status==='pending'};
 }
 const progressReason={timeout:'انتهت مهلة جلب بيان الشواهد',bridge_unavailable:'تعذر الاتصال ببيان الشواهد',metadata_incomplete:'بعض بيانات الملفات غير متاحة',manifest_invalid:'استجابة الشواهد غير مكتملة',identity_mismatch:'تعذر مطابقة هوية السجل'};
 function progressRows(data,records,filter={}){
  const rows=(data?.teachers||[]).map(t=>({...t,progress:resolveProgress(t,records?.[t.id])}));
  const selected=rows.filter(t=>(!filter.subject||t.subject===filter.subject)&&(!filter.reviewer||t.reviewer===filter.reviewer));
  const counts={total:selected.length,complete:0,partial:0,empty:0,unknown:0,pending:0,saved:0};
  for(const t of selected)counts[progressLabels[t.progress.status]?t.progress.status:'unknown']++;
  const ordered=selected.filter(t=>!filter.status||filter.status==='all'||t.progress.status===filter.status).sort((a,b)=>{
   const x=a.progress.covered,y=b.progress.covered;if(x==null||y==null)return (x==null)-(y==null)||a.name.localeCompare(b.name,'ar');
   return (filter.order==='asc'?x-y:y-x)||a.name.localeCompare(b.name,'ar');
  });
  return {counts,rows:ordered};
 }
 function progressPanel(data,records,filter={},opts={}){
  if(!data)return '';
  const {counts:c,rows:list}=progressRows(data,records,filter);
  const option=(value,label,selected)=>'<option value="'+h(value)+'" '+(value===selected?'selected':'')+'>'+h(label)+'</option>';
  const k=(key,label,cls)=>'<button type="button" class="guided-kpi '+cls+'" data-progress-status="'+key+'" aria-pressed="'+String((filter.status||'all')===key)+'"><strong>'+n(key==='all'?c.total:c[key])+'</strong><span>'+h(label)+'</span></button>';
  const unique=k=>[...new Set(data.teachers.map(t=>t[k]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
  const titles=new Map(data.criteria.map(x=>[x.id,x.title]));
  const date=opts.checkedAt?new Intl.DateTimeFormat('ar-SA',{hour:'2-digit',minute:'2-digit',day:'numeric',month:'numeric',timeZone:'Asia/Riyadh'}).format(new Date(opts.checkedAt)):'—';
  const percent=c.total?Math.round(c.complete*100/c.total):0;
  const number=x=>x==null?'—':n(x);
  return '<section class="card progress-card"><div class="guided-heading"><div><h3>متابعة إنجاز المعلمين</h3><p class="guided-caption">المراجعة النصف سنوية · بيانات رفع الشواهد من واعد · '+h(data.academicYear)+'</p></div><div class="guided-actions"><button type="button" class="secondary-button" data-progress-action="refresh" '+(opts.busy?'disabled':'')+'>'+(opts.busy?'جارٍ التحقق…':'تحديث الإنجاز')+'</button><button type="button" class="secondary-button" data-progress-action="print">طباعة التقرير</button></div></div>'+
   '<div class="guided-filters"><label>التخصص<select data-progress-filter="subject">'+option('','جميع التخصصات',filter.subject||'')+unique('subject').map(x=>option(x,x,filter.subject||'')).join('')+'</select></label><label>المقوّم<select data-progress-filter="reviewer">'+option('','جميع المقوّمين',filter.reviewer||'')+unique('reviewer').map(x=>option(x,x,filter.reviewer||'')).join('')+'</select></label><label>الترتيب<select data-progress-filter="order">'+option('desc','الأكثر إنجازًا أولاً',filter.order||'desc')+option('asc','الأقل إنجازًا أولاً',filter.order||'desc')+'</select></label></div>'+
   '<div class="guided-kpis progress-kpis">'+k('all','إجمالي المعلمين','')+k('complete','مكتملو الرفع','success')+k('partial','قيد الاستكمال','attention')+k('empty','لم يبدأوا','')+(c.saved?k('saved','إنجاز محفوظ · تحقق واعد معلق','attention'):'')+((c.unknown||c.pending)?k('unknown','لم يتأكد','attention')+(c.pending?k('pending','جارٍ التحقق',''):''):'')+'</div>'+
   '<div class="progress-summary" role="status"><strong>'+n(percent)+'٪ مكتملو الرفع المؤكدون من الإجمالي</strong><span>آخر تحقق: '+h(date)+(opts.busy?' · جارٍ التحقق من بقية المعلمين':'')+'</span></div><div class="progress-meter" aria-hidden="true"><i style="width:'+percent+'%"></i></div>'+
   '<p class="guided-caption">الإنجاز = وجود ملف مرفوع في كل عنصر من ١١؛ الروابط تُعرض منفصلة، ولا تُقرأ الملفات أو تُحتسب درجات. عدم التحقق لا يعني عدم الرفع. عند التعذر يظهر الإنجاز المحفوظ في السحابة منفصلًا عن المؤشرات الحية.</p>'+
   '<div class="progress-list">'+list.map(t=>{const p=t.progress,known=p.covered!=null,missing=(p.source==='cloud'?p.savedMissing||[]:p.limited?p.unconfirmed||[]:p.missing||[]).map(id=>titles.get(id)).filter(Boolean),pct=known?Math.round(p.covered*100/11):0,cloudKnown=!['no_record','duplicate','year_unknown'].includes(t.status);return '<article class="progress-person" data-progress-teacher="'+h(t.id)+'"><div class="progress-name"><strong>'+h(t.name)+'</strong><small>'+h(t.subject||'غير محدد')+' · '+h(t.reviewer||'غير موزع')+'</small></div><div><span class="progress-tag '+(p.status==='complete'?'complete':p.status==='empty'?'empty':'')+'">'+h(p.savedStatus||progressLabels[p.status]||'لم يتأكد')+'</span><strong class="progress-count">'+(known?n(p.covered)+' / ١١':'—')+'</strong><div class="progress-meter" aria-hidden="true"><i style="width:'+pct+'%"></i></div><small>'+ (p.source==='cloud'?(p.fileCount==null?'':n(p.fileCount)+' ملف محفوظ · ')+(p.checking?'جارٍ التحقق من واعد':'لم يتأكد الوضع الحالي من واعد'):known?n(p.fileCount)+(p.limited?' ملف مؤكد':' ملف')+' · '+n(p.referenceCount)+' رابط':p.reportedTotal>0?n(p.reportedTotal)+' شاهد مسجل في واعد؛ التغطية غير مؤكدة':'بانتظار بيانات مؤكدة')+'</small>'+(p.source==='cloud'&&p.reportedTotal!=null?'<small>إجمالي الشواهد حسب قائمة واعد: '+n(p.reportedTotal)+'</small>':'')+(!p.checking&&p.reason?'<small class="progress-tag">'+h(progressReason[p.reason]||'تعذر التحقق المباشر')+'</small>':'')+(p.source!=='cloud'&&p.limited?'<small class="progress-tag">بعض بيانات واعد لم تتطابق؛ المعروض حد أدنى مؤكد.</small>':'')+(p.lastUploadAt?'<small>آخر رفع: '+h(new Intl.DateTimeFormat('ar-SA',{day:'numeric',month:'numeric',year:'numeric',timeZone:'Asia/Riyadh'}).format(new Date(p.lastUploadAt)))+'</small>':'')+(!p.checking&&(['unknown','saved'].includes(p.status)||p.limited===true)?'<button type="button" class="secondary-button progress-retry" data-progress-retry="'+h(t.id)+'" '+(opts.busy?'disabled':'')+'>إعادة تحقق لهذا المعلم</button>':'')+'</div><div class="progress-meta"><small>التحليل المحفوظ: '+(cloudKnown?number(t.cached)+' / ١١':'—')+'</small><small>المراجعة: '+(cloudKnown?['approved','submitted'].includes(t.workflow)||t.readiness==='documented'?'موثقة':'غير موثقة':'—')+'</small><small>الاعتماد: '+(cloudKnown?t.workflow==='approved'?'معتمد':'غير معتمد':'—')+'</small></div>'+ (known&&missing.length?'<details class="progress-missing"><summary>'+(p.source==='cloud'?'العناصر غير المغطاة في السجل المحفوظ':p.limited?'العناصر غير المؤكدة':'العناصر المتبقية')+' ('+n(missing.length)+')</summary><ul>'+missing.map(x=>'<li>'+h(x)+'</li>').join('')+'</ul></details>':'')+'</article>';}).join('')+(!list.length?'<p>لا توجد نتائج مطابقة.</p>':'')+'</div></section>';
 }
 function renderJourney(meta){const j=journey(meta);return '<section class="card guided-journey"><div class="guided-heading"><div><h3>مسار تقويم '+h(meta?.name||'المعلم')+'</h3><p class="guided-caption">الخطوة التالية بحسب السجل المحفوظ على الجهاز؛ الاعتماد يتحقق من السحابة.</p></div>'+btn(j.next,j.label,true)+'</div><p>'+h(j.hint)+'</p>'+ (j.steps.length?'<ol class="guided-steps">'+j.steps.map(([label,status],i)=>'<li class="'+h(status)+'"><span>'+n(i+1)+'</span><small>'+h(label)+'</small></li>').join('')+'</ol>':'')+'<div class="guided-actions">'+btn('teachers','قائمة المعلمين')+btn('evidence','التقييم والشواهد')+btn('gaps','خطط التحسين')+btn('idp','متابعة الخطة')+btn('report','التقارير')+'</div><p id="guidedSaveStatus" class="guided-caption" role="status">الحفظ المحلي منفصل عن المزامنة السحابية.</p></section>';}
 return {classify,select,counts,journey,home,table,renderJourney,progressRows,progressPanel,progressLabels,priorityTask,priorityRows,priorityPanel,smartTeacherCard};
});

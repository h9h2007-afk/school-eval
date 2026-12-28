// Executive decision support: read-only, scoped saved metadata. No AI calls or score writes.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ExecutiveIntelligence=api;})(globalThis,function(){
 const h=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
 const n=v=>v===null?'—':new Intl.NumberFormat('ar-SA').format(v);
 const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
 const integer=v=>Number.isSafeInteger(v)&&v>=0;
 const sum=(rows,key)=>rows.reduce((a,t)=>a+(integer(t[key])?t[key]:0),0);
 const fraction=(a,b)=>a===null||b===null?'—':n(a)+' / '+n(b);
 function build(data,filtered){
  const ids=new Set((filtered||[]).map(t=>String(t.id))),teachers=(data.teachers||[]).filter(t=>ids.has(String(t.id))),allowed=new Set(teachers.map(t=>String(t.id)));
  const stage=data.stage==='final'?'final':'midyear',x=data.executive||{},today=date(x.asOf)?x.asOf:null,end=today?new Date(Date.parse(today+'T12:00:00Z')+7*86400000).toISOString().slice(0,10):null;
  const quality=Array.isArray(data.governance?.quality)?new Map(data.governance.quality.filter(t=>allowed.has(String(t.id))).map(t=>[String(t.id),t])):null;
  const state=t=>quality?.get(String(t.id))?.state;
  const groups=new Map();
  for(const t of teachers){const reviewer=t.reviewer||'توزيع غير محدد';if(!groups.has(reviewer))groups.set(reviewer,[]);groups.get(reviewer).push(t);}
  const groupStats=list=>({total:list.length,ready:quality?list.filter(t=>['ready','approved'].includes(state(t))).length:null,verify:quality?list.filter(t=>state(t)==='verify').length:null,pending:quality?list.filter(t=>state(t)==='pending').length:null,unknown:quality?list.filter(t=>!['ready','approved','verify','pending'].includes(state(t))).length:list.length,approved:list.filter(t=>t.workflow==='approved'&&state(t)==='approved').length,submitted:list.filter(t=>t.workflow==='submitted'&&state(t)==='ready').length});
  const totals=groupStats(teachers),reviewers=[...groups].map(([name,list])=>({name,...groupStats(list)}));
  const growthKnown=stage==='midyear'&&!!quality&&teachers.every(t=>['ready','approved','verify','pending'].includes(state(t)))&&x.growth?.status==='ready'&&Array.isArray(x.growth.teachers);
  const byId=new Map(teachers.map(t=>[String(t.id),t]));
  const grows=growthKnown?x.growth.teachers.filter(t=>allowed.has(String(t.teacherId))&&!['duplicate','year_unknown','no_record'].includes(byId.get(String(t.teacherId))?.status)):[];
  const plans=grows.filter(t=>t.status==='ready'&&state(byId.get(String(t.teacherId)))==='approved'&&integer(t.done)&&integer(t.total)&&t.done<=t.total);
  const topics=(data.criteria||[]).map(c=>{
   const relevant=grows.filter(t=>Array.isArray(t.signals)&&t.signals.some(s=>s.id===c.id&&['approved','documented'].includes(s.source)&&Array.isArray(s.reasons)&&s.reasons.length));
   return {title:c.title,count:new Set(relevant.map(t=>String(t.teacherId))).size};
  }).filter(t=>t.count>0).sort((a,b)=>b.count-a.count||a.title.localeCompare(b.title,'ar')).slice(0,5);
  const outcome={plans:growthKnown?plans.length:null,done:growthKnown?sum(plans,'done'):null,total:growthKnown?sum(plans,'total'):null,measured:growthKnown?plans.reduce((a,t)=>a+['achieved','improved','unchanged','regressed'].reduce((s,k)=>s+(integer(t.measurement?.[k])?t.measurement[k]:0),0),0):null,improved:growthKnown?plans.reduce((a,t)=>a+['achieved','improved'].reduce((s,k)=>s+(integer(t.measurement?.[k])?t.measurement[k]:0),0),0):null,support:growthKnown?plans.filter(t=>t.supportRequests>0||t.followup>0).length:null,late:growthKnown?plans.filter(t=>t.overdue>0||t.measurementDue>0).length:null};
  const scheduleKnown=stage==='midyear'&&!!today&&x.schedule?.status==='ready'&&x.schedule.rows&&typeof x.schedule.rows==='object';
  const meetings=scheduleKnown?teachers.filter(t=>!['duplicate','year_unknown'].includes(t.status)&&!['approved','submitted'].includes(t.workflow)&&!t.reviewDocumented&&t.readiness!=='documented').map(t=>x.schedule.rows[String(t.id)]).filter(v=>date(v?.day)):[];
  const upcoming=scheduleKnown?meetings.filter(v=>v.day>=today&&v.day<=end).length:null,late=scheduleKnown?meetings.filter(v=>v.day<today).length:null;
  const priorities=[];
  const add=(count,title,action)=>{if(count!==null&&count>0)priorities.push({count,title,action});};
  add(totals.unknown,'حالة جاهزية غير متحققة','حدّث البيانات السحابية وتحقّق قبل اتخاذ القرار.');
  add(totals.verify,'سجلات تحتاج تحققًا','راجع الهوية والعام والتعارضات عبر الجودة والحوكمة.');
  add(totals.submitted,'سجلات مرسلة جاهزة للقرار','راجع المستندات والتوقيعات؛ يظل الاعتماد للمدير فقط.');
  add(late,'مواعيد مراجعة مضت دون توثيق','تحقق من انعقادها ونسّق الموعد مع المعلم.');
  add(upcoming,'لقاءات خلال الأيام السبعة القادمة','نسّق اللقاءات من جدول المراجعة المعتمد.');
  add(totals.pending,'سجلات تحتاج استكمالًا','حدّد الناقص من فحص الجودة وناقشه مع المعلم.');
  add(outcome.support,'معلمون لديهم متابعة دعم','ناقش طلبات الدعم والزيارات التبادلية من الخطط المعتمدة.');
  add(outcome.late,'معلمون لديهم استحقاق تطوير متأخر','تابع تنفيذ الأنشطة أو قياس الأثر المحفوظ.');
  if(topics.length)add(topics[0].count,'أولوية تطوير: '+topics[0].title,'اقترح مجتمع تعلم أو زيارة تبادلية؛ تُراجع الحاجة مع المعلمين.');
  return {stage,year:data.academicYear,scope:data.scope,today,totals,reviewers,topics,outcome,upcoming,late,priorities,qualityKnown:!!quality,growthKnown,scheduleKnown};
 }
 const table=r=>'<table class="leadership-table"><thead><tr><th>المقوّم</th><th>المعلمون</th><th>جاهزة / معتمدة متحققة</th><th>استكمال</th><th>تحقق / غير متحقق</th></tr></thead><tbody>'+r.reviewers.map(g=>'<tr><td>'+h(g.name)+'</td><td>'+n(g.total)+'</td><td>'+n(g.ready)+'</td><td>'+n(g.pending)+'</td><td>'+n(g.verify)+' / '+n(g.unknown)+'</td></tr>').join('')+'</tbody></table>';
 const priorities=r=>r.priorities.length?'<ol class="growth-priorities">'+r.priorities.map(p=>'<li><strong>'+h(p.title)+' ('+n(p.count)+')</strong><div>'+h(p.action)+'</div></li>').join('')+'</ol>':'<p>لا توجد أولويات مؤكدة في البيانات المتاحة.</p>';
 const development=r=>r.stage==='final'?'':('<h4>التطوير المهني وقياس الأثر</h4>'+(r.growthKnown?'<p>خطط معتمدة صالحة للمتابعة: '+n(r.outcome.plans)+' · أنشطة منفذة: '+fraction(r.outcome.done,r.outcome.total)+' · أهداف تحققت أو تحسنت من الأهداف المقاسة: '+fraction(r.outcome.improved,r.outcome.measured)+'</p>'+(r.topics.length?'<ul>'+r.topics.map(t=>'<li>'+h(t.title)+' — '+n(t.count)+' معلمًا (احتياج موثق)</li>').join('')+'</ul>':'<p>لا احتياجات موثقة متاحة في هذا النطاق؛ لا تُحتسب الشواهد الناقصة كضعف.</p>'):'<p>بيانات التطوير غير متاحة؛ لا يمكن استنتاج الاحتياج أو الأثر.</p>'));
 const disclaimer=r=>'<p class="guided-caption">الملخص للنطاق المصفّى فقط؛ الأولويات قد تتداخل ولا تجمع. الجاهزية ليست درجة أو اعتمادًا. '+(!r.qualityKnown?'فحص الجودة غير متاح. ':'')+(r.stage==='midyear'&&!r.scheduleKnown?'تعذر التحقق من المواعيد. ':'')+'لا تعاد قراءة الملفات ولا تُغيّر الدرجات.</p>';
 const stats=r=>[['المعلمون',r.totals.total],['جاهزة / معتمدة متحققة',r.totals.ready],['تحتاج استكمالًا',r.totals.pending],['تحتاج تحققًا / غير متحققة',fraction(r.totals.verify,r.totals.unknown)]].map(([k,v])=>'<div class="leadership-card"><span>'+h(k)+'</span><strong>'+(typeof v==='string'?h(v):n(v))+'</strong></div>').join('');
 function render(r){return '<section class="card" id="executiveIntelligence"><div class="growth-heading"><div><h3>ذكاء القيادة المدرسية ودعم القرار</h3><p class="guided-caption">أولويات العمل من البيانات السحابية المحفوظة · '+h(r.today||'وقت التحقق غير متاح')+'</p></div><button class="secondary-button" type="button" data-executive-print>طباعة ملخص الاجتماع القيادي</button></div><div class="leadership-cards">'+stats(r)+'</div><h4>أولويات الأسبوع</h4>'+priorities(r)+'<details><summary>جاهزية المقوّمين والتطوير المهني</summary><div class="growth-table-scroll">'+table(r)+'</div>'+development(r)+'</details>'+disclaimer(r)+'</section>';}
 function print(r){return '<h1>مدرسة كعب بن عمرو الثانوية</h1><h2>ملخص الاجتماع القيادي — دعم القرار</h2><p>'+h(r.scope)+' · العام '+h(r.year)+' · '+(r.stage==='midyear'?'المراجعة النصف سنوية':'التقييم النهائي')+' · '+h(r.today||'—')+'</p><h2>جاهزية المقوّمين</h2>'+table(r)+'<h2>أولويات الأسبوع المقترحة</h2>'+priorities(r)+development(r)+disclaimer(r)+'<h2>قرارات الاجتماع والمسؤوليات</h2><p>....................................................................................................</p><p>....................................................................................................</p>';}
 return {build,render,print};
});

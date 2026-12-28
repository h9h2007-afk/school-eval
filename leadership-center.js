// Read-only daily agenda. Only confirmed scoped cloud summaries and explicit dates.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LeadershipCenter=api;})(globalThis,function(){
 const h=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
 const n=v=>new Intl.NumberFormat('ar-SA').format(v);
 const cats={today:'أولوية اليوم',week:'خلال ٧ أيام',review:'مهام التقويم',evidence:'استكمال الرفع',growth:'الدعم والتطوير',verify:'تحتاج تحققًا'};
 const clock=now=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now).replace(' ','T');
 const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
 const validCount=v=>Number.isSafeInteger(v)&&v>=0;
 const conflict=t=>['duplicate','year_unknown'].includes(t.status);
 const active=t=>!conflict(t)&&!['approved','submitted'].includes(t.workflow);
 const dated=(date,today,end)=>date<today?'late':date===today?'today':date<=end?'week':'later';
 const dateLabel=d=>validDate(d)?new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{weekday:'short',day:'numeric',month:'long',timeZone:'Asia/Riyadh'}).format(new Date(d+'T12:00:00Z')):'';
 function build(data,sources={},role,now=new Date()){
  const local=clock(now),today=local.slice(0,10),end=new Date(Date.parse(today+'T12:00:00Z')+7*86400000).toISOString().slice(0,10);
  const tasks=[],teachers=(data?.teachers||[]),allowed=new Set(teachers.map(t=>String(t.id))),grow=new Map((sources.growth?.teachers||[]).map(t=>[String(t.teacherId),t]));
  const seen=new Set();
  const add=(entity,id,name,kind,category,message,action,timing='backlog',date='',time='')=>{
   const key=[entity,id,kind].join('|');if(seen.has(key))return;seen.add(key);tasks.push({key,entity,id,name,kind,category,message,action,timing,date,time});
  };
  let verified=0,needsVerification=0;
  for(const t of teachers){
   const id=String(t.id),push=(kind,category,message,action,timing,date,time)=>add('teacher',id,t.name,kind,category,message,action,timing,date,time);
   if(conflict(t)){needsVerification++;push('conflict','verify','تحتاج مطابقة هوية السجل أو عامه الدراسي','verify','urgent');continue;}
   const p=sources.records?.[id];
   const full=p&&p.limited===false&&['complete','partial','empty'].includes(p.status)&&validCount(p.covered)&&p.covered<=11&&validCount(p.fileCount)&&validCount(p.referenceCount)&&((p.covered===11&&p.status==='complete')||(p.covered<11&&p.status==='partial'&&(p.fileCount>0||p.referenceCount>0))||(p.covered===0&&p.status==='empty'));
   if(full)verified++;else needsVerification++;
   if(t.workflow==='submitted'){push('approval','review',role==='principal'?'مراجعة مرسلة تنتظر قرار المدير':'مراجعة مرسلة؛ بانتظار المدير','review',role==='principal'?'urgent':'backlog');continue;}
   if(active(t)){
    if(t.workflow==='returned')push('returned','review','مراجعة معادة تتطلب متابعة','returned','urgent');
    else if(t.readiness==='documented'||t.reviewDocumented===true)push('submit','review','مراجعة موثقة تنتظر الإرسال','submit','urgent');
    else if(t.rated===11)push('review','review','درجات مدخلة مكتملة؛ ناقشها مع المعلم','review','backlog');
    else if(t.status!=='no_record'&&validCount(t.covered)&&validCount(t.fullyRead)&&t.fullyRead<t.covered)push('read','review','توجد عناصر محفوظة تحتاج استكمال القراءة','read');
    else if(t.status!=='no_record'&&validCount(t.rated)&&t.rated<11&&t.covered>0)push('rate','review','تحتاج استكمال التقويم بعد مراجعة الشواهد','rate');
    if(full&&p.covered<11)push('evidence','evidence',p.covered===0?(p.referenceCount>0?'روابط محفوظة؛ لم تتأكد تغطية أي عنصر بملف':'لم يبدأ رفع الملفات في العناصر وفق بيان واعد المؤكد'):n(p.covered)+' من ١١ عنصرًا؛ المتبقي '+n(11-p.covered),'evidence');
    if(full&&(p.covered>0&&t.status==='no_record'||validCount(t.covered)&&p.covered>t.covered)){push('sync','review','تغطية واعد أعلى من السجل؛ تحقّق من المطابقة دون تحليل تلقائي','sync');}
    if(!full&&sources.evidenceStatus!=='loading')push('verify','verify','لم تكتمل مصادقة حالة الرفع؛ لا يعني عدم الإنجاز','verify');
    const slot=sources.schedule?.rows?.[id];
    if(slot&&!t.reviewDocumented&&t.readiness!=='documented'&&validDate(slot.day)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.time)&&[15,20,30,40,45,60].includes(slot.duration)){
      const finish=new Date(Date.parse(slot.day+'T'+slot.time+':00Z')+slot.duration*60000).toISOString().slice(0,16);
      const timing=finish<local?'late':dated(slot.day,today,end);
      push('meeting','review',timing==='late'?'موعد مضى دون توثيق المراجعة':'لقاء مراجعة محفوظ سحابيًا','meeting',timing,slot.day,slot.time);
    }
   }
   const g=grow.get(id);
   if(t.workflow==='approved'&&g?.status==='ready'){
    const msgs=[],count=(k,label)=>{if(validCount(g[k])&&g[k]>0)msgs.push(n(g[k])+' '+label);};
    count('supportRequests','طلبات دعم');count('pendingTeacher','إفادات تحتاج مراجعة');count('overdue','أهداف متأخرة');count('measurementDue','قياسات أثر متأخرة');count('followup','أهداف تحتاج متابعة');
    if(validCount(g.measurement?.regressed)&&g.measurement.regressed>0)msgs.push(n(g.measurement.regressed)+' قياسات تحتاج مراجعة');
    if(msgs.length)push('growth','growth',msgs.join(' · '),'growth',g.overdue>0||g.measurementDue>0?'late':'urgent');
    const due=(g.objectives||[]).filter(o=>validDate(o.due)&&o.due>=today&&o.due<=end&&(validCount(o.done)&&validCount(o.total)&&o.done<o.total||o.measurementStatus==='awaiting')).map(o=>o.due).sort();
    if(due.length)push('growth-due','growth',n(due.length)+' أهداف أو قياسات أثر يحين موعدها خلال ٧ أيام','growth',dated(due[0],today,end),due[0]);
   }
  }
  for(const p of sources.learning?.programs||[]){
   if(!p||typeof p.id!=='string'||!Array.isArray(p.participants)||!p.participants.length||!p.participants.every(id=>allowed.has(String(id)))||p.mentor&&!allowed.has(String(p.mentor))||!['planned','active','completed'].includes(p.status))continue;
   if(['planned','active'].includes(p.status)&&validDate(p.plannedDate)){
    const timing=dated(p.plannedDate,today,end);
    add('program',p.id,p.title,'program','growth',p.status==='active'?'برنامج قيد التنفيذ'+(timing==='late'?' · مضى موعده المخطط':''):timing==='late'?'برنامج تجاوز موعده المخطط':'برنامج مهني مخطط','program',timing,p.plannedDate);
   }else if(p.status==='completed'&&p.measurement&&p.impactResult?.status==='awaiting')add('program',p.id,p.title,'impact','growth','تم التنفيذ؛ بانتظار القياس الفعلي للأثر','program');
  }
  const rank={late:0,today:1,urgent:2,week:3,backlog:4,later:5};
  tasks.sort((a,b)=>rank[a.timing]-rank[b.timing]||(a.date+a.time).localeCompare(b.date+b.time)||String(a.name).localeCompare(String(b.name),'ar')||a.key.localeCompare(b.key));
  return {tasks,today,end,verified,needsVerification,total:teachers.length};
 }
 function select(model,k){return model.tasks.filter(t=>k==='all'||k==='today'&&['late','today','urgent'].includes(t.timing)||k==='week'&&t.timing==='week'||t.category===k);}
 function render(model,opts={}){
  const {filter='today',limit=5,checkedAt,status={}}=opts,items=select(model,filter),show=items.slice(0,limit),partial=Object.values(status).some(v=>v!=='ready')||model.needsVerification>0;
  const missing=Object.entries({evidence:'بيانات الرفع',schedule:'المواعيد',growth:'الخطط',learning:'البرامج'}).filter(([k])=>status[k]!=='ready').map(([,v])=>v);
  const stamp=checkedAt&&Number.isFinite(Date.parse(checkedAt))?new Intl.DateTimeFormat('ar-SA',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Riyadh'}).format(new Date(checkedAt)):'—';
  const action={verify:'حالة الرفع والسجل',evidence:'عرض الرفع',meeting:'عرض الموعد',growth:'متابعة الخطة',program:'عرض البرنامج',sync:'عرض السجل للمطابقة',read:'عرض القراءات',rate:'فتح التقويم',submit:'عرض المراجعة',review:'عرض المراجعة',returned:'عرض المراجعة'};
  const timing={late:'تجاوز الموعد',today:'اليوم',urgent:'متابعة عاجلة',week:'خلال ٧ أيام',backlog:'دون موعد محدد',later:'موعد لاحق'};
  return '<section class="card daily-leadership"><div class="guided-heading"><div><h3>مركز القيادة الذكي</h3><p class="guided-caption">'+h(dateLabel(model.today))+' · '+n(model.total)+' معلمًا ضمن صلاحيتك</p></div><button class="secondary-button" data-daily-action="refresh">تحديث</button></div><p class="guided-caption">السجل السحابي: '+h(stamp)+' · تحقق الرفع: '+n(model.verified)+'/'+n(model.total)+(partial?' · البيانات غير مكتملة':' · المصادر متاحة')+'</p>'+(missing.length?'<p class="guided-caption" role="status">لم يكتمل التحقق من: '+h(missing.join('، '))+'؛ الأعداد الظاهرة للأعمال المؤكدة فقط.</p>':'')+'<div class="daily-filters">'+Object.entries(cats).map(([k,label])=>'<button type="button" class="guided-kpi priority-kpi" data-daily-filter="'+k+'" aria-pressed="'+(filter===k)+'"><strong>'+n(select(model,k).length)+'</strong><span>'+h(label)+'</span></button>').join('')+'</div><div class="guided-heading daily-list-head"><strong>'+h(cats[filter]||'كل الإجراءات')+'</strong><button class="secondary-button" data-daily-filter="all" aria-pressed="'+(filter==='all')+'">كل الإجراءات ('+n(model.tasks.length)+')</button></div><div class="notification-list" aria-live="polite">'+show.map(t=>'<article class="notification-row"><div><strong>'+h(t.name)+'</strong><span class="daily-tag" data-timing="'+h(t.timing)+'">'+h(timing[t.timing])+'</span><p>'+h(t.message)+(t.date?' · '+h(dateLabel(t.date))+(t.time?'، '+h(t.time):''):'')+'</p></div><button class="secondary-button" data-daily-task="'+h(t.key)+'">'+h(action[t.action]||'فتح')+'</button></article>').join('')+(!show.length?'<p class="guided-caption">'+(partial?'لا توجد إجراءات مؤكدة في هذه الفئة حتى الآن.':'لا توجد إجراءات في هذه الفئة.')+'</p>':'')+'</div>'+(items.length>show.length?'<button class="secondary-button" data-daily-action="more">عرض المزيد ('+n(items.length-show.length)+')</button>':'')+'<p class="guided-caption">أولوية اليوم تشمل المواعيد المتأخرة واليوم، والمتابعات العاجلة. نقص الشواهد لا يعني ضعف الأداء؛ لا تعديل تلقائي للدرجات أو اعتماد للنتائج.</p></section>';
 }
 return {build,select,render,clock};
});

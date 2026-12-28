// Notification projection only: authorized summaries, no AI, file reads or writes.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SmartNotifications=api;})(typeof globalThis==='object'?globalThis:this,function(){
 const h=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
 const n=v=>new Intl.NumberFormat('ar-SA').format(v);
 const validCount=v=>Number.isInteger(v)&&v>=0;
 const conflict=t=>['duplicate','year_unknown'].includes(t.status);
 const live=p=>p&&['complete','partial','empty'].includes(p.status)&&p.limited===false&&validCount(p.fileCount)&&validCount(p.referenceCount);
 const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?v:null;
 function evidence(p){return live(p)?{files:p.fileCount,refs:p.referenceCount,latest:date(p.lastUploadAt)}:null;}
 function workflow(t){if(conflict(t)||t.status==='no_record')return null;return ['submitted','approved','returned'].includes(t.workflow)?t.workflow:t.readiness==='documented'?'documented':t.rated===11?'review':'draft';}
 function observe(data,records,old={},ack=false){
  const rows=Object.create(null);
  for(const t of data.teachers||[]){
   const id=String(t.id),before=Object.hasOwn(old,id)&&old[id]&&typeof old[id]==='object'?old[id]:{},e=evidence(records?.[id]),w=workflow(t);
   rows[id]={e:ack&&e?e:before.e||e||null,w:ack&&w?w:before.w||w||null};
  }
  return rows;
 }
 function build(data,records,growth,baseline={},schedule=null,now=new Date(Date.now()+3*3600000).toISOString().slice(0,16)){
  const grow=new Map((growth?.teachers||[]).map(t=>[String(t.teacherId),t])),result=[];
  for(const t of data.teachers||[]){
   const id=String(t.id),before=Object.hasOwn(baseline,id)?baseline[id]||{}:{},e=evidence(records?.[id]),w=workflow(t);
   const add=(category,kind,message,action,fresh=false)=>result.push({id,name:t.name,category,kind,message,action,fresh});
   if(e&&before.e&&validCount(before.e.files)&&validCount(before.e.refs)){
    if(e.files>before.e.files||e.refs>before.e.refs)add('changes','uploads','زيادة في بيان الشواهد المؤكد من واعد: '+n(e.files)+' ملف · '+n(e.refs)+' رابط','evidence',true);
    else if(e.latest&&date(before.e.latest)&&Date.parse(e.latest)>Date.parse(before.e.latest))add('changes','updated','تحديث أحدث في بيان الشواهد؛ راجع البيانات','evidence',true);
   }
   const changed=!!before.w&&w!==before.w;
   if(w==='approved'&&changed)add('changes','approved','أُعتمدت المراجعة بحسب السجل السحابي','workflow',true);
   if(w==='submitted')add('review','approval','طلب اعتماد بانتظار المدير','workflow',changed);
   if(w==='returned')add('review','returned','أعيدت المراجعة وتحتاج متابعة','workflow',changed);
   if(w==='documented')add('review','submit','مراجعة موثقة بانتظار الإرسال للاعتماد','workflow',changed);
   if(w==='review')add('review','review','اكتملت الدرجات المدخلة؛ حان النقاش مع المعلم','workflow',changed);
   const slot=schedule?.rows?.[id];
   if(slot&&!conflict(t)&&!t.reviewDocumented&&!['approved','submitted','documented'].includes(w)&&/^\d{4}-\d{2}-\d{2}$/.test(slot.day)&&/^\d{2}:\d{2}$/.test(slot.time)&&Number.isInteger(slot.duration)){
    const end=new Date(Date.parse(slot.day+'T'+slot.time+':00Z')+slot.duration*60000).toISOString().slice(0,16);
    if(end<now)add('review','meeting-overdue','مضى موعد اللقاء دون توثيق المراجعة','meeting');
    else if(slot.day===now.slice(0,10))add('review','meeting-today','موعد المراجعة اليوم، الساعة '+slot.time,'meeting');
   }
   const g=grow.get(id);
   if(g?.status==='ready'&&w==='approved'){
    const messages=[];
    if(validCount(g.overdue)&&g.overdue>0)messages.push(n(g.overdue)+' أهداف متأخرة');
    if(validCount(g.pendingTeacher)&&g.pendingTeacher>0)messages.push(n(g.pendingTeacher)+' إفادات بانتظار المراجعة');
    if(validCount(g.supportRequests)&&g.supportRequests>0)messages.push(n(g.supportRequests)+' طلبات دعم');
    if(validCount(g.measurement?.regressed)&&g.measurement.regressed>0)messages.push(n(g.measurement.regressed)+' أهداف تراجع قياسها الرقمي');
    if(validCount(g.measurementDue)&&g.measurementDue>0)messages.push(n(g.measurementDue)+' قياسات أثر متأخرة');
    if(validCount(g.followup)&&g.followup>0)messages.push(n(g.followup)+' أهداف تحتاج متابعة الأثر');
    if(messages.length)add('growth','growth',messages.join(' · '),'growth');
   }
  }
  const ranks={returned:0,approval:1,submit:2,review:3,uploads:4,updated:5,approved:6,growth:7,'meeting-overdue':0,'meeting-today':1};
  return result.sort((a,b)=>Number(b.fresh)-Number(a.fresh)||ranks[a.kind]-ranks[b.kind]||String(a.name).localeCompare(String(b.name),'ar'));
 }
 function render(alerts,opts={}){
  const categories=[['all','الكل'],['new','المستجدات'],['review','المراجعة والاعتماد'],['growth','التطوير المهني']];
  const selected=opts.filter||'all',pick=k=>alerts.filter(a=>k==='all'||k==='new'&&a.fresh||a.category===k),visible=pick(selected),shown=opts.expanded?visible.slice(0,opts.limit||8):[];
  const fresh=pick('new').length,teachers=new Set(alerts.map(a=>a.id)).size;
  const checked=date(opts.checkedAt)?new Intl.DateTimeFormat('ar-SA',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Riyadh'}).format(new Date(opts.checkedAt)):'—';
  return '<section class="card notifications-center"><div class="notification-header"><button type="button" class="notification-toggle" data-notify-action="toggle" aria-expanded="'+!!opts.expanded+'"><span class="notification-symbol" aria-hidden="true">🔔</span><span><strong>مركز التنبيهات الذكي</strong><small>'+n(teachers)+' معلم · '+n(alerts.length)+' تنبيه'+(fresh?' · '+n(fresh)+' مستجد':'')+' · '+(opts.cloudStatus==='ready'&&!opts.storageFailed?'سحابي':opts.cloudStatus==='unavailable'||opts.storageFailed?'تعذر التزامن':'جارٍ التحقق')+'</small></span><span class="notification-chevron" aria-hidden="true">'+(opts.expanded?'⌃':'⌄')+'</span></button><button type="button" class="secondary-button" data-notify-action="refresh">تحديث</button></div>'+
   (opts.expanded?'<div class="notification-content"><div class="notification-filters">'+categories.map(([k,label])=>'<button type="button" class="secondary-button" data-notify-filter="'+k+'" aria-pressed="'+(k===selected)+'">'+h(label)+' ('+n(pick(k).length)+')</button>').join('')+'</div><p class="guided-caption">المستجدات منذ آخر تأكيد سحابي لحساب الدور. أول تحقق يؤسس نقطة مقارنة؛ لا تُحسب البيانات غير المؤكدة. آخر تحقق من السجل: '+h(checked)+'. '+(opts.growthStatus==='loading'?'جارٍ التحقق من الخطط.':opts.growthStatus==='unavailable'?'تعذر التحقق من الخطط الآن.':'')+(opts.cloudStatus==='loading'?' جارٍ تحميل حالة الاطلاع من السحابة.':opts.cloudStatus==='unavailable'?' تعذر التحقق من حالة الاطلاع السحابية.':'')+(opts.storageFailed?' تعذر حفظ المقارنة سحابيًا؛ حدّث البيانات.':'')+'</p><div class="notification-list">'+shown.map(a=>'<article class="notification-row"><div><strong>'+h(a.name)+'</strong>'+(a.fresh?'<span class="notification-new">مستجد</span>':'')+'<p>'+h(a.message)+'</p></div><button type="button" class="secondary-button" data-notify-teacher="'+h(a.id)+'" data-notify-target="'+h(a.action)+'">'+(a.action==='growth'?'متابعة الخطة':a.action==='evidence'?'عرض حالة الرفع':a.action==='meeting'?'عرض الموعد':'فتح السجل')+'</button></article>').join('')+(!shown.length?'<p class="guided-caption">لا توجد تنبيهات مؤكدة في هذه الفئة.</p>':'')+'</div><div class="guided-actions">'+(visible.length>shown.length?'<button type="button" class="secondary-button" data-notify-action="more">عرض بقية التنبيهات</button>':'')+(fresh?'<button type="button" class="secondary-button" data-notify-action="ack" '+(opts.busy?'disabled':'')+'>تأكيد الاطلاع على المستجدات</button>':'')+'</div></div>':'')+'</section>';
 }
 return {observe,build,render,evidence,workflow};
});

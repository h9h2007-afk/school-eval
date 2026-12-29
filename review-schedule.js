// Presentation and suggested slots only. Cloud API validates and persists every appointment.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ReviewSchedule=api;})(typeof globalThis==='object'?globalThis:this,function(){
 const h=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
 const n=v=>new Intl.NumberFormat('ar-SA').format(v);
 const labels={done:'مراجعة موثقة',locked:'مراجعة مرسلة أو معتمدة',scheduled:'موعد محفوظ',overdue:'موعد مضى دون توثيق',pending:'بانتظار الموعد',conflict:'يحتاج تحققًا'};
 const minutes=v=>Number(v.slice(0,2))*60+Number(v.slice(3)),time=v=>String(Math.floor(v/60)).padStart(2,'0')+':'+String(v%60).padStart(2,'0');
 const nowLocal=()=>new Date(Date.now()+3*3600000).toISOString().slice(0,16);
 function status(t,s,now=nowLocal()){
  if(['duplicate','year_unknown'].includes(t.status))return 'conflict';
  if(t.reviewDocumented===true||t.readiness==='documented')return 'done';
  if(['approved','submitted'].includes(t.workflow))return 'locked';
  return s?(s.day+'T'+time(minutes(s.time)+s.duration)<now?'overdue':'scheduled'):'pending';
 }
 function rows(data,schedule,now){
  return (data?.teachers||[]).map(t=>({...t,appointment:schedule?.rows?.[t.id]||null,meeting:status(t,schedule?.rows?.[t.id],now)})).sort((a,b)=>{
   const ranks={overdue:0,scheduled:1,pending:2,conflict:3,done:4,locked:5},rank=ranks[a.meeting]-ranks[b.meeting];if(rank)return rank;
   if(a.appointment&&b.appointment)return (a.appointment.day+a.appointment.time).localeCompare(b.appointment.day+b.appointment.time);
   return b.rated-a.rated||a.name.localeCompare(b.name,'ar');
  });
 }
 function suggest(data,schedule,teacherId,duration=20,now=nowLocal()){
  const row=data.teachers.find(t=>t.id===teacherId),window=schedule?.window;if(!row||!window)return null;
  const appointments=Object.entries(schedule.rows||{}).filter(([id])=>id!==teacherId&&data.teachers.find(t=>t.id===id)?.reviewer===row.reviewer).map(([,a])=>a);
  for(let day=new Date(window.from+'T12:00:00Z');day.toISOString().slice(0,10)<=window.to;day.setUTCDate(day.getUTCDate()+1)){
   if([5,6].includes(day.getUTCDay()))continue;
   const iso=day.toISOString().slice(0,10);
   for(let m=480;m+duration<=720;m+=20){
    const t=time(m);if(iso+'T'+t<now)continue;
    if(!appointments.some(a=>a.day===iso&&m<minutes(a.time)+a.duration&&minutes(a.time)<m+duration))return {day:iso,time:t,duration};
   }
  }
  return null;
 }
 const dateLabel=v=>new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{weekday:'short',day:'numeric',month:'long',timeZone:'Asia/Riyadh'}).format(new Date(v+'T12:00:00Z'));
 function render(data,schedule,opts={}){
  const list=schedule?rows(data,schedule):rows(data,null).filter(t=>['done','locked','conflict'].includes(t.meeting)),count=k=>list.filter(t=>t.meeting===k).length,selected=opts.filter||'all',visible=list.filter(t=>selected==='all'||t.meeting===selected),editable=list.filter(t=>['pending','scheduled','overdue'].includes(t.meeting)),form=opts.form||{},chosen=editable.find(t=>t.id===form.id),ready=!!schedule?.window&&!opts.busy,disabled=ready?'':'disabled',window=schedule?.window;
  const filter=(k,label,v)=>'<button type="button" class="secondary-button" data-meeting-filter="'+k+'" aria-pressed="'+(selected===k)+'">'+h(label)+' ('+n(v)+')</button>';
  const input=(k,v)=>' data-meeting-field="'+k+'" value="'+h(v||'')+'" ';
  return '<section class="card notifications-center meeting-center"><div class="notification-header"><button type="button" class="notification-toggle" data-meeting="toggle" aria-expanded="'+!!opts.expanded+'"><span class="notification-symbol" aria-hidden="true">▦</span><span><strong>جدول لقاءات المراجعة</strong><small>'+n(count('done'))+' موثقة · '+(schedule?n(count('scheduled')+count('overdue'))+' مواعيد محفوظة سحابيًا':'بانتظار التحقق السحابي')+'</small></span><span class="notification-chevron" aria-hidden="true">'+(opts.expanded?'⌃':'⌄')+'</span></button><button type="button" class="secondary-button" data-meeting="refresh">تحديث</button></div>'+
  (opts.expanded?'<div class="notification-content"><p class="guided-caption">'+(window?'الفترة: '+h(dateLabel(window.from))+' – '+h(dateLabel(window.to))+' · تُحفظ المواعيد سحابيًا. الموعد المقترح ليس حجزًا حتى تؤكده، ولا يعني توثيق المراجعة أو اعتمادها.':'تعذر أو لم يكتمل تحميل الجدول السحابي.')+'</p>'+(opts.message?'<p role="status" class="guided-caption">'+h(opts.message)+'</p>':'')+
  '<div class="meeting-form"><label>المعلم<select data-meeting-field="id" '+disabled+'><option value="">اختر معلمًا</option>'+editable.map(t=>'<option value="'+h(t.id)+'" '+(t.id===form.id?'selected':'')+'>'+h(t.name)+(t.rated===11?' · درجات مكتملة':' · تقويم غير مكتمل')+'</option>').join('')+'</select></label><label>التاريخ<input type="date"'+input('day',form.day)+(window?' min="'+h(window.from)+'" max="'+h(window.to)+'"':'')+disabled+'></label><label>الوقت بتوقيت المدرسة<input type="time"'+input('time',form.time)+disabled+'></label><label>المدة بالدقائق<select data-meeting-field="duration" '+disabled+'>'+[15,20,30,40,45,60].map(v=>'<option value="'+v+'" '+(v===Number(form.duration||20)?'selected':'')+'>'+n(v)+'</option>').join('')+'</select></label><div class="guided-actions"><button type="button" class="secondary-button" data-meeting="suggest" '+(!ready||!chosen?'disabled':'')+'>اقتراح موعد</button><button type="button" class="primary-button" data-meeting="save" '+(!ready||!chosen?'disabled':'')+'>حفظ الموعد سحابيًا</button>'+(chosen?.appointment?'<button type="button" class="secondary-button" data-meeting="cancel" '+disabled+'>إلغاء الموعد</button>':'')+'</div></div>'+
  '<div class="notification-filters">'+filter('all','الجميع',list.length)+filter('pending','بلا موعد',count('pending'))+filter('scheduled','مجدولة',count('scheduled'))+filter('overdue','مضت دون توثيق',count('overdue'))+filter('done','موثقة',count('done'))+(count('locked')?filter('locked','مرسلة أو معتمدة',count('locked')):'')+(count('conflict')?filter('conflict','تحتاج تحققًا',count('conflict')):'')+'</div><div class="notification-list">'+visible.slice(0,opts.limit||6).map(t=>'<article class="notification-row"><div><strong>'+h(t.name)+'</strong><p>'+h(labels[t.meeting])+' · '+h(t.reviewer||'')+(t.appointment?' · '+h(dateLabel(t.appointment.day))+'، '+h(t.appointment.time)+' · '+n(t.appointment.duration)+' دقيقة':'')+'</p></div><button type="button" class="secondary-button" data-meeting-teacher="'+h(t.id)+'" data-meeting-target="'+(['pending','scheduled','overdue'].includes(t.meeting)?'edit':'open')+'">'+(['pending','scheduled','overdue'].includes(t.meeting)?'الموعد':'عرض السجل')+'</button></article>').join('')+(!visible.length?'<p class="guided-caption">لا توجد نتائج في هذه الفئة.</p>':'')+'</div>'+(visible.length>(opts.limit||6)?'<button type="button" class="secondary-button" data-meeting="more">عرض المزيد</button>':'')+'</div>':'')+'</section>';
 }
 return {rows,status,suggest,render};
});

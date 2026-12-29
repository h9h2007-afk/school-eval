// Read-only professional development dashboard. No score data or evidence content.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.GrowthDashboard=api;})(typeof globalThis==='object'?globalThis:this,function(){
 const METHODS=[['practice','الممارسة والتطبيق · ٧٠٪'],['peer','تبادل الخبرات · ٢٠٪'],['training','التدريب والتعلم الذاتي · ١٠٪']];
 const STATUS={ready:'خطة معتمدة',waiting:'بانتظار مراجعة واعتماد',duplicate:'تعارض سجلات',year_unknown:'عام غير مؤكد'};
 const FILTERS={all:'جميع المعلمين',ready:'الخطط المعتمدة',waiting:'بانتظار الاعتماد',conflict:'تحتاج تحققًا',late:'أهداف متأخرة',support:'طلبات دعم أو متابعة',review:'إفادات تنتظر المراجعة',impact:'أثر موثّق وصفيًا',measured:'قياس رقمي مسجل',achieved:'حقق مستهدفًا رقميًا',regressed:'تراجع قياس رقمي',measurementDue:'قياس رقمي متأخر'};
 const h=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
 const n=v=>new Intl.NumberFormat('ar-SA',{maximumFractionDigits:0}).format(v||0);
 const sum=(rows,k)=>rows.reduce((a,t)=>a+(Number(t[k])||0),0);
 const pct=(a,b)=>b?Math.max(0,Math.min(100,Math.round(a/b*100))):0;
 const mcount=(t,k)=>Number.isInteger(t.measurement?.[k])&&t.measurement[k]>=0?t.measurement[k]:0;
 const measured=t=>['achieved','improved','unchanged','regressed'].reduce((a,k)=>a+mcount(t,k),0);
 const norm=v=>String(v??'').trim().toLowerCase();
 function select(rows,f={}){
  return rows.filter(t=>(!f.search||norm(t.name+' '+t.subject).includes(norm(f.search)))&&(!f.subject||t.subject===f.subject)&&(!f.reviewer||t.reviewer===f.reviewer)&&(
   !f.status||f.status==='all'||f.status==='ready'&&t.status==='ready'||f.status==='waiting'&&t.status==='waiting'||f.status==='conflict'&&['duplicate','year_unknown'].includes(t.status)||f.status==='late'&&t.overdue>0||f.status==='support'&&(t.supportRequests>0||t.followup>0)||f.status==='review'&&t.pendingTeacher>0||f.status==='impact'&&t.observed>0||f.status==='measured'&&measured(t)>0||f.status==='achieved'&&mcount(t,'achieved')>0||f.status==='regressed'&&mcount(t,'regressed')>0||f.status==='measurementDue'&&t.measurementDue>0));
 }
 function summarize(rows,criteria=[]){
  const ready=rows.filter(t=>t.status==='ready');
  const methods=METHODS.map(([key,label])=>({key,label,done:ready.reduce((a,t)=>a+(t.methods?.[key]?.done||0),0),reported:ready.reduce((a,t)=>a+(t.methods?.[key]?.reported||0),0),total:ready.reduce((a,t)=>a+(t.methods?.[key]?.total||0),0)}));
  const objectives=criteria.map(c=>{const items=ready.flatMap(t=>(t.objectives||[]).filter(o=>o.id===c.id));return {...c,total:items.length,done:items.filter(o=>o.done===o.total).length,overdue:items.filter(o=>o.overdue).length,observed:items.filter(o=>o.observed).length,followup:items.filter(o=>o.followup).length,support:items.filter(o=>o.supportRequest).length,pending:items.filter(o=>o.pendingTeacher).length,measured:items.filter(o=>['achieved','improved','unchanged','regressed'].includes(o.measurementStatus)).length,achieved:items.filter(o=>o.measurementStatus==='achieved').length,regressed:items.filter(o=>o.measurementStatus==='regressed').length,measurementDue:items.filter(o=>o.measurementDue).length};});
  const measurement=Object.fromEntries(['not_set','awaiting','achieved','improved','unchanged','regressed'].map(k=>[k,ready.reduce((a,t)=>a+mcount(t,k),0)]));
  return {measurement,measured:ready.reduce((a,t)=>a+measured(t),0),measurementDue:sum(ready,'measurementDue'),teachers:rows.length,ready:ready.length,waiting:rows.filter(t=>t.status==='waiting').length,conflicts:rows.filter(t=>['duplicate','year_unknown'].includes(t.status)).length,done:sum(ready,'done'),total:sum(ready,'total'),reported:sum(ready,'reported'),observed:sum(ready,'observed'),objectivesTotal:ready.reduce((a,t)=>a+(t.objectives||[]).length,0),overdue:sum(ready,'overdue'),followup:sum(ready,'followup'),support:sum(ready,'supportRequests'),pending:sum(ready,'pendingTeacher'),methods,objectives};
 }
 const options=(items,value)=>items.map(([v,l])=>'<option value="'+h(v)+'" '+(v===value?'selected':'')+'>'+h(l)+'</option>').join('');
 const distinct=(rows,k)=>[...new Set(rows.map(r=>r[k]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar')).map(v=>[v,v]);
 const card=(label,value,sub)=>'<div class="leadership-card"><span>'+h(label)+'</span><strong>'+h(value)+'</strong><small>'+h(sub)+'</small></div>';
 const bar=(val,total)=>'<div class="leadership-bar" role="meter" aria-label="الإنجاز الموثّق" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct(val,total)+'"><i style="width:'+pct(val,total)+'%"></i></div>';
 // One mutually exclusive evidence stage per objective. Separate action priority
 // from the stage: completion, measured improvement and causal impact are different facts.
 const CYCLE_STATES=[
  ['unknown','تحتاج تحققًا'],['execution','تنفيذ غير مكتمل'],
  ['baseline','خط أساس غير مسجل'],['awaiting','بانتظار قياس لاحق'],
  ['achieved','بلغ المستهدف'],['improved','تحسن دون المستهدف'],
  ['unchanged','ثبات القياس'],['regressed','تراجع القياس']
 ];
 const CYCLE_LABELS=Object.fromEntries(CYCLE_STATES);
 const measuredStates=['achieved','improved','unchanged','regressed'];
 function cycleStage(o){
  if(!o||!Number.isInteger(o.total)||o.total<=0||!Number.isInteger(o.done)||o.done<0||o.done>o.total||!['not_set','awaiting',...measuredStates].includes(o.measurementStatus))return 'unknown';
  if(measuredStates.includes(o.measurementStatus))return o.measurementStatus;
  if(o.measurementStatus==='awaiting')return 'awaiting';
  return o.done<o.total?'execution':'baseline';
 }
 function cycleAction(o,stage){
  if(stage==='unknown')return ['تحقّق من بيانات الهدف',0];
  if(o.supportRequest||o.followup)return ['ناقش الدعم المطلوب واتفق على إجراء متابعة',1];
  if(o.pendingTeacher)return ['راجع إفادة المعلم وقدّم تغذية راجعة',2];
  if(o.measurementDue)return ['وثّق قياسًا لاحقًا مكافئًا للخط الأساس',3];
  if(stage==='regressed')return ['ناقش سبب التراجع وعدّل الدعم دون تغيير الدرجة',4];
  if(o.overdue)return ['ناقش عائق التنفيذ وحدد موعد متابعة',5];
  if(o.measurementStatus==='not_set')return o.done===0?['اتفق على مؤشر مناسب وخط أساس قبل التنفيذ',6]:['حدّد مؤشرًا وخط أساسًا موثقًا إن توفر؛ لا تخترع قياسًا سابقًا',6];
  if(o.done<o.total)return ['استكمل الأنشطة المتفق عليها',7];
  if(stage==='awaiting')return ['سجّل قياسًا لاحقًا من المصدر نفسه أو مصدر مكافئ',8];
  if(stage==='improved'||stage==='unchanged')return ['راجع الممارسة والدعم ثم أعد القياس',9];
  if(stage==='achieved')return ['ناقش استدامة الممارسة وثّق قياس متابعة',10];
  return ['حدّث بيانات الهدف',0];
 }
 function impactCycle(rows,criteria=[]){
  const known=new Map(criteria.map(c=>[c.id,c.title])),items=[];
  const ready=rows.filter(t=>t.status==='ready');
  for(const t of ready){
   const objectives=Array.isArray(t.objectives)?t.objectives:[];
   for(const [id,title] of known){
    const matches=objectives.filter(o=>o?.id===id),o=matches.length===1?matches[0]:null,stage=cycleStage(o),[action,priority]=cycleAction(o||{},stage);
    items.push({teacherId:t.teacherId,recordId:t.recordId,name:t.name,subject:t.subject,id,title,stage,action,priority,done:stage==='unknown'?null:o.done,total:stage==='unknown'?null:o.total,due:stage==='unknown'?null:o.due||null,observed:stage==='unknown'?false:o.observed===true});
   }
  }
  items.sort((a,b)=>a.priority-b.priority||String(a.due||'9999').localeCompare(String(b.due||'9999'))||String(a.name||'').localeCompare(String(b.name||''),'ar')||String(a.id).localeCompare(String(b.id)));
  const counts=Object.fromEntries(CYCLE_STATES.map(([k])=>[k,items.filter(x=>x.stage===k).length]));
  return {items,counts,total:items.length,ready:ready.length,waiting:rows.filter(t=>t.status==='waiting').length,conflicts:rows.length-ready.length-rows.filter(t=>t.status==='waiting').length,measured:measuredStates.reduce((a,k)=>a+counts[k],0)};
 }
 function cycleMarkup(rows,criteria=[],canOpen=false){
  const s=impactCycle(rows,criteria),num=(a,b)=>n(a)+' / '+n(b);
  const next=s.items.filter(x=>x.stage!=='achieved'||x.priority<10);
  const cards=[['أهداف الخطط المعتمدة',n(s.total),'فقط الأهداف ضمن الخطط المعتمدة'],['تنفيذ أو خط أساس',n(s.counts.execution+s.counts.baseline),'دون قياس لاحق'],['بانتظار القياس',n(s.counts.awaiting),'خط الأساس محفوظ'],['أهداف مقاسة',num(s.measured,s.total),'منها '+n(s.counts.achieved)+' بلغت المستهدف']];
  const row=x=>'<tr><td><strong>'+h(x.name)+'</strong><small class="growth-subject">'+h(x.subject)+'</small></td><td>'+h(x.title)+'</td><td>'+h(CYCLE_LABELS[x.stage])+(x.done!==null?'<small class="growth-subject">أنشطة موثقة '+num(x.done,x.total)+'</small>':'')+'</td><td>'+h(x.action)+(x.due?'<small class="growth-subject">الموعد '+h(x.due)+'</small>':'')+'</td>'+(canOpen?'<td>'+(x.recordId&&x.stage!=='unknown'?'<button type="button" class="secondary-button" data-growth-record="'+h(x.recordId)+'" data-growth-objective="'+h(x.id)+'">متابعة الهدف</button>':'—')+'</td>':'')+'</tr>';
  return '<section class="card" id="impactJourney"><div class="growth-heading"><div><h3>إدارة أثر التطوير المهني الذكي</h3><p class="guided-caption">دورة متابعة الهدف: خط الأساس ← التنفيذ ← القياس اللاحق ← تحسين الممارسة أو استدامتها.</p></div></div>'+
   (!s.ready?'<p role="status">لا توجد خطط معتمدة قابلة للمتابعة في العرض الحالي. '+n(s.waiting)+' معلمًا بانتظار المراجعة والاعتماد'+(s.conflicts?'، '+n(s.conflicts)+' تحتاج تحققًا':'')+'. يمكن معاينة الخطط المقترحة من سجل المعلم؛ لا تُحسب نتائج قبل توثيقها.</p>':'<div class="leadership-cards">'+cards.map(c=>card(...c)).join('')+'</div><p class="guided-caption">لا يدل اكتمال الأنشطة وحده على تحقق الأثر؛ القياسات اللاحقة لا تُثبت السببية. لا تُحسب الأهداف غير المقاسة ضعفًا. '+(s.counts.unknown?n(s.counts.unknown)+' هدفًا يحتاج تحققًا من البيانات.':'')+'</p>'+
   '<details><summary>مسار الأهداف والإجراء التالي ('+n(s.total)+') · تحتاج متابعة '+n(next.length)+'</summary><div class="growth-table-scroll"><table class="leadership-table"><thead><tr><th>المعلم</th><th>الهدف</th><th>حالة القياس</th><th>الإجراء التالي</th>'+(canOpen?'<th>فتح الهدف</th>':'')+'</tr></thead><tbody>'+s.items.map(row).join('')+'</tbody></table></div></details>')+'</section>';
 }
 function render(data,filters={},criteria=[],config={}){
  const all=Array.isArray(data.teachers)?data.teachers:[],rows=select(all,filters),s=summarize(rows,criteria),num=(a,b)=>n(a)+' / '+n(b),empty='—';
  const priority=s.objectives.filter(o=>o.overdue||o.support||o.followup||o.pending||o.regressed||o.measurementDue).sort((a,b)=>(b.overdue+b.support+b.followup+b.pending+b.regressed+b.measurementDue)-(a.overdue+a.support+a.followup+a.pending+a.regressed+a.measurementDue));
  const tableRows=[...rows].sort((a,b)=>(mcount(b,'regressed')+(b.measurementDue||0))-(mcount(a,'regressed')+(a.measurementDue||0))||((b.overdue||0)+(b.supportRequests||0)+(b.pendingTeacher||0)+(b.followup||0))-((a.overdue||0)+(a.supportRequests||0)+(a.pendingTeacher||0)+(a.followup||0))||a.name.localeCompare(b.name,'ar'));
  const field=(label,key,items)=>'<label>'+label+'<select data-growth-filter="'+key+'">'+options(items,filters[key]|| (key==='status'?'all':''))+'</select></label>';
  const impactBoard='<section class="card impact-board"><h3>قياس أثر التطوير المهني</h3><p class="guided-caption">من القياسات الرقمية التي وثقها المقوّم في الخطط المعتمدة، مع خط أساس ومستهدف ووحدة موحدة لكل هدف. الإنجاز الوصفي لا يُحسب قياسًا رقميًا.</p><div class="leadership-cards">'+card('أهداف مقاسة رقميًا',s.ready?num(s.measured,s.objectivesTotal):empty,'تتضمن قياسًا لاحقًا فعليًا')+card('تحقق المستهدف',s.measured?num(s.measurement.achieved,s.measured):empty,s.measured?n(pct(s.measurement.achieved,s.measured))+'٪ من الأهداف المقاسة':'لا توجد قياسات لاحقة')+card('تحسن دون بلوغ المستهدف',s.measured?n(s.measurement.improved):empty,'تحسن مقارنة بخط الأساس')+card('تراجع أو ثبات',s.measured?n(s.measurement.regressed)+' / '+n(s.measurement.unchanged):empty,'تراجع / لم يتغير')+card('بانتظار قياس لاحق',s.ready?n(s.measurement.awaiting):empty,n(s.measurementDue)+' تجاوزت موعد الهدف')+'</div>'+(s.ready?'<p class="guided-caption">الأهداف دون خط أساس رقمي: '+n(s.measurement.not_set)+'؛ لا تعتبر ضعيفة أو متراجعة، وقد تكون مؤشرات وصفية.</p>':'')+'</section>';
  return '<div class="leadership-panel growth-school"><section class="card"><div class="growth-heading"><div><h2>لوحة قيادة التطوير المهني</h2><p>المراجعة النصف سنوية · '+h(data.academicYear)+' · البيانات المحفوظة حتى '+h(data.asOf||'—')+'</p></div><div class="leadership-filters"><button class="secondary-button" data-growth-action="refresh">تحديث</button><button class="secondary-button" data-growth-action="export" '+(rows.length?'':'disabled')+'>تصدير CSV</button></div></div><p>تُحتسب الأنشطة والأثر من الخطط المعتمدة فقط، ضمن صلاحية الحساب. إفادات المعلمين منفصلة عن توثيق المقوّم؛ المؤشرات ليست درجات أداء.</p><div class="leadership-filters"><label>بحث بالاسم أو التخصص<input data-growth-filter="search" value="'+h(filters.search||'')+'" placeholder="ابحث عن معلم"></label>'+field('التخصص','subject',[['','جميع التخصصات'],...distinct(all,'subject')])+field('المقوّم','reviewer',[['','جميع المقوّمين'],...distinct(all,'reviewer')])+field('حالة المتابعة','status',Object.entries(FILTERS))+'</div><small>عرض '+num(rows.length,all.length)+' معلمًا</small></section><div class="leadership-cards">'+card('الخطط المعتمدة',num(s.ready,s.teachers),n(s.waiting)+' بانتظار الاعتماد · '+n(s.conflicts)+' تحتاج تحققًا')+card('الإنجاز الموثّق',s.total?num(s.done,s.total):empty,s.total?n(pct(s.done,s.total))+'٪ من الأنشطة':'لا توجد خطط معتمدة')+card('إنجاز أبلغ عنه المعلم',s.total?num(s.reported,s.total):empty,'لا يُحسب إنجازًا موثقًا')+card('أثر موثق وصفيًا',s.objectivesTotal?num(s.observed,s.objectivesTotal):empty,'أثر وصفي سجله المقوّم')+card('أهداف متأخرة',s.ready?n(s.overdue):empty,'تجاوزت الموعد دون استكمال')+card('إفادات تنتظر المراجعة',s.ready?n(s.pending):empty,'منها '+n(s.support)+' طلب دعم غير مراجع')+'</div>'+cycleMarkup(rows,criteria,config.canOpen)+impactBoard+'<div class="leadership-grid"><section class="card"><h3>تنفيذ خطة ٧٠–٢٠–١٠</h3>'+(s.ready?s.methods.map(m=>'<div class="growth-bar-row"><strong>'+h(m.label)+'</strong><div>موثق '+num(m.done,m.total)+' · إفادات المعلمين '+num(m.reported,m.total)+'</div>'+bar(m.done,m.total)+'</div>').join(''):'<p>تظهر المؤشرات بعد اعتماد الخطط.</p>')+'<small>النسب منهج للتطوير؛ الأشرطة تعرض عدد الأنشطة الموثقة من إجمالي الأنشطة في كل مسار.</small></section><section class="card"><h3>أولويات المتابعة والدعم</h3>'+(priority.length?'<ul class="growth-priorities">'+priority.map(c=>'<li><strong>'+h(c.title)+'</strong><small>متأخر '+n(c.overdue)+' · دعم مطلوب '+n(c.support)+' · متابعة المقوّم '+n(c.followup)+' · إفادات '+n(c.pending)+' · تراجع رقمي '+n(c.regressed)+' · قياس متأخر '+n(c.measurementDue)+'</small></li>').join('')+'</ul>':'<p>'+ (s.ready?'لا توجد تنبيهات متابعة مسجلة ضمن العرض.':'لا توجد خطط معتمدة لاحتساب الأولويات.')+'</p>')+'</section></div><section class="card"><h3>الأثر حسب عناصر الأداء</h3><div class="growth-table-scroll"><table class="leadership-table"><thead><tr><th>العنصر</th><th>أهداف مكتملة</th><th>أثر وصفي</th><th>قياس رقمي / تحقق المستهدف</th><th>تحتاج متابعة</th><th>متأخرة</th></tr></thead><tbody>'+s.objectives.map(c=>'<tr><td>'+h(c.title)+'</td><td>'+(c.total?num(c.done,c.total):empty)+'</td><td>'+(c.total?num(c.observed,c.total):empty)+'</td><td>'+(c.total?n(c.measured)+' / '+n(c.achieved):empty)+'</td><td>'+(c.total?n(c.followup):empty)+'</td><td>'+(c.total?n(c.overdue):empty)+'</td></tr>').join('')+'</tbody></table></div></section><section class="card"><h3>متابعة المعلمين</h3><p>الأولوية للسجلات المتأخرة أو التي تحتاج مراجعة أو دعمًا.</p><div class="growth-table-scroll"><table class="leadership-table"><thead><tr><th>المعلم / التخصص</th><th>المقوّم</th><th>الجاهزية</th><th>موثّق</th><th>إفادة المعلم</th><th>الأثر</th><th>متأخر</th><th>إفادات للمراجعة</th><th>طلبات دعم</th><th>آخر تحديث</th>'+(config.canOpen?'<th>الإجراء</th>':'')+'</tr></thead><tbody>'+tableRows.map(t=>{const r=t.status==='ready',v=k=>r?n(t[k]||0):empty;return '<tr><td><strong>'+h(t.name)+'</strong><small class="growth-subject">'+h(t.subject)+'</small></td><td>'+h(t.reviewer)+'</td><td>'+h(STATUS[t.status]||'غير محدد')+'</td><td>'+(r?num(t.done,t.total)+bar(t.done,t.total):empty)+'</td><td>'+(r?num(t.reported,t.total):empty)+'</td><td>'+v('observed')+(r?'<small class="impact-count">قياس: '+n(measured(t))+' · تحقق: '+n(mcount(t,'achieved'))+'</small>':'')+'</td><td>'+v('overdue')+'</td><td>'+v('pendingTeacher')+'</td><td>'+v('supportRequests')+'</td><td>'+h(t.lastUpdate?String(t.lastUpdate).slice(0,10):empty)+'</td>'+(config.canOpen?'<td>'+(r?'<button class="secondary-button" data-growth-record="'+h(t.recordId)+'">متابعة الخطة</button>':empty)+'</td>':'')+'</tr>';}).join('')+'</tbody></table></div>'+(!rows.length?'<p>لا توجد سجلات تطابق عوامل التصفية.</p>':'')+'</section></div>';
 }
 const cell=v=>{let s=String(v??'');if(/^[\s]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 function csv(rows){const heads=['المعلم','التخصص','المقوّم','الجاهزية','أنشطة موثقة','إفادات إنجاز','إجمالي الأنشطة','أهداف موثقة الأثر وصفيًا','أهداف مقاسة رقميًا','بلغت المستهدف','تحسن دون بلوغ المستهدف','تراجع رقمي','ثبات رقمي','قياس رقمي متأخر','أهداف متأخرة','إفادات للمراجعة','طلبات دعم غير مراجعة','آخر تحديث'];return '\uFEFF'+[heads,...rows.map(t=>[t.name,t.subject,t.reviewer,STATUS[t.status],...['done','reported','total','observed'].map(k=>t.status==='ready'?t[k]??'':''),...(t.status==='ready'?[measured(t),mcount(t,'achieved'),mcount(t,'improved'),mcount(t,'regressed'),mcount(t,'unchanged'),t.measurementDue||0]:['','','','','','']),...['overdue','pendingTeacher','supportRequests','lastUpdate'].map(k=>t.status==='ready'?t[k]??'':'')])].map(r=>r.map(cell).join(',')).join('\r\n');}
 return {select,summarize,render,csv,impactCycle,cycleStage,cycleMarkup};
});

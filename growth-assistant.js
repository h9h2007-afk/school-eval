// Deterministic, read-only school planning assistant based on scoped, saved signals.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.GrowthAssistant=api;})(typeof globalThis==='object'?globalThis:this,function(){
 const TOPICS={
  c_duties:['تنظيم الواجبات والمسؤوليات','مراجعة نموذج متابعة المهام وتطبيقه','مقارنة الالتزام بالمواعيد قبل التطبيق وبعده'],
  c_plc:['تفعيل مجتمعات التعلم المهنية','جلسة دراسة ممارسة ومخرجات قابلة للتطبيق','توثيق تطبيق الممارسة وأثرها'],
  c_parents:['الشراكة والتواصل مع أولياء الأمور','تصميم نموذج تواصل مهني ومراجعته','عينات تواصل مأذونة ومؤشر الاستجابة والمتابعة'],
  c_strategies:['استراتيجيات التدريس والتعلم النشط','تجريب استراتيجية مناسبة ثم زيارة صفية تبادلية','مقارنة مشاركة المتعلمين وفهمهم قبل التطبيق وبعده'],
  c_improve_results:['تحسين نواتج التعلم والتدخل العلاجي','تحليل مهارة وتصميم تدخل علاجي قصير','مقارنة نتائج قياسين متكافئين قبل التدخل وبعده'],
  c_lesson_plan:['التخطيط للتعلم وتصميم الدروس','مراجعة خطة درس وتطبيق تحسين في الدرس التالي','مراجعة الخطط وأدلة تحقق أهداف التعلم'],
  c_tech:['التقنية التعليمية ذات الأثر','اختيار أداة رقمية مناسبة وتجريب نشاط تعلّم','قياس تحقق الهدف والتغذية الراجعة بعد التجريب'],
  c_environment:['بيئة تعلم داعمة وشاملة','ملاحظة البيئة وتطبيق تهيئة داعمة','قائمة ملاحظة قبل التهيئة وبعدها ومؤشر المشاركة'],
  c_classroom_mgmt:['الإدارة الصفية والانضباط الإيجابي','زيارة تبادلية لتجريب روتين صفي واضح','مقارنة وقت التعلم والانضباط قبل التطبيق وبعده'],
  c_analysis:['تحليل النتائج وتشخيص مستويات المتعلمين','مجتمع تعلم لتحليل نتائج مجهّلة وتصميم تدخل','توثيق قرار تعليمي ومقارنة أثر التدخل'],
  c_assessment:['تنويع التقويم البنائي وأدوات القياس','تصميم أداة تقويم ومراجعتها وتطبيقها','مراجعة جودة الأداة ونتائجها وأثرها على التدريس']
 };
 const LABEL={approved:'خطة معتمدة',documented:'مراجعة موثقة تنتظر الاعتماد',draft:'درجة مدخلة لم تعتمد',cached:'ملاحظة استرشادية أولية من قراءة محفوظة'};
 const REASON={followup:'أثر يحتاج متابعة',support:'طلب دعم غير مراجع',overdue:'هدف تجاوز موعده',target:'مستهدف نمو متفق عليه',draft_need:'محور مقترح من تقييم غير معتمد',cached_need:'محور مقترح من قراءة محفوظة'};
 const h=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
 const n=v=>new Intl.NumberFormat('ar-SA').format(v);
 const validSubject=v=>v&&!['غير محدد','غير معروف','—','-'].includes(v);
 function build(rows,allRows=rows){
  const groups=new Map(),seen=new Set();
  for(const t of rows){
   if(!t.teacherId||['duplicate','year_unknown'].includes(t.status))continue;
   for(const s of t.signals||[]){
    if(!TOPICS[s.id]||!LABEL[s.source]||!Array.isArray(s.reasons)||!s.reasons.length||s.reasons.some(r=>!REASON[r]))continue;
    if((s.source==='approved')!==(t.status==='ready'))continue;
    const kind=s.source==='approved'?'approved':s.source==='documented'?'documented':'preliminary';
    const unique=JSON.stringify([t.teacherId,s.id,kind]);if(seen.has(unique))continue;seen.add(unique);
    const key=s.id+'|'+kind,g=groups.get(key)||{id:s.id,kind,members:[],reasons:new Set()};g.members.push({id:t.teacherId,name:t.name,subject:t.subject,reviewer:t.reviewer,source:s.source,reasons:s.reasons});s.reasons.forEach(r=>g.reasons.add(r));groups.set(key,g);
   }
  }
  return [...groups.values()].map(g=>{
   const [topic,practice,indicator]=TOPICS[g.id],members=g.members.sort((a,b)=>a.name.localeCompare(b.name,'ar')),reasons=[...g.reasons],subjects=[...new Set(members.map(t=>t.subject).filter(validSubject))],urgent=g.kind==='approved'&&reasons.some(r=>['followup','support','overdue'].includes(r));
   const excluded=new Set(members.map(m=>m.id));
   // Mentors need verified, successful practice and observed impact on this criterion,
   // current approved plan, same known subject; never rank or assign automatically.
   const mentors=g.kind==='approved'?allRows.filter(t=>t.status==='ready'&&!excluded.has(t.teacherId)&&subjects.includes(t.subject)&&t.mentorCriteria?.includes(g.id)).map(t=>({name:t.name,subject:t.subject})).sort((a,b)=>a.name.localeCompare(b.name,'ar')):[];
   const leaders=[...new Set(members.map(t=>t.reviewer).filter(Boolean))];
   return {id:g.id,kind:g.kind,topic,practice,indicator,members,reasons,subjects,mentors,leaders,urgent,window:urgent?'خلال أسبوعين':g.kind==='approved'?'خلال ٤–٦ أسابيع':'بعد المراجعة والاعتماد',format:members.length>1?'مجتمع تعلم مهني + تطبيق وزيارات تبادلية':'دعم فردي + زيارة تبادلية مقترحة',training:'لقاء تدريبي قصير في '+topic+'، ثم تعلم ذاتي مرتبط بالتطبيق',peer:members.length>1?'مجتمع تعلم مهني حسب التخصص، تبادل نموذج تطبيقي وزيارة بموافقة الزملاء':'زيارة تبادلية مع زميل مناسب يحدده المقوّم',measure:'خط أساس قبل التنفيذ ثم '+indicator+'، ومناقشة النتيجة مع المقوّم'};
  }).sort((a,b)=>Number(b.urgent)-Number(a.urgent)||['approved','documented','preliminary'].indexOf(a.kind)-['approved','documented','preliminary'].indexOf(b.kind)||b.members.length-a.members.length||a.id.localeCompare(b.id));
 }
 const kindLabel={approved:'من خطة معتمدة',documented:'موثّق — ينتظر الاعتماد',preliminary:'مقترح للمناقشة فقط'};
 function render(rows,allRows=rows){
  const plans=build(rows,allRows),confirmed=plans.filter(p=>p.kind==='approved'),pending=plans.filter(p=>p.kind!=='approved'),members=new Set(plans.flatMap(p=>p.members.map(m=>m.id)));
  return '<section class="card growth-assistant" id="growthAssistant"><div class="growth-heading"><div><h3>المساعد الذكي للتطوير المهني</h3><p>مقترحات مبنية على الاحتياجات المحفوظة، دون أي تعديل للدرجات أو تكليف آلي للمعلمين.</p></div><button class="secondary-button" data-growth-action="assistant-export" '+(plans.length?'':'disabled')+'>تصدير مسودة البرامج CSV</button></div><div class="assistant-summary"><span><strong>'+n(confirmed.length)+'</strong> موضوع معتمد المصدر</span><span><strong>'+n(pending.length)+'</strong> موضوع للمراجعة</span><span><strong>'+n(members.size)+'</strong> معلم ضمن المقترحات</span></div><p class="assistant-note">المصادر: مستهدفات المراجعة، متابعة الأثر، طلبات الدعم، التأخر، أو تقييم/قراءة محفوظة تحتاج مناقشة. غياب الشواهد أو الدرجة لا يعني ضعف الأداء. المقترحات غير المعتمدة لا تُعد احتياجًا مثبتًا.</p>'+(!plans.length?'<p>لا توجد احتياجات محددة في البيانات الحالية. استكمل الحوار المهني مع المعلمين؛ لن تُنشأ برامج افتراضية للمدرسة.</p>':plans.map(p=>'<details class="assistant-program"><summary><strong>'+h(p.topic)+'</strong><span class="assistant-tag '+(p.kind==='approved'?'assistant-confirmed':'')+'">'+h(kindLabel[p.kind])+'</span><span>'+n(p.members.length)+' معلم · '+h(p.urgent?'أولوية متابعة':p.window)+'</span></summary><div class="assistant-program-body"><p><strong>مبرر الاقتراح:</strong> '+h(p.reasons.map(r=>REASON[r]).join('، '))+'</p><p><strong>شكل البرنامج:</strong> '+h(p.format)+'</p><p><strong>التخصصات:</strong> '+h(p.subjects.join('، ')||'تحتاج استكمال بيانات التخصص')+'</p><div class="assistant-methods"><div><strong>٧٠٪ تطبيق</strong><p>'+h(p.practice)+'</p></div><div><strong>٢٠٪ تبادل الخبرات</strong><p>'+h(p.peer)+'</p></div><div><strong>١٠٪ تدريب</strong><p>'+h(p.training)+'</p></div></div><p><strong>قياس الأثر:</strong> '+h(p.measure)+'</p><p><strong>مسؤول التنسيق المقترح:</strong> '+h(p.leaders.join('، ')||'إدارة المدرسة')+' · التوقيت: '+h(p.window)+'</p><details><summary>المعلمون المستهدفون للمناقشة ('+n(p.members.length)+')</summary><ul>'+p.members.map(m=>'<li>'+h(m.name)+' · '+h(m.subject||'غير محدد')+' · '+h(LABEL[m.source])+' · '+h(m.reasons.map(r=>REASON[r]).join('، '))+'</li>').join('')+'</ul></details>'+(p.kind==='approved'?'<button class="secondary-button" data-learning-suggest="'+h(p.id)+'">تحويل إلى برنامج مهني</button><p><strong>زملاء محتملون للزيارة (بموافقتهم):</strong> '+(p.mentors.length?p.mentors.map(m=>h(m.name)+' ('+h(m.subject)+')').join('، '):'لم يثبت بعد زميل ذو ممارسة وأثر موثقين في التخصص نفسه؛ يختار المقوّم زميلًا مناسبًا بعد التحقق.')+'</p>':'<p class="assistant-note">يُعرض هذا الموضوع في جلسة الحوار فقط. لا تُباشر أنشطة أو تكليفات بناءً عليه قبل المراجعة والاعتماد.</p>')+'</div></details>').join(''))+'</section>';
 }
 const cell=v=>{let s=String(v??'');if(/^[\s]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 function csv(rows,allRows=rows){const heads=['الموضوع','حالة المصدر','المعلمون المقترحون','التخصصات','مبررات الاقتراح','نوع البرنامج','٧٠٪ تطبيق','٢٠٪ تبادل الخبرات','١٠٪ تدريب','قياس الأثر','المسؤول المقترح','الموعد المقترح','زملاء محتملون'];return '\uFEFF'+[heads,...build(rows,allRows).map(p=>[p.topic,kindLabel[p.kind],p.members.map(m=>m.name).join('؛ '),p.subjects.join('؛ '),p.reasons.map(r=>REASON[r]).join('؛ '),p.format,p.practice,p.peer,p.training,p.measure,p.leaders.join('؛ '),p.window,p.mentors.map(m=>m.name).join('؛ ')])].map(r=>r.map(cell).join(',')).join('\r\n');}
 return {build,render,csv};
});

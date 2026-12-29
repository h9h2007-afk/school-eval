/* Shared, offline-safe teacher-review planning and report presentation. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TeacherReviewUI=api;})(typeof window==='undefined'?this:window,function(){
'use strict';
const score=v=>Number.isInteger(Number(v))&&Number(v)>=1&&Number(v)<=5?Number(v):null;
const eligible=r=>!!r&&(!r.modelKey||r.modelKey==='teacher')&&(!r.stage||r.stage==='midyear');
const normalized=r=>({...r,modelKey:r?.modelKey||'teacher',stage:r?.stage||'midyear'});
const clean=(v,n=4000)=>typeof v==='string'?v.slice(0,n):'';
const subjectProfile=s=>{
 const name=clean(s,120).trim();
 if(/فيزياء|فيزيائ|physics/i.test(name))return {name:'الفيزياء',activity:'التجارب المعملية والمحاكاة الفيزيائية',assessment:'المسائل المفاهيمية والعملية',skills:'المهارات والمفاهيم الفيزيائية'};
 if(/كيمياء|كيميائ|chemistry/i.test(name))return {name:'الكيمياء',activity:'التجارب الكيميائية المأمونة والنمذجة الجزيئية',assessment:'المسائل والتطبيقات والتفسير الكيميائي',skills:'المفاهيم والمهارات الكيميائية'};
 if(/أحياء|احياء|biology/i.test(name))return {name:'الأحياء',activity:'الملاحظة العلمية والنماذج الحيوية والاستقصاء',assessment:'تفسير الظواهر والرسوم الحيوية',skills:'مهارات الاستقصاء والمفاهيم الحيوية'};
 if(/رياضيات|رياضى|math/i.test(name))return {name:'الرياضيات',activity:'حل المشكلات والتمثيل البصري والتبرير الرياضي',assessment:'المسائل التطبيقية والاستدلال الرياضي',skills:'المفاهيم والمهارات الرياضية'};
 if(/انجليزي|إنجليزي|english/i.test(name))return {name:'اللغة الإنجليزية',activity:'المحادثة والقراءة والكتابة في مواقف تواصلية',assessment:'مهام الاستماع والتحدث والقراءة والكتابة',skills:'مهارات التواصل اللغوي'};
 if(/عربي|لغتي|Arabic/i.test(name))return {name:'اللغة العربية',activity:'القراءة النقدية والتعبير والحوار',assessment:'الفهم القرائي والتعبير والتحليل اللغوي',skills:'المهارات اللغوية'};
 if(/حاسب|رقمي|تقنية معلومات|computer/i.test(name))return {name:'التقنية الرقمية',activity:'مشروعات رقمية قصيرة وحل المشكلات عمليًا',assessment:'مهام تطبيقية ومنتجات رقمية',skills:'المهارات الرقمية'};
 if(/إسلام|اسلام|قرآن|توحيد|فقه|حديث/i.test(name))return {name:'الدراسات الإسلامية',activity:'تطبيق المفاهيم على مواقف تربوية وحوار منظم',assessment:'فهم المفاهيم وتطبيقها في مواقف مناسبة',skills:'المفاهيم والقيم المستهدفة'};
 if(/اجتماعي|جغراف|تاريخ|وطني/i.test(name))return {name:'الدراسات الاجتماعية',activity:'تحليل المصادر والخرائط والمقارنة التاريخية',assessment:'تفسير الأدلة والخرائط والمواقف',skills:'مهارات التحليل والاستدلال'};
 return {name:name||'المادة الدراسية',activity:'أنشطة تطبيقية ملائمة لأهداف المادة',assessment:'مهام تقويم مرتبطة بأهداف المادة',skills:'المهارات المستهدفة في المادة'};
};
const impact={c_analysis:3,c_assessment:3,c_strategies:3,c_improve_results:3,c_lesson_plan:2,c_tech:1,c_environment:1};
function sortedPlan(rows){return [...rows].sort((a,b)=>(a.score??6)-(b.score??6)||(impact[b.id]||0)-(impact[a.id]||0)||b.weight-a.weight);}
function priorities(rows){const sorted=sortedPlan(rows).filter(x=>x.score!=null&&x.score<5),low=sorted.filter(x=>x.score<=2).length;return (sorted.length?sorted.slice(0,Math.min(5,Math.max(3,low))):sortedPlan(rows).filter(x=>x.score===5).slice(0,1)).map(x=>x.id);}
function pastReadings(r,id){const a=r?.aiAnalyses?.[id],files=r?.attachments?.[id];if(!Array.isArray(files)||!files.length||!Array.isArray(a?.results)||a.totalEvidence!==files.length||a.results.length!==files.length||a.results.some((x,i)=>x?.name!==(files[i]?.name||('شاهد '+(i+1)))))return '';return a.results.filter(x=>x?.ok===true&&x.visual===true&&typeof x.summary==='string').map(x=>clean(x.summary,2400)).join(' ').slice(0,16000);}
function specific(r,id,g){
 const p=subjectProfile(r?.subject),saved=pastReadings(r,id),has=re=>re.test(saved);
 let [practice,peer,training,indicator]=g||[];
 const shared='فريق تخصص '+p.name;
 switch(id){
 case 'c_duties':practice='مراجعة الالتزامات الأسبوعية المرتبطة بتدريس '+p.name+' وتوثيق إنجاز المهام في موعدها.';indicator='سجل متابعة أسبوعي للمهام المنجزة في موعدها خلال فترة المتابعة.';break;
 case 'c_plc':practice='تقديم تجربة تعليمية أو نموذج نشاط من '+p.name+' وتطبيق تحسين مستفاد من الفريق.';peer=has(/زيارة تبادلية|تبادل الخبرات|تشارك/)?'البناء على الزيارات التبادلية والتعاون الموثقين في القراءات السابقة؛ عقد لقاء متابعة مع '+shared+'.':'لقاء تبادل خبرة مع '+shared+' ومراجعة أثر التطبيق.';indicator='نموذجان: مشاركة مهنية موثقة وتطبيق تحسين بناءً على التغذية الراجعة.';break;
 case 'c_parents':practice='متابعة تقدم المتعلمين في '+p.name+' عبر قنوات التواصل المعتمدة، وتحديد خطوة دعم قابلة للمتابعة.';peer='مراجعة نموذج تواصل تربوي مع المقوّم أو الموجه الطلابي.';indicator='سجل متابعة مجهّل يوضح الإجراء والاستجابة، دون إظهار بيانات الطلاب في التقرير.';break;
 case 'c_strategies':practice=has(/تجارب معملية|تجارب مختبرية|استقصاء|مختبر/)?'البناء على النشاط العملي الوارد في القراءة المحفوظة: تطبيق '+p.activity+' في درسين مختلفين، ومقارنة فهم المتعلمين.':'تطبيق '+p.activity+' في درسين مختلفين، ومقارنة فهم المتعلمين.';peer='زيارة تبادلية مع '+shared+' لمراجعة ملاءمة الاستراتيجية ونتائجها.';training='تعلم منظم في استراتيجيات تدريس '+p.name+' والتعليم المتمايز.';indicator='درسان موثقان وقياس قبلي وبعدي متكافئ؛ يحدد المعلم والمقوّم مستوى التحسن المستهدف بعد قياس خط الأساس.';break;
 case 'c_improve_results':practice=(has(/خطة علاجية|خطط علاجية|قياس بعدي|قياس الأثر/)?'البناء على ما ورد في القراءات المحفوظة عن الخطط العلاجية: ':'')+'تشخيص مهارة من '+p.skills+'، وتنفيذ تدخل وقياس قبلي وبعدي متكافئ.';peer='مراجعة التدخل مع '+shared+' وتبادل أنشطة علاجية.';training='تعلم منظم في التدخلات التعليمية وقياس أثرها في '+p.name+'.';indicator='مقارنة نسبة الإتقان قبل التدخل وبعده لعينة متكافئة ومجهّلة؛ يحدد المستهدف بعد قياس خط الأساس.';break;
 case 'c_lesson_plan':practice='تطوير خطتين في '+p.name+' بأهداف قابلة للقياس، وأنشطة متمايزة وتقويم بنائي.';peer='مراجعة الخطتين مع '+shared+' وتوثيق تعديل واحد بناءً على الملاحظات.';indicator='خطتان مؤرختان تربطان الهدف والنشاط والتقويم، مع ملاحظة تنفيذ لكل خطة.';break;
 case 'c_tech':practice=has(/phet|محاكاة|برنامج محاكاة/i)?'البناء على المحاكاة المذكورة في القراءة المحفوظة: توظيف محاكاة رقمية مناسبة لهدف في '+p.name+' ثم قياس الفهم.':'توظيف وسيلة رقمية ملائمة لهدف من '+p.name+' وقياس الفهم قبل استخدامها وبعده.';peer='عرض تجربة رقمية على '+shared+' ومراجعة ملاءمتها للهدف.';indicator='نشاطان رقميان مرتبطان بهدف تعليمي، ومؤشر فهم قبل التطبيق وبعده.';break;
 case 'c_environment':practice='تهيئة بيئة داعمة لتعلم '+p.name+' من خلال نشاط متمايز، ثم رصد المشاركة والفهم؛ لا يُفترض أثر من التخطيط وحده.';peer='مراجعة التهيئة مع المقوّم أو زميل من '+shared+'.';indicator='ملاحظة صفية قبل وبعد التهيئة ومؤشر مشاركة؛ الاتفاق على هدف مناسب بعد القياس.';break;
 case 'c_classroom_mgmt':practice='تطبيق روتين صفي واضح خلال أنشطة '+p.name+' ومتابعة وقت التعلم والانضباط.';peer='زيارة تبادلية ومناقشة روتين إدارة النشاط.';indicator='ملاحظتان صفيتان موثقتان حول وقت التعلم والالتزام بالروتين.';break;
 case 'c_analysis':practice=(has(/تحليل نتائج|تحليل.*اختبار|تشخيص/)?'البناء على تحليل النتائج الوارد في القراءات المحفوظة: ':'')+'تحليل نتائج أداة تقويم في '+p.name+'، تصنيف فجوات '+p.skills+'، وتنفيذ قرار علاجي موثق.';peer='مراجعة جدول التحليل وخطة التدخل مع '+shared+'.';training='تعلم منظم في تحليل نتائج التقويم وتفسير البيانات التعليمية.';indicator='جدول تحليل مجهّل، قرار علاجي واحد على الأقل لكل مهارة ذات أولوية، ومتابعة الأثر بقياس لاحق.';break;
 case 'c_assessment':practice='تصميم أداتين متنوعتين تشملان '+p.assessment+' وربطهما بالأهداف والتغذية الراجعة.';peer='مراجعة الأداتين ومعايير التصحيح مع '+shared+'.';training='تعلم منظم في التقويم البنائي وتصميم أدوات '+p.name+'.';indicator='أداتان موثقتان، تغطية الأهداف المستهدفة، ومقارنة الإتقان بعد التغذية الراجعة.';break;
 }
 return {practice:practice||'',peer:peer||'',training:training||'',indicator:indicator||'',support:'المعلم ينفّذ؛ المقوّم يتابع؛ المدرسة توفر الدعم'};
}
function plan(r,criteria,guidance,day){
 const rows=criteria.map(c=>({id:c.id,title:c.title,weight:c.weight,score:score(r.scores?.[c.id])}));
 const ids=priorities(rows);
 return rows.map(x=>{const n=ids.includes(x.id)?42:84,d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return {...x,target:x.score==null?null:Math.min(5,x.score+1),due:Number.isFinite(+d)?d.toISOString().slice(0,10):'',...specific(r,x.id,guidance[x.id])};});
}
const ar=v=>String(v??'').replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
function fmt(v){if(!v)return 'لم يحدد بعد';try{return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{dateStyle:'long',timeZone:'Asia/Riyadh'}).format(new Date(v.length===10?v+'T12:00:00Z':v));}catch{return ar(v);}}
function render(container,r,{draft=false,print=false}={}){
 const doc=container.ownerDocument;
 const add=(parent,tag,txt,cls)=>{const e=doc.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;parent.append(e);return e;};
 container.replaceChildren();container.hidden=false;container.classList.add('teacher-review-view');
 if(draft)add(container,'p','معاينة داخلية قبل الاعتماد — مسودة للنقاش مع المعلم. ليست نسخة صالحة للمشاركة أو إصدار رابط QR.','tr-warning');
 const meta=add(container,'div',undefined,'tr-meta');
 for(const [label,value] of [['اسم المعلم',r.name],['التخصص',r.subject],['العام الدراسي',ar(r.academicYear)],['جلسة المراجعة',draft&&!r.meetingDate?'بانتظار المراجعة':fmt(r.meetingDate)],['المقوّم',r.reviewer],['اعتماد المدير',draft?'لم يعتمد':(r.approvedBy||'')+' — '+fmt(r.approvedAt)]]){const b=add(meta,'div');add(b,'small',label);add(b,'strong',value||'لم يحدد');}
 const rows=Array.isArray(r.plan)?r.plan:[],rated=rows.filter(p=>score(p.score)!=null).length;
 const k=add(container,'div',undefined,'tr-kpis');for(const [label,value] of [['الدرجة الرسمية المدخلة',rated===11&&Number.isFinite(r.weighted)?ar(r.weighted.toFixed(2))+' من ٥':'غير مكتملة'],['المعايير المقيمة',ar(rated)+' / ١١'],['حالة التقرير',draft?'مسودة غير معتمدة':'معتمد بعد المراجعة']]){const b=add(k,'div');add(b,'small',label);add(b,'strong',value);}
 add(container,'h2','نتائج المعايير الرسمية');
 const grid=add(container,'div',undefined,'tr-criteria');for(const p of rows){const b=add(grid,'div',undefined,'tr-criterion');add(b,'strong',p.title);add(b,'small','الوزن '+ar(p.weight)+'٪');add(b,'span','الدرجة المسجلة '+(p.score==null?'غير محدد':ar(p.score)+' من ٥'));}
 add(container,'h2','محضر المناقشة والتغذية الراجعة');for(const [label,key] of [['نقاط القوة','strengths'],['فرص التحسين','improvements'],['التوصيات','recommendations'],['ملاحظات المعلم','teacherFeedback'],['الدعم المدرسي','schoolSupport']]){const b=add(container,'div',undefined,'tr-note');add(b,'h3',label);add(b,'p',r.notes?.[key]||(draft?'يُدوّن أثناء المراجعة مع المعلم':'لم تدوّن ملاحظات إضافية'));}
 add(container,'h2','نموذج خطة التطوير الفردية ٧٠–٢٠–١٠');
 add(container,'p','الدليل الإرشادي لإدارة الأداء الوظيفي لشاغلي الوظائف التعليمية — الإصدار الثاني، ص ٦٧–٦٨.','tr-target');
 const dates=add(container,'div',undefined,'tr-meta');
 const end=rows.map(x=>x.due).filter(Boolean).sort().at(-1)||'';
 for(const [label,value] of [['الجهة','مدرسة كعب بن عمرو الثانوية'],['تاريخ بداية الخطة',r.meetingDate?fmt(r.meetingDate):'يحدد بالاتفاق'],['تاريخ نهاية الخطة',draft&&!r.meetingDate?'يحدد بالاتفاق':fmt(end)],['الداعم الرئيسي',r.reviewer||'يحدد أثناء الجلسة']]){const b=add(dates,'div');add(b,'small',label);add(b,'strong',value);}
 const bar=add(container,'div',undefined,'tr-plan-bar');for(const [label,cls] of [['٧٠٪ التجارب والخبرات','tr-70'],['٢٠٪ التعلم من الآخرين','tr-20'],['١٠٪ التعلم المباشر','tr-10']])add(bar,'span',label,cls);
 const first=priorities(rows),ordered=sortedPlan(rows);
 function block(p,secondary=false){const b=add(container,'section',undefined,'tr-plan'+(secondary?' tr-plan-secondary':''));add(b,'h3',p.title);add(b,'p','الهدف التطويري: '+(p.score===5?'استدامة التميز في ':'النمو في ')+p.title,'tr-target');add(b,'p','خط الأساس: '+(p.score==null?'غير محدد':ar(p.score)+'/٥')+' · المستهدف: '+(p.target==null?'غير محدد':ar(p.target)+'/٥')+' · تاريخ الانتهاء من الهدف: '+(draft&&!r.meetingDate?'يحدد بالاتفاق':fmt(p.due)),'tr-target');for(const [label,key] of [['٧٠٪ التعلم من التجارب والخبرات','practice'],['٢٠٪ التعلم من الآخرين','peer'],['١٠٪ التعلم المباشر','training'],['معايير النجاح وقياس الأثر','indicator'],['الداعم الرئيسي والمتابعة','support']]){const part=add(b,'div',undefined,'tr-plan-item');add(part,'strong',label);add(part,'p',p[key]||'يُتفق عليه خلال جلسة المراجعة');}}
 if(first.length){add(container,'h3','أولويات التطوير قصيرة المدى');add(container,'p','أولويات مبنية على الدرجات المسجلة وأثرها في التعلم؛ تُراجع المواعيد والمستهدفات مع المعلم.');ordered.filter(p=>first.includes(p.id)).forEach(p=>block(p));}
 add(container,'h3','خطة النمو المهني لبقية المعايير');add(container,'p','متابعة واستدامة الممارسات خلال الفترة المتفق عليها، دون اعتبار نقص الشاهد حكمًا على الأداء.');ordered.filter(p=>!first.includes(p.id)).forEach(p=>block(p,true));
 add(container,'h2','الإقرار والاعتماد');add(container,'p',draft?'لا يتم الاعتماد قبل مناقشة النتائج والخطة مع المعلم وتوثيق اطلاع المعلم والمقوّم.':'وثّق المقوّم جلسة المراجعة مع المعلم قبل اعتماد مدير المدرسة. '+(r.acknowledgment||''));
 if(print){const b=add(container,'button','طباعة / حفظ PDF','tr-print');b.addEventListener('click',()=>window.print());}
 add(container,'footer',(draft?'مسودة داخلية — ':'نسخة المعلم الخاصة — ')+'مدرسة كعب بن عمرو الثانوية · جميع الحقوق محفوظة © 2027 — وكيل شؤون الطلاب: أ/ حسن بن طالب آل هاشم');
}
return {eligible,normalized,subjectProfile,priorities,plan,render,pastReadings};
});

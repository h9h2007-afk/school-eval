const crypto=require('node:crypto');
const {CRITERIA,normalizeYear,safeEqual}=require('./leadership-scope.cjs');
const REPORT_DEVELOPMENT_GUIDANCE={
      c_duties:['مراجعة سجل الواجبات والمواعيد وتوثيق إجراء تحسين واحد أسبوعيًا.','مقارنة أسلوب تنظيم الواجبات مع زميل وتبادل نموذج متابعة.','قراءة دليل المسؤوليات الوظيفية والتخطيط الأسبوعي.','سجل الالتزام بالمهام ومواعيد تنفيذها وملاحظات المقوّم.'],
      c_plc:['المشاركة في مجتمع تعلم مهني مرتبط بتحدٍ فعلي وتوثيق أثر التطبيق.','عرض ممارسة على زميل وتلقي ملاحظة قابلة للتنفيذ.','اختيار مادة تدريبية في مجتمعات التعلم المهنية.','محاضر المشاركة ومخرج مهني مطبق وتقييم أثره.'],
      c_parents:['تنظيم تواصل مناسب لا يتضمن بيانات غير لازمة، وتوثيق الإجراء والمتابعة.','تبادل نماذج تواصل مع زميل ومراجعتها مع المقوّم.','مراجعة الأساليب المهنية للتواصل مع الأسرة.','عينات تواصل مأذونة، استجابات، وإجراءات متابعة قابلة للرصد.'],
      c_strategies:['تجريب استراتيجيتين مناسبتين لأهداف التعلم ومقارنة استجابات المتعلمين.','زيارة تبادلية ومناقشة أثر الاستراتيجية في التعلم.','مادة تدريبية حول التعليم المتمايز واستراتيجيات التعلم.','نماذج خطط تعلم وأدلة مشاركة وفهم قبل التدخل وبعده.'],
      c_improve_results:['تشخيص مهارة متعثرة، تنفيذ تدخل مناسب وقياس التغير من اختبارين متكافئين.','مراجعة الخطة العلاجية مع فريق المادة أو المقوّم.','قراءة أو تدريب في التدخلات التعليمية وقياس أثرها.','نسبة تحقق الهدف في القياس القبلي والبعدي من عينة قابلة للمقارنة.'],
      c_lesson_plan:['تطوير خطة درس مرتبطة بأهداف قابلة للقياس وتقويم بنائي ومراعاة الفروق.','مراجعة خطتين مع زميل وتطبيق الملاحظات.','التعلم الذاتي في تصميم التعلم والتخطيط العكسي.','خطط مؤرخة، ملاحظات التنفيذ، ونتائج التقويم المرتبطة بالأهداف.'],
      c_tech:['اختيار وسيلة رقمية تحقق هدفًا تعليميًا محددًا وتوثيق أثرها.','عرض تجربة توظيف الوسيلة على زميل وتبادل تحسينات.','تدريب قصير حول التقنية التعليمية الآمنة والمناسبة.','نماذج أنشطة رقمية وأدلة تحقق الهدف وتغذية راجعة.'],
      c_environment:['تحديد عائق في بيئة التعلم وتطبيق تهيئة داعمة تراعي احتياجات المتعلمين.','مراجعة البيئة مع زميل أو المقوّم وتوثيق التحسين.','قراءة في البيئات التعليمية الداعمة والشاملة.','قائمة ملاحظة قبل وبعد التهيئة ومؤشر المشاركة.'],
      c_classroom_mgmt:['تطبيق روتين صفي واضح ومتابعة الانضباط ووقت التعلم.','زيارة تبادلية ومراجعة استراتيجية إدارة صفية.','مادة تدريبية في إدارة الصف وتعزيز السلوك الإيجابي.','سجل ملاحظة روتين الصف والانضباط ووقت التعلم الفعلي.'],
      c_analysis:['تحليل نتائج أداة تقويم، وتصنيف الاحتياجات، واتخاذ قرار تعليمي موثق.','مراجعة قراءة النتائج مع فريق المادة.','التعلم الذاتي في تحليل البيانات التعليمية.','جدول تحليل مجهّل، قرار علاجي، ومتابعة تحقق التحسن.'],
      c_assessment:['تنويع أدوات التقويم وربطها بالأهداف وتحليل النتائج لتعديل التدريس.','مراجعة أداة تقويم ومعايير تصحيحها مع زميل.','تدريب في التقويم البنائي وتصميم أدوات القياس.','أدوات تقويم متنوعة ونتائجها وملاحظات التحسين.']
    };;
const err=(message,status=409)=>Object.assign(new Error(message),{status});
const text=(v,n=2000)=>typeof v==='string'?v.trim().slice(0,n):'';
const isMid=row=>row?.stage==='midyear'&&row?.model_key==='teacher';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(canonical(v??null))).digest('hex');
const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const grade=(r,id)=>Number.isInteger(r.scores?.[id])&&r.scores[id]>=1&&r.scores[id]<=5?r.scores[id]:null;
function digest(r){return hash([r.id,r.waedTeacherId,r.academicYear,r.name,r.subject,CRITERIA.map(([id])=>[id,grade(r,id),(r.attachments?.[id]||[]).map(f=>[f.evidenceId||'',f.name||'',f.sourceUrl||''])]),r.reportIdentity||{},['teacher','evaluator'].map(k=>{const s=r.reportSignatures?.[k];return s?[s.signer,s.fingerprint,hash(s.image),s.at]:null})])}
function signature(r,k,name){const s=r.reportSignatures?.[k];return s&&s.signer===name&&typeof s.fingerprint==='string'&&s.fingerprint.length>0&&typeof s.image==='string'&&s.image.length<=500000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s.image)}
function prepare(row,body,session){
 if(!isMid(row)||!['draft','returned'].includes(row.workflow_status))throw err('جلسة المراجعة متاحة للمسودة أو السجل المعاد فقط.');
 const r=row.record_json||{},i=r.reportIdentity||{};
 if(!r.waedTeacherId||!normalizeYear(r.academicYear)||!CRITERIA.every(([id])=>grade(r,id)!==null))throw err('اربط السجل بالمعلم والعام وأكمل الدرجات الرسمية الأحد عشر.');
 if(!text(i.evaluatorName)||i.evaluatorName!==session.name||!signature(r,'teacher',r.name)||!signature(r,'evaluator',i.evaluatorName)||r.reportSignatures.teacher.fingerprint!==r.reportSignatures.evaluator.fingerprint)throw err('يلزم توقيع المعلم والمقوّم الحالي على النسخة نفسها، وتطابق اسم المقوّم مع حساب الدخول.');
 if(body.acknowledged!==true||!date(body.meetingDate)||body.meetingDate>today())throw err('وثّق تاريخ جلسة تمت بالفعل وأكد الاطلاع والمناقشة مع المعلم.');
 const notes={strengths:text(body.notes?.strengths),improvements:text(body.notes?.improvements),recommendations:text(body.notes?.recommendations),teacherFeedback:text(body.notes?.teacherFeedback),schoolSupport:text(body.notes?.schoolSupport)};
 if(!notes.strengths||!notes.improvements||!notes.recommendations||!notes.schoolSupport)throw err('أكمل نقاط القوة وفرص التحسين والتوصيات والدعم المدرسي.');
 const plan=CRITERIA.map(([id,title,weight])=>{
  const p=body.plan?.[id]||{},score=grade(r,id),target=Number(p.target),due=p.due;
  if(!Number.isInteger(target)||target<score||target>5||!date(due)||due<=body.meetingDate)throw err('تحقق من المستوى المستهدف وتاريخ المتابعة: '+title);
  const d={id,title,weight,score,target,due,practice:text(p.practice,600),peer:text(p.peer,600),training:text(p.training,600),indicator:text(p.indicator,600),support:text(p.support,300)};
  if(!d.practice||!d.peer||!d.training||!d.indicator||!d.support)throw err('أكمل أنشطة ومؤشر ومسؤول متابعة: '+title);
  return d;
 });
 return {schema:1,digest:digest(r),meetingDate:body.meetingDate,acknowledged:true,reviewer:session.name,role:session.role,notes,plan,documentedAt:new Date().toISOString()};
}
function valid(row){const s=row.record_json?.reviewSession;return !!(isMid(row)&&s?.schema===1&&s.acknowledged===true&&s.digest===digest(row.record_json)&&s.plan?.length===11)}
function transition(row,to){if(!isMid(row))return;const from=row.workflow_status;if(to==='submitted'&&(!['draft','returned'].includes(from)||!valid(row)))throw err('وثّق جلسة المراجعة الحالية أولًا ثم أرسل للاعتماد.');if(to==='approved'&&(from!=='submitted'||!valid(row)))throw err('لا يعتمد التقرير قبل المراجعة مع المعلم والإرسال للاعتماد.');if(!({draft:['submitted','returned','approved'],returned:['submitted'],submitted:['draft','returned'],approved:['submitted']}[to]||[]).includes(from))throw err('الانتقال غير متاح من الحالة الحالية.');}
function release(r){return {schema:1,nonce:crypto.randomBytes(24).toString('base64url'),digest:r.reviewSession.digest}}
function credentials(row,secret){const rel=row.record_json?.teacherRelease;if(row.workflow_status!=='approved'||!valid(row)||rel?.schema!==1||rel.digest!==row.record_json.reviewSession.digest||!secret)return null;const derive=domain=>crypto.createHmac('sha256',secret).update(JSON.stringify([domain,row.id,rel.nonce,rel.digest])).digest('base64url');return {token:derive('teacher-report'),pin:derive('teacher-pin').slice(0,10)}}
function projection(row){const r=row.record_json,s=r.reviewSession;return {name:text(r.name,240),subject:text(r.subject,240),academicYear:text(r.academicYear,40),meetingDate:s.meetingDate,reviewer:text(s.reviewer,180),approvedBy:text(row.approved_by,180),approvedAt:text(row.approved_at,40),notes:Object.fromEntries(['strengths','improvements','recommendations','teacherFeedback','schoolSupport'].map(k=>[k,text(s.notes[k])])),plan:s.plan.map(p=>({id:p.id,title:p.title,weight:p.weight,score:p.score,target:p.target,due:p.due,practice:p.practice,peer:p.peer,training:p.training,indicator:p.indicator,support:p.support})),weighted:Number(CRITERIA.reduce((a,[id,,w])=>a+grade(r,id)*w/100,0).toFixed(2)),acknowledgment:'اطلاع ومناقشة، وليس بالضرورة موافقة على الدرجة.'}}
function access(row,secret,token,pin){const c=row&&credentials(row,secret);return !!(c&&safeEqual(c.token,token)&&safeEqual(c.pin,pin))}
module.exports={isMid,digest,prepare,valid,transition,release,credentials,projection,access,REPORT_DEVELOPMENT_GUIDANCE};

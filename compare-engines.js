(()=>{
'use strict';
function compare(r,c){
 const a=currentAnalysis(r,c), old=displayAdvisory(r,a,c),audit=fairnessAudit(r,a,c,old)
 const p=a&&cumulativeCompositeProof(a,c,advisoryContextMode(r)),s=a&&currentSemanticAssessment(a,c)
 const all=!!a?.results.length&&a.results.every(t=>t.ok===true&&t.visual===true)
 const facts=[3,4,5].map(level=>{
 const names=SCORE_REQUIREMENTS[c.id][level],l=p?.levels.find(t=>t.level===level)
 const verified=names.filter((name,i)=>l?.checks.some(k=>k.index===i+1&&k.typed!==false&&!k.reviewOnly&&k.supported!==false))
 return {level,citations:(l?.checks||[]).filter(k=>verified.includes(names[k.index-1])&&k.file&&k.quote).map(k=>({label:names[k.index-1],ref:k.file,quote:k.quote})),verified,missing:names.filter(n=>!verified.includes(n)),pass:!!l?.complete&&verified.length===names.length,review:l?.review?.length||0}
 })
 // Reuse only validated observations for low levels. Synonyms are discussion flags only.
 const low=[1,2].map(level=>({level,pass:p?.low?.score===level,descriptor:RUBRIC_SUMMARIES[c.id][level-1]}))
 const aliases=/على فترات متباعدة|بصورة متقطعة|بشكل متقطع|غير منتظم|بصورة محدودة|بشكل محدود|دون مبرر|بلا مبرر|غير كاف|محدود الفاعلية/
 const flag=a?.results.some(t=>t.visual&&t.ok&&aliases.test(t.summary||''))||false
 const conflict=p?.conflict||old?.duplicateEvidence||audit.locked
 const level=!all||conflict?null:[...low,...facts].reverse().find(t=>t.pass)?.level||null
 const why=!a||audit.status==='not_read'?audit.status:conflict?'review':!all?'partial':level?'complete':audit.opportunity?'advanced':old?.score?'incomplete':'insufficient'
 // A partial match is a discussion aid only. Never promote across levels by counting files.
 const suggestion=level??(!conflict&&all&&old?.score===4&&facts[1].verified.length>=2?4:
 !conflict&&all&&old?.score===3&&facts[0].verified.length>=1?3:null)
 return {suggestion,criterion:c.id,prior:old?.score||null,kind:old?.kind||'none',next:level,why,proposal:audit.providerProposal,opportunity:audit.opportunity,flag,low,facts}
}
const rules={
c_duties:['نفذ|انجز|ادي|التزم+المهام|المناوبه|حصص الانتظار|واجباته الوظيفيه','انتظم|التزم|يحافظ+مواعيد|وقت المحدد|دون تاخير'],
c_plc:['شارك|حضر+دوريا|بانتظام|اسبوعيا|شهريا+لقاءات|تعلم مهني|ورش','تبادل الخبرات مع|تشارك الخبرات مع|تبادل الممارسات مع|تعاون مع الزملاء في تبادل'],
c_parents:['تواصل المعلم|تواصل بانتظام|ارسل|تم التواصل|يتواصل المعلم+ولي الامر|اولياء الامور|الاسر+بانتظام|دوري|اسبوعيا|شهريا','ارسل|عرض|ناقش|زود+ولي الامر|اولياء الامور|الاسر+نتائج|مستوي التحصيل|تقدم ابنائهم|اداء ابنائهم'],
c_strategies:['طبق|وظف|استخدم+استراتيجيات متنوعه|طرق متنوعه+مناسبه|تتناسب|ملائمه','طبق|وظف|استخدم+استراتيجي|طرائق التدريس+بانتظام|كل اسبوع|بشكل دوري'],
c_improve_results:['قدم|نفذ|اعاد شرح|تم تنفيذ+دعم|حصص علاجيه|دروسا اضافيه|دروس تقويه|خطة علاجيه|خطه علاجيه+متعثر|ضعاف|منخفضي|دون المستوي','حدد|وضع|صاغ+اهداف|هدفا+رفع|تحسين|اتقان'],
c_lesson_plan:['تتضمن|تضمنت|تحتوي|حدد|تضمن+اهداف+واضحه|محدده|قابله للقياس','خطه|تخطيط|تحضير+راعت|تراعي|تنويع الانشطه حسب+الفروق الفرديه|مستويات الطلاب|مستويات المتعلمين','تغطي|لتغطيه|وزع|توزيع+محتوي المنهج|المحتوي التعليمي|كامل المنهج|جميع الوحدات'],
c_tech:['استخدم|وظف|فعل+تقني|منصه|محاكاه|ادوات رقميه+منتظم|يوميا|دوريا|كل درس','وسيله|محاكاه|تقنيه|اداه+تناسب|تتلاءم|ملائمه+محتوي|موضوع الدرس'],
c_environment:['هيا|وفر|اتيح+بيئه+تعزز الفهم|تدعم فهم|تيسر فهم','نفذ|قدم|وزع+انشطه|مهام+حسب مستويات|وفق احتياجات|تراعي الفروق'],
c_classroom_mgmt:['ادار|يدير+الصف+بفاعليه|بكفاءه','وجه|درب|الزم+طلاب|متعلمين+تطبيق|اتباع|التزام+قواعد|التعليمات الصفيه|القوانين'],
c_analysis:['تحليل|حلل|يحلل+نتائج|درجات|اداء الطلاب+نسب|متوسط|توزيع|مستويات|اتقان','نتائج|درجات|اداء الطلاب|مستويات الطلاب+رسم بياني|رسوم بيانيه|متوسط حسابي|جداول احصائيه|مخطط بياني|جدول توزيع|اكسل|excel'],
c_assessment:['اختبار|تقويم+جدول مواصفات|معامل الصعوبه|معامل التمييز|صدق وثبات','تقويم|تقييم|اختبار+متنوع|عده اساليب+مرتبط|متوافق|تتوافق+الاهداف|نواتج التعلم']
}
const lows={
c_duties:['تغيب|تاخر+بلا مبرر|دون مبرر','التزام جزئي|يلتزم جزئيا+توجيه مستمر'],
c_plc:['مشاركه محدوده جدا|نادرا ما يشارك','مشاركه متقطعه|يشارك علي فترات متباعده+تفاعل محدود'],
c_parents:['تواصل|يتواصل+عند الضروره فقط|الا عند الضروره+معلومات اساسيه','تواصل|يتواصل+متقطع|فترات متباعده+غير كافيه|لم يقدم تفاصيل كافيه|ناقصه'],
c_strategies:['طرق تقليديه+دون اشراك','تنويع محدود+غير ملائم|لا يناسب'],
c_improve_results:['نادرا ما يقدم+دعم+متعثر','دعم غير كاف|دعما غير كاف+تحسين'],
c_lesson_plan:['نادرا ما يعد+خطه+دون اعداد','اهداف غير واضحه+جاهزه+دون تخصيص'],
c_tech:['نادرا ما يستخدم+وسائل','استخدام محدود+غير مناسب للمحتوي'],
c_environment:['نادرا ما يهيئ+بيئه','بيئه+تدعم الفهم جزئيا'],
c_classroom_mgmt:['نادرا ما يدير الصف بفاعليه','يدير الصف+دون مراعاه القوانين'],
c_analysis:['نادرا ما يحلل النتائج','تحليل محدود+دون ادوات دقيقه'],
c_assessment:['نادرا ما يستخدم+تقويم','نوع واحد+غير شامل']
}
const norm=s=>s.replace(/[ً-ٟـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[^\p{L}\d]+/gu,' ').trim().toLowerCase()
const match=(q,p)=>p.split('+').every(group=>group.split('|').some(t=>q.includes(t)))
const uncertain=/لم يثبت|لم يتضح|لا يثبت|لم يظهر|لا يظهر|لا يمكن|لم يتم|لا يوجد|لم يرصد|لم يلاحظ|لم يسجل|لم يوثق|لا دليل|افتراضي|مثال|نموذج فارغ|اوصي|^التوصيات|يوصي ب|توصيات بتنفيذ|يقترح|مقترح|ينبغي|مستقبلا|سيتم|يعتزم|معلم اخر|لم يكن|ليس صحيحا/
// Additional aligned descriptors for higher levels. Require documented execution, adoption and sustained effects.
const higher={
 c_duties:['التزم بالكامل','بادر بتحمل','دعم زملاءه','اقترح حلولا استباقيه'],
 c_plc:['نظم|نسق+ورشه|لقاء مهنيا','نقل خبراته للزملاء','قدم حلولا مشتركه'],
 c_strategies:['طبق+متنوعه+بفاعليه','راعي الفروق الفرديه','شارك ممارساته مع الزملاء'],
 c_lesson_plan:['اعد خططا متكامله','نفذ انشطه اثرائيه','راجع خططه+باستمرار+نتائج التقويم','شارك خططه مع زملائه'],
 c_tech:['وظف+تقني+بفاعليه','كيف الوسائل+احتياجات','درب زملاءه+تقني'],
 c_environment:['هيا+امنه+تفاعليه','عزز التعاون','عزز الانضباط الذاتي'],
 c_classroom_mgmt:['اشرك الطلاب في وضع القواعد','عزز الانضباط الذاتي','انخفضت السلوكيات السلبيه','تعاون مع زملائه+اداره الصف'],
 c_assessment:['طبق+تقويم+متنوع+مرتبط بالاهداف','تتبع تقدم+بانتظام','عدل التدريس+نتائج التقويم','شارك نتائج التقويم مع الزملاء']
}
const innovation='ابتكر|طور+تبنت|اعتمدتها|تم تبني|اعتمدت المدرسه'
const impact='تحسن مستدام|تحسنا مستداما|استمر التحسن+قياس|مؤشر|مقارنه+فصلين|عامين|دورتين'
const fifth={
 c_duties:['قدوه يحتذي',innovation+'+اليه',impact+'+الجماعي'],
 c_plc:[innovation+'+مبادره مهنيه','نقل اثر مشاركته+الزملاء'],
 c_parents:[innovation+'+تواصل',impact+'+شراكه+التحصيل'],
 c_strategies:[innovation+'+استراتيجيه',impact+'+مبادره'],
 c_improve_results:[innovation+'+برنامج علاجيا|برنامجا علاجيا|برامج علاجيه',impact+'+التحصيل|نتائج التعلم'],
 c_lesson_plan:[innovation+'+تخطيط+مرن','قاد مبادره جماعيه+تخطيط',impact+'+تخطيط'],
 c_tech:[innovation+'+تقنيه',impact+'+تقنيه'],
 c_environment:[innovation+'+بيئه',impact+'+مبادره'],
 c_classroom_mgmt:[innovation+'+اداره الصف','قاد مبادره مدرسيه+صفيه','ارتفع الانضباط الذاتي+قياس'],
 c_analysis:[innovation+'+تحليل','قاد مبادره+حولت البيانات الي قرارات',impact+'+تحليل'],
 c_assessment:[innovation+'+تقويم','قاد مبادره+نتائج التقويم+استراتيجي',impact+'+تقويم']
}
const extra={
 c_improve_results:[['شخص|حدد+فجوات التعلم|مواطن الضعف|نقاط الضعف','نفذ|طبق+خطه علاجيه','تابع|رصد+التقدم|التحسن+دوريا|بانتظام|اسبوعيا']],
 c_parents:[['تواصل|ارسل+اولياء الامور|الاسر+دوريا|شهريا|اسبوعيا','اولياء الامور|الاسر+تحليل+توصيات','نفذ|عقد+ورش توعيه|لقاءات دوريه+الاسر|اولياء الامور']],
 c_analysis:[['تحليل|حلل+دوري|بانتظام+اختبارات+ملاحظات','شخص|حدد+احتياجات الطلاب|احتياجات المتعلمين|فجوات التعلم','تقرير+معالجات|خطه علاجيه','شارك النتائج مع الزملاء|ناقش نتائج التحليل مع زملائه']]
}
function probe(id,results){
 let excerpt=""
 const phrases=[[],[],[]],add=[[],[],[]],low=new Set()
 const track=(l,k,ref)=>{add[l][k]=ref;phrases[l][k]=excerpt}
 results.forEach((r,i)=>{
 if(!r.ok||!r.visual)return
 for(const sentence of (r.summary||'').split(/[.!؟؛\n]/)){
 excerpt=sentence.split(/بالإضافة إلى التوصيات|مع تقديم توصيات|ومن التوصيات|التوصيات\s*[:(]|ويوصى|ويوصي|مع توصيات/u)[0].split(/(?:،|,)?\s*(?:ولكنه|ولكنها|لكنه|لكنها|ولكن |لكن |ولا يثبت|كما لا يثبت)/)[0].trim();const q=norm(excerpt).replace(/دون [٠-٩0-9]+/g,'اقل')
 if(uncertain.test(q)||/لم ينفذ|لم يقدم المعلم دعما|لا صحه|لم يتحقق|لم يطبق|لم يجر|لم يفعل|لم يشارك|لم يتبن|لم تعتمد|لم يبتكر|لم يدير|لم يتبين|لم يثبت|لم يقم|لم يلاحظ|نفى المقوم|نفي المقوم|لم يرصد|لم يوثق|لم تقدم|التوصيه ب|التوصيات ب|يوصي|ينصح|يتعين|من المقرر|سوف|ربما|يحتمل|نموذج افتراضي/.test(q)||/اهداف التواصل|تتيح للمعلم|اليه تواصل|اليه لتواصل|نظام تواصل|امكانيه|خطه مقترحه|سوف |يهدف الي|من المتوقع|من المخطط|المستهدف هو/.test(q))continue
 if(/رصد المقوم|رصد المشرف|ملاحظه صفيه|تقرير متابعه|محضر متابعه|زياره صفيه/.test(q)&&!/لم يرصد|لم يلاحظ|نفي|لم يحدث|لم يتواصل/.test(q))lows[id].forEach((p,j)=>{if(match(q,p))low.add(j+1)})
 if(/(?:^| )(?:لا|لم|لن|غير|دون|ما عدا|نادرا|مجرد|قد|سوف|هدفه|بهدف|لتنفيذ|محدود|متقطع)(?: |$)/.test(q))continue
 if(id==='c_improve_results'&&/علاجي/.test(q)){
  const tracked=/قياس بعدي|قبليه وبعديه|قبل وبعد|قبلي وبعدي|قبليا وبعديا/.test(q)
  if(tracked&&/تحديد نقاط الضعف|تشخيص|تحديد الطلبه المتعثرين|حدد الطلبه المتعثرين/.test(q))track(1,0,i+1)
  if(tracked&&/الاجراءات العلاجيه المنفذه|بعد تنفيذ الخطه|ارتفاع متوسط|برنامج علاجي/.test(q))track(1,1,i+1)
  if(tracked&&/متابعه|مقارنه الدرجات/.test(q))track(1,2,i+1)
  if(tracked&&/تحسنا ملحوظا|تحسنا لدي معظم|ارتفاع متوسط/.test(q))track(1,3,i+1)
 }
 if(id==='c_parents'&&/شراكه اسريه دوريه/.test(q)&&/تفاعل/.test(q)&&/قياس الاثر/.test(q)&&/اولياء الامور/.test(q))track(1,2,i+1)
 ;[rules[id],extra[id]?.[0]||higher[id],fifth[id]].forEach((set,l)=>set.forEach((p,k)=>{if(match(q,p))track(l,k,i+1)}))
 }
 })
 return {add,phrases,low:[...low]}
}
function decide(x,b){
 const facts=x.facts.map((f,l)=>{const names=SCORE_REQUIREMENTS[x.criterion][l+3]
 const added=names.filter((t,i)=>b.add[l][i]&&f.missing.includes(t))
 return {...f,quotes:added.map(t=>b.phrases[l][names.indexOf(t)]),refs:added.map(t=>b.add[l][names.indexOf(t)]),added,missing:f.missing.filter(t=>!added.includes(t)),verified:f.verified.concat(added)}})
 const neg=[...new Set([...b.low,...x.low.filter(t=>t.pass).map(t=>t.level)])]
 const mix=neg.length&&(neg.length>1||facts.some(f=>f.verified.length)||x.prior>=3)
 const eligible=!['partial','review','no_evidence','not_read','stale'].includes(x.why)&&!mix
 const full=facts.filter(f=>!f.missing.length&&(f.pass||f.added.length)).at(-1)?.level
 const candidate=eligible?(neg[0]||full||null):null
 const discussion=eligible?(neg[0]||Math.max(candidate||0,x.suggestion||0,facts[0].verified.length?3:0)||null):null
 return {...x,facts,candidate,discussion,mix:!!mix,neg}
}
window.enginePanel=function(root,d,rows,monitor){
 if(state.cloud.user?.role!=='principal'||d.stage!=='midyear'||!monitor?.isConnected||!batchScopeReady())return
 const token=state.cloud.token, h=escapeHtml,n=reportNumber,grade=x=>x?n(x)+' / ٥':'بلا تقدير'
 const panel=document.createElement('details');panel.className='card enginePanel';monitor.before(panel)
 const valid=()=>panel.isConnected&&state.cloud.token===token&&state.cloud.user?.role==='principal'&&batchScopeReady()&&leadershipData===d&&leadershipDataScope===guidedScope()&&state.activeTab==='leadership'
 panel.innerHTML=`<style>
.enginePanel{color:#143449;line-height:1.8;overflow-wrap:anywhere}
.enginePanel summary{cursor:pointer;font-weight:bold;color:#076853;padding:9px}
.enginePanel .epGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:14px;margin:12px 0}
.enginePanel section,.enginePanel article{background:#f3f8fa;border:1px solid #d2e3e9;border-radius:14px;padding:14px;min-width:0}
.enginePanel article+article{background:#edf9f4;border-color:#b6dfd2}
.enginePanel select{display:block;width:100%;padding:10px;border:1px solid #bdd4dc;border-radius:9px;background:white;color:#16384b}
.enginePanel b{color:#075e55}.enginePanel small{display:block;font-size:14px}
.enginePanel hr{margin:12px 0;border:0;border-top:1px solid #cddde0}
.enginePanel img,.enginePanel iframe{width:100%;height:56vh;object-fit:contain;border:0;background:white}
.enginePanel [data-human]{border-inline-start:4px solid #bd8a2c;padding:10px;background:#fff8e8}
</style><summary>مقارنة المحركين · للمدير فقط</summary>
<p>مراجعة تجريبية للقراءات المحفوظة دون اعتماد أو تعديل. الرقم الأولي يحتاج إلى تحقق بشري.</p>
<button type="button" data-scan class="primary-button">الحالات المرشحة للدرجة ٤ أو ٥</button>
<small data-count aria-live="polite">يفحص المسودات ضمن التصفية ويعرض الترشيحات الأعلى من التقدير الحالي.</small><div data-cases style="display:flex;flex-wrap:wrap;gap:8px"></div>
<div class="epGrid"><label>المعلم<select data-teacher><option value="">اختر المعلم</option>${rows.map((t,i)=>'<option value="'+i+'">'+h(t.name)+(t.inventoryRecordId?'':' · بلا سجل مطابق')+'</option>').join('')}</select></label>
<label>عنصر الأداء<select data-item disabled></select></label></div>
<button type="button" class="secondary-button" data-update>تحديث المقارنة</button>
<p role="status"></p><div data-body></div>`
 const $=s=>panel.querySelector(s),teacher=$('[data-teacher]'),item=$('[data-item]'),body=$('[data-body]'),status=$('[role=status]')
 let record,comparisons,report,epoch=0,controller,url,controllers=new Set()
 function clear(){
  epoch++;controller?.abort();for(const c of controllers)c.abort()
  if(url)URL.revokeObjectURL(url);url=null
 }
 function reset(keepMedia=false){clear();if(!keepMedia)purge();record=comparisons=null;body.replaceChildren();item.replaceChildren();item.disabled=true;status.textContent=''}
 const observer=new MutationObserver(()=>{if(!valid()){reset();bench.remove();panel.remove();observer.disconnect()}})
 observer.observe(root,{childList:true,subtree:true})
 function human(){
  const dest=$('[data-human]');if(!dest||!valid()||!record)return
  const r=report?.find(x=>x.teacherId===record.waedTeacherId&&x.cid===item.value)
  if(!r){dest.textContent=report?'لا توجد نتيجة مطابقة لهذا المعلم والعنصر في العينة.':'نتائج العينة المستقلة · تظهر بعد تسليم المقوّمين معًا واكتمال تحميل المقارنة.';return}
  const dig=(record.attachments?.[item.value]||[]).map(f=>f.digest).sort(),snap=[...(r.fingerprints||[])].sort()
  const same=dig.length&&dig.length===snap.length&&dig.every((v,i)=>/^[a-f0-9]{64}$/.test(v)&&v===snap[i])
  const show=x=>x===0?'الشواهد غير كافية':grade(x)
  dest.textContent='العينة وقت التسليم · المقوّم الأول '+show(r.a)+' · المقوّم الثاني '+show(r.b)+' · '+(r.a===r.b?'اتفاق':'اختلاف')+' · '+(same?'تطابقت بصمات الشواهد': 'لم يتأكد تطابق ملفات العينة مع النسخة الحالية. لا تستخدم النتيجة لمعايرة هذه النسخة.')
 }
 const bench=document.createElement('details')
 bench.className='card enginePanel'
 monitor.before(bench)
 function benchmarkView(data){
  const previous=new Set([...bench.querySelectorAll('details[open]')].map(e=>e.dataset.group))
  const heading='<summary>المحركات الأربعة · المقارنة مع المقوّمين</summary>'
  if(!data){bench.innerHTML=heading+'<p>بانتظار تسليم المقوّمين معًا. ستظهر هنا نتائج ٥ معلمين × ١١ عنصرًا.</p>';return}
  const pct=(v,t)=>t?n(Math.round(100*v/t))+'٪ ('+n(v)+' من '+n(t)+')':'—'
  const why={different:'اختلاف المقوّمين',insufficient:'اتفاق على عدم كفاية الشواهد',identity:'تعذر مطابقة البصمات',reading:'القراءة غير مطابقة أو غائبة',abstain:'بلا تقدير',error:'تعذر الحساب'}
  const names=['الحالي','الثاني','الثالث','الرابع']
  function closest(items){
   const label='الأقرب مبدئيًا'
   const eligible=names.map((name,i)=>{
    const values=items.filter(x=>Number.isInteger(x.a)&&x.a>=1&&x.a<=5&&x.a===x.b&&Array.isArray(x.benchmark)).map(x=>x.benchmark[i])
    return {name,total:values.filter(v=>['equal','lower','higher'].includes(v)).length,hits:values.filter(v=>v==='equal').length}
   }).filter(m=>m.total>=3)
   if(items.length!==5||new Set(items.map(x=>x.index)).size!==5||eligible.length<2)return 'لا ترجيح · التغطية غير كافية لمقارنة محركين'
   const best=Math.max(...eligible.map(m=>m.hits))
   if(!best)return 'لا ترجيح · لا تطابق تام لدى المحركات المؤهلة'
   const winners=eligible.filter(m=>m.hits===best)
   return (winners.length>1?'تعادل مبدئي':label)+' · '+winners.map(m=>m.name+' (تغطية '+pct(m.total,5)+')').join('، ')+' · تطابق من كامل العينة '+pct(best,5)+' · المؤهلة '+n(eligible.length)+' من ٤'
  }
  function group(items,title,id){
   const agreement=items.filter(x=>x.a===x.b&&x.a>0).length
   const lines=names.map((name,i)=>{
    const pending=[],counts={equal:0,higher:0,lower:0}
    for(const x of items){
     const k=Array.isArray(x.benchmark)?x.benchmark[i]:x.benchmark
     if(Object.hasOwn(counts,k))counts[k]++
     else pending.push((id<0?h(TEACHER_CRITERIA[x.index%11].title)+' · ':'')+'المعلم '+['أ','ب','ج','د','هـ'][Math.floor(x.index/11)]+' — '+(why[k]||why.error))
    }
    const total=items.length-pending.length
    return '<tr><th>'+name+'</th>'+[pct(total,items.length),pct(counts.equal,total),pct(counts.higher,total),pct(counts.lower,total),pending.length?'<details><summary>'+n(pending.length)+'</summary>'+pending.join('<br>')+'</details>':'٠'].map(s=>'<td style="padding:8px;min-width:110px">'+s+'</td>').join('')+'</tr>'
   }).join('')
   return '<details data-group="'+id+'" '+(previous.has(String(id))||(!bench.dataset.ready&&id<0)?'open':'')+'><summary>'+h(title)+' · اتفاق رقمي للمقوّمين '+pct(agreement,items.length)+(id<0?'':'<span style="display:block;background:#edf6f6;color:#17445b;border-radius:8px;padding:6px 10px;margin-top:5px;font-size:14px">'+closest(items)+'</span>')+'</summary><div style="overflow:auto"><table style="width:100%;text-align:center"><thead><tr><th>المحرك</th><th>التغطية</th><th>الاتفاق</th><th>أعلى (تساهل)</th><th>أدنى (تشدد)</th><th>معلّقة</th></tr></thead><tbody>'+lines+'</tbody></table></div></details>'
  }
  bench.innerHTML=heading+'<p>مقارنة تجريبية بالقراءات الحالية المطابقة لبصمات العينة. التغطية من كامل العينة، والاتفاق والارتفاع والانخفاض من الحالات القابلة للمقارنة فقط. الشرطة تعني غياب حالات قابلة للمقارنة. افتح عدد المعلّقة لمعرفة السبب.</p><p><b>كيف نحدد الأقرب؟</b> لكل عنصر نحتاج إلى محركين على الأقل، لكل منهما ٣ حالات قابلة للمقارنة من ٥. نرتب المؤهلين بعدد التطابقات التامة مع اتفاق المقوّمين من أصل ٥، فتؤثر التغطية في النتيجة. لا نكسر التعادل. الترجيح وصفي لعينة صغيرة ولا يؤدي إلى اعتماد أي درجة.</p>'+group(data,'جميع العناصر',-1)+TEACHER_CRITERIA.map((c,i)=>group(data.filter(x=>x.index%11===i),c.title,i)).join('')
  bench.dataset.ready='1'
 }
 benchmarkView(null)
 monitor.onComparison=(judges,results)=>{
  if(!valid())return
  report=judges?.length===2&&judges.every(j=>j.submitted===true)&&results?.length===55?results:null;benchmarkView(report);human()
 }
 const media=new Map()
 function purge(){for(const j of media.values()){j.ac.abort();clearTimeout(j.timer)}media.clear()}
 async function cover(bytes,live){
  const pdf=await import('/vendor/pdfjs/pdf.min.mjs')
  if(!live())return
  pdf.GlobalWorkerOptions.workerSrc='/vendor/pdfjs/pdf.worker.min.mjs'
  const task=pdf.getDocument({data:bytes.slice(),isEvalSupported:false,enableXfa:false,useSystemFonts:true})
  task.onPassword=()=>task.destroy()
  try{
   const doc=await task.promise,page=await doc.getPage(1)
   if(!live())return
   const base=page.getViewport({scale:1}),viewport=page.getViewport({scale:Math.min(2,1440/Math.max(base.width,base.height))})
   const canvas=document.createElement('canvas')
   canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height)
   await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise
   if(live())return canvas
  }finally{await task.destroy()}
 }
 function getMedia(r,cid,i){
  const f=r.attachments[cid][i],key=waedMidyearObjectKey(getItemUrl(f))
  if(!/^[a-f0-9]{64}$/.test(f.digest||''))return Promise.reject(Error())
  const k=JSON.stringify([r.id,r.version,cid,i,key,f.digest])
  if(media.has(k))return media.get(k).work
  if(media.size>=4){
   const [old,job]=media.entries().next().value
   job.ac.abort();clearTimeout(job.timer);media.delete(old)
  }
  const ac=new AbortController(),j={ac},live=()=>valid()&&panel.open&&!ac.signal.aborted
  media.set(k,j)
  j.timer=setTimeout(()=>{if(media.get(k)===j){ac.abort();media.delete(k)}},90000)
  j.work=(async()=>{
   const path=key?.split('/sign/teacher-review-evidence/')[1]
   let stage='الاتصال بواعد'
   try{
   let response,matches
   for(const previewPath of path?[path,undefined]:[undefined]){
   response=await fetch('/api/waed',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'get_teacher_evidence',teacherId:r.waedTeacherId,previewPath}),signal:ac.signal})
   if(!response.ok||!live())throw Error()
   stage="مطابقة المعلم والعام";const p=unwrapWaedPayload(await response.json())
   if(p.teacher?.id!==r.waedTeacherId||academicYearKey(p.academicYear)!==yearKey(r))throw Error()
   stage="مطابقة مسار الشاهد والعنصر";matches=extractWaedEvidenceItems(p).filter(v=>(matchWaedCriterionId(v)===cid||(key&&previewPath&&[undefined,null,"","__unmatched__"].includes(matchWaedCriterionId(v))))&&waedMidyearObjectKey(getItemUrl(v))&&(key?waedMidyearObjectKey(getItemUrl(v))===key:f.evidenceId&&f.evidenceId===(v.evidenceId||v.id||v.evidence_id)))
   if(matches.length||!live())break
   if(!previewPath){
    const same=extractWaedEvidenceItems(p).filter(v=>key&&waedMidyearObjectKey(getItemUrl(v))===key)
    if(same.length===1&&[undefined,null,"","__unmatched__"].includes(matchWaedCriterionId(same[0])))matches=same
    else stage=same.length?'اختلاف تصنيف الشاهد في واعد':'لم يوجد مسار الملف المحفوظ في واعد'
   }
   }
   if(matches.length!==1||!live())throw Error()
   const v=matches[0],link=getItemUrl(v)
   stage='التحقق من تصريح واعد'
   const issued=Date.parse(response.headers.get('date')),remaining=Number(String(v.fileGrant||'').split('.')[0])-issued
   if(!(Number.isFinite(issued)?remaining>30000&&remaining<=601000:validFileGrantTime(v))||v.previewAuthorized!==link||!link)throw Error()
   stage='تنزيل الشاهد'
   let data=await fastPortfolioBytes(link,live,ac.signal,6500)
   if(!data&&live()){
    const proxy=await fetch('/api/waed',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'fetch_file',teacherId:r.waedTeacherId,url:link,fileGrant:v.fileGrant}),signal:ac.signal})
    if(proxy.ok&&live()&&!proxy.headers.get('content-type')?.includes('json'))data={bytes:new Uint8Array(await proxy.arrayBuffer())}
   }
   if(!data||!live())throw Error()
   stage="مطابقة بصمة المحتوى";await verifyWaedBytes(f,data.bytes);if(!live())throw Error()
   stage="عرض نوع الملف";if(reviewMedia(data.bytes)==='application/pdf'){
    data.cover=cover(data.bytes,live).catch(()=>null)
   }
   return data
   }catch{throw Object.assign(Error(),{stage})}
  })().catch(e=>{clearTimeout(j.timer);if(media.get(k)===j)media.delete(k);throw e})
  return j.work
 }

 async function preview(i,quote=''){
  if(!valid()||!record)return
  const started=performance.now()
  clear();const id=epoch,r=record,cid=item.value,file=r.attachments[cid][i],dest=$('[data-view]'),live=()=>valid()&&id===epoch&&dest.isConnected
  controller=new AbortController();const signal=controller.signal
  dest.replaceChildren()
  const summary=r.aiAnalyses?.[cid]?.results?.[i]?.summary||''
  const at=quote?summary.indexOf(quote):-1
  if(at>=0)dest.innerHTML='<p><b>الشاهد '+n(i+1)+' · العبارة من القراءة المحفوظة</b><br>'+highlight(summary,quote)+'</p>'
  for(const b of body.querySelectorAll('[data-file]')){
   const j=Number(b.dataset.file),text=r.aiAnalyses?.[cid]?.results?.[j]?.summary
   if(text&&currentAnalysis(r,{id:cid})?.results[j]?.ok)b.nextElementSibling.innerHTML=highlight(text,j===i?quote:'')
  }
  const box=document.createElement('div');dest.append(box);box.textContent='جارٍ التحقق من الشاهد '+n(i+1)+' وبصمته…'
  dest.scrollIntoView({block:'center'})
  try{
   const data=await getMedia(r,cid,i)
   if(!live())return
   const type=reviewMedia(data.bytes),pdf=type==='application/pdf'
   const canvas=pdf?await Promise.race([data.cover,new Promise(resolve=>setTimeout(()=>resolve(null),1800))]):null
   if(!live())return
   const el=canvas||document.createElement(pdf?'iframe':'img')
   url=URL.createObjectURL(new Blob([data.bytes],{type}));el.title=file.name||'الشاهد'
   if(!canvas){
    el.src=url
    if(!pdf)await el.decode()
    if(!live())return
   }
   box.textContent='تطابقت البصمة · '+el.title
   if(canvas){
    canvas.style.cssText='display:block;width:100%;height:auto'
    canvas.setAttribute('role','img');canvas.setAttribute('aria-label',el.title+' · الصفحة الأولى')
    const full=document.createElement('button')
    full.type='button';full.className='secondary-button';full.textContent='فتح الملف الكامل · المعاينة للصفحة الأولى'
    full.onclick=()=>{if(live()){const frame=document.createElement('iframe');frame.title=el.title;frame.src=url;canvas.replaceWith(frame);full.remove()}}
    box.append(full)
   }
   box.append(el)
   if(canvas||!pdf)requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(!live()||!el.isConnected)return
    const timing=document.createElement('small')
    timing.textContent='زمن إظهار الشاهد '+((performance.now()-started)/1000).toFixed(2)+' ثانية'
    box.prepend(timing)
   }))
   if(dest.getBoundingClientRect().bottom>0&&dest.getBoundingClientRect().top<innerHeight)dest.scrollIntoView({block:"center"})
  }catch(e){if(live())box.textContent=file.digest?'تعذرت المعاينة الموثقة. تحقق من الملف والتصريح في سجل المعلم. '+(e.stage||''):'لا توجد بصمة محفوظة لهذا الشاهد. راجعه من سجل المعلم.'}
 }
 function highlight(summary,q){
  const at=q?summary.indexOf(q):-1
  return at<0?h(summary):h(summary.slice(0,at))+'<mark style="background:#ffeb91;color:#302400">'+h(q)+'</mark>'+h(summary.slice(at+q.length))
 }
 function proofLinks(x,files,a){
  const links=x.facts.flatMap(f=>f.added.map((label,i)=>({label,ref:f.refs[i],quote:f.quotes[i]})))
  for(const k of x.facts.find(f=>f.level===x.discussion)?.citations||[]){
   if(!links.some(y=>y.label===k.label&&y.ref===k.ref))links.push(k)
  }
  return links.filter(k=>Number.isInteger(k.ref)&&k.ref>0&&files[k.ref-1]&&k.quote&&a?.results[k.ref-1]?.summary?.includes(k.quote))
 }
 function paint(){
  clear();if(!valid()||!record)return
  const cid=item.value,x=comparisons.find(t=>t.criterion===cid);if(!x)return
  const c=TEACHER_CRITERIA.find(t=>t.id===cid),a=currentAnalysis(record,c),files=record.attachments?.[cid]||[]
  const why={no_evidence:'لا توجد شواهد.',stale:'لا توجد قراءة مطابقة للملفات الحالية.',not_read:'تعذرت القراءة البصرية.',partial:'القراءة غير مكتملة.',review:'أوقف المحرك الترجيح لوجود تعارض في الأدلة أو تكرار أو قيد على السجل.'}
  const support=proofLinks(x,files,a)
  const added=support.map((k,j)=>'<button style="margin:4px;white-space:normal" class="secondary-button" type="button" data-proof="'+j+'">عرض الشاهد المؤيد للترجيح · '+n(k.ref)+' · '+h(k.label)+'</button>')
  const reason=x.mix?'تعارضت مؤشرات الأداء. يلزم تحقق بشري.':why[x.why]||(x.candidate?'اكتملت شروط الفحص التجريبي لهذا المستوى.':x.discussion?'ترجيح جزئي للمناقشة فقط.':'لم يكتمل السند اللازم لاقتراح رقم.')
  const list=xs=>xs.map(v=>h(v)).join('، ')||'—'
  body.innerHTML=`<div class="epGrid"><article>المحرك الحالي<h3>${grade(x.prior)}</h3><b>${x.kind==='supported'?'مدعوم':x.prior?'أولي':'معلّق'}</b><p>${h(x.reason||why[x.why]||'لم يتوفر سند كافٍ.')}</p></article>
  <article>المحرك التجريبي<h3>${grade(x.discussion)}</h3><b>${x.prior===x.discussion?'لا اختلاف رقمي':'يحتاج مراجعة'}</b><p>${reason}</p>${added.length?'<strong>مؤشرات مرتبطة بالشواهد</strong><p>'+added.join('<br>')+'</p>':''}</article></div>
  <div data-human></div><div class="epGrid"><section><h3>شروط المستويات الخمسة</h3><small>تلخيص سلالم الدليل ص ١٩–٢٥. نقص التوثيق لا يثبت ضعف الأداء.</small>
  ${x.low.map(l=>'<hr><b>المستوى '+n(l.level)+'</b> · '+h(l.descriptor)+'<small>'+(x.neg.includes(l.level)?'ملاحظة صريحة للمراجعة':'لا توجد ملاحظة صريحة مطابقة')+'</small>').join('')}
  ${x.facts.map(f=>'<hr><b>المستوى '+n(f.level)+'</b><p>المؤشرات المرصودة · '+list(f.verified)+'</p><small>يحتاج تحققًا · '+list(f.missing)+'</small>').join('')}</section>
  <section><h3>الشواهد والقراءات المحفوظة</h3><div data-view role="status"></div>${files.map((file,i)=>'<hr><button class="secondary-button" type="button" data-file="'+i+'">عرض الشاهد '+n(i+1)+' · '+h(file.name||'ملف')+'</button><p>'+h(a?.results[i]?.ok?a.results[i].summary||'دون ملخص':'لا توجد قراءة مطابقة')+'</p>').join('')||'لا توجد ملفات لهذا العنصر.'}</section></div>`
  for(const b of body.querySelectorAll('[data-proof]'))b.onclick=()=>{const k=support[Number(b.dataset.proof)];preview(k.ref-1,k.quote)}
  if(support.length&&!navigator.connection?.saveData)getMedia(record,cid,support[0].ref-1).catch(()=>{})
  for(const b of body.querySelectorAll('[data-file]'))b.onclick=()=>preview(Number(b.dataset.file))
  human()
 }
 async function read(t,batch){
   const r=batch?.get(t.inventoryRecordId)||(await reviewCall('review_report_state',{recordId:t.inventoryRecordId})).record
   if(!valid())throw Error()
   if(!r||r.id!==t.inventoryRecordId||r.waedTeacherId!==t.id||r.stage!=='midyear'||r.modelKey!=='teacher'||!yearKey(r)||yearKey(r)!==academicYearKey(d.academicYear)||!['draft','returned'].includes(r.workflowStatus)||advisoryContextMode(r)!==21)throw Error()
   const computed=TEACHER_CRITERIA.map(c=>{
    const a=currentAnalysis(r,c)
    return withComparisonProof(a,c,()=>{
     const x=compare(r,c)
     return {...decide(x,probe(c.id,a?.results||[])),reason:batch?undefined:displayAdvisory(r,a,c)?.reason}
    })
   })
   return {r,computed}
 }
 let scan=0,warm,refreshTimer,verified=false
 let source=d.comparisonRecords,loaded=d.comparisonLoadedAt
 function scheduleCheck(){
  clearTimeout(refreshTimer)
  if(!valid()||!panel.open||!source)return
  refreshTimer=setTimeout(async()=>{
   if(!valid()||!panel.open)return
   if(document.hidden){scheduleCheck();return}
   const entry=warm={at:performance.now(),promise:getBatch()}
   const next=await entry.promise
   if(warm!==entry||!valid()||!panel.open)return
   warm=null
   source=Array.from(next.values());loaded=entry.at;verified=true
   scheduleCheck()
  },Math.max(10000,45000-(performance.now()-loaded)))
 }
 const snapshot=()=>Array.isArray(source)&&performance.now()-loaded<60000
 const memo=new WeakMap()
 async function scanRow(t,batch){
  const r=batch.get(t.inventoryRecordId)
  if(!r||r.waedTeacherId!==t.id)return read(t,batch)
  if(!memo.has(r))memo.set(r,read(t,batch))
  return memo.get(r)
 }
 async function getBatch(){
  const ids=[...new Set(rows.map(t=>t.inventoryRecordId).filter(Boolean))]
  const batches=[]
  while(ids.length)batches.push(ids.splice(0,24))
  const records=new Map()
  await Promise.all(batches.map(async recordIds=>{
   try{
    if(source?.length){
     const {versions}=await reviewCall('comparison_records',{recordIds,versionsOnly:true})
     if(!valid()||!panel.open)return
     for(const v of versions){
      const prior=source.find(r=>r.id===v.id)
      if(prior&&Number.isInteger(v.version)&&prior.version===v.version&&prior.workflowStatus===v.workflow_status)records.set(v.id,prior)
     }
     recordIds=recordIds.filter(id=>!records.has(id))
     if(!recordIds.length)return
    }
    const data=await reviewCall('comparison_records',{recordIds})
    if(valid()&&panel.open)for(const r of data.records)if(recordIds.includes(r.id))records.set(r.id,r)
   }catch{} // Individual reads remain available for oversized or unavailable batches.
  }))
  return records
 }
 const scanBtn=$('[data-scan]'),count=$('[data-count]'),cases=$('[data-cases]')
 scanBtn.onclick=async()=>{
  const start=performance.now()
  const ticket=++scan,work=rows.map((t,i)=>({t,i})).filter(o=>o.t.inventoryRecordId)
  let seen=0,fail=0,found=0
  const total=work.length,active=()=>ticket===scan&&valid()&&panel.open
  purge();scanBtn.disabled=true;cases.replaceChildren()
  const progress=()=>count.textContent='تم فحص '+n(seen)+' من '+n(total)+' · ترشيحات '+n(found)+' · تعذر الفحص '+n(fail)+' · بلا سجل مطابق '+n(rows.length-total)
  progress()
  const cached=snapshot()
  const pending=cached?new Map(source.map(r=>[r.id,r])):warm&&performance.now()-warm.at<15000?warm.promise:getBatch()
  if(!cached)warm=null
  const batch=await pending
  if(active()&&!cached&&batch.size===total){source=Array.from(batch.values());loaded=performance.now();verified=true;scheduleCheck()}
  if(!active())return
  const worker=async()=>{while(active()&&work.length){
   const {t,i}=work.shift()
   try{
    const {r,computed}=await scanRow(t,batch);if(!active())return
    for(const x of computed.filter(x=>x.discussion>=4&&x.discussion>(x.prior||0))){
     const el=document.createElement('button');el.type='button';el.className='secondary-button'
     el.textContent=t.name+' · '+TEACHER_CRITERIA.find(c=>c.id===x.criterion).title+' · من '+(x.prior?n(x.prior):'بلا تقدير')+' إلى '+n(x.discussion)
     el.onclick=()=>{teacher.value=String(i);load(x.criterion)}
     cases.append(el);found++
     if(found<=3&&!navigator.connection?.saveData){
      const ref=proofLinks(x,r.attachments?.[x.criterion]||[],currentAnalysis(r,TEACHER_CRITERIA.find(c=>c.id===x.criterion)))[0]?.ref
      if(ref)getMedia(r,x.criterion,ref-1).catch(()=>{})
     }
    }
   }catch{if(!active())return;fail++}
   seen++;progress()
  }}
  await Promise.all([worker(),worker(),worker()])
  if(active()){
   scanBtn.disabled=false
   requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(active())count.textContent+=(cached?(verified?' · تم تحديث نسخ السجلات':' · من بيانات آخر دقيقة'):' · قراءة سحابية')+' · زمن عرض القائمة '+((performance.now()-start)/1000).toFixed(2)+' ثانية'
   }))
  }
 }
 async function load(target){
  const keep=target||item.value;reset(!!target);if(!valid()||teacher.value==='')return
  const t=rows[Number(teacher.value)],id=epoch
  if(!t.inventoryRecordId){status.textContent='لا توجد مسودة مطابقة.';return}
  status.textContent='جارٍ تحميل القراءات المحفوظة…'
  try{
   const {r,computed}=await read(t)
   if(!valid()||id!==epoch)return
   comparisons=computed
   record=r
   item.innerHTML=comparisons.map((x,i)=>'<option value="'+x.criterion+'">'+h(TEACHER_CRITERIA[i].title)+(x.discussion!==x.prior?' · اختلاف':'')+'</option>').join('')
   item.value=keep||comparisons.find(x=>x.prior!==x.discussion)?.criterion||comparisons[0].criterion
   item.disabled=false;status.textContent='الاختلافات · '+n(comparisons.filter(x=>x.prior!==x.discussion).length)+' من ١١ · نسخة السجل '+n(r.version)
   paint()
  }catch{if(valid()&&id===epoch){reset();status.textContent='تعذر تحميل مسودة قابلة للمقارنة. تحقق من حالة السجل والجلسة ثم أعد المحاولة.'}}
 }
 teacher.onchange=()=>{item.value='';load()};item.onchange=paint
 $('[data-update]').onclick=()=>{load();sampleRefresh()}
 panel.ontoggle=()=>{
  scheduleCheck()
  if(panel.open&&valid()&&!scanBtn.disabled&&!snapshot()){
   const entry=warm={at:performance.now(),promise:getBatch()}
   setTimeout(()=>{if(warm===entry)warm=null},15000)
  }
  if(!panel.open){warm=null;scan++;cases.replaceChildren();scanBtn.disabled=false;count.textContent='';reset();teacher.value=''}}
}

})();

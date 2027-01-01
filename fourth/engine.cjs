'use strict'
const {norm,rules,lows,higher,extra,fifth}=require('./lexicon.cjs')
const req=require('./requirements.json')
const clean=s=>norm(String(s||'').normalize('NFKC')).replace(/\s+/g,' ')
const match=(q,p)=>p.split('+').every(part=>part.split('|').some(t=>q.includes(clean(t))))
const pages=[19,19,20,21,21,22,23,24,24,25,25]
const groups={
 c_duties:[/التزام المعلم بالواجبات|اداء الواجبات|اداء المهام|نفذ المهام|تنفيذ المهام|قام بالمناوبه|ادي مهامه|تنفيذ المناوبه/,/الالتزام بالجدول|التزم بالمواعيد|التزام بالمواعيد|انتظام في الحضور|في الوقت المحدد/],
 c_plc:[/مشاركه منتظمه|شارك بانتظام|شارك دوريا|لقاءات مهنيه دوريه/,/تبادل الخبرات|تبادل المعرفه|تبادل الممارسات|تعاون مع الزملاء/],
 c_parents:[/تواصل منتظم|تواصل دوري|بشكل منتظم عند الحاجه|تواصل مستمر|تقارير شهريه|بدايه كل اسبوع|اسبوعيا/,/معلومات واضحه|بدرجات الواجبات|تفاصيل الواجبات|تقارير شهريه.*واجبات|معلومات عن اداء|نتائج ابنائهم|مستوي التحصيل/],
 c_strategies:[/استراتيجيات (?:تدريس )?متنوعه.*(?:مناسب|فعال|ملائم)|استراتيجيات (?:تدريس )?مناسبه.*متنوعه/,/بشكل منتظم|بانتظام|بصفه دوريه|في دروس متعدده/],
 c_improve_results:[/تقديم دعم اضافي|قدم دعما اضافيا|بعد تنفيذ الخطه العلاجيه|طبقت علي|الاجراءات العلاجيه المنفذه|تنفيذ برنامج علاجي|نفذ خطه علاجيه|حصص تقويه منفذه/,/اهداف للتحسين|تحديد اهداف|هدف محدد|تحقيق الهدف المطلوب|اهدافا? (?:لتحسين|علاجيه)|الهدف المستهدف/],
 c_lesson_plan:[/اهدافا? (?:تعليميه )?(?:واضحه|محدده|قابله للقياس)/,/مراعاه الفروق|تراعي الفروق|انشطه متمايزه/,/تغطيه المحتوي|تغطي المحتوي|تغطيه المنهج|شموليه المحتوي/],
 c_tech:[/استخدام منتظم|استخدم بانتظام|بشكل منتظم|بصوره دوريه/,/ملائم.*للمحتوي|مناسب.*للمحتوي|لشرح مفهوم|لتوضيح مفهوم|لشرح درس/],
 c_environment:[/تعزز الفهم|تعزز فهم|تدعم فهم|ساعدت علي فهم|حسنت فهم/,/تراعي الفروق|راعي الفروق|مراعاه الفروق|تطبيق التدريس المتمايز/],
 c_classroom_mgmt:[/اداره صفيه منظمه.*تحسنا|اداره الصف بفاعليه|اداره صفيه فعاله|استثمار (?:زمن|وقت) الحصه|ضبط الصف/,/اشراك الطلاب في وضع قواعد السلوك.*التوجيه السلوكي|تطبيق اتفاقيه القواعد|تطبيق القواعد الصفيه|وجه الطلاب.*القواعد|التزام الطلاب بالقواعد/],
 c_analysis:[/(?:نتائج|درجات|اختبار).*(?:توزيع|متوسط|نسب|مستويات|مقارنه|فئات)|(?:توزيع|متوسط|مقارنه|تحليل).*درجات/,/تمثيلات بيانيه|تمثيل بياني|رسوم بيانيه|رسم بياني|اكسل|excel|جداول احصائيه|مؤشرات احصائيه|تحليل احصائي|مقارنه بين متوسط/],
 c_assessment:[/جدول مواصفات|محكات واضحه|معايير محدده|صدق وثبات|سلم تقدير.*معايير/,/ربطها بالاهداف|مرتبطه بالاهداف|تتناسب مع الاهداف|تقيس نواتج التعلم/]
}
const domain=[/مهام|واجبات|مناوبه|دوام/,/تبادل|مهني|زملاء/,/اولياء الامور|ولي الامر|الاباء|الاسره/,/استراتيجي|تدريس/,/علاجي|متعثر|دعم اضافي/,/خطه|خطط|تخطيط/,/تقني|منصه|رقمي|وسيله/,/بيئه|صفيه/,/صف|حصه|قواعد/,/نتائج|اختبار|درجات/,/تقويم|تقييم|اختبار/]
const l4={
 c_improve_results:[/تشخيص|تحديد نقاط الضعف|تحديد الطلبه المتعثرين|حدد مواطن الضعف|تحديد.*المتعثرين/,/طبقت علي|بعد تنفيذ الخطه|نفذ خطه علاجيه|برنامج علاجي.*متابعه|الاجراءات العلاجيه المنفذه|خطه علاجيه منفذه|الاجراءات العلاجيه.*نتيجه التحسن|خطط علاجيه.*متابعه.*تحسنا|خطه علاجيه.*قياس بعدي/,/متابعه|مقارنه.*قبل وبعد|قياس بعدي/,/تحسن(?:ا)? ملحوظ|تحسنا? لدي معظم|ارتفاع متوسط|ارتفاع نسبه الاتقان|انخفاض اعداد الطلاب المحتاجين للدعم/],
 c_parents:[/تواصل (?:منتظم|دوري|مستمر)|بدايه كل اسبوع|تقارير شهريه|شراكه اسريه دوريه/,/تحليلات.*توصيات|توصيات.*تحليلات/,/شراكه اسريه.*تفاعل|ورش توعيه.*اولياء الامور|لقاءات دوريه مع اولياء الامور/],
 c_analysis:[/تحليل دوري.*(?:مصادر متعدده|اختبارات.*ملاحظات)/,/تشخيص الاحتياجات|تحديد الفئات المستهدفه|تحديد احتياجات/,/تقرير.*اجراءات تصحيحيه|تقارير.*خطط علاجيه/,/مشاركه.*نتائج.*زملاء|شارك.*تحليل.*زملاء/],
 c_assessment:[/متنوع.*ربطها باهداف|متنوع.*مرتبط بالاهداف/,/متابعه دوريه لتقدم|تتبع منتظم/,/عدل.*تدريس|تعديل التدريس بناء/,/شارك.*النتائج.*الزملاء/]
}
const negative=/(?:^| )(?:و|ف)?(?:لا (?:ت|ي|يعرض)|لم |لن |غير مثبت|دون دليل|لا يثبت|لم يثبت|لا يظهر|لم يظهر|لا يوضح|لا يتضمن|لم يتم|دون تنفيذ|لم (?:ينفذ|يطبق|يقدم|يشارك|يتحقق|يعتمد|يتبن|يلاحظ|يرصد)|ليس|عدم |لا يوجد|لا دليل|غير موثق|لا تتضمن|لم توثق|لم يذكر|لا تقدم|لا يمكن|لا توجد|لم يتضح|يغيب|افتقار|لم تكن|لم تقم|لم تستخدم|لم يتحسن|نفي |لا تتوافر)/
const future=/لمجرد|نموذج استرشادي|يوصي بتنفيذ|مقترح|توصيات بتنفيذ|يوصي|اوصي|ينبغي|سوف |سيتم|افتراضي|معلم اخر|نموذج فارغ|من المخطط|يعتزم|توصي ب|يهدف الي|للتنفيذ مستقبلا/
const observed=/رصد المقوم|رصد المشرف|زياره صفيه|ملاحظه صفيه|محضر متابعه|سجل الدوام|تقرير زياره|سجل المتابعه/
function chunks(s){
 return String(s||'').split(/[.!؟؛\n]+/).flatMap(t=>{
 const parts=t.split(/(?:،|,|\s)\s*(?=و?لا |و?لم |ولكن|بينما لا|مع ذلك|إلا أن|الا ان|دون (?:إثبات|دليل|توثيق)|و?يوصى|و?يوصي)/)
 return parts.filter((_,i)=>!i||!negative.test(clean(parts[0])))
 }).map(t=>t.trim()).filter(Boolean)
}
function evidence(id,files,results){
 const idx=Object.keys(req).indexOf(id),hits=[[],[],[],[],[]],texts=[]
 const add=(l,i,j,t)=>{if(!hits[l-1].some(x=>x.ref===j+1&&x.index===i))hits[l-1].push({ref:j+1,index:i,text:t})}
 const used=new Set()
 results.forEach((row,j)=>{
  if(row?.ok!==true||row.visual!==true)return
  const hash=files[j]?.digest||clean(row.summary)
  if(!hash||used.has(hash))return
  used.add(hash)
  const parts=chunks(row.summary).filter(t=>!negative.test(clean(t))&&!future.test(clean(t)))
  const doc=clean(parts.join(' '))
  if(!doc)return
  texts.push({ref:j+1,doc})
  for(const t of parts){
   const q=clean(t)
   if(id==='c_duties'&&/جدول الحصص|الجدول الاسبوعي/.test(q)&&!/تفعيل|سجل حضور|تنفيذ فعلي|تنفيذ مهام|سد حصه|تغطيه حصص/.test(q))continue
   if(observed.test(q)&&lows[id].some(p=>match(q,p))){lows[id].forEach((p,i)=>{if(match(q,p))add(i+1,0,j,t)});continue}
   if(!domain[idx].test(doc)||/(?:^| )(?:لم |لا يوجد|غير كاف|نادرا|لا ي|غير مناسب|غير ملائم|غير شامل|فقط عند الضروره|بشكل محدود|محدود جدا|دون اشراك|غير واضح|استخدام محدود|مشاركه متقطعه|تواصل متقطع)/.test(q))continue
   for(const [n,set] of [[3,rules[id]],[4,extra[id]?.[0]||higher[id]],[5,fifth[id]]]){
    req[id][n].forEach((_,i)=>{const p=set[i]
     const rx=(n===3?groups:n===4?l4:{})[id]?.[i]
     if((p&&match(q,p))||rx?.test(q))add(n,i,j,t)
    })
   }
  }
 })
 return {hits,texts}
}
function evaluate(id,files,results,links={}){
 if(!req[id])throw Error('unknown criterion')
 if(!files.length)return {state:'no_files'}
 if(!results||files.length!==results.length)return {state:'stale'}
 if(!results.some(r=>r?.ok&&r.visual&&r.summary))return {state:'unread'}
 const {hits}=evidence(id,files,results)
 const levels=hits.map((list,i)=>{
  const needs=i<2?['رصد صريح']:req[id][i+1],missing=needs.filter((_,k)=>!list.some(x=>x.index===k))
  const bundles=new Map()
  for(const x of list){
   const digest=files[x.ref-1].digest
   const key=digest&&/^[a-f0-9]{64}$/.test(digest)&&Object.hasOwn(links,digest)&&typeof links[digest]==='string'&&links[digest].trim()?'validated:'+links[digest]:'file:'+x.ref
   if(!bundles.has(key))bundles.set(key,new Set())
   bundles.get(key).add(x.index)
  }
  const linked=[...bundles.values()].some(set=>set.size===needs.length)
  return {level:i+1,hits:list,missing,linked,complete:missing.length===0}
 })
 const partial=results.some(r=>!r?.ok||!r.visual||!r.summary)
 const low=levels.slice(0,2).filter(l=>l.complete)
 const high=levels.slice(2).filter(l=>l.complete).at(-1)
 const conflict=low.length>1||(low.length&&levels.slice(2).some(l=>l.hits.length))
 const best=high||low[0]
 const hashes=files.map(f=>f.digest).filter(Boolean)
 const duplicate=hashes.length!==new Set(hashes).size
 const state=partial?'partial':conflict?'conflict':duplicate?'duplicate':!best?'insufficient':!best.linked?'link':best.level<=2?'observe':'supported'
 return {state,levels,score:state==='supported'?best.level:null,review:['link','observe'].includes(state)?best.level:null}
}
module.exports={evaluate,evidence,chunks,negative,future,clean}

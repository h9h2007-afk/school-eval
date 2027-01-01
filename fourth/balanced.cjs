'use strict'
const {evaluate:strict,evidence,clean,chunks,negative,future}=require('./engine.cjs')
const {context,contextual}=require('./context.cjs')
const R=require('./requirements.json')
const signals=[
 /انجاز|اداء المهام|نفذ|سجل حضور|تثبت الالتزام بالمواعيد|اعداد الدروس|تغطيه الحصص|اداء الواجبات/,
 /زياره تبادليه|زياره صفيه لتبادل|تبادل الخبرات|تبادل الزيارات|تنظيم.*ورشه|شارك.*مجتمع تعلم|مشاركه.*فريق التخصص/,
 /تواصل.*اولياء الامور|ارسال.*تقارير|تواصل منتظم|لقاء.*اولياء الامور/,
 /استخدام.*استراتيجي|تطبيق استراتيجي|استخدام.*(?:تعاوني|اقران|مناقشه)|توظيف.*تدريس/,
 /تقديم دعم|نفذ.*علاجي|قياس.*بعد.*علاجي|بعد تنفيذ خطه/,
 /خطه.*اهداف|خطه.*انشطه|اهداف.*درس/,
 /استخدام.*(?:تقنيه|شاشه|تفاعلي|عرض|منصه)|توظيف.*(?:تقني|محاكاه)|تفعيل.*منصه/,
 /تهيئه الصف|تطبيق.*تعاوني|تنظيم.*جلوس|تنظيم.*بيئه|تهيئه بيئه/,
 /استخدام.*اداره صفيه|تطبيق.*قواعد|تنظيم وقت الحصه|تجول المعلم.*النظام|توجيه.*سلوك|استثمار زمن الحصه/,
 /تحليل.*نتائج|تحليل.*درجات/,
 /استخدام.*(?:تقويم|تقييم|اختبار)|استخدام.*(?:سلالم|رصد)|تطبيق.*اختبار/]
function evaluate(id,files,results,verified={}){
 const original=strict(id,files,results)
 if(!original.levels||['partial','duplicate','conflict'].includes(original.state))return original
 const levels=original.levels,idx=Object.keys(R).indexOf(id),ctx=[],core=[]
 for(const [i,row] of results.entries()){
  const parts=chunks(row.summary)
  ctx.push(context(row.summary))
  const action=parts.find(t=>{const q=clean(t);return !negative.test(q)&&!future.test(q)&&!/(?:تخطيط لاستخدام|جدول الحصص|مجرد سرد|محدود جدا|خطه عمل|متقطع|نادرا|عرض نظري|اقتراح)/.test(q)&&signals[idx].test(q)})
  if(!action&&id==='c_plc'){const pair=parts.find(t=>{const q=clean(t);return !negative.test(q)&&/زياره تبادليه بين معلم ومعلم اخر.*تبادل.*خبرات/.test(q)});if(pair)core.push({ref:i+1,text:pair})}
  if(action)core.push({ref:i+1,text:action})
  contextual(id,parts,(n,index,text)=>{
   const list=levels[n-1].hits
   if(!list.some(k=>k.ref===i+1&&k.index===index))list.push({ref:i+1,index,text,expanded:true})
  })
 }
 for(const l of levels.slice(2)){
  const req=R[id][l.level],bundles=new Map()
  for(const h of l.hits){
   const i=h.ref-1,hash=files[i].digest
   const keys=['one:'+i]
   if(/^[a-f0-9]{64}$/.test(hash||'')){
    if(ctx[i])keys.push('auto:'+ctx[i])
    if(Object.hasOwn(verified,hash)&&typeof verified[hash]==='string'&&verified[hash].trim())keys.push('manual:'+verified[hash])
   }
   for(const k of keys){
    if(!bundles.has(k))bundles.set(k,new Set())
    bundles.get(k).add(h.index)
   }
  }
  l.missing=req.filter((_,k)=>!l.hits.some(x=>x.index===k))
  l.complete=!l.missing.length
  const candidates=[...bundles].filter(([,set])=>set.size===req.length)
  l.linked=!!candidates.length
  l.mode=candidates.some(([k])=>k.startsWith('one:'))?'one':candidates.length?'combined':l.complete?'pending':'missing'
 }
 const low=levels.slice(0,2).filter(l=>l.complete),high=levels.slice(2)
 if(low.length)return {state:high.some(l=>l.hits.length)||core.length?'conflict':'observe',levels,review:low.length===1&&!high.some(l=>l.hits.length)&&!core.length?low[0].level:null}
 const best=high.filter(l=>l.linked).at(-1)
 const pending=high.filter(l=>l.complete&&!l.linked&&l.level>(best?.level||0)).at(-1)
 const state=best?'supported':pending?'link':core.length?'practice':'insufficient'
 const discuss=state==='practice'&&levels[2].missing.length===1?3:best?.level===3&&levels[3].missing.length===1&&levels[3].hits.length>=2?4:null
 return {levels,core,state,discuss,score:best?.level||null,review:pending?.level||null,mode:best?.mode}
}
module.exports={evaluate}

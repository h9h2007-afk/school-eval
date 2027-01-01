'use strict'
const base=require('./balanced.cjs')
const {alternative}=require('./indicators.cjs')
const {context}=require('./context.cjs')
const R=require('./requirements.json')
const {clean,negative,future}=require('./engine.cjs')
const valid=h=>/^[0-9a-f]{64}$/.test(h||'')
function capability(text){
 return /تتيح للمعلم|يمكن للمعلم|تسمح للمعلم|امكانيه ارسال|يستطيع المعلم|يوفر امكانيه|يتيح للمعلم|من المتوقع/.test(clean(text))
}
function strength(levels,core,conflict){
 if(conflict)return 'conflict'
 if(levels.slice(0,2).some(l=>l.complete))return 'observation'
 const evidence=[...core,...levels.slice(2).flatMap(l=>l.hits)]
 const texts=evidence.map(h=>clean(h.text))
 if(texts.some(q=>/تحسنا? ملحوظ|تحسنا? ملموس|ارتفع متوسط|ارتفاع متوسط|تحسنا? لدي معظم|انخفاض اعداد|تحقيق الهدف المطلوب/.test(q)&&/قياس|مقارنه|قبل|بعد|متوسط|مؤشر|نسبه/.test(q)&&!/(?:بهدف|لتحقيق|يتوقع|يستهدف)/.test(q)))return 'outcome'
 if(texts.some(q=>/ابتكر|شخص نقاط الضعف|استخدام|تنفيذ|تطبيق|نفذ|شارك|مشاركه|قدم المعلم|تقديم دعم|تواصل منتظم|قياس قبلي|توظيف|رصد الحضور|تبادل الخبرات|تحليل.*نتائج|تقرير.*تحليل|سجل الحضور|اجتماعات دوريه|تغطية حصص|اداء الواجبات/.test(q)&&!/تخطيط.*استخدام|مقترح|سوف |خطه عمل لتوفير|مجرد سرد/.test(q)))return 'action'
 return texts.length?'signal':'unknown'
}
function evaluate(id,files,results,links={}){
 const blank={strength:'unknown',level:null,score:null,review:null,practice:'unknown',levels:[],ready:0}
 if(!files.length)return {...blank,doc:'empty'}
 if(!results||files.length!==results.length)return {...blank,doc:'mismatch'}
 // A readable, matching portion can describe practice even if documentation is incomplete.
 const usable=results.map((r,i)=>r?.ok===true&&r.visual===true&&!!r.summary?.trim()&&(!r.sourceIdentity?.digest||r.sourceIdentity.digest===files[i].digest))
 const indices=files.map((_,i)=>i).filter(i=>usable[i])
 if(!indices.length)return {...blank,doc:'unread'}
 const seen=new Set(),keep=indices.filter(i=>{const h=files[i].digest||clean(results[i].summary);if(seen.has(h))return false;seen.add(h);return true})
 const f=keep.map(i=>files[i]),a=keep.map(i=>results[i])
 const data=base.evaluate(id,f,a,links),levels=data.levels
 if(!levels)throw Error('missing indicator matrix')
 const core=(data.core||[]).filter(h=>!capability(h.text)).map(h=>({...h,ref:keep[h.ref-1]+1}))
 const keys=keep.map(i=>context(results[i].summary))
 for(const l of levels){
  if(l.level===3)for(const [i,row] of a.entries())for(const h of alternative(id,row.summary)){
   if(!l.hits.some(k=>k.ref===i+1&&k.index===h.index))l.hits.push({...h,ref:i+1,alternative:true})
  }
  const groups=new Map(),needs=l.level<3?['رصد صريح']:R[id][l.level]
  l.hits=l.hits.filter(h=>l.level<3||(!capability(h.text)&&!negative.test(clean(h.text))&&!future.test(clean(h.text))))
  for(const h of l.hits){
   const i=h.ref-1,digest=f[i].digest,scope=['file:'+i]
   if(valid(digest)){
    if(keys[i])scope.push('context:'+keys[i])
    if(Object.hasOwn(links,digest)&&typeof links[digest]==='string'&&links[digest].trim())scope.push('confirmed:'+links[digest])
   }
   h.ref=keep[i]+1
   for(const g of scope){
    if(!groups.has(g))groups.set(g,new Set())
    groups.get(g).add(h.index)
   }
  }
  l.missing=needs.filter((_,i)=>!l.hits.some(h=>h.index===i))
  l.complete=!l.missing.length
  const all=[...groups].filter(([,v])=>v.size===needs.length)
  l.linked=all.length>0
  l.mode=all.some(([k])=>k.startsWith('file:'))?'single':l.linked?'joined':l.complete?'link':'partial'
 }
 const low=levels.slice(0,2).filter(l=>l.complete),positive=levels.slice(2)
 const conflict=low.length>1||(low.length>0&&(core.length||positive.some(l=>l.hits.length)))
 const best=positive.filter(l=>l.complete).at(-1)||low[0]
 const level=conflict?null:best?.level||null
 const practice=conflict?'conflict':level?'descriptor':core.length||positive.some(l=>l.hits.length)?'signal':'unknown'
 const near=positive.filter(l=>l.level>(level||0)&&l.missing.length===1&&l.hits.length&&(l.level===3?core.length>0:new Set(l.hits.map(h=>h.index)).size>=2)).at(-1)
 const issues=[]
 if(indices.length!==files.length)issues.push('partial')
 if(keep.length!==indices.length)issues.push('duplicate')
 if(f.some(x=>!valid(x.digest)))issues.push('identity')
 if(best&&!best.linked)issues.push('link')
 const strengthBand=strength(levels,core,conflict)
 if(level>=3&&!['action','outcome'].includes(strengthBand))issues.push('execution')
 const doc=issues[0]||(practice==='conflict'?'conflict':level?'sufficient':practice==='signal'?'limited':'unclear')
 const score=doc==='sufficient'&&level>=3?level:null
 return {strength:strengthBand,practice,level,score,review:conflict?null:!score&&level?level:near?.level||null,doc,issues,core,levels,ready:indices.length}
}
module.exports={evaluate}

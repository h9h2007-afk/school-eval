'use strict'
const current=require('../lib/advisory-engine.cjs')
const engines=[require('./engine.cjs'),require('./balanced.cjs'),require('./fourth.cjs')]
const valid=n=>Number.isInteger(n)&&n>=0&&n<=5
function classify(x,scores){
 if(!valid(x.a)||!valid(x.b))return 'invalid'
 if(x.a!==x.b)return 'different'
 if(!x.a)return 'insufficient'
 if(!scores)return 'identity'
 return scores.map(n=>!valid(n)||!n?'abstain':n===x.a?'equal':n>x.a?'higher':'lower')
}
function compare(x,r,c){
 const files=r?.attachments?.[c.id]||[],dig=files.map(f=>f.digest).sort()
 if(!x.teacherId||r?.waedTeacherId!==x.teacherId||x.cid!==c.id||!dig.length||
 !Array.isArray(x.fingerprints)||dig.length!==x.fingerprints.length||
 ![...x.fingerprints].sort().every((v,i)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)&&v===dig[i]))return classify(x,null)
 const a=current.currentAnalysis(r,c)
 if(!a)return 'reading'
 return classify(x,[current.displayAdvisory(r,a,c)?.score,...engines.map(e=>e.evaluate(c.id,files,a.results).score)])
}
async function attach(report,rows,criteria,q){
 if(report.reviewers?.length!==2||!report.reviewers.every(j=>j.submitted===true)||report.results?.length!==55)return
 const ids=rows.map(t=>t.snapshot.id)
 if(new Set(ids).size!==5||ids.some(id=>typeof id!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(id)))throw Error()
 const data=await q('eval_records?select=id,record_json&stage=eq.midyear&model_key=eq.teacher&id=in.('+ids.join(',')+')&limit=5')
 for(const x of report.results){
  const snap=rows.find(t=>t.slot===1+Math.floor(x.index/11)).snapshot
  const r=data.find(t=>t.id===snap.id)?.record_json
  try{
   x.benchmark=compare(x,r?.academicYear===snap.academicYear&&r?.id===snap.id?r:null,criteria[x.index%11])
  }catch{x.benchmark='error'}
 }
}
module.exports={attach,compare,classify}

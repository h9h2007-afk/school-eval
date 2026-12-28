// Comparable measurements for professional growth objectives, not performance grades.
const UNITS=Object.freeze({percent:'نسبة مئوية',count:'عدد',minutes:'دقائق',rate:'معدل رقمي'});
const MAX_READINGS=24;
const fail=(m,status=400)=>{throw Object.assign(Error(m),{status})};
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
const number=(v,unit)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=(unit==='percent'?100:1000000)&&(unit!=='count'||Number.isInteger(v))&&Math.abs(v*100-Math.round(v*100))<1e-6;
const note=v=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=500;
function read(m){
 if(!m||m.schema!==1||!Object.hasOwn(UNITS,m.unit)||!number(m.baseline,m.unit)||!number(m.target,m.unit)||m.target===m.baseline||!validDate(m.baselineDate)||!note(m.baselineNote)||!Array.isArray(m.readings)||m.readings.length>MAX_READINGS)return null;
 let prev=m.baselineDate;
 for(const r of m.readings){if(!r||!number(r.value,m.unit)||!validDate(r.date)||r.date<=prev||!note(r.note))return null;prev=r.date;}
 return m;
}
function result(raw){
 const m=read(raw);if(!m)return {status:'not_set',count:0};
 const last=m.readings.at(-1);if(!last)return {status:'awaiting',count:0};
 const delta=last.value-m.baseline,direction=Math.sign(m.target-m.baseline),toward=delta*direction,span=Math.abs(m.target-m.baseline),progress=Math.round(toward/span*100);
 return {status:toward>=span-1e-8?'achieved':toward>1e-8?'improved':toward< -1e-8?'regressed':'unchanged',count:m.readings.length,progress:Number.isFinite(progress)?Math.max(0,Math.min(100,progress)):0,delta:Math.round(delta*100)/100,lastDate:last.date,lastValue:last.value};
}
function save(raw,body,actor,now=new Date()){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(now),prior=read(raw);
 if(raw&&!prior)fail('تعذر التحقق من سجل القياس السابق؛ لا يمكن استبداله.',409);
 const actorName=String(actor?.name||'').slice(0,180),stamp=now.toISOString();
 if(body?.mode==='baseline'){
  if(prior?.readings.length)fail('لا يمكن تغيير خط الأساس أو المستهدف بعد تسجيل قياس لاحق.',409);
  const {unit,baseline,target,baselineDate,baselineNote}=body;
  if(!Object.hasOwn(UNITS,unit)||!number(baseline,unit)||!number(target,unit)||baseline===target||!validDate(baselineDate)||baselineDate>today||!note(baselineNote))fail('أدخل خط أساس ومستهدفًا مختلفين بنفس الوحدة وتاريخًا غير مستقبلي ومصدر القياس.');
  return {schema:1,unit,baseline,target,baselineDate,baselineNote:baselineNote.trim(),readings:[],updatedAt:stamp,updatedBy:actorName};
 }
 if(body?.mode!=='reading'||!prior)fail('احفظ خط الأساس والمستهدف أولاً.');
 const {value,date,source}=body,last=prior.readings.at(-1);
 if(!number(value,prior.unit)||!validDate(date)||date<=prior.baselineDate||date>today||last&&date<last.date||!note(source))fail('أدخل قياسًا صالحًا بتاريخ بعد خط الأساس وغير مستقبلي، ومصدرًا موثقًا مختصرًا.');
 // A same-day save deliberately corrects only that day's latest measurement.
 const readings=prior.readings.map(r=>({...r})),reading={value,date,note:source.trim(),updatedAt:stamp,updatedBy:actorName};
 if(last?.date===date)readings[readings.length-1]=reading;
 else{if(readings.length>=MAX_READINGS)fail('بلغ سجل القياسات الحد الأقصى (٢٤ قياسًا).',409);readings.push(reading);}
 return {...prior,readings,updatedAt:stamp,updatedBy:actorName};
}
module.exports={UNITS,read,result,save};

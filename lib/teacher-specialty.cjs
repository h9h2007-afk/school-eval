const {normalizeYear,scopedRoster,scopeError}=require('./leadership-scope.cjs');
const clean=v=>typeof v==='string'&&!['غير محدد','غير معروف','—','-'].includes(v.trim())?v.trim().slice(0,180):'';
const key=(year,id)=>'teacher_specialty_'+normalizeYear(year)+'_'+id;
const comparable=v=>clean(v).normalize('NFKC').replace(/\s+/g,' ');
function resolve(t,meta={}){
 const waedSubject=clean(t.subject),manualSubject=clean(meta.manualSubject);
 return {...t,subject:manualSubject||waedSubject||'غير محدد',subjectSource:manualSubject?'manual':waedSubject?'waed':'missing',waedSubject,manualSubject,subjectConflict:!!(manualSubject&&waedSubject&&comparable(manualSubject)!==comparable(waedSubject)),specialtyVersion:Number.isSafeInteger(meta.version)&&meta.version>0?meta.version:0};
}
async function load(query,snapshot,role){
 const allowed=scopedRoster(snapshot,role),byKey=new Map(allowed.map(t=>[key(snapshot.year,t.id),t.id])),saved=new Map();
 if(byKey.size){
  const rows=await query('eval_school_settings?id=in.('+[...byKey.keys()].join(',')+')&select=id,school_meta&limit='+byKey.size);
  if(!Array.isArray(rows))throw scopeError('تعذر تحميل التخصصات المحفوظة.',503);
  for(const row of rows)if(byKey.has(row.id)&&row.school_meta?.type==='teacher_specialty')saved.set(byKey.get(row.id),row.school_meta);
 }
 return {...snapshot,roster:snapshot.roster.map(t=>byKey.has(key(snapshot.year,t.id))?resolve(t,saved.get(t.id)):t)};
}
async function save(query,snapshot,role,updates,actor){
 if(!Array.isArray(updates)||!updates.length||updates.length>100)throw scopeError('قائمة تعديلات التخصص غير صالحة.',400);
 const allowed=new Map(scopedRoster(snapshot,role).map(t=>[t.id,t])),seen=new Set();
 const changes=updates.map(u=>{
  const t=allowed.get(u?.id);
  if(!t)throw scopeError('معلم خارج النطاق المخوّل.',403);
  if(seen.has(t.id)||!Number.isSafeInteger(u.version)||u.version<0)throw scopeError('تعديل مكرر أو نسخة غير صالحة.',400);
  seen.add(t.id);
  const subject=u.useWaed===true?'':clean(u.subject);
  if(u.useWaed===true?!t.waedSubject:!subject||typeof u.subject!=='string'||u.subject.trim().length>180||/[\u0000-\u001f\u007f]/.test(u.subject))throw scopeError('أدخل تخصصًا صالحًا أو اختر تخصص واعد المتاح.',400);
  return {t,u,subject};
 });
 const results=[];
 for(const {t,u,subject} of changes){
  if(t.specialtyVersion!==u.version){results.push({id:t.id,ok:false,conflict:true});continue;}
  const id=key(snapshot.year,t.id),meta={type:'teacher_specialty',manualSubject:subject,version:u.version+1,waedAtSave:t.waedSubject||''};
  const payload={school_meta:meta,updated_by:actor.name,updated_role:actor.role};
  try{
   const rows=u.version===0?await query('eval_school_settings?on_conflict=id',{method:'POST',prefer:'resolution=ignore-duplicates,return=representation',body:JSON.stringify({...payload,id,branding:{}})}):await query('eval_school_settings?id=eq.'+id+'&school_meta->>version=eq.'+u.version,{method:'PATCH',prefer:'return=representation',body:JSON.stringify(payload)});
   results.push({id:t.id,ok:Array.isArray(rows)&&rows.length===1,conflict:!Array.isArray(rows)||rows.length!==1});
  }catch(e){results.push({id:t.id,ok:false,error:'تعذر الحفظ السحابي؛ أعد المحاولة بعد تحديث البيانات.'});}
 }
 return results;
}
module.exports={resolve,load,save,key};

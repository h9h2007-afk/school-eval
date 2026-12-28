// The log records explicit human-confirmed contact, not message delivery or approval.
// Separate school metadata row per year; no grade or evidence write.
const {directory,normalizeYear,ROLE_LABELS,scopeError}=require('./leadership-scope.cjs');
const type='weekly_followup_v1',key=year=>type+'_'+normalizeYear(year),topics=['evidence','meeting','growth'];
const fail=(m,s=400)=>{throw scopeError(m,s)};
const validDate=v=>typeof v==='string'&&v.length<=35&&Number.isFinite(Date.parse(v));
async function read(query,snapshot){
 const r=await query('eval_school_settings?id=eq.'+key(snapshot.year)+'&select=id,school_meta&limit=1');
 if(!Array.isArray(r))fail('تعذرت قراءة سجل المتابعة.',503);
 if(!r.length)return {type,version:0,rows:{}};
 const m=r[0].school_meta;
 if(m?.type!==type||!Number.isSafeInteger(m.version)||m.version<1||!m.rows||typeof m.rows!=='object'||Array.isArray(m.rows))fail('تعذر التحقق من سجل المتابعة.',503);
 return m;
}
function project(meta,snapshot,actor){
 const rows=Object.create(null);
 for(const t of directory(snapshot,actor.role)){
  const entries=Object.entries(meta.rows[t.id]||{}).filter(([r,v])=>Object.hasOwn(ROLE_LABELS,r)&&validDate(v?.at)&&Array.isArray(v.topics)&&v.topics.length&&v.topics.every(x=>topics.includes(x))).map(([role,v])=>({role,at:v.at,topics:v.topics}));
  if(entries.length)rows[t.id]=entries.sort((a,b)=>b.at.localeCompare(a.at));
 }
 return {academicYear:snapshot.year,version:meta.version,rows};
}
async function load(query,snapshot,actor){return project(await read(query,snapshot),snapshot,actor)}
async function save(query,snapshot,actor,body,now=new Date()){
 const ids=new Set(directory(snapshot,actor.role).map(t=>t.id)),id=String(body.teacherId||'');
 if(!ids.has(id))fail('المعلم خارج نطاق صلاحيتك.',403);
 if(!Object.hasOwn(ROLE_LABELS,actor.role)||normalizeYear(body.academicYear)!==normalizeYear(snapshot.year)||!Number.isSafeInteger(body.version)||body.version<0)fail('حدّث بيانات العام والمتابعة.',409);
 if(body.confirmed!==true||!Array.isArray(body.topics)||!body.topics.length||body.topics.length>3||new Set(body.topics).size!==body.topics.length||body.topics.some(t=>!topics.includes(t)))fail('أكّد تسجيل التواصل الفعلي وحدد موضوعه.');
 const prior=await read(query,snapshot);if(prior.version!==body.version)fail('حدثت متابعة من جهاز آخر؛ حدّث البيانات.',409);
 const next={type,version:prior.version+1,rows:{...prior.rows,[id]:{...prior.rows[id],[actor.role]:{at:now.toISOString(),topics:body.topics}}}},payload={school_meta:next,updated_by:actor.name,updated_role:actor.role};
 const r=prior.version===0?await query('eval_school_settings?on_conflict=id',{method:'POST',prefer:'resolution=ignore-duplicates,return=representation',body:JSON.stringify({id:key(snapshot.year),...payload,branding:{}})}):await query('eval_school_settings?id=eq.'+key(snapshot.year)+'&school_meta->>version=eq.'+prior.version,{method:'PATCH',prefer:'return=representation',body:JSON.stringify(payload)});
 if(!Array.isArray(r)||r.length!==1)fail('تعارض في الحفظ السحابي؛ حدّث البيانات.',409);
 return project(next,snapshot,actor);
}
module.exports={load,save,key};

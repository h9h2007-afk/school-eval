// Independent cloud metadata; never update eval_records, scores, or approvals.
// Same isolated settings-row pattern as teacher-specialty.cjs.
const {normalizeYear,directory,scopeError}=require('./leadership-scope.cjs');
const TYPES={notice:'review_notification_baseline_v1',schedule:'review_schedule_v1'};
const key=(year,kind,role='')=>TYPES[kind]+'_'+normalizeYear(year)+(kind==='notice'?'_'+role:'');
const states=new Set(['draft','review','documented','returned','submitted','approved']);
const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=100000;
function cleanBaseline(rows,allowed){
 const result=Object.create(null);
 if(!rows||typeof rows!=='object'||Array.isArray(rows))throw scopeError('بيانات مقارنة التنبيهات غير صالحة.',400);
 for(const id of allowed){
  if(!Object.hasOwn(rows,id))continue;
  const r=rows[id],e=r?.e,w=r?.w;
  result[id]={e:e&&count(e.files)&&count(e.refs)?{files:e.files,refs:e.refs,latest:typeof e.latest==='string'&&e.latest.length<40&&Number.isFinite(Date.parse(e.latest))?e.latest:null}:null,w:states.has(w)?w:null};
 }
 return result;
}
function dateWindow(year){
 // The dates for 1448 are the approved school window, converted from Umm al-Qura.
 // Do not apply these dates automatically to a future academic year.
 return normalizeYear(year)==='1448'?{from:'2027-01-17',to:'2027-02-11'}:null;
}
function validateSlot(slot,window){
 if(!window)throw scopeError('لم تحدد المدرسة فترة المراجعة لهذا العام.',409);
 const day=String(slot?.day||''),time=String(slot?.time||''),duration=Number(slot?.duration);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!/^\d{2}:\d{2}$/.test(time)||!Number.isFinite(Date.parse(day+'T12:00:00Z'))||new Date(day+'T12:00:00Z').toISOString().slice(0,10)!==day||day<window.from||day>window.to)throw scopeError('اختر يومًا ضمن فترة المراجعة.',400);
 const weekday=new Date(day+'T12:00:00Z').getUTCDay(),[hour,min]=time.split(':').map(Number),start=hour*60+min;
 if(weekday===5||weekday===6||hour>23||min>59||![15,20,30,40,45,60].includes(duration)||start<435||start+duration>745)throw scopeError('اختر موعدًا خلال الدوام من الأحد إلى الخميس (٧:١٥–١٢:٢٥).',400);
 return {day,time,duration};
}
const mins=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const overlaps=(a,b)=>a.day===b.day&&mins(a.time)<mins(b.time)+b.duration&&mins(b.time)<mins(a.time)+a.duration;
async function get(query,id,type){
 const rows=await query('eval_school_settings?id=eq.'+id+'&select=id,school_meta&limit=1');
 if(!Array.isArray(rows))throw scopeError('تعذر قراءة بيانات المتابعة السحابية.',503);
 if(!rows.length)return {type,version:0,rows:{}};
 const meta=rows[0].school_meta;
 if(meta?.type!==type||!Number.isSafeInteger(meta.version)||meta.version<1||!meta.rows||typeof meta.rows!=='object'||Array.isArray(meta.rows))throw scopeError('تعذر التحقق من بنية المتابعة السحابية.',503);
 return meta;
}
async function put(query,id,meta,version,actor){
 if(meta.version!==version)throw scopeError('تم التحديث من جهاز آخر؛ حدّث البيانات ثم حاول مجددًا.',409);
 const next={...meta,version:version+1,updatedAt:new Date().toISOString()},payload={school_meta:next,updated_by:actor.name,updated_role:actor.role};
 const res=version===0?await query('eval_school_settings?on_conflict=id',{method:'POST',prefer:'resolution=ignore-duplicates,return=representation',body:JSON.stringify({id,...payload,branding:{}})}):await query('eval_school_settings?id=eq.'+id+'&school_meta->>version=eq.'+version,{method:'PATCH',prefer:'return=representation',body:JSON.stringify(payload)});
 if(!Array.isArray(res)||res.length!==1)throw scopeError('تم التحديث من جهاز آخر؛ حدّث البيانات ثم حاول مجددًا.',409);
 return next;
}
const scopedRows=(rows,allowed)=>Object.fromEntries([...allowed].filter(id=>Object.hasOwn(rows,id)).map(id=>[id,rows[id]]));
async function load(query,snapshot,actor){
 const allowed=new Set(directory(snapshot,actor.role).map(t=>t.id));
 const [notice,schedule]=await Promise.all([get(query,key(snapshot.year,'notice',actor.role),TYPES.notice),get(query,key(snapshot.year,'schedule'),TYPES.schedule)]);
 return {academicYear:snapshot.year,notice:{version:notice.version,rows:cleanBaseline(notice.rows,allowed),updatedAt:notice.updatedAt||null},schedule:{version:schedule.version,rows:scopedRows(schedule.rows,allowed),window:dateWindow(snapshot.year)}};
}
async function saveNotice(query,snapshot,actor,body){
 const allowed=new Set(directory(snapshot,actor.role).map(t=>t.id)),id=key(snapshot.year,'notice',actor.role),prior=await get(query,id,TYPES.notice);
 if(normalizeYear(body.academicYear)!==normalizeYear(snapshot.year)||!Number.isSafeInteger(body.version)||body.version<0)throw scopeError('حدث العام الدراسي وبيانات المزامنة.',409);
 // Only the caller's non-official read markers; validate every permitted field.
 const rows=cleanBaseline(body.rows,allowed);
 const next=await put(query,id,{...prior,rows},body.version,actor);
 return {version:next.version,rows,updatedAt:next.updatedAt};
}
async function saveSchedule(query,snapshot,actor,body,teachers){
 const yr=normalizeYear(snapshot.year),allowed=new Set(directory(snapshot,actor.role).map(t=>t.id)),teacher=String(body.teacherId||'');
 if(!allowed.has(teacher))throw scopeError('المعلم خارج نطاق صلاحيتك.',403);
 if(normalizeYear(body.academicYear)!==yr||!Number.isSafeInteger(body.version)||body.version<0)throw scopeError('حدث العام وبيانات المزامنة.',409);
 const id=key(snapshot.year,'schedule'),prior=await get(query,id,TYPES.schedule);
 if(prior.version!==body.version)throw scopeError('تم تعديل جدول المواعيد من جهاز آخر؛ حدث القائمة.',409);
 const assignments=new Map(directory(snapshot,'principal').map(t=>[t.id,t.reviewerRole])),reviewer=assignments.get(teacher);
 const t=teachers.find(t=>t.id===teacher);
 if(!t||['duplicate','year_unknown'].includes(t.status))throw scopeError('تحقق من السجل أولاً.',409);
 if(t.reviewDocumented||['approved','submitted'].includes(t.workflow))throw scopeError('المراجعة موثقة أو مرسلة أو معتمدة بالفعل.',409);
 const rows={...prior.rows};
 if(body.cancel===true){if(!Object.hasOwn(rows,teacher))throw scopeError('لا يوجد موعد محفوظ.',409);delete rows[teacher];}
 else{
  if(!reviewer)throw scopeError('تعيين مقوّم مؤكد مطلوب قبل جدولة الموعد.',409);
  const slot=validateSlot(body.slot,dateWindow(snapshot.year));
  for(const [other,existing] of Object.entries(rows)){
   if(other!==teacher&&assignments.get(other)===reviewer&&overlaps(slot,existing))throw scopeError('يتعارض الموعد مع لقاء آخر للمقوّم؛ اختر وقتًا مختلفًا.',409);
  }
  rows[teacher]={...slot,reviewerRole:reviewer,updatedAt:new Date().toISOString()};
 }
 const next=await put(query,id,{...prior,rows},body.version,actor);
 return {version:next.version,rows:scopedRows(next.rows,allowed),window:dateWindow(snapshot.year)};
}
module.exports={key,cleanBaseline,dateWindow,validateSlot,overlaps,load,saveNotice,saveSchedule};

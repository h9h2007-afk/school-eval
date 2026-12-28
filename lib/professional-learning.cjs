// School professional-learning programs. Isolated settings metadata; no evaluation writes.
const {randomUUID}=require('node:crypto');
const {normalizeYear,directory,scopeError,CRITERIA,ROLE_LABELS}=require('./leadership-scope.cjs');
const impact=require('./professional-impact.cjs');
const TYPE='professional_learning_v1',key=year=>TYPE+'_'+normalizeYear(year);
const kinds=['visit','plc','training'],statuses=['planned','active','completed','canceled'];
const fail=(m,s=400)=>{throw scopeError(m,s)};
const clean=(s,max)=>typeof s==='string'&&s.trim().length&&s.trim().length<=max?s.trim():null;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
const day=now=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const ids=p=>[...p.participants,...(p.mentor?[p.mentor]:[])];
const visible=(p,allowed)=>ids(p).every(id=>allowed.has(id));
const known=s=>s&&!['غير محدد','غير معروف','—','-'].includes(s);
const eligible=(t,c)=>t?.status==='ready'&&t.signals?.some(s=>s.id===c&&s.source==='approved'&&s.reasons?.length);
async function read(query,snapshot){
 const rows=await query('eval_school_settings?id=eq.'+key(snapshot.year)+'&select=id,school_meta&limit=1');
 if(!Array.isArray(rows))fail('تعذر قراءة برامج التعلم السحابية.',503);
 if(!rows.length)return {type:TYPE,version:0,programs:[]};
 const m=rows[0].school_meta;
 if(m?.type!==TYPE||!Number.isSafeInteger(m.version)||m.version<1||!Array.isArray(m.programs)||m.programs.length>150||m.programs.some(p=>!p||typeof p.id!=='string'||!Array.isArray(p.participants)||!p.participants.length||p.participants.some(x=>typeof x!=='string')||!statuses.includes(p.status)||!kinds.includes(p.kind)||!Object.hasOwn(ROLE_LABELS,p.ownerRole)))fail('تعذر التحقق من سجل البرامج السحابي.',503);
 return m;
}
function project(meta,snapshot,actor){
 const teachers=directory(snapshot,actor.role),allowed=new Set(teachers.map(t=>t.id));
 return {academicYear:snapshot.year,version:meta.version,updatedAt:meta.updatedAt||null,programs:meta.programs.filter(p=>visible(p,allowed)).map(p=>({...p,canEdit:actor.role==='principal'||p.ownerRole===actor.role,impactResult:impact.result(p.measurement)})),teachers:teachers.map(t=>({id:t.id,name:t.name,subject:t.subject}))};
}
async function load(query,snapshot,actor){return project(await read(query,snapshot),snapshot,actor)}
async function save(query,snapshot,actor,body,dashboard=[],now=new Date()){
 const teachers=directory(snapshot,actor.role),allowed=new Set(teachers.map(t=>t.id)),map=new Map(dashboard.map(t=>[t.teacherId,t]));
 if(!normalizeYear(snapshot.year)||normalizeYear(body.academicYear)!==normalizeYear(snapshot.year)||!Number.isSafeInteger(body.version)||body.version<0)fail('حدّث العام وبيانات المزامنة.',409);
 const prior=await read(query,snapshot);
 if(prior.version!==body.version)fail('تم التحديث من جهاز آخر؛ حدّث القائمة ثم حاول.',409);
 const programs=prior.programs.map(p=>({...p})),today=day(now),stamp=now.toISOString();
 if(body.op==='create'){
  const {kind,source,criterion,participants,mentor='',plannedDate}=body,title=clean(body.title,120);
  if(programs.length>=150)fail('بلغ عدد برامج العام الحد الأقصى.',409);
  if(!kinds.includes(kind)||!['approved','manual'].includes(source)||!CRITERIA.some(([id])=>id===criterion)||!title||!date(plannedDate)||!Array.isArray(participants)||participants.length<(kind==='plc'?2:1)||participants.length>100||new Set(participants).size!==participants.length)fail('استكمل نوع البرنامج ومحوره والموعد والمشاركين (مجتمع التعلم يحتاج اثنين على الأقل).');
  if(participants.some(id=>!allowed.has(id))||mentor&&!allowed.has(mentor))fail('يوجد معلم خارج نطاق صلاحيتك.',403);
  if(source==='approved'&&participants.some(id=>!eligible(map.get(id),criterion)))fail('الاحتياج المعتمد لأحد المشاركين غير مؤكد؛ حدّث اللوحة.',409);
  if(mentor){
   const t=map.get(mentor);
   if(participants.includes(mentor)||t?.status!=='ready'||!t.mentorCriteria?.includes(criterion)||!known(t.subject)||!participants.every(id=>map.get(id)?.subject===t.subject))fail('لا يوجد تحقق من ممارسة وأثر المضيف في تخصص جميع المشاركين.',409);
  }
  if(programs.some(p=>p.status!=='canceled'&&p.kind===kind&&p.criterion===criterion&&p.plannedDate===plannedDate&&p.participants.length===participants.length&&participants.every(id=>p.participants.includes(id))))fail('يوجد برنامج مطابق في هذا الموعد.',409);
  programs.push({id:randomUUID(),kind,source,criterion,title,participants:[...participants],mentor,plannedDate,status:'planned',ownerRole:actor.role,createdAt:stamp,updatedAt:stamp});
 }else{
  const p=programs.find(p=>p.id===body.id);
  if(!p||!visible(p,allowed)||actor.role!=='principal'&&p.ownerRole!==actor.role)fail('البرنامج غير متاح للتعديل ضمن صلاحيتك.',403);
  if(body.op==='start'&&p.status==='planned'){p.status='active';}
  else if(body.op==='complete'&&p.status==='active'){
   const note=clean(body.note,500);
   if(!note||!date(body.actualDate)||body.actualDate>today||p.measurement&&body.actualDate<p.measurement.baselineDate)fail('أدخل تاريخ التنفيذ الفعلي ومخرجاته بعد خط الأساس إن وجد.');
   p.status='completed';p.actualDate=body.actualDate;p.completionNote=note;
  }else if(body.op==='cancel'&&['planned','active'].includes(p.status)){const note=clean(body.note,500);if(!note)fail('اذكر سبب الإلغاء.');p.status='canceled';p.cancelNote=note;}
  else if(body.op==='measure'&&p.status!=='canceled'){
   const m=body.measurement;
   if(!clean(m?.mode==='baseline'?m.indicator:p.indicator,160))fail('حدد مؤشر الأثر القابل للقياس.');
   if(m?.mode==='baseline'&&p.status==='completed')fail('يجب توثيق خط الأساس قبل إكمال التنفيذ.',409);
   if(m?.mode==='reading'&&(p.status!=='completed'||m.date<p.actualDate))fail('سجّل قياس الأثر بعد التنفيذ الفعلي.',409);
   p.measurement=impact.save(p.measurement,m,actor,now);
   if(m.mode==='baseline')p.indicator=m.indicator.trim();
  }else fail('الإجراء غير متاح لهذه الحالة.',409);
  p.updatedAt=stamp;
 }
 const next={type:TYPE,version:prior.version+1,programs,updatedAt:stamp},payload={school_meta:next,updated_by:actor.name,updated_role:actor.role},id=key(snapshot.year);
 const r=prior.version===0?await query('eval_school_settings?on_conflict=id',{method:'POST',prefer:'resolution=ignore-duplicates,return=representation',body:JSON.stringify({id,...payload,branding:{}})}):await query('eval_school_settings?id=eq.'+id+'&school_meta->>version=eq.'+prior.version,{method:'PATCH',prefer:'return=representation',body:JSON.stringify(payload)});
 if(!Array.isArray(r)||r.length!==1)fail('تعارض سحابي؛ حدّث القائمة ثم حاول.',409);
 return project(next,snapshot,actor);
}
module.exports={load,save,key,eligible};

const crypto=require('node:crypto');
const ROLE_LABELS = Object.freeze({principal:'مدير المدرسة',vice_principal:'وكيل الشؤون التعليمية',student_vp:'وكيل شؤون الطلاب',first_grade_vp:'وكيل الصف الأول'});
const CRITERIA = Object.freeze([
 ['c_duties','أداء الواجبات الوظيفية',10],['c_plc','التفاعل مع المجتمع المهني',10],['c_parents','التفاعل مع أولياء الأمور',10],['c_strategies','التنويع في استراتيجيات التدريس',10],['c_improve_results','تحسين نتائج المتعلمين',10],['c_lesson_plan','إعداد خطط التعلم وتنفيذها',10],['c_tech','توظيف التقنيات والوسائل التعليمية',10],['c_environment','تهيئة بيئة تعليمية داعمة',5],['c_classroom_mgmt','الإدارة الصفية',5],['c_analysis','تحليل نتائج المتعلمين وتشخيص مستوياتهم',10],['c_assessment','تنوع أساليب التقويم',10]
]);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MODEL_ROLES={student_vp:'admin',vice_principal:'staff_performance_deputy',first_grade_vp:'first_grade_deputy'};
const asText=(v,n=180)=>typeof v==='string'?v.slice(0,n).trim():'';
const knownSubject=v=>{const s=asText(v);return ['غير محدد','غير معروف','—','-'].includes(s)?'':s};
const normalizeYear=v=>{const m=String(v||'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).match(/\b(1[345]\d{2})\b/);return m?m[1]:''};
const academicYear=()=>{const v=process.env.WAED_ACADEMIC_YEAR||'1448/1449هـ';if(!/^1[345]\d{2}\/1[345]\d{2}هـ$/.test(v))throw scopeError('العام الدراسي في إعداد الربط غير صالح.',503);return v};
const scopeError=(message,status=403)=>Object.assign(new Error(message),{status});
function roleCodes(env=process.env){
 const codes={principal:asText(env.PRINCIPAL_CODE,500),vice_principal:asText(env.VICE_PRINCIPAL_CODE,500),student_vp:asText(env.STUDENT_VP_CODE,500),first_grade_vp:asText(env.FIRST_GRADE_VP_CODE,500)};
 // No fallback to the shared school-code or another role's code.
 const out=Object.create(null);for(const role of Object.keys(codes)){const c=codes[role];out[role]=c&&Object.values(codes).filter(x=>x===c).length===1&&c!==asText(env.SCHOOL_CODE,500)?c:'';}
 return out;
}
function safeEqual(a,b){const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length>0&&x.length===y.length&&crypto.timingSafeEqual(x,y)}
function sessionSecret(env=process.env){return asText(env.CLOUD_SESSION_SECRET,1000)||(env.SUPABASE_SERVICE_ROLE_KEY?crypto.createHash('sha256').update('school-eval-session:'+env.SUPABASE_SERVICE_ROLE_KEY.trim()).digest('hex'):'')}
function verifyRequestSession(req, env=process.env){
 const token=String(req?.headers?.authorization||'').replace(/^Bearer\s+/,'')||String(req?.headers?.['x-cloud-token']||'');const [body,sig,...rest]=token.split('.');
 const secret=sessionSecret(env);if(!body||!sig||rest.length||!secret)return null;
 if(!safeEqual(sig,crypto.createHmac('sha256',secret).update(body).digest('base64url')))return null;
 try{const data=JSON.parse(Buffer.from(body,'base64url').toString());if(!Object.hasOwn(ROLE_LABELS,data.role)||!roleCodes(env)[data.role]||!Number.isFinite(data.exp)||data.exp<Date.now())return null;return data}catch{return null}
}
async function readRoster(env=process.env, fetcher=fetch){
 const year=academicYear(),bridge=asText(env.WAED_BRIDGE_URL,2000),key=asText(env.WAED_SYNC_SECRET,2000);
 if(!bridge||!key)throw scopeError('ربط توزيع المعلمين في واعد غير مهيأ.',503);
 let r,body;try{r=await fetcher(bridge,{method:'POST',headers:{'Content-Type':'application/json','x-sync-key':key},body:JSON.stringify({action:'leadership_roster',academicYear:year}),signal:AbortSignal.timeout(15000)});body=await r.json()}catch{throw scopeError('تعذر الاتصال بمصدر توزيع المعلمين في واعد.',503)}
 if(!r.ok||body?.ok!==true||body.schema!==1||body.academicYear!==year||!Array.isArray(body.teachers))throw scopeError('جسر واعد لا يوفر توزيعًا مؤكّدًا لهذا العام. لم تُعرض بيانات تخمينية.',503);
 const seen=new Set();const roster=body.teachers.map(t=>{
  if(!UUID.test(t.id)||seen.has(t.id)||!asText(t.name)||!Array.isArray(t.assignments))throw scopeError('بيانات توزيع واعد غير متسقة.',503);
  seen.add(t.id);
  const unique=new Map();for(const a of t.assignments){if(!UUID.test(a.reviewerId)||!Array.isArray(a.roles))throw scopeError('بيانات المراجع غير متسقة.',503);unique.set(a.reviewerId,{id:a.reviewerId,label:asText(a.reviewerName),roles:a.roles.filter(x=>typeof x==='string')});}
  return {id:t.id,name:asText(t.name),subject:knownSubject(t.subject)||knownSubject(t.specialty)||'غير محدد',subjectSource:asText(t.subjectSource)||((knownSubject(t.subject)||knownSubject(t.specialty))?'waed':'missing'),assignments:[...unique.values()]};
 });
 return {year,roster};
}
function assignmentRole(a){
 if(a?.roles?.includes('admin')&&a.label==='وكيل شؤون الطلاب')return 'student_vp';
 if(a?.roles?.includes('staff_performance_deputy'))return 'vice_principal';
 if(a?.roles?.includes('first_grade_deputy'))return 'first_grade_vp';
 return '';
}
function scopedRoster(snapshot, role){
 if(role==='principal')return snapshot.roster;
 if(!Object.hasOwn(MODEL_ROLES,role))throw scopeError('صلاحية المراجع غير معتمدة.');
 const ids=new Set(snapshot.roster.flatMap(t=>t.assignments.filter(a=>assignmentRole(a)===role).map(a=>a.id)));
 // A shared / misassigned role is not an identity: fail closed on ambiguity.
 if(ids.size!==1)throw scopeError('تعذر تحديد مراجع واحد مطابق للصلاحية في واعد؛ راجع توزيع المدرسة.',403);
 const reviewer=[...ids][0];
 return snapshot.roster.filter(t=>t.assignments.length===1&&t.assignments[0].id===reviewer&&assignmentRole(t.assignments[0])===role);
}
function specialtyFields(t){return {subjectSource:t.subjectSource==='manual'?'manual':knownSubject(t.subject)?'waed':'missing',waedSubject:t.waedSubject??knownSubject(t.subject),manualSubject:t.manualSubject||'',subjectConflict:!!t.subjectConflict,specialtyVersion:t.specialtyVersion||0};}
function directory(snapshot,role){
 return scopedRoster(snapshot,role).map(t=>{
  const a=t.assignments.length===1?t.assignments[0]:null;
  return {id:t.id,name:t.name,subject:t.subject,...specialtyFields(t),reviewer:a?(ROLE_LABELS[assignmentRole(a)]||a.label||'مراجع غير مصنف'):(t.assignments.length?'توزيع متعارض':'غير موزع'),reviewerLabel:a?.label||'',reviewerRole:assignmentRole(a)};
 });
}
const teacherScopeIds=(snapshot,role)=>new Set(scopedRoster(snapshot,role).map(t=>t.id));
function assertTeacherScope(scope,id){if(!scope.has(String(id||'')))throw scopeError('هذا السجل خارج نطاق المعلمين المكلف بهم.')}
function getRecordTeacher(row){return String(row?.record_json?.waedTeacherId||row?.waedTeacherId||'')}
// Ministry guide p.66: integer levels, with existing cloud midpoint convention.
function performanceBand(score,rated,expected){
 if(!rated)return 'غير مقيم بعد';
 if(rated!==expected)return 'تقييم غير مكتمل';
 const n=Math.round(Number(score)*100)/100;
 if(!Number.isFinite(n)||n<1||n>5)return 'غير محدد';
 return n>=4.5?'مثالي':n>=3.5?'تخطى التوقعات':n>=2.5?'وافق التوقعات':n>=1.5?'بحاجة إلى تطوير':'غير مرضٍ';
}
function sameReadingFile(row,file){
      const ref=row?.sourceIdentity||row;
      return !!ref&&['evidenceId','digest','revision','storagePath','sizeBytes','mimeType'].every(k=>!ref[k]||(!row.sourceIdentity&&!file?.[k])||String(ref[k])===String(file?.[k]??''));
    }
function projectSafeRecord(row){const r=row.record_json||{}; return {autoEvidence:r.autoEvidence?{state:r.autoEvidence.state,at:r.autoEvidence.at,partial:!!r.autoEvidence.partial,queueState:r.advisoryQueue?.state}:null,inventory:require("./waed-inventory.cjs").index(r.attachments,CRITERIA.map(([cid])=>cid)),version:Number(row.version||r.version||0),recordId:String(row.id||''),teacherId:getRecordTeacher(row),year:normalizeYear(r.academicYear||''),stage:row.stage||r.stage||'midyear',model:row.model_key||r.modelKey||'teacher',workflow:row.workflow_status||r.workflowStatus||'draft',subject:knownSubject(row.subject)||knownSubject(r.subject),documented:r.reviewSession?.schema===1&&r.reviewSession?.acknowledged===true&&r.reviewSession?.plan?.length===11,cached:CRITERIA.filter(([id])=>{const files=r.attachments?.[id]||[],a=r.aiAnalyses?.[id];return files.length&&a?.totalEvidence===files.length&&Array.isArray(a.results)&&a.results.length===files.length&&a.results.every((v,i)=>sameReadingFile(v,files[i])&&v?.name===(files[i]?.name||('شاهد '+(i+1))))&&a.results.some(v=>v?.ok===true&&v?.visual===true)}).length,fullyRead:CRITERIA.filter(([id])=>{const files=r.attachments?.[id]||[],a=r.aiAnalyses?.[id];return files.length&&a?.totalEvidence===files.length&&Array.isArray(a.results)&&a.results.length===files.length&&a.results.every((v,i)=>sameReadingFile(v,files[i])&&v?.name===(files[i]?.name||('شاهد '+(i+1)))&&v?.ok===true&&v?.visual===true)}).length,band:asText(row.rating_band||''),scores:Object.fromEntries(CRITERIA.map(([id])=>{const v=Number(r.scores?.[id]);return [id,Number.isInteger(v)&&v>=1&&v<=5?v:null]})),evidenceCount:Object.fromEntries(CRITERIA.map(([id])=>[id,Array.isArray(r.attachments?.[id])?r.attachments[id].length:0]))};}
function leadershipDataset(snapshot,role,rows,stage='midyear'){
 const roster=scopedRoster(snapshot,role),year=normalizeYear(snapshot.year),byId=new Map(roster.map(t=>[t.id,[]]));
 let unmatched=0;
 for(const raw of rows){const r=projectSafeRecord(raw);if(r.model!=='teacher'||r.stage!==stage)continue;if(!byId.has(r.teacherId)){if(role==='principal')unmatched++;continue;}byId.get(r.teacherId).push(r);}
 return {academicYear:snapshot.year,scope:ROLE_LABELS[role],stage,unmatched,criteria:CRITERIA.map(([id,title,weight])=>({id,title,weight})),teachers:roster.map(t=>{
  const candidates=byId.get(t.id)||[],valid=candidates.filter(r=>r.year===year),legacy=candidates.filter(r=>!r.year);
  const a=t.assignments.length===1?t.assignments[0]:null;
  const reviewer=a?(ROLE_LABELS[assignmentRole(a)]||a.label||'مراجع غير مصنف'):(t.assignments.length?'توزيع متعارض':'غير موزع');
  if(valid.length!==1||legacy.length){return {id:t.id,name:t.name,subject:t.subject,reviewer,status:valid.length>1||legacy.length>1?'duplicate':legacy.length?'year_unknown':'no_record',rated:0,covered:0,cached:0,weighted:null,band:null,scores:{},workflow:null,...specialtyFields(t),readiness:valid.length>1||legacy.length?'record_conflict':'no_record'};}
  const r=valid[0],rated=Object.values(r.scores).filter(v=>v!==null).length,covered=Object.values(r.evidenceCount).filter(n=>n>0).length;
  const weighted=rated===CRITERIA.length?Number(CRITERIA.reduce((sum,[id,,w])=>sum+r.scores[id]*w/100,0).toFixed(2)):null;
  const subject=knownSubject(t.subject)||'غير محدد',subjectSource=specialtyFields(t).subjectSource;
  const readiness=stage!=='midyear'?'not_applicable':r.workflow==='approved'?'approved':r.documented?'documented':subjectSource==='missing'?'missing_subject':rated<11?'missing_scores':r.cached<11?'partial_readings':'ready';
  return {id:t.id,name:t.name,subject,...specialtyFields(t),previousSubject:subjectSource==='missing'?r.subject:'',reviewer,status:rated===11?'complete':rated?'partial':'not_started',rated,covered,savedEvidenceCount:r.evidenceCount,savedInventory:r.inventory,inventoryVersion:r.version,inventoryRecordId:r.recordId,autoEvidence:r.autoEvidence,cached:r.cached,fullyRead:r.fullyRead,reviewDocumented:r.documented,readiness,weighted,band:weighted!==null?performanceBand(weighted,rated,CRITERIA.length):null,scores:r.scores,workflow:r.workflow};
 })};
}
function signGrant(url,teacherId,role,expires,env){const secret=sessionSecret(env);return secret?crypto.createHmac('sha256',secret).update(JSON.stringify([url,teacherId,role,expires])).digest('base64url'):''}
function fileGrant(url,teacherId,role,env=process.env){
 const expires=Date.now()+600000;return expires+'.'+signGrant(url,teacherId,role,expires,env);
}
function verifyFileGrant(url,teacherId,role,grant,env=process.env){
 const [raw,sig,...rest]=String(grant||'').split('.'),expires=Number(raw);
 return UUID.test(teacherId)&&!rest.length&&Number.isSafeInteger(expires)&&expires>Date.now()&&expires<=Date.now()+600000&&safeEqual(signGrant(url,teacherId,role,expires,env),sig);
}

module.exports={ROLE_LABELS,CRITERIA,performanceBand,normalizeYear,academicYear,scopeError,roleCodes,safeEqual,sessionSecret,verifyRequestSession,readRoster,scopedRoster,directory,teacherScopeIds,assertTeacherScope,getRecordTeacher,projectSafeRecord,leadershipDataset,fileGrant,verifyFileGrant};

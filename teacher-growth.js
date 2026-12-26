/* Private mobile teacher portal. No credential persistence; demo never calls the network. */
(function(){
'use strict';
const get=id=>document.getElementById(id),a=v=>String(v??'').replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]),make=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e;},add=(p,tag,txt,cls)=>{const e=make(tag,txt,cls);p.append(e);return e;};
const methods=[['practice','٧٠٪ · تطبيق وممارسة'],['peer','٢٠٪ · تبادل الخبرات'],['training','١٠٪ · تدريب وتعلم ذاتي']],statuses={pending:'لم يبدأ',doing:'قيد التنفيذ',done:'مكتمل'};
let data=null,request=null,demo=false,busy=false,epoch=0;
const message=(s)=>{get('growthMessage').textContent=s;};
function fmt(v){try{return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{dateStyle:'long',timeZone:'Asia/Riyadh'}).format(new Date((v||'').slice(0,10)+'T12:00:00Z'));}catch{return 'غير محدد';}}
function button(p,text,fn,cls){const b=add(p,'button',text,cls);b.type='button';b.addEventListener('click',fn);return b;}
function select(p,v,disabled){const s=add(p,'select');for(const [key,label] of Object.entries(statuses)){const o=add(s,'option',label);o.value=key;o.selected=key===v;}s.disabled=disabled;return s;}
function showTab(which){
 get('growth').hidden=which!=='growth';get('report').hidden=which!=='report';
 get('growthTab').setAttribute('aria-selected',String(which==='growth'));get('reportTab').setAttribute('aria-selected',String(which==='report'));
}
function download(file){
 const bytes=Uint8Array.from(atob(file.data),x=>x.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'})),b=make('a');b.href=url;b.download=file.name;document.body.append(b);b.click();b.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function fileData(f){if(!f)return null;if(f.size>1572864)throw Error('حجم الشاهد الأقصى ١٫٥ ميغابايت.');const bytes=new Uint8Array(await f.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return {name:f.name,data:btoa(binary)};}
const fresh=()=>({practice:'pending',peer:'pending',training:'pending',note:'',support:'',files:[]});
function render(){
 const root=get('growthContent');root.replaceChildren();if(!data){add(root,'p','لا تتوفر خطة متابعة معتمدة حاليًا.');return;}
 const submissions=data.teacherSubmissions||{},entries=data.entries||{};
 const done=Object.values(submissions).reduce((n,x)=>n+methods.filter(([k])=>x[k]==='done').length,0),confirmed=Object.values(entries).reduce((n,x)=>n+methods.filter(([k])=>x[k]==='done').length,0),pending=Object.values(submissions).filter(x=>!x.reviewedAt).length;
 const k=add(root,'div',undefined,'growth-kpis');for(const [value,label] of [[a(done)+' / '+a(data.plan.length*3),'إنجاز أبلغت عنه'],[a(confirmed)+' / '+a(data.plan.length*3),'إنجاز موثق لدى المقوّم'],[a(pending),'إفادات تنتظر المراجعة']]){const c=add(k,'div',undefined,'growth-kpi');add(c,'strong',value);add(c,'small',label);}
 const bars=add(root,'div',undefined,'growth-card');add(bars,'h2','تقدّم رحلتي المهنية');for(const [key,label] of methods){const count=Object.values(submissions).filter(x=>x[key]==='done').length;const line=add(bars,'div',undefined,'growth-progress');add(line,'span',label+' · '+a(count)+' / '+a(data.plan.length));const bar=add(line,'progress');bar.max=data.plan.length;bar.value=count;}
 if(data.archived)add(root,'p','انتهت فترة متابعة هذا السجل؛ يمكنك الاطلاع فقط.','growth-info');
 else add(root,'p','إفادتك تُرسل للمقوّم للمراجعة. لا تغيّر درجات الأداء ولا تُعد إثباتًا معتمدًا تلقائيًا.','growth-info');
 add(root,'h2','أهدافي وأنشطة التطوير');
 for(const p of data.plan){
   const old=submissions[p.id]||fresh(),verified=entries[p.id]||{},details=add(root,'details',undefined,'growth-card'),head=add(details,'summary');add(head,'strong',p.title);add(head,'small',fmt(p.due)+' · '+a(methods.filter(([key])=>old[key]==='done').length)+'/٣');
   if(old.submittedAt)add(details,'p',old.reviewedAt?'تمت مراجعة الإفادة':'إفادة مرسلة للمراجعة','growth-state');
   const fields={};for(const [key,label] of methods){const l=add(details,'label',undefined,'growth-field');add(l,'strong',label);add(l,'span',p[key]);fields[key]=select(l,old[key]||'pending',data.archived);add(l,'small','توثيق المقوّم: '+(statuses[verified[key]]||'لم يبدأ'));}
   add(details,'p','مؤشر قياس الأثر: '+p.indicator);add(details,'p','الداعم: '+p.support);
   const noteLabel=add(details,'label',undefined,'growth-field');add(noteLabel,'strong','وصف الإنجاز أو نتيجة القياس');const note=add(noteLabel,'textarea');note.rows=3;note.maxLength=800;note.value=old.note||'';note.disabled=data.archived;note.placeholder='صف الإجراء والأثر دون إدراج بيانات الطلاب الشخصية';
   const sup=add(details,'label',undefined,'growth-field');add(sup,'strong','الدعم الذي أحتاجه (اختياري)');const support=add(sup,'textarea');support.rows=2;support.maxLength=500;support.value=old.support||'';support.disabled=data.archived;
   if(old.feedback){const f=add(details,'div',undefined,'growth-info');add(f,'strong','تغذية المقوّم الراجعة');add(f,'p',old.feedback);}
   const files=add(details,'div',undefined,'growth-evidence');add(files,'strong','شواهد الإنجاز المرفقة');for(const f of old.files||[]){button(files,f.name,async()=>{if(demo)return message('هذا شاهد افتراضي للتجربة فقط.');try{const own=epoch,d=await request('teacher_growth_file',{criterionId:p.id,fileId:f.id});if(own===epoch)download(d.file);}catch(e){message(e.message);}},'growth-secondary');}
   let upload=null;if(!data.archived){const l=add(details,'label',undefined,'growth-field');add(l,'strong','إرفاق شاهد جديد (اختياري)');add(l,'small','PDF أو صورة · ١٫٥ ميغابايت كحد أقصى · ٣ ملفات لكل هدف');upload=add(l,'input');upload.type='file';upload.accept='application/pdf,image/jpeg,image/png';upload.disabled=(old.files||[]).length>=3;}
   if(!data.archived)button(details,'إرسال تحديث الإنجاز للمقوّم',async ev=>{if(busy)return;const own=epoch;busy=true;const btn=ev.currentTarget;btn.disabled=true;message('جاري الحفظ…');try{
     const entry={...Object.fromEntries(methods.map(([key])=>[key,fields[key].value])),note:note.value.trim(),support:support.value.trim()};const file=upload?.files?.[0]||null;
     if(methods.some(([key])=>entry[key]==='done')&&!entry.note&&!file&&!(old.files||[]).length)throw Error('أضف وصفًا للإنجاز أو شاهدًا.');
     if(demo){if(file&&file.size>1572864)throw Error('حجم الشاهد الأقصى ١٫٥ ميغابايت.');data.teacherSubmissions={...submissions,[p.id]:{...entry,files:file?[...(old.files||[]),{id:'demo-'+Date.now(),name:file.name}]:old.files||[],submittedAt:new Date().toISOString(),reviewedAt:null}};data.revision++;message('تم تحديث التجربة المحلية فقط — لم تُرسل بيانات.');}
     else{const d=await request('teacher_growth_save',{criterionId:p.id,planKey:data.planKey,expectedRevision:data.revision,entry,file:await fileData(file)});if(own!==epoch)return;data=d.progress;message('تم إرسال الإفادة للمقوّم، وهي بانتظار المراجعة.');}render();
   }catch(e){if(own===epoch)message(e.message);}finally{if(own===epoch)busy=false;btn.disabled=false;}},'growth-primary');
 }
}
async function start({call,initial,demoMode=false}){
 const own=++epoch;request=call;demo=demoMode;busy=false;get('portalNav').hidden=false;get('growthTab').onclick=()=>showTab('growth');get('reportTab').onclick=()=>showTab('report');get('growthRefresh').onclick=async()=>{if(demo)return message('هذه تجربة محلية.');try{const d=await request('teacher_growth_read');if(own!==epoch)return;data=d.progress;render();message('تم تحديث المتابعة.');}catch(e){message(e.message);}};
 showTab('growth');if(demo){data=initial;render();return;}try{const d=await request('teacher_growth_read');if(own!==epoch)return;data=d.progress;render();}catch(e){if(own===epoch)message(e.message);}
}
function reset(){epoch++;busy=false;request=null;data=null;get('growthContent').replaceChildren();get('growth').hidden=true;get('portalNav').hidden=true;message('');}
function demoData(){
 const titles=['أداء الواجبات الوظيفية','التفاعل مع المجتمع المهني','التفاعل مع أولياء الأمور','التنويع في استراتيجيات التدريس','تحسين نتائج المتعلمين','إعداد خطط التعلم وتنفيذها','توظيف التقنيات والوسائل التعليمية','تهيئة بيئة تعليمية داعمة','الإدارة الصفية','تحليل نتائج المتعلمين وتشخيص مستوياتهم','تنوع أساليب التقويم'];
 const plan=titles.map((title,i)=>({id:'demo'+i,title,weight:i===7||i===8?5:10,score:3,target:4,due:'2027-02-28',practice:'تطبيق ممارسة مرتبطة بـ '+title+' وتوثيق أثرها.',peer:'تبادل الخبرة مع زميل ومناقشة المخرجات.',training:'تعلّم ذاتي أو تدريب مناسب للهدف.',indicator:'توثيق التطبيق ومقارنة الأثر قبل التنفيذ وبعده.',support:'المعلم والمقوّم وفريق التخصص'}));
 const entries=Object.fromEntries(plan.map(p=>[p.id,{practice:'pending',peer:'pending',training:'pending',impact:'unmeasured',note:''}]));
 return {report:{name:'معلم افتراضي — تجربة',subject:'الرياضيات',academicYear:'١٤٤٨هـ',reviewer:'مقوّم افتراضي',notes:{},plan,weighted:3},progress:{planKey:'demo',revision:0,archived:false,plan,entries,teacherSubmissions:{demo0:{practice:'done',peer:'doing',training:'pending',note:'تم تطبيق نشاط تجريبي.',support:'',files:[],submittedAt:'2027-01-17',reviewedAt:null}}}};
}
window.TeacherGrowth={start,reset,demoData};
})();

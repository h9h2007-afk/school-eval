import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),review=require('../review-ui.js');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const functions=html.slice(html.indexOf('    function smartReportPriority(data)'),html.indexOf('    function changeReportMode()'));
const ids=['c_duties','c_plc','c_parents','c_strategies','c_improve_results','c_lesson_plan','c_tech','c_environment','c_classroom_mgmt','c_analysis','c_assessment'];
const counts=[9,5,5,3,6,6,4,4,4,2,9];
const names=['أداء الواجبات الوظيفية','التفاعل مع المجتمع المهني','التفاعل مع أولياء الأمور','التنويع في استراتيجيات التدريس','تحسين نتائج المتعلمين','إعداد خطط التعلم وتنفيذها','توظيف التقنيات','البيئة التعليمية','الإدارة الصفية','تحليل نتائج المتعلمين','تنوع أساليب التقويم'];
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function make(scores=Array(11).fill(3),{documented=false,approved=false}={}){
 const rows=ids.map((id,i)=>({c:{id,title:names[i],weight:[7,8].includes(i)?5:10},files:Array.from({length:counts[i]},()=>({name:'synthetic'})),sc:scores[i],visual:0,a:null}));
 const plans=rows.map(r=>({id:r.c.id,title:r.c.title,score:r.sc,baseline:r.sc,files:r.files.length,target:r.sc==null?null:Math.min(5,r.sc+1),priority:[4,9,10].includes(ids.indexOf(r.c.id)),practice:'تطبيق متخصص في الكيمياء '+r.c.id,peer:'زيارة تبادلية '+r.c.id,training:'تعلم مباشر '+r.c.id,indicator:'قياس الأثر '+r.c.id,evidence:'شاهد متوقع',support:'مسؤول المتابعة '+r.c.id,due:'2027-03-01',requirements:[],documented}));
 const data={plan:plans,documented,proposed:!documented,start:'2027-01-17',end:'2027-04-01'};
 const rec={id:'fixture',name:'معلم تجريبي',subject:'الكيمياء',stage:'midyear',workflowStatus:approved?'approved':'draft',version:3,reviewSession:documented?{meetingDate:'2027-01-17',notes:{teacherFeedback:'قول حقيقي محفوظ',recommendations:'توصيات موثقة',schoolSupport:'دعم موثق'}}:null};
 const identity={name:rec.name,subject:rec.subject,evaluatorName:'مقوّم تجريبي',evaluatorRole:'وكيل',teacherFeedback:'',evaluatorFeedback:'',schoolSupport:''};
 const ctx=vm.createContext({state:{cloud:{token:'fixture-token'},schoolMeta:{}},OUTCOME_PRIORITIES:{c_analysis:3,c_improve_results:3,c_assessment:3},escapeHtml:esc,reportNumber:String,formatArabic:String,reportFraction:(a,b)=>a+' من '+b,ministryTarget:p=>p.target==null?'غير موثق':p.target+' من 5',ministryDateLabel:(v,pr)=>v?(v+(pr?' (مقترح)':'')):'غير موثق',ministryPlanDate:String,validPlanDate:v=>!!v,verifiedProfessionalRequirements:()=>[],MINISTRY_GUIDE_TITLE:'الدليل الإرشادي',MINISTRY_GAP_PAGE:'ص ١١',MINISTRY_PLAN_PAGES:'ص ٦٧–٦٨',batchRecordInScope:()=>true,buildReportSignatures:()=>'<section>توقيعات</section>',reportIdentity:()=>identity,reportRows:()=>rows,portfolioRows:()=>rows,computeSummary:()=>({score:3,rated:scores.filter(x=>x!=null).length,band:'وافق التوقعات'}),validMidyearBaseline:()=>null,SIGNATURE_ROLES:[],signatureCurrent:()=>true,reportLogo:()=>'',reportVisionLogo:()=>'',ministryPlanRows:()=>data,reportEvidenceRationale:()=>'',reportFocus:()=>[],ministryIDPMarkup:()=>'',buildPortfolioMarkup:()=>'<section>APPENDIX 57</section>',portfolioState:null,reportEvidenceRationale:()=>'',REPORT_DEVELOPMENT_GUIDANCE:{},REPORT_IMPACT:{},rec,data,identity});
 vm.runInContext(functions,ctx);
 return {ctx,report:mode=>vm.runInContext('buildReportMarkup(rec,'+JSON.stringify(mode)+',{schoolName:"مدرسة تجريبية",academicYear:"1448"})',ctx),priority:()=>Array.from(vm.runInContext('smartReportPriority(data)',ctx),p=>p.id)};
}
test('all 3 of 5: three growth priorities, no fictional gaps, all eleven scores and 57 attachments',()=>{
 const f=make(),r=f.report('comprehensive');
 assert.deepEqual(f.priority().sort(),['c_analysis','c_assessment','c_improve_results'].sort());
 assert.equal((r.match(/class="smart-objective"/g)||[]).length,3);
 assert.ok(r.includes('57'));assert.match(r,/لا توجد درجة مسجلة ١ أو ٢/);
 assert.match(r,/وافق التوقعات/);assert.match(r,/محضر جلسة المراجعة والاتفاق المهني/);
 assert.match(r,/يتاح رمز QR الخاص بعد توثيق المراجعة واعتماد المدير فقط/);
 assert.doesNotMatch(r,/smart-report-qr|APPENDIX 57|خط أساس استرشادي/);
 assert.match(f.report('comprehensive-portfolio'),/APPENDIX 57/);
});
test('documented plans are never omitted; teacher statement comes only from saved notes',()=>{
 const f=make(Array(11).fill(3),{documented:true,approved:true}),r=f.report('comprehensive');
 assert.equal((r.match(/class="smart-objective"/g)||[]).length,11);
 assert.match(r,/قول حقيقي محفوظ/);for(const id of ids)assert.ok(r.includes('تطبيق متخصص في الكيمياء '+id));
 assert.doesNotMatch(r,/class="smart-report-qr"/);
 vm.runInContext('issuedReportQr={recordId:rec.id,version:rec.version,token:state.cloud.token,qr:"data:image/svg+xml;base64,PHN2Zz4="}',f.ctx);
 assert.match(f.report('comprehensive'),/class="smart-report-qr"/);
 vm.runInContext('rec.version++',f.ctx);assert.doesNotMatch(f.report('comprehensive'),/class="smart-report-qr"/);
});
test('unknown scores are not ranked as deficits; up to five confirmed low scores prioritized',()=>{
 const f=make([null,1,2,2,1,2,3,4,5,null,3]);assert.equal(f.priority().length,5);assert.ok(!f.priority().includes('c_duties'));assert.match(f.report('comprehensive'),/استكمال التحقق — لا حكم على الأداء/);
 assert.equal(make(Array(11).fill(null)).priority().length,0);
 assert.equal(make(Array(11).fill(5)).priority().length,1);
});
test('private teacher format retains stored plan and subject profile',()=>{
 assert.equal(review.priorities(ids.map((id,i)=>({id,score:i<6?2:3,weight:10}))).length,5);
 assert.equal(review.subjectProfile('الكيمياء').name,'الكيمياء');
 assert.match(html,/ministryPlanRows\(rec,rows,identity,\{allowAdvisory:false\}\)/);
 assert.match(html,/<optgroup label="نماذج متقدمة">/);
 assert.match(html,/جميع الحقوق محفوظة © <bdi dir="ltr">2027<\/bdi>/);
});
test('report page uses local static styles instead of executing an external formatting script',()=>{
 const css=fs.readFileSync(new URL('../ui-utilities.css',import.meta.url),'utf8');
 assert.doesNotMatch(html,/cdn\.tailwindcss\.com/);
 assert.match(html,/href="\/ui-utilities.css"/);
 for(const cls of ['.fixed{','.inset-0{','.hidden{','.flex{','.grid{','.p-5{','.w-full{','.bg-slate-950\\/70{','.text-emerald-800{'])assert.ok(css.includes(cls),cls);
});

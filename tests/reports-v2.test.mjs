import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
const src=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const source=[...src.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
const context=vm.createContext({console,Intl,URL,Date,setTimeout,clearTimeout,window:{addEventListener(){},confirm:()=>true},document:{addEventListener(){},getElementById:()=>null},localStorage:{setItem(){},getItem(){return null}},fetch:()=>{throw Error('unexpected network request')}});
vm.runInContext(source.replace(/\n    loadLocal\(\);\s*syncTopSummary\(\);\s*renderActiveTab\(\);/,'\n'),context);
const run=s=>vm.runInContext(s,context);
const setup=()=>run(`state.currentTeacher=newBlankTeacherRecord();state.currentTeacher.id='synthetic-1';state.currentTeacher.waedTeacherId='fake-id';state.currentTeacher.name='معلم افتراضي <test>';state.currentTeacher.subject='تجريبي';state.currentTeacher.scores=Object.fromEntries(TEACHER_CRITERIA.map(c=>[c.id,4]));state.currentTeacher.attachments={c_duties:[{name:'شاهد <test>',sourceUrl:'https://example.invalid/file',base64:'never-copy'}]};state.currentTeacher.reportIdentity={evaluatorName:'مقيم افتراضي',evaluatorFeedback:'توجيه المقيم',schoolSupport:'دعم المدرسة'};state.schoolMeta.academicYear='١٤٤٨هـ';`);
const capture=()=>run(`state.currentTeacher.midyearBaselines={'1448':createMidyearBaseline(state.currentTeacher,state.schoolMeta,new Date('2026-12-25T06:00:00Z'))}`);
test('Hijri year normalization',()=>{assert.equal(run("academicYearKey('١٤٤٨هـ')"),'1448');assert.equal(run("academicYearKey('۱۴۴۸')"),'1448');assert.equal(run("academicYearKey('not a year')"),'');});
test('baseline is anchored to record, teacher and year and has 11 fixed weights',()=>{setup();capture();assert.equal(run("validMidyearBaseline(state.currentTeacher).rows.length"),11);assert.equal(run("validMidyearBaseline(state.currentTeacher).rows.reduce((n,r)=>n+r.weight,0)"),100);assert.equal(run("validMidyearBaseline({...state.currentTeacher,id:'other'})"),null);assert.equal(run("validMidyearBaseline({...state.currentTeacher,waedTeacherId:'other'})"),null);assert.equal(run("validMidyearBaseline(state.currentTeacher,{academicYear:'1449'})"),null);});
test('empty and unnamed evaluations cannot be captured',()=>{setup();assert.equal(run("createMidyearBaseline({...state.currentTeacher,scores:{},attachments:{}})"),null);assert.equal(run("createMidyearBaseline({...state.currentTeacher,name:''})"),null);});
test('snapshot stores no raw binary, URLs, or signatures',()=>{setup();capture();let baseline=run('JSON.stringify(state.currentTeacher.midyearBaselines)');assert(!baseline.includes('never-copy'));assert(!baseline.includes('https://'));assert(!baseline.includes('reportSignatures'));assert(baseline.includes('شاهد'));});
test('updates to the current report do not change baseline',()=>{setup();capture();run("state.currentTeacher.scores.c_duties=5;state.currentTeacher.attachments.c_duties.push({name:'new'});state.currentTeacher.reportIdentity.evaluatorFeedback='new'");assert.equal(run("validMidyearBaseline(state.currentTeacher).rows[0].score"),4);assert.equal(run("validMidyearBaseline(state.currentTeacher).rows[0].evidenceCount"),1);assert.equal(run("validMidyearBaseline(state.currentTeacher).notes.evaluator"),'توجيه المقيم');});
test('weighted comparison computes complete delta, no partial sum as final',()=>{setup();capture();run("state.currentTeacher.scores.c_duties=5;state.currentTeacher.scores.c_environment=5;state.currentTeacher.stage='final'");assert.equal(run("computeSummary().score.toFixed(2)"),'4.15');let html=run("buildReportMarkup(state.currentTeacher,'comparison')");assert(html.includes('٤.١٥'));assert(html.includes('+٠.١٥'));assert(html.includes('التقييم النهائي (حالة السجل الحالية)'));run("delete state.currentTeacher.scores.c_plc");html=run("buildReportMarkup(state.currentTeacher,'comparison')");assert(html.includes('غير مكتمل'));assert(!html.includes('+٠.١٥'));assert(html.includes('غير مقيم'));});
test('no fake score for invalid fractional input',()=>{setup();run("state.currentTeacher.scores.c_plc=3.5");assert.equal(run('computeSummary().rated'),10);assert.equal(run('reportRows(state.currentTeacher)[1].sc'),null);});
test('unavailable or corrupted snapshots do not produce a comparison',()=>{setup();assert(run("buildReportMarkup(state.currentTeacher,'comparison')").includes('لا يوجد خط أساس محفوظ'));capture();run("state.currentTeacher.midyearBaselines['1448'].rows[0].evidenceCount='<img onerror=alert(1)>'");assert.equal(run('validMidyearBaseline(state.currentTeacher)'),null);});
test('report rendering escapes teacher names and invalid evidence URLs',()=>{setup();run("state.currentTeacher.attachments.c_duties.push({name:'<img src=x onerror=alert(1)>',sourceUrl:'javascript:alert(1)'})");let h=run("buildReportMarkup(state.currentTeacher,'detailed')");assert(h.includes('&lt;test&gt;'));assert(h.includes('&lt;img'));assert(!h.includes('href="javascript:'));assert(h.includes('rel="noopener noreferrer"'));assert.equal((h.match(/class="report-sign-card"/g)||[]).length,3);});
test('feedback uses current official scores only, not missing evidence',()=>{setup();run("delete state.currentTeacher.scores.c_duties;state.currentTeacher.scores.c_plc=2");const h=run("buildReportMarkup(state.currentTeacher,'detailed')");assert(h.includes('أولويات التحسين وفق الدرجات المقيمة'));assert(h.includes('عناصر تحتاج استكمال التقييم (لا تعد ضعفًا)'));assert(h.includes('نقاط القوة وفق الدرجات المقيمة'));});
test('individual SMART activity and impact indicators differ by criterion',()=>{setup();run("state.currentTeacher.scores.c_improve_results=2;state.currentTeacher.scores.c_tech=2");const h=run("buildReportMarkup(state.currentTeacher,'development')");assert(h.includes('تشخيص مهارة متعثرة'));assert(h.includes('اختيار وسيلة رقمية'));assert(h.includes('نسبة تحقق الهدف في القياس القبلي والبعدي'));assert(h.includes('70-20-10'));});
test('signature validity stays bound to scores and final stage',()=>{setup();run("state.currentTeacher.reportSignatures.teacher={signer:state.currentTeacher.name,image:'data:image/png;base64,AA==',fingerprint:reportFingerprint(state.currentTeacher,reportIdentity(state.currentTeacher))}");assert(run("!!signatureCurrent(state.currentTeacher,'teacher',reportIdentity(state.currentTeacher))"));run("state.currentTeacher.stage='final'");assert.equal(run("signatureCurrent(state.currentTeacher,'teacher',reportIdentity(state.currentTeacher))"),null);});
test('all report modes include one header and existing signature sections',()=>{setup();capture();for(const mode of ['summary','detailed','development','comparison']){const h=run(`buildReportMarkup(state.currentTeacher,${JSON.stringify(mode)})`);assert.equal((h.match(/class="report-head"/g)||[]).length,1);assert.equal((h.match(/class="report-sign-card"/g)||[]).length,3);}});
const cloud=fs.readFileSync(new URL('../api/cloud.js',import.meta.url),'utf8');
const server=vm.createContext({Date});
vm.runInContext(cloud.slice(cloud.indexOf('function mergeMidyearBaselines('),cloud.indexOf('function computeServerWeightedScore(')),server);
test('cloud retains immutable baseline when uploaded by stale client',()=>{setup();capture();let r=JSON.parse(run('JSON.stringify(state.currentTeacher)'));server.record=r;server.old=r.midyearBaselines;server.updated=JSON.parse(JSON.stringify(r.midyearBaselines));server.updated['1448'].rows[0].score=5;assert.equal(vm.runInContext("mergeMidyearBaselines(old,updated,record)['1448'].rows[0].score",server),4);assert.equal(vm.runInContext("mergeMidyearBaselines(old,undefined,record)['1448'].rows[0].score",server),4);assert.equal(vm.runInContext("Object.keys(mergeMidyearBaselines(old,updated,{...record,id:'other'})).length",server),0);});

function auditFixture(id, summaries, checks=[]) {
  context.fixture={id,results:summaries.map((summary,i)=>({name:'synthetic '+i,ok:true,visual:true,summary})),checks};
  return JSON.parse(run(`JSON.stringify(validateAudit(TEACHER_CRITERIA.find(c=>c.id===fixture.id),{checks:fixture.checks},fixture.results))`));
}
test('negative worksheet example never counts as remedial support',()=>{
  const q='يظهر الشاهد ورقة عمل تعليمية لمادة الأحياء، وهي تعكس نشاطا تعليميا عاديا ولا تتضمن أي شواهد تتعلق بتشخيص المتعثرين أو تقديم دعم أو خطط علاجية أو برامج تحسين الأداء.';
  const a=auditFixture('c_improve_results',[q],[{level:3,index:1,supported:true,file:1,quote:q}]);
  assert.equal(a.score,null);assert.equal(a.checks.length,0);assert.equal(a.confidence,0);
});
test('an isolated worksheet mentioning treatment is not implementation',()=>{
  let a=auditFixture('c_improve_results',['تحتوي ورقة العمل خطة علاجية مقترحة وأهداف لتحسين الأداء.'],[{level:3,index:1,supported:true,file:1,quote:'تحتوي ورقة العمل خطة علاجية مقترحة وأهداف لتحسين الأداء.'}]);assert.equal(a.score,null);assert(!a.checks.some(k=>k.index===1));
});
test('partial positive evidence does not become automatic score 3',()=>{
  const a=auditFixture('c_lesson_plan',['يوضح توزيع المنهج على الأسابيع الدراسية وتغطية المحتوى.']);
  assert.equal(a.score,null);assert.equal(a.checks.length,1);assert(a.missing.length===2);
});
test('duplicate quotations cannot support two conditions',()=>{
  const q='تطبيق موثق لقواعد الصف مع تنظيم الانتقالات والتزام الطلاب بالقواعد.';
  const a=auditFixture('c_classroom_mgmt',[q],[1,2].map(index=>({level:3,index,supported:true,file:1,quote:q})));
  assert.equal(a.score,null);assert.equal(a.checks.length,1);
});
test('distinct positive passages can support score but one source is capped',()=>{
  const a=auditFixture('c_classroom_mgmt',['ملاحظة صفية توثق ضبط وقت الأنشطة. سجل تنفيذ يوثق التزام الطلاب بالقواعد.']);
  assert.equal(a.score,3);assert.equal(a.checks.length,2);assert.equal(a.confidence,60);
});
test('positive separate evidence can support improvement with a measured goal',()=>{
  const a=auditFixture('c_improve_results',['نفذ المعلم خطة علاجية للمتعثرين موثقة في سجل تنفيذ.','حددت الخطة أهداف لتحسين الأداء لكل مهارة.']);
  assert.equal(a.score,3);assert.equal(a.checks.length,2);assert.equal(a.confidence,90);
});
test('unreadable and textual material cannot yield a numeric advisory',()=>{
  context.fixture={id:'c_improve_results',results:[{name:'text',ok:true,visual:false,summary:'نفذ المعلم خطة علاجية للمتعثرين. حددت الخطة أهداف لتحسين الأداء.'}]};
  const a=JSON.parse(run("JSON.stringify(validateAudit(TEACHER_CRITERIA.find(c=>c.id===fixture.id),{},fixture.results))"));
  assert.equal(a.score,null);assert.equal(a.confidence,null);
});
test('stored v3 audit gets revalidated without changing manual scores',()=>{
  setup();run(`state.currentTeacher.scores.c_improve_results=3;const q='ورقة عمل ولا تتضمن أي شواهد تتعلق بخطط علاجية.';state.currentTeacher.attachments.c_improve_results=[{name:'worksheet'}];state.currentTeacher.aiAnalyses.c_improve_results={auditVersion:3,totalEvidence:1,results:[{name:'worksheet',ok:true,visual:true,summary:q}],auditInput:{checks:[{level:3,index:1,supported:true,file:1,quote:q}]},suggestedScore:3}`);
  assert.equal(run("liveAdvisory(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id==='c_improve_results')).score"),null);
  assert.equal(run("state.currentTeacher.scores.c_improve_results"),3);
  assert(run("buildReportMarkup(state.currentTeacher,'summary')").includes('مسودة المراجعة النصف سنوية غير معتمدة'));
});
test('equal grades prioritize learning outcomes instead of first list entries',()=>{
  setup();run("state.currentTeacher.scores=Object.fromEntries(TEACHER_CRITERIA.map(c=>[c.id,3]))");
  const f=JSON.parse(run("JSON.stringify(reportFocus(state.currentTeacher,reportRows(state.currentTeacher)).map(p=>p.id))"));
  assert(f.includes('c_improve_results'));assert(f.includes('c_analysis'));assert(f.includes('c_assessment'));
});
test('executive version retains action plan, feedback, signatures and explicit score wording',()=>{
  setup();const html=run("buildReportMarkup(state.currentTeacher,'summary')");
  assert(html.includes('التقرير التنفيذي'));assert(html.includes('خطة تطوير SMART'));assert(html.includes('التغذية الراجعة للحوار المهني'));assert(html.includes('من</span>'));assert.equal((html.match(/report-start-page/g)||[]).length,2);
});

const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const h=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const part=(a,b)=>h.slice(h.indexOf('    function '+a+'('),h.indexOf('    function '+b+'('));
const source=part('verifiedProfessionalRequirements','professionalDraft')+part('meetingModel','renderReviewPanel');
const {meetingModel,meetingSheet,activeMeeting}=new Function(source+';return {meetingModel,meetingSheet,activeMeeting}')();
const rows=[4,2,null,3,1].map((sc,i)=>({c:{id:i,title:'عنصر '+i},sc,visual:1,files:[{}],a:{results:[{ok:true,visual:true}]},adv:{checks:[{file:1,supported:true,requirement:'مبادرة '+i}]}}));
const plan=rows.map(r=>({id:r.c.id,due:'2027-02-20',practice:'تطبيق',peer:'زيارة',training:'تدريب'}));
test('bounded agenda, official priorities and no mutation',()=>{
 const before=JSON.stringify(rows),m=meetingModel(rows,plan,'علوم');
 assert.equal(m.strengths.length,3);assert.equal(m.initiatives.length,2);assert.deepEqual(m.focus.map(f=>f.id),[4,1]);assert.equal(JSON.stringify(rows),before);
});
test('no fabricated achievements from missing or unverified readings',()=>{
 const r=structuredClone(rows);r[0].adv.checks[0].reviewOnly=true;r[1].adv.checks[0].supported=false;r[2].a=null;r[3].a.results[0].ok=false;r[4].adv=null;
 const m=meetingModel(r,plan,'علوم');assert.deepEqual(m.strengths,[]);assert.deepEqual(m.initiatives,[]);assert.match(m.focus[0].question,/علوم/);
});
test('print escapes feedback and includes both follow-up plans without marks',()=>{
 const html=meetingSheet({notes:{teacherFeedback:'<script>test</script>'},plan},meetingModel(rows,plan,'علوم'),s=>String(s||'').replaceAll('<','&lt;'));
 assert.doesNotMatch(html,/<script>|استرشادية/);assert.match(html,/&lt;script/);assert.equal(html.match(/2027-02-20/g).length,2);assert.match(html,/٧٠٪/);
});
test('opening does not save, sign, approve or call analysis',()=>{
 assert.equal(activeMeeting(),null);assert.doesNotMatch(source,/reviewOperation\(|setScore\(|fetch\(|reviewCall\(|runEvidenceAnalysis\(|\.checked\s*=/);
});
test('session opens without acknowledgement, prints live notes and blocks stale context',()=>{
 let printed='',guide='',opened=false;
 const panel={querySelector:()=>({insertAdjacentHTML:(_,v)=>guide=v})};
 const fields={reviewWorkflowPanel:panel,reportSignatureEditor:{},meetingGuide:{focus(){},scrollIntoView(){}},reviewMeetingDate:{value:'2027-01-10'},'review-4-due':{closest:()=>({set open(v){opened=v},scrollIntoView(){}})}};
 const state={currentTeacher:{name:'معلم',subject:'علوم'},cloud:{token:'session'}};
 const bindings={state,TeacherReviewUI:{eligible:()=>true},document:{getElementById:id=>fields[id]},window:{open:()=>({document:{write:v=>printed=v,close(){}},print(){},focus(){}})},isLocalArchived:()=>false,reviewBusy:false,activeAnalysis:false,openReport(){},escapeHtml:String,reportRows:()=>rows,draftTeacherPreview:()=>({plan,notes:{teacherFeedback:'رأي تجريبي'}})};
 const api=new Function(...Object.keys(bindings),source+';return {beginSmartMeeting,meetingFocus,printMeetingBrief,activeMeeting}')(...Object.values(bindings));
 api.beginSmartMeeting();assert.ok(panel.open);assert.match(guide,/دليل الحوار/);api.meetingFocus(0);assert.ok(opened);api.printMeetingBrief();assert.match(printed,/رأي تجريبي/);assert.equal(state.currentTeacher.reviewSession,undefined);state.cloud.token='other';assert.equal(api.activeMeeting(),null);
});

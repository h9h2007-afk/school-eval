const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const {signedMeetingData,meetingSheet}=new Function('state','reportLogo',html.slice(html.indexOf('    function meetingDateHtml'),html.indexOf('    function sendMeetingToPrint'))+';return {signedMeetingData,meetingSheet}')({schoolMeta:{schoolName:'مدرسة',educationOffice:'الإدارة'}},()=>'<img alt="وزارة التعليم">');
const criteria=[{id:'a',title:'التدريس'},{id:'b',title:'الإدارة'}],session={acknowledged:true,meetingDate:'2026-12-29',notes:{teacherFeedback:'رأي موثق',recommendations:'إجراء موثق'},plan:[{id:'a',score:3,practice:'تطبيق متفق عليه',due:'2027-02-01'},{id:'b',score:5,practice:'محور مستبعد'}]};
const rec={name:'معلم',scores:{a:3,b:5},reviewSession:session,academicYear:'1448هـ'},h=x=>String(x).replaceAll('<','&lt;');
test('minutes require a matching documented record and selection',()=>{
 for(const r of [{...rec,reviewSession:null},{...rec,scores:{a:1,b:5}},{...rec,reviewSession:{...session,acknowledged:false}}])assert.equal(signedMeetingData(r,criteria,['a'],'مقيم'),null);
 assert.equal(signedMeetingData(rec,criteria,[],'مقيم'),null);
});
test('teacher print uses signed snapshot without private guide or unselected actions',()=>{
 const d=signedMeetingData(rec,criteria,['a'],'مقيم'),text=meetingSheet(d,{focus:[{question:'سؤال داخلي'}]},h,true);
 assert.match(text,/وزارة التعليم/);assert.match(text,/١٤٤٨/);assert.match(text,/رجب/);assert.match(text,/رأي موثق/);assert.match(text,/تطبيق متفق عليه/);assert.match(text,/توقيع المعلم/);assert.doesNotMatch(text,/محور مستبعد|سؤال داخلي|للمقوّم فقط|استرشادية/);
});
test('facilitator has questions and writing space, no signature block',()=>{
 const text=meetingSheet(signedMeetingData(rec,criteria,['a'],'مقيم'),{strengths:[],focus:[{id:'a',question:'سؤال داخلي'}]},h);
 assert.match(text,/سؤال داخلي/);assert.match(text,/class="write"/);assert.doesNotMatch(text,/توقيع المعلم/);
});

import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
const src=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const js=[...src.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
const ctx=vm.createContext({console,Intl,URL,Date,setTimeout,clearTimeout,window:{addEventListener(){}},document:{addEventListener(){},getElementById:()=>null},localStorage:{setItem(){},getItem(){return null}},fetch:()=>{throw Error('network forbidden')}});
vm.runInContext(js,ctx);const run=s=>vm.runInContext(s,ctx);
function setup(){run("state.currentTeacher=newBlankTeacherRecord();state.currentTeacher.name='Synthetic <test>';state.currentTeacher.scores.c_duties=4;state.currentTeacher.attachments.c_duties=[{name:'private <svg>',base64:'secret',mimeType:'image/png'},{name:'second'},{name:'third'}];state.currentTeacher.waedReferenceSnapshot={entries:[{name:'external',url:'https://example.invalid/private',host:'example.invalid',criterionId:'c_plc'}]};")}
test('eleven score rows, chart only for official grades and no evidence-count grading',()=>{setup();const h=run("buildReportMarkup(state.currentTeacher,'summary')");assert.equal((h.match(/class="report-grade-track"/g)||[]).length,1);assert(h.includes('width:80%'));assert(h.includes('غير مكتمل'));});
test('detailed reasoning and all follow-up actions are non-mutating',()=>{setup();const before=run("JSON.stringify(state.currentTeacher)");const h=run("buildReportMarkup(state.currentTeacher,'detailed')");assert.equal((h.match(/class="report-reason"/g)||[]).length,11);assert(h.includes('مصفوفة المتابعة لبقية العناصر'));assert(h.includes('لا يعني ذلك ضعف الأداء'));assert.equal(run("JSON.stringify(state.currentTeacher)"),before);});
test('portfolio pairs pages by criterion and never exposes raw URL or bytes in HTML',()=>{setup();const h=run("buildReportMarkup(state.currentTeacher,'portfolio')");assert.equal((h.match(/class="portfolio-pair"/g)||[]).length,2);assert(h.includes('private &lt;svg&gt;'));assert(!h.includes('https://example.invalid/private'));assert(!h.includes('secret'));assert(h.includes('ليست ملفات شواهد'));});
test('linked portfolio requires current validated teacher scope',()=>{setup();run("state.currentTeacher.waedTeacherId='linked';state.cloud.token='fixture';state.cloud.user={role:'student_vp'};state.cloud.scopeValidated=false;state.cloud.allowedTeacherIds=['linked']");assert.equal(run("portfolioAuthorized(state.currentTeacher)"),false);run("state.cloud.scopeValidated=true");assert.equal(run("portfolioAuthorized(state.currentTeacher)"),true);run("state.cloud.allowedTeacherIds=['other']");assert.equal(run("portfolioAuthorized(state.currentTeacher)"),false);});
test('portfolio key compares exact attachment metadata and bytes without serializing them',()=>{setup();run("globalThis.snapshotKey=portfolioKey(state.currentTeacher)");assert.equal(run("samePortfolioKey(snapshotKey,state.currentTeacher)"),true);run("state.currentTeacher.attachments.c_duties[0].base64='other!'");assert.equal(run("samePortfolioKey(snapshotKey,state.currentTeacher)"),false);});
test('a non-settling file is bounded and its controller is aborted',async()=>{ctx.AbortController=AbortController;const result=run("globalThis.controller=new AbortController();portfolioWithDeadline(()=>new Promise(()=>{}),controller,15)");await assert.rejects(result,/مهلة/);assert.equal(run("controller.signal.aborted"),true);});
test('dominant rotated PDF text rotates in the readable direction; ambiguous and scanned content stay unchanged',()=>{
 const vertical=(ang)=>({str:'Synthetic document text for orientation',transform:[Math.cos(ang),Math.sin(ang),-Math.sin(ang),Math.cos(ang),0,0]});
 ctx.fixture=[vertical(Math.PI/2),vertical(Math.PI/2),vertical(Math.PI/2)];
 assert.equal(run("portfolioTextRotation(fixture,[1,0,0,-1,0,842])"),90);
 ctx.fixture=[vertical(-Math.PI/2),vertical(-Math.PI/2),vertical(-Math.PI/2)];
 assert.equal(run("portfolioTextRotation(fixture,[1,0,0,-1,0,842])"),-90);
 ctx.fixture=[vertical(0),vertical(Math.PI/2),vertical(Math.PI/2)];
 assert.equal(run("portfolioTextRotation(fixture,[1,0,0,-1,0,842])"),0);
 assert.equal(run("portfolioTextRotation([],[1,0,0,-1,0,842])"),0);
});

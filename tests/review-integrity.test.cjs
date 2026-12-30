const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const s=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const scope=require('../lib/leadership-scope.cjs'),engine=require('../lib/advisory-engine.cjs');
const read=name=>{const start=s.indexOf('    function '+name+'(');assert(start>=0,name);let end=s.indexOf('\n',start);if(!s.slice(start,end).trim().endsWith('}'))end=s.indexOf('\n    }',start)+6;return s.slice(start,end)+'\n';};
const names=['changedDraftGrades','keepLocalDraftScores','editableDraft','hasReportSignatures','manualGradeMap','academicYearKey','applyDraftSyncResult','compareIndependentRatings','impactQueue','integrityIssues','sameReadingFile','currentAnalysis'];
const state={roster:[]},criteria=scope.CRITERIA.map(([id,title])=>({id,title}));
const f=new Function('TEACHER_CRITERIA','state','isLocalArchived','GROWTH_METHODS','reviewToday','escapeHtml','reportNumber','growthDate',names.map(read).join('')+'return {'+names.join(',')+'}') (criteria,state,()=>false,[['practice'],['training'],['peer']],()=>'2027-02-20',String,String,String);
const local={id:'a',waedTeacherId:'t',academicYear:'1448',scores:{c_duties:3},draftScoreSyncBase:{c_duties:3}},remote={...local,scores:{c_duties:4},version:2};
test('clean devices adopt cloud grades',()=>assert.equal(f.keepLocalDraftScores(remote,local).scores.c_duties,4));
test('independent edits merge and transmit only pending keys',()=>{
 const r=f.keepLocalDraftScores(remote,{...local,pendingCloudGradeSave:true,scores:{c_duties:3,c_plc:5}});
 assert.deepEqual(r.scores,{c_duties:4,c_plc:5});assert.deepEqual(f.changedDraftGrades(r),{c_plc:5});
});
test('two devices editing same criterion require a choice',()=>{
 const r=f.keepLocalDraftScores(remote,{...local,pendingCloudGradeSave:true,scores:{c_duties:5}});
 assert.deepEqual(r.draftScoreSyncConflicts,[{id:'c_duties',cloud:4,local:5}]);assert.deepEqual(f.changedDraftGrades(r),{});
 assert.equal(f.keepLocalDraftScores({...remote,scores:{c_duties:5}},r).draftScoreSyncConflicts.length,0);
});
test('signed, approved and other-year records stay unchanged',()=>{
 for(const x of [{workflowStatus:'approved'},{reportSignatures:{teacher:true}},{academicYear:'1449'},{reviewSession:{acknowledged:true}}]){
 const r={...remote,...x};assert.equal(f.keepLocalDraftScores(r,{...local,pendingCloudGradeSave:true}),r);}
});
test('edits during request survive with the returned base',()=>{
 state.currentTeacher={...local,scores:{c_duties:5}};f.applyDraftSyncResult(local,{scores:{c_duties:4},version:2});
 assert.equal(state.currentTeacher.scores.c_duties,5);assert.equal(state.currentTeacher.draftScoreSyncBase.c_duties,4);
});
const file={name:'sample.pdf',digest:'abc',revision:'v1',evidenceId:'a'};
const record=x=>({attachments:{c_duties:[{...file,...x}]},aiAnalyses:{c_duties:{totalEvidence:1,results:[{name:file.name,ok:true,visual:true,sourceIdentity:{digest:file.digest,revision:file.revision,evidenceId:file.evidenceId}}]}}});
test('browser, batch and leadership all reject changed identity with the same filename',()=>{
 for(const delta of [{digest:'new'},{revision:'2'},{evidenceId:'b'},{digest:''},{}]){
 const r=record(delta),valid=!Object.keys(delta).length;
 assert.equal(!!f.currentAnalysis(r,criteria[0]),valid);assert.equal(!!engine.currentAnalysis(r,criteria[0]),valid);assert.equal(scope.projectSafeRecord({record_json:r}).cached,Number(valid));}
});
test('110 comparisons distinguish human disagreement and missing output',()=>{
 const a=Array.from({length:10},()=>({first:'٣ '.repeat(11),second:'3 '.repeat(11),scores:Array(11).fill(3)}));
 a[0].second='4 '+'3 '.repeat(10);a[1].scores[0]=null;a[2].scores[1]=1;a[3].scores[2]=4;
 assert.deepEqual(f.compareIndependentRatings(a).totals,{cases:110,disagree:1,missing:1,paired:108,exact:106,near:107,above:1,below:1});
 assert.throws(()=>f.compareIndependentRatings([{first:'١',second:''}]));
});
test('impact queue separates completed activities from observed impact',()=>{
 const p={plan:[{id:'a',title:'درس',due:'2027-01-01'}],entries:{a:{practice:'done',peer:'done',training:'done'}}};
 assert.match(f.impactQueue(p),/وثّق أثر/);p.entries.a.impact='observed';assert.equal(f.impactQueue(p),'');p.entries.a.impact='followup';assert.match(f.impactQueue(p),/الدعم/);
});
test('independent flags do not write scores',()=>{
 const r=record({});r.scores={c_duties:1};r.attachments.c_duties.push(file);const before=JSON.stringify(r);
 const [issue]=f.integrityIssues(r,[{...criteria[0],score:3,kind:'provisional'}]);
 assert.match(issue.text,/مكرر/);assert.match(issue.text,/فارق/);assert.equal(JSON.stringify(r),before);
});

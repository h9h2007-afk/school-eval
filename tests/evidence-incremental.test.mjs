import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import inc from '../evidence-incremental.js';
import append from '../lib/verified-evidence-append.cjs';
import sync from '../lib/advisory-sync.cjs';
import visual from '../lib/openai-visual.cjs';
const f=(id,changes={})=>({evidenceId:id,name:id+'.pdf',teacherId:'teacher',...changes});
const read=(file,summary='قراءة موثقة محفوظة')=>({name:file.name,ok:true,visual:true,summary,score:3,reason:'سبب مثبت'});
const a=f('a'),b=f('b'),c=f('c');
const answer={totalEvidence:2,results:[read(a),read(b)],suggestedScore:3,semanticAssessment:{version:8}};
test('addition preserves original two readings; only the new file is pending',()=>{
 const result=inc.reconcile([a,b],[a,b,c],answer);
 assert.equal(result.retained,2);assert.deepEqual(inc.indexes([a,b,c],result.analysis,true),[2]);assert.equal(result.analysis.suggestedScore,null);assert.equal(result.analysis.semanticAssessment,null);
 assert.deepEqual(result.analysis.results.slice(0,2),answer.results);
});
test('same manifest retains full assessment; reorder preserves readings but invalidates citation positions',()=>{
 assert.equal(inc.reconcile([a,b],[a,b],answer).analysis,answer);
 const result=inc.reconcile([a,b],[b,a],answer);
 assert.deepEqual(result.analysis.results,[answer.results[1],answer.results[0]]);assert.equal(result.pending,0);assert.equal(result.analysis.semanticAssessment,null);
});
test('replaced revisions, duplicate identifiers and same name different ID are not reused',()=>{
 const old=[f('a',{revision:'1'}),b],changed=[f('a',{revision:'2'}),f('new',{name:b.name})];
 const result=inc.reconcile(old,changed,answer);assert.equal(result.retained,0);assert.equal(result.pending,2);
 assert.equal(inc.reconcile([a,a],[a],answer).retained,0);
});
test('resumption saves completed files while failed ones are not automatically retried',()=>{
 const result=inc.reconcile([a,b],[a,b,c],answer);
 const saved=inc.resumable([a,b,c],result.analysis,[read(a),read(b),{name:c.name,ok:false,summary:'provider unavailable'}]);
 assert.deepEqual(inc.indexes([a,b,c],saved,true),[]);
 assert.deepEqual(inc.indexes([a,b,c],saved),[2]);assert.deepEqual(saved.results.slice(0,2),answer.results);
});
const year='1448/1449هـ',cid='c_plc';
const record={id:'r',waedTeacherId:'teacher',name:'Synthetic',academicYear:year,stage:'midyear',workflowStatus:'draft',scores:{[cid]:4},attachments:{[cid]:[a,b]},aiAnalyses:{[cid]:answer}};
const incoming={...record,attachments:{[cid]:[a,b,c]},aiAnalyses:{[cid]:{totalEvidence:3,results:[...answer.results,read(c)]}}};
const manifest={teacher:{id:'teacher'},academicYear:year,items:[{criterionId:cid,files:[a,b,c]}]};
test('authoritative addition preserves official grades and existing readings; cloud accepts only monotonic new reading',()=>{
 const p=append.plan(record,incoming,manifest,year);assert.equal(p.changed,1);assert.deepEqual(p.next.scores,record.scores);assert.equal(p.next.workflowStatus,'draft');assert.deepEqual(p.next.aiAnalyses[cid].results.slice(0,2),answer.results);
 const merged=sync.mergeAdvisory(p.next,incoming);assert.equal(merged.changed,1);assert.deepEqual(merged.conflicts,[]);assert.deepEqual(merged.next.scores,record.scores);assert.equal(merged.next.aiAnalyses[cid].results[2].ok,true);
 const bad={...incoming,aiAnalyses:{[cid]:{...incoming.aiAnalyses[cid],results:[read(a,'changed'),read(b),read(c)]}}};
 assert.deepEqual(sync.mergeAdvisory(p.next,bad).conflicts,[cid]);
});
test('wrong teacher/year, unverified or deleted witness and locked record never update cloud inventory',()=>{
 for(const m of [{...manifest,teacher:{id:'other'}},{...manifest,academicYear:'1447هـ'},{...manifest,items:[{criterionId:'c_tech',files:[a,b,c]}]},{...manifest,items:[{criterionId:cid,files:[a,b]}]}])assert.equal(append.plan(record,incoming,m,year).changed,0);
 assert.equal(append.plan({...record,workflowStatus:'approved'},incoming,manifest,year).changed,0);
 assert.equal(append.plan({...record,reviewSession:{acknowledged:true}},incoming,manifest,year).changed,0);
 assert.equal(append.plan(record,{...incoming,attachments:{[cid]:[a,c]}},manifest,year).changed,0);
});
test('OpenAI visual candidates never include already successful visual readings',()=>{
 const r={...record,aiAnalyses:{[cid]:{totalEvidence:2,results:[{...read(a),score:null},{name:b.name,ok:false,summary:'unread'}]}}};
 assert(visual.candidates(r).every(x=>x.unread));assert(!visual.candidates(r).some(x=>x.index===0));
});
test('integration: fresh import is incremental; paid handoff remains reviewed and no official write in reading action',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/EvidenceIncremental.reconcile\(previous,incoming,currentAnalysis\(existing,c\)\)/);
 assert.match(html,/EvidenceIncremental.resumable\(evs,previous,results\)/);
 assert.match(html,/newOnly:true,queueAfter:cloud/);
 assert.match(html,/previewOpenAITrial\('fallback',rec\)/);
 assert.match(html,/!\['submitted','approved'\].includes\(r.workflowStatus\)/);
 assert.match(html,/fallbackDigest:result.preview.digest,reviewTicket:result.preview.reviewTicket/);
 for(const x of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(x[1]);
});

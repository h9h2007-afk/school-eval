import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import vm from 'node:vm';
const js=[...fs.readFileSync(new URL('../index.html',import.meta.url),'utf8').matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
test('legacy cloud attachment with missing id recovers only a unique exact criterion inventory, never modifies scores or source',()=>{
 const ctx=vm.createContext({console,Intl,URL,Date,Response,Uint8Array,setTimeout,clearTimeout,window:{location:{origin:'https://fixture.invalid'},addEventListener(){}},document:{addEventListener(){},getElementById:()=>null,querySelector:()=>null},localStorage:{getItem(){return null},setItem(){}}});
 vm.runInContext(js,ctx);
 const item={name:'image.jpeg',teacherId:'t'},other={name:'second'},record={academicYear:'1448/1449هـ',attachments:{c_duties:[item,other]},scores:{c_duties:4},aiAnalyses:{c_duties:{summary:'saved'}}};
 const current=[{title:'image.jpeg',criterionId:'c_duties',signedUrl:'https://example.test/storage/v1/object/sign/teacher-review-evidence/one?token=temporary'},{title:'second',criterionId:'c_duties',signedUrl:'https://example.test/storage/v1/object/sign/teacher-review-evidence/two?token=temporary'}];
 ctx.fixture={item,record,current};
 const prior=JSON.stringify(record);
 assert.equal(vm.runInContext('legacyMidyearWitness(fixture.item,fixture.record,fixture.current)?.title',ctx),'image.jpeg');
 assert.equal(vm.runInContext('legacyMidyearWitness(fixture.item,fixture.record,[fixture.current[0]])',ctx),null);
 assert.equal(vm.runInContext('legacyMidyearWitness(fixture.item,fixture.record,[fixture.current[0],fixture.current[0]])',ctx),null);
 assert.equal(vm.runInContext('legacyMidyearWitness(fixture.item,fixture.record,fixture.current.map(f=>({...f,criterionId:"c_plc"})))',ctx),null);
 assert.equal(JSON.stringify(record),prior);
});

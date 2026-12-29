import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import sync from '../lib/advisory-sync.cjs';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const js=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
const ctx=vm.createContext({console,Intl,URL,Date,Uint8Array,Response,Blob,setTimeout,clearTimeout,window:{location:{href:'https://fixture.invalid'},addEventListener(){},confirm:()=>true},document:{addEventListener(){},getElementById:()=>null},localStorage:{setItem(){},getItem(){return null}},fetch:()=>{throw Error('no network')}});
vm.runInContext(js,ctx);const run=s=>vm.runInContext(s,ctx);
const files=Array.from({length:15},(_,i)=>({name:'Synthetic file '+i,mimeType:'application/pdf',signedUrl:'https://fixture.invalid/storage/v1/object/sign/teacher-review-evidence/r/file'+i+'.pdf?token=fixture'}));
const refs=Array.from({length:7},(_,i)=>({id:'fixture-'+i,name:'Synthetic reference '+i,host:'faq.whatsapp.com',status:'generic',url:''}));
const base={schema:2,evidenceSummary:{total:22,fileCount:15,referenceCount:7,unavailableCount:0},items:[{criterionTitle:'أداء الواجبات الوظيفية',files,references:refs}]};
test('22 records reconcile as 15 visual files and 7 separate references without deduplication',()=>{
 ctx.payload=base;const p=JSON.parse(run('JSON.stringify(splitWaedImport(payload,22))'));
 assert.equal(p.files.length,15);assert.equal(p.referenceSnapshot.entries.length,7);
 assert(p.referenceSnapshot.entries.every(x=>x.criterionId==='c_duties'&&x.status==='generic'&&!x.url));
 ctx.snapshot=p.referenceSnapshot;const markup=run('renderWaedReferences({waedReferenceSnapshot:snapshot})');assert.match(markup,/روابط إلكترونية بانتظار التحقق \(7\)/);assert.doesNotMatch(markup,/href=/);
 assert.equal(run('extractWaedEvidenceItems(payload).length'),15);
});
test('legacy mismatch and missing file never silently replace a record',()=>{
 ctx.payload={items:[{criterionTitle:'أداء الواجبات الوظيفية',files}]};assert.throws(()=>run('splitWaedImport(payload,22)'),/لم يُغيّر السجل/);assert.equal(run('splitWaedImport(payload,15).files.length'),15);
 ctx.payload={...base,evidenceSummary:{total:23,fileCount:15,referenceCount:7,unavailableCount:1}};assert.throws(()=>run('splitWaedImport(payload,23)'),/غير متاحة/);
 ctx.payload={...base,evidenceSummary:{...base.evidenceSummary,referenceCount:6}};assert.throws(()=>run('splitWaedImport(payload,22)'),/غير مطابق/);
 ctx.payload={...base,items:[{...base.items[0],references:[...refs.slice(0,6),refs[0]]}]};assert.throws(()=>run('splitWaedImport(payload,22)'),/مكرر/);
});
test('reference opening allows only trusted document providers via explicit click; no arbitrary schemes or host mismatch',()=>{
 for(const url of ['javascript:alert(1)','https://drive.google.com.evil.example/path','https://user:pass@drive.google.com/path','http://drive.google.com/path','https://127.0.0.1/path']){
  ctx.url=url;assert.equal(run('safeWaedReferenceUrl(url)'),'');
 }
 ctx.ref={id:'synthetic',name:'<script>fixture</script>',status:'manual',host:'drive.google.com',url:'https://drive.google.com/file/d/SYNTHETIC/view',criterionId:'c_plc'};
 const markup=run('renderWaedReferences({waedReferenceSnapshot:{entries:[ref]}})');assert.match(markup,/noopener noreferrer/);assert.match(markup,/https:\/\/drive.google.com\/file\/d\/SYNTHETIC\/view/);assert.doesNotMatch(markup,/<script>/);
 ctx.ref={...ctx.ref,host:'faq.whatsapp.com'};assert.doesNotMatch(run('renderWaedReferences({waedReferenceSnapshot:{entries:[ref]}})'),/href=/);
});
test('cloud reference metadata stays separate, scoped and cannot overwrite locked or newer inventory',()=>{
 const incoming={importedAt:new Date().toISOString(),entries:[{id:'synthetic',name:'Synthetic',criterionId:'c_plc',status:'manual',host:'drive.google.com',url:'https://drive.google.com/file/d/SYNTHETIC/view'}]};
 const safe=sync.cleanReferenceSnapshot(incoming);assert.equal(safe.entries.length,1);
 const old={stage:'midyear',workflowStatus:'draft',attachments:{},scores:{c_plc:5},aiAnalyses:{}};
 const result=sync.mergeAdvisory(old,{waedReferenceSnapshot:safe,aiAnalyses:{}});assert.equal(result.changed,1);assert.deepEqual(result.next.scores,old.scores);assert.deepEqual(result.next.attachments,old.attachments);
 assert.equal(sync.mergeAdvisory({...old,workflowStatus:'approved'},{waedReferenceSnapshot:safe,aiAnalyses:{}}).changed,0);
 assert.equal(sync.mergeAdvisory(result.next,{waedReferenceSnapshot:safe,aiAnalyses:{}}).changed,0);
 assert.equal(sync.cleanReferenceSnapshot({...incoming,entries:[{...incoming.entries[0],url:'javascript:alert(1)'}]}).entries[0].url,'');
});

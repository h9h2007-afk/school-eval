import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url);
const g=require('../guided-workflow.js');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const teacher=(changes={})=>({id:'t1',name:'أحمد',subject:'رياضيات',status:'record',workflow:'draft',rated:0,covered:2,cached:2,...changes});
test('distinct states, conflicts take priority over misleading approval',()=>{
 for(const [changes,status] of [
 [{status:'duplicate',workflow:'approved'},'conflict'],[{status:'year_unknown'},'conflict'],[{status:'no_record'},'import'],[{covered:3,cached:2},'read'],[{},'rate'],[{rated:11},'review'],[{rated:11,readiness:'documented'},'submit'],[{workflow:'submitted'},'approval'],[{workflow:'approved'},'approved'],[{workflow:'returned'},'review']])assert.equal(g.classify(teacher(changes)),status);
 assert.equal(g.classify(teacher({rated:11}),'final'),'final');
});
test('counts and filters use actual rows and Arabic search',()=>{
 const list=[teacher(),teacher({id:'2',name:'علي',workflow:'approved'}),teacher({id:'3',status:'duplicate'}),teacher({id:'4',workflow:'submitted'})];
 assert.deepEqual(g.counts(list,'midyear'),{total:4,work:1,approved:1,approval:1,conflicts:1});
 assert.equal(g.select(list,{search:'احمد',status:'work'},'midyear').length,1);
 assert.equal(g.select(list,{subject:'علوم'},'midyear').length,0);
});
test('review and QR are not available before proper workflow',()=>{
 const meta={named:true,linked:true,year:true,files:2,read:2,rated:11};
 assert.equal(g.journey(meta).next,'review');
 assert.equal(g.journey(meta).steps.find(x=>x[0]==='التقرير ورابط المعلم')[1],'waiting');
 assert.equal(g.journey({...meta,workflow:'submitted',principal:false}).label,'عرض حالة الاعتماد');
 assert.equal(g.journey({...meta,workflow:'approved'}).steps.find(x=>x[0]==='التقرير ورابط المعلم')[1],'current');
 assert.equal(g.journey({...meta,archived:true}).next,'report');
 assert.equal(g.journey({...meta,stage:'final'}).next,'report');
 assert.equal(g.journey({...meta,rated:0,read:1}).next,'evidence');
 assert.equal(g.journey({named:false}).next,'choose');
});
test('home role labels and no false zero counters when cloud unavailable',()=>{
 assert.match(g.home({teachers:[]},{user:{role:'principal'}}),/طلبات اعتماد/);
 assert.match(g.home({teachers:[]},{user:{role:'deputy'}}),/بانتظار المدير/);
 assert.doesNotMatch(g.home(null,{}),/guided-kpi/);
});
test('HTML escaping and no network or persistence in guidance module',()=>{
 assert.doesNotMatch(g.table({teachers:[teacher({name:'<img src=x onerror=alert(1)>'})]},{}),/<img/);
 assert.doesNotMatch(fs.readFileSync(new URL('../guided-workflow.js',import.meta.url),'utf8'),/\b(fetch|localStorage|XMLHttpRequest)\s*[.(]/);
});
test('five main routes, legacy actions accessible and read-only initial load',()=>{
 const main=html.match(/<nav class="nav-group guided-main-nav">([\s\S]*?)<\/nav>/)[1];
 assert.deepEqual([...main.matchAll(/data-tab="([^"]+)"/g)].map(x=>x[1]),['home','teachers','reports','growth-leadership','settings']);
 for(const route of ['leadership','batch','eval','gaps','idp'])assert.ok(html.includes('data-tab="'+route+'"'));
 assert.match(html,/reviewCall\('leadership_dashboard',\{stage\}\)/);
 assert.match(html,/const auto=document.getElementById\('waedAutoAdvisory'\);if\(auto\)auto.checked=false/);
 assert.match(html,/yearKey\(r\)===academicYearKey\(year\)&&batchRecordInScope\(r\)/);
 assert.match(html,/if\(\(pulled\|\|state.currentTeacher.id!==local.id\)/);
 for(const match of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(match[1]);
});
test('expired session is never marked connected and allows login again',()=>{
 assert.match(html,/connected=remembered&&state.cloud.scopeValidated===true&&!guidedLoginRequired/);
 assert.match(html,/return !guidedLoginRequired&&!!state.cloud.token/);
 assert.match(html,/\[401,403\]\.includes\(e.status\)\)\{guidedLoginRequired=true/);
 assert.match(html,/cloudLoginForm'\)\?\.classList.toggle\('hidden',connected\)/);
 assert.match(html,/guidedLoginRequired=false;state.cloud.token = data.token/);
});

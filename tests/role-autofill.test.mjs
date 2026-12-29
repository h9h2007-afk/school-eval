import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('    const CLOUD_ROLE_NAMES='),html.indexOf('    function renewAnalysisLogin('));
const setup=({prior=null,role='vice_principal',name='',pending=null}={})=>{
 const fields={cloudRoleSelect:{value:role},cloudDisplayNameInput:{value:name},cloudPasscodeInput:{value:''}};
 const ctx=vm.createContext({document:{getElementById:id=>fields[id]},state:{cloud:{user:prior}},pendingAnalysisLogin:pending,batchScopeReady:()=>false});
 vm.runInContext(source+'\nthis.sync=syncCloudRoleName;this.prepare=prepareCloudLoginForm;',ctx);
 return {fields,ctx};
};
test('default role and each of four school leadership roles populate immediately',()=>{
 const {fields,ctx}=setup();ctx.prepare();
 assert.equal(fields.cloudDisplayNameInput.value,'فارس بن متعب الحربي');
 for(const [role,name] of Object.entries({principal:'بندر بن هشام المسند',student_vp:'حسن بن طالب آل هاشم',first_grade_vp:'حسن بن علي الناصر',vice_principal:'فارس بن متعب الحربي'})){
  fields.cloudRoleSelect.value=role;fields.cloudPasscodeInput.value='old-role-code';
  ctx.sync(true);assert.equal(fields.cloudDisplayNameInput.value,name);assert.equal(fields.cloudPasscodeInput.value,'');
 }
});
test('manual correction is preserved when opening form again',()=>{
 const {fields,ctx}=setup({name:'اسم حساب سابق'});ctx.prepare();assert.equal(fields.cloudDisplayNameInput.value,'اسم حساب سابق');
});
test('expired session retains exact previous identity for account continuity',()=>{
 const {fields,ctx}=setup({prior:{role:'student_vp',name:'اسم سابق مختلف'}});ctx.prepare();
 assert.equal(fields.cloudRoleSelect.value,'student_vp');assert.equal(fields.cloudDisplayNameInput.value,'اسم سابق مختلف');
 fields.cloudRoleSelect.value='principal';ctx.sync(true);assert.equal(fields.cloudDisplayNameInput.value,'بندر بن هشام المسند');
 fields.cloudRoleSelect.value='student_vp';ctx.sync(true);assert.equal(fields.cloudDisplayNameInput.value,'اسم سابق مختلف');
});
test('no auto-login, passcode remains mandatory and hidden, permissions unchanged',()=>{
 assert.match(html,/id="cloudRoleSelect" onchange="syncCloudRoleName\(true\)"/);
 assert.match(html,/id="cloudPasscodeInput" type="password"/);
 assert.match(html,/if\(!displayName\|\|!passcode\)/);
 assert.doesNotMatch(source,/fetch\(|cloudLogin\(|localStorage/);
 const cloud=fs.readFileSync(new URL('../api/cloud.js',import.meta.url),'utf8');
 assert.match(cloud,/safeEqual\(passcode,configuredCode\)/);
});

"""End-to-end browser regression, synthetic data/requests only."""
import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1];URL='http://school-eval.invalid/'
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
 ctx=browser.new_context(viewport={'width':1280,'height':900})
 calls=[];errors=[];data={'payload':None,'final':None}
 def route(r):
  u=r.request.url
  if u==URL:r.fulfill(status=200,content_type='text/html; charset=utf-8',body=(ROOT/'index.html').read_text());return
  if u.startswith('https://cdn.tailwindcss.com'):r.fulfill(status=200,content_type='application/javascript',body="document.head.insertAdjacentHTML('beforeend','<style>.hidden{display:none!important}</style>')");return
  if u in (URL+'api/cloud',URL+'api/waed'):
   b=r.request.post_data_json;calls.append(b['action'])
   if b['action']=='start_final_record':r.fulfill(status=200,content_type='application/json',body=json.dumps({'ok':True,'record':data['final']}));return
   if b['action']=='get_teacher_final_evidence':r.fulfill(status=200,content_type='application/json',body=json.dumps({'ok':True,'data':data['payload']}));return
   r.fulfill(status=400,content_type='application/json',body='{"ok":false}');return
  r.abort()
 ctx.route('**/*',route);page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());page.goto(URL)
 fixtures=page.evaluate("""() => {
  const r=newBlankTeacherRecord();Object.assign(r,{id:'fixture-mid',name:'معلم تجريبي',subject:'أحياء',waedTeacherId:'fixture-teacher',academicYear:'1448/1449هـ',stage:'midyear',scores:Object.fromEntries(TEACHER_CRITERIA.map(c=>[c.id,3])),attachments:{c_duties:[{name:'قديم',evidenceId:'old'}]}});
  state.currentTeacher=r;state.roster=[r];state.cloud.token='synthetic';state.cloud.scopeValidated=true;state.cloud.user={role:'principal'};syncTopSummary();
  const baseline=createMidyearBaseline(r);
  const final={...r,id:'fixture-final',stage:'final',scores:{},attachments:{},reportSignatures:{},finalArchiveId:'archive',finalWaedEvaluationId:'eval',finalParentRecordId:r.id,midyearBaselines:{'1448':{...baseline,recordId:'fixture-final'}}};
  const payload={ok:true,schema:1,stage:'final',academicYear:'1448/1449هـ',archiveState:'sealed',archiveId:'archive',finalEvaluationId:'eval',teacher:{id:r.waedTeacherId},priorCount:2,finalCount:1,items:TEACHER_CRITERIA.map((c,i)=>({criterionId:c.id,files:i===0?[{evidenceId:'old',origin:'midyear',name:'قديم'},{evidenceId:'excluded',origin:'midyear',name:'مستبعد',includedInFinal:false},{evidenceId:'new',origin:'final',name:'جديد'}]:[]}))};
  return {final,payload};
 }""");data.update(fixtures)
 page.locator('#finalCycleButton').click();page.wait_for_function("state.currentTeacher.stage==='final'")
 assert page.evaluate("Object.keys(state.currentTeacher.scores).length===0 && state.currentTeacher.attachments.c_duties.length===2 && state.roster.find(r=>r.id==='fixture-mid').scores.c_duties===3")
 print('PASS final starts separate, inherited/new/excluded correctly separated; original grade unchanged')
 assert page.evaluate("state.currentTeacher.midyearBaselines['1448'].rows[0].score===3")
 page.evaluate("state.currentTeacher.scores.c_duties=4;state.currentTeacher.reportIdentity={evaluatorName:'مقيم تجريبي'}")
 # Replace the new supplement, preserve grade already entered and original snapshot.
 data['payload']['items'][0]['files'][2]['name']='ملف مكمل معدّل'
 page.locator('#finalCycleButton').click();page.wait_for_function("state.currentTeacher.attachments.c_duties.some(f=>f.name==='ملف مكمل معدّل')")
 assert page.evaluate("state.currentTeacher.scores.c_duties===4 && state.currentTeacher.midyearBaselines['1448'].rows[0].score===3")
 print('PASS refreshing final evidence retains manual grades and baseline')
 # Wrong archive and stale source cannot silently change the current record.
 data['payload']['archiveId']='wrong';data['payload']['items'][0]['files'].clear()
 page.locator('#finalCycleButton').click();page.wait_for_function("!finalCyclePending")
 assert page.evaluate("state.currentTeacher.attachments.c_duties.length===2")
 print('PASS bad archive fails closed')
 page.evaluate("loadTeacherFromRoster('fixture-mid');setScore('c_duties',5)")
 assert page.evaluate("state.currentTeacher.scores.c_duties===3&&isLocalArchived(state.currentTeacher)")
 print('PASS archived midyear read-only locally')
 page.evaluate("loadTeacherFromRoster('fixture-final');openReport();showMidyearComparison()")
 assert 'شواهد تكميلية جديدة' in page.locator('#reportPaper').text_content()
 assert 'شواهد موروثة' in page.locator('#reportPaper').text_content()
 assert len([c for c in calls if c=='start_final_record'])==1 and 'upsert_record' not in calls
 assert not errors,errors
 print('PASS comparison labels actual origins; no write beyond explicit start, no model or real API')
 browser.close()

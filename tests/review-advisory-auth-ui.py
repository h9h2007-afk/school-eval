"""Offline end-to-end: existing role session, no school code, cached discussion estimate."""
import json, os
from pathlib import Path
from playwright.sync_api import sync_playwright
URL='http://review-test.invalid/'
html=(Path(__file__).resolve().parents[1]/'index.html').read_text()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    ctx=browser.new_context(locale='ar-SA')
    requests=[]; errors=[]
    def route(r):
        if r.request.url==URL:
            r.fulfill(status=200,content_type='text/html; charset=utf-8',body=html)
        elif r.request.url==URL+'api/cloud':
            action=r.request.post_data_json['action']
            data={'ok':True,'token':'test-role-session','user':{'name':'مقيم افتراضي','role':'principal'}} if action=='login' else {'ok':True,'all':True}
            r.fulfill(status=200,content_type='application/json',body=json.dumps(data))
        elif r.request.url==URL+'api/gemini':
            if r.request.post_data_json.get('action')=='rubric_diagnostics':
                r.fulfill(status=200,content_type='application/json',body='{"ok":true}');return
            requests.append((r.request.headers,r.request.post_data_json))
            reply={'checks':[],'practice':1,'proposal':{'score':3,'passage':1,'reason':'مشاركة فعلية والانتظام يحتاج تحققًا'}}
            r.fulfill(status=200,content_type='application/json',body=json.dumps({'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':json.dumps(reply,ensure_ascii=False)}]}}]}))
        elif r.request.url.startswith('https://cdn.tailwindcss.com'):
            r.fulfill(status=200,content_type='application/javascript',body="document.head.insertAdjacentHTML('beforeend','<style>.hidden{display:none!important}</style>')")
        else:r.abort()
    ctx.route('**/*',route);page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda d:d.accept())
    page.goto(URL);page.wait_for_function("typeof liveAdvisory==='function'")
    ev=page.evaluate
    ev("""async()=>{openModal('cloudModal');document.getElementById('cloudRoleSelect').value='principal';document.getElementById('cloudDisplayNameInput').value='مقيم افتراضي';document.getElementById('cloudPasscodeInput').value='synthetic';await cloudLogin();}""")
    assert ev("state.cloud.token==='test-role-session'")
    ev("""()=>{const r=newBlankTeacherRecord();r.name='معلم تجريبي';r.id='fixture';r.scores.c_plc=4;r.attachments.c_plc=[{name:'زيارة'}];r.aiAnalyses.c_plc={auditVersion:4,totalEvidence:1,summary:'قراءة محفوظة',results:[{name:'زيارة',ok:true,visual:true,summary:'شارك المعلم في زيارة تبادلية مع زملائه وناقش أساليب التدريس.',score:null}]};state.currentTeacher=r;state.roster=[r];persistLocal();renderActiveTab();}""")
    page.reload();page.wait_for_function("state.cloud.token==='test-role-session'")
    ev("openModal('waedImportModal')")
    assert page.locator('#schoolSessionNotice').is_visible()
    assert not page.locator('#waedSchoolCodeInput').is_visible()
    ev("closeModal('waedImportModal')")
    assert not requests
    page.get_by_role('button',name='التقدير الموحد من التحليل المحفوظ').click()
    page.wait_for_function("activeAnalysis===null && state.currentTeacher.aiAnalyses.c_plc.auditInput?.proposal")
    assert len(requests)==1
    assert requests[0][0]['authorization']=='Bearer test-role-session'
    assert 'x-school-code' not in requests[0][0]
    assert not any('inlineData' in x for x in requests[0][1]['contents'][0]['parts'])
    assert 'أولية 1' in page.locator('.advisory-overview-title').inner_text()
    assert ev("state.currentTeacher.scores.c_plc===4")
    assert ev("liveAdvisory(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id==='c_plc')).score===null")
    page.reload();page.wait_for_function("state.cloud.token==='test-role-session'")
    assert 'أولية 1' in page.locator('.advisory-overview-title').inner_text()
    assert len(requests)==1 and not errors,errors
    browser.close()
    print('PASS role login and refresh, cached one-request synthesis, provisional numeric proposal persists, official unchanged, no files resent')

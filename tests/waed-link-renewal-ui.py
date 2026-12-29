"""Offline UI regression: expired signed link, scoped renewal and retained analysis."""
import base64,json,os,time
from pathlib import Path
from playwright.sync_api import sync_playwright
URL='http://renew-test.invalid/'
html=(Path(__file__).resolve().parents[1]/'index.html').read_text()
teacher='00000000-0000-4000-8000-000000000001'
obj='https://fixture.supabase.co/storage/v1/object/sign/teacher-review-evidence/review/synthetic/file.png'
img=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO9X0boAAAAASUVORK5CYII=')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    ctx=browser.new_context(locale='ar-SA');requests=[];errors=[]
    def route(r):
        if r.request.url==URL:r.fulfill(status=200,content_type='text/html; charset=utf-8',body=html)
        elif r.request.url==URL+'api/waed':
            b=r.request.post_data_json;requests.append(b)
            assert r.request.headers['authorization']=='Bearer synthetic-role'
            if b['action']=='get_teacher_evidence':
                assert b['teacherId']==teacher
                data={'ok':True,'data':{'ok':True,'teacher':{'id':teacher},'academicYear':'1448/1449هـ','items':[{'criterionTitle':'أداء الواجبات الوظيفية','files':[{'name':'ملف تجريبي','mimeType':'image/png','signedUrl':obj+'?token=fresh','fileGrant':str(int(time.time()*1000)+580000)+'.fresh'}]}]}}
                r.fulfill(status=200,content_type='application/json',body=json.dumps(data,ensure_ascii=False))
            elif b['action']=='fetch_file':
                assert b['url']==obj+'?token=fresh' and b['teacherId']==teacher
                r.fulfill(status=200,content_type='image/png',body=img)
            else:r.abort()
        elif r.request.url.startswith('https://cdn.tailwindcss.com'):
            r.fulfill(status=200,content_type='application/javascript',body="document.head.insertAdjacentHTML('beforeend','<style>.hidden{display:none!important}</style>')")
        else:r.abort()
    ctx.route('**/*',route)
    page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(URL);page.wait_for_function("typeof fetchEvidenceBytes==='function'")
    page.evaluate("""([teacher,obj])=>{state.cloud.token='synthetic-role';state.cloud.user={name:'Synthetic',role:'principal'};state.cloud.scopeValidated=true;
      const r=newBlankTeacherRecord();r.id='fixture';r.name='معلم تجريبي';r.waedTeacherId=teacher;r.academicYear='1448هـ';r.scores.c_duties=4;
      r.attachments.c_duties=[{name:'ملف تجريبي',sourceUrl:obj+'?token=expired',teacherId:teacher,mimeType:'image/png',fileGrant:(Date.now()-1000)+'.expired'}];
      r.aiAnalyses.c_duties={totalEvidence:1,results:[{name:'ملف تجريبي',summary:'قراءة محفوظة',visual:true,ok:true}],summary:'قراءة محفوظة'};
      state.currentTeacher=r;state.roster=[r];persistLocal();renderActiveTab();}""",[teacher,obj])
    page.reload();page.wait_for_function("state.currentTeacher.waedTeacherId")
    before=page.evaluate("JSON.stringify(state.currentTeacher)")
    page.get_by_role('button',name='📎 ملف تجريبي',exact=True).click()
    page.wait_for_function("document.querySelector('#evPreviewBody img')?.complete && document.querySelector('#evPreviewBody img')?.naturalWidth===1")
    assert [r['action'] for r in requests]==['get_teacher_evidence','fetch_file']
    assert page.evaluate("JSON.stringify(state.currentTeacher)")==before
    assert page.locator('#evPreviewDownloadLink').get_attribute('href').startswith('blob:')
    page.evaluate("closeModal('evidencePreviewModal')")
    page.get_by_role('button',name='📎 ملف تجريبي',exact=True).click()
    page.wait_for_function("document.querySelector('#evPreviewBody img')?.naturalWidth===1")
    assert [r['action'] for r in requests]==['get_teacher_evidence','fetch_file','fetch_file']
    assert page.evaluate("JSON.stringify(state.currentTeacher)")==before
    assert not errors,errors
    browser.close()
    print('PASS expired saved file opens as image, scoped renewal, cache, download, record and grades unchanged; no Gemini')

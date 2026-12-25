"""Offline browser test: reuse saved readings, retry only failed files, preserve official scores."""
import json, os
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
URL='http://advisory-test.invalid/'
summary='وظف المعلم محاكاة رقمية لتوضيح المفهوم العلمي.'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    ctx=browser.new_context(locale='ar-SA',viewport={'width':1440,'height':850})
    requests=[]; errors=[]
    def route(r):
        if r.request.url==URL:
            r.fulfill(status=200,content_type='text/html; charset=utf-8',body=(ROOT/'index.html').read_text())
        elif r.request.url==URL+'api/gemini':
            body=r.request.post_data_json
            if body.get('action')=='rubric_diagnostics':
                r.fulfill(status=200,content_type='application/json',body='{"ok":true}');return
            requests.append(body)
            parts=body['contents'][0]['parts']
            result={'summary':summary,'score':3,'reason':'ملاحظة موثقة'} if any('inlineData' in part for part in parts) else {'checks':[],'practice':None,'reason':'تدقيق اصطناعي'}
            r.fulfill(status=200,content_type='application/json',body=json.dumps({'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':json.dumps(result,ensure_ascii=False)}]}}]}))
        elif r.request.url.startswith('https://cdn.tailwindcss.com'):
            r.fulfill(status=200,content_type='application/javascript',body="document.head.insertAdjacentHTML('beforeend','<style>.hidden{display:none!important}</style>')")
        else:r.abort()
    ctx.route('**/*',route)
    page=ctx.new_page()
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(URL)
    page.wait_for_function("typeof liveAdvisory==='function'")
    ev=page.evaluate
    ev("""() => {
      const r=newBlankTeacherRecord();r.id='fixture';r.name='معلم افتراضي';r.scores.c_tech=4;
      r.attachments.c_tech=[{name:'قراءة سابقة'},{name:'ملف ناجح'}];
      r.aiAnalyses.c_tech={auditVersion:4,totalEvidence:2,summary:'نتائج محفوظة',results:[
        {name:'قراءة سابقة',ok:true,visual:true,summary:'استخدم المعلم المحاكاة الرقمية في حصص متعددة.'},
        {name:'ملف ناجح',ok:true,visual:true,summary:'وظف المعلم محاكاة رقمية لتوضيح المفهوم العلمي.'}
      ]};
      r.attachments.c_duties=[{name:'شهادة تدريب'}];
      r.aiAnalyses.c_duties={auditVersion:4,totalEvidence:1,summary:'قرئ الشاهد',results:[{name:'شهادة تدريب',ok:true,visual:true,summary:'شهادة حضور دورة تطوير مهني.'}]};
      state.currentTeacher=r;state.roster=[r];state.activeTab='eval';persistLocal();syncTopSummary();renderActiveTab();
    }""")
    assert page.locator('.advisory-overview-title').inner_text().find('تم تحليل 2 من 11')>=0
    assert page.locator('.advisory-overview-title').inner_text().find('درجة مدعومة 1 من 11')>=0
    assert ev("() => liveAdvisory(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id==='c_tech')).score===3&&state.currentTeacher.scores.c_tech===4")
    assert ev("() => liveAdvisory(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id==='c_duties')).score===null")
    assert not requests
    print('PASS cached semantic grade displayed, unrelated certificate read but not graded, official unchanged, zero requests')
    page.reload();page.wait_for_function("typeof liveAdvisory==='function'")
    assert ev("() => liveAdvisory(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id==='c_tech')).score===3")
    assert not requests
    print('PASS refresh recalculates saved readings locally')
    ev("""() => {
      const r=state.currentTeacher;
      r.attachments.c_tech[1].dataUrl='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO9X0boAAAAASUVORK5CYII=';
      r.aiAnalyses.c_tech.results[1]={name:'ملف ناجح',ok:false,visual:false,summary:'تعذر التحليل'};
      renderActiveTab();
    }""")
    assert ev("() => missingEvidenceIndexes(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id==='c_tech')).join(',')==='1'")
    page.get_by_role('button',name='استكمال التحليل الناقص').click()
    page.wait_for_function("activeAnalysis===null && state.currentTeacher.aiAnalyses.c_tech.results[1].ok===true")
    assert len(requests)==2,requests
    assert sum(any('inlineData' in x for x in r['contents'][0]['parts']) for r in requests)==1
    assert ev("() => state.currentTeacher.scores.c_tech===4 && liveAdvisory(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id==='c_tech')).score===3")
    print('PASS explicit retry sends one failed file and one audit; successful readings are not resent')
    assert not errors,errors
    browser.close()

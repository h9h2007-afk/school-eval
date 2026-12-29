"""Test the dashboard via Chromium against a mocked cloud response, never production."""
import json, os
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1];URL='http://school-eval.invalid/'
ids=['c_duties','c_plc','c_parents','c_strategies','c_improve_results','c_lesson_plan','c_tech','c_environment','c_classroom_mgmt','c_analysis','c_assessment']
def fixture(stage):
    return {'ok':True,'academicYear':'1448/1449هـ','scope':'مدير المدرسة','stage':stage,'unmatched':1,'criteria':[{'id':c,'title':'معيار '+str(i+1),'weight':5 if i in (7,8) else 10} for i,c in enumerate(ids)],'teachers':[
      {'id':'a','name':'=تجريبي آمن','subject':'علوم','reviewer':'وكيل شؤون الطلاب','status':'complete','rated':11,'covered':7,'weighted':4,'band':'مسجل','scores':{c:4 for c in ids},'workflow':'approved'},
      {'id':'b','name':'معلم ب','subject':'رياضيات','reviewer':'وكيل الصف الأول','status':'partial','rated':1,'covered':1,'weighted':None,'band':None,'scores':{ids[0]:2},'workflow':'draft'},
      {'id':'c','name':'معلم ج','subject':'علوم','reviewer':'وكيل شؤون الطلاب','status':'no_record','rated':0,'covered':0,'weighted':None,'band':None,'scores':{},'workflow':None},
      {'id':'d','name':'معلم د','subject':'رياضيات','reviewer':'وكيل الشؤون التعليمية','status':'year_unknown','rated':0,'covered':0,'weighted':None,'band':None,'scores':{},'workflow':None}
    ]}
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
 ctx=browser.new_context(viewport={'width':1280,'height':900},locale='ar-SA',accept_downloads=True)
 requests=[];errors=[];transports=[]
 def route(r):
    if r.request.url==URL:r.fulfill(status=200,content_type='text/html; charset=utf-8',body=(ROOT/'index.html').read_text())
    elif r.request.url==URL+'api/cloud':
        body=r.request.post_data_json;requests.append(body)
        if body['action']=='leadership_dashboard':r.fulfill(status=200,content_type='application/json',body=json.dumps(fixture(body['stage'])))
        else:r.fulfill(status=401,content_type='application/json',body='{"ok":false}')
    elif r.request.url.startswith('https://cdn.tailwindcss.com'):r.fulfill(status=200,content_type='application/javascript',body="document.head.insertAdjacentHTML('beforeend','<style>.hidden{display:none!important}.flex{display:flex}.gap-2{gap:.5rem}</style>')")
    else:transports.append(r.request.url);r.abort()
 ctx.route('**/*',route)
 page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(URL);page.wait_for_function("typeof loadLeadershipDashboard==='function'")
 page.locator('[data-tab=leadership]').click();assert page.locator('#tabContent').inner_text().find('سجّل الدخول')>=0;assert not requests;print('PASS no data without login')
 page.evaluate("() => {state.cloud.token='fixture';state.cloud.user={role:'principal',name:'مقيم افتراضي'};state.cloud.scopeValidated=true;loadLeadershipDashboard()}")
 page.wait_for_selector('.leadership-table tbody tr');assert page.locator('.leadership-table tbody tr').count()==4
 assert page.locator('.leadership-card').nth(0).inner_text().find('٤')>=0
 assert page.locator('.leadership-card').nth(1).inner_text().find('١')>=0
 assert page.locator('.leadership-card').nth(3).inner_text().find('٤.٠٠')>=0
 print('PASS counts and average exclude partial and unknown scores')
 page.locator('select').filter(has_text='علوم').last.select_option('علوم')
 assert page.locator('.leadership-table tbody tr').count()==2
 assert page.locator('.leadership-card').nth(0).inner_text().find('٢')>=0
 print('PASS subject filter recomputes indicators locally')
 with page.expect_download() as download:
    page.get_by_text('تصدير Excel (CSV)').click()
 csv=Path(download.value.path()).read_text(encoding='utf-8-sig')
 assert "'=تجريبي آمن" in csv and 'معلم ج' in csv and 'معلم ب' not in csv
 print('PASS scoped CSV, formula-injection protection')
 page.get_by_label('مرحلة التقييم').select_option('final');page.wait_for_selector('.leadership-table tbody tr')
 assert requests[-1]['stage']=='final'
 print('PASS explicit stage refresh')
 page.set_viewport_size({'width':390,'height':844})
 assert page.locator('#tabContent').evaluate('(e)=>e.scrollWidth<=e.clientWidth+3')
 print('PASS mobile width')
 page.set_viewport_size({'width':1280,'height':900})
 page.locator('#tabContent').screenshot(path='/tmp/leadership-preview.png')
 page.evaluate("() => {cloudLogout();}")
 assert 'سجّل الدخول' in page.locator('#tabContent').inner_text()
 assert not errors,errors
 assert not any('/api/' in x for x in transports)
 print('PASS logout removes dashboard, no actual API requests or page errors')
 browser.close()

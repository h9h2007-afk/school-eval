"""Offline Chromium: reports, actual PDF/image pages, no live records or AI."""
import base64, io, json, os, subprocess, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from reportlab.pdfgen import canvas
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]; URL='http://school-eval.invalid/'
buf=io.BytesIO();c=canvas.Canvas(buf)
for i in range(3):
    c.setFont('Helvetica',40);c.drawString(100,500,'SYNTHETIC PAGE '+str(i+1));c.showPage()
c.save(); pdf=base64.b64encode(buf.getvalue()).decode()
im=Image.new('RGB',(600,400),'#ddeee6');ImageDraw.Draw(im).rectangle((20,20,580,380),outline='#187466',width=8);buf=io.BytesIO();im.save(buf,format='PNG');png=base64.b64encode(buf.getvalue()).decode()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    ctx=browser.new_context(viewport={'width':1280,'height':900},locale='ar-SA')
    network=[];errors=[]
    def route(r):
        path=r.request.url.removeprefix(URL)
        if r.request.url==URL:r.fulfill(status=200,content_type='text/html; charset=utf-8',body=(ROOT/'index.html').read_bytes())
        elif r.request.url.startswith(URL) and path in ['vendor/pdfjs/pdf.min.mjs','vendor/pdfjs/pdf.worker.min.mjs','review-ui.js','review-ui.css']:
            r.fulfill(status=200,content_type='text/css' if path.endswith('.css') else 'application/javascript',body=(ROOT/path).read_bytes())
        elif r.request.url.startswith('https://cdn.tailwindcss.com'):
            r.fulfill(status=200,content_type='application/javascript',body="document.head.insertAdjacentHTML('beforeend','<style>.hidden{display:none!important}.flex{display:flex}.flex-wrap{flex-wrap:wrap}.gap-2{gap:.5rem}</style>')")
        else:network.append(r.request.url);r.abort()
    ctx.route('**/*',route)
    page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(URL)
    page.wait_for_function("typeof buildReportMarkup==='function'")
    page.evaluate("""([pdf,png])=>{const r=newBlankTeacherRecord();r.name='معلم تجريبي';r.subject='علوم';r.scores=Object.fromEntries(TEACHER_CRITERIA.map(c=>[c.id,3]));r.scores.c_plc=0;r.attachments.c_duties=[{name:'ملف ثلاث صفحات',base64:pdf,mimeType:'application/pdf'},{name:'صورة شاهد',base64:png,mimeType:'image/png'}];r.attachments.c_strategies=[{name:'رابط غير مأمون',sourceUrl:'https://example.invalid/private'}];r.waedReferenceSnapshot={entries:[{name:'مرجع إلكتروني',host:'example.invalid',criterionId:'c_plc'}]};state.currentTeacher=r;state.roster=[r];syncTopSummary();openReport();}""",[pdf,png])
    q=lambda s:page.evaluate(s)
    before=q("()=>JSON.stringify(state.currentTeacher)")
    assert q("()=>document.querySelectorAll('#reportPaper .report-grade-track').length===10")
    assert q("()=>document.querySelectorAll('#reportPaper .report-overview-table tbody tr').length===11")
    page.select_option('#reportMode','detailed');assert q("()=>document.querySelectorAll('#reportPaper .report-reason').length===11")
    page.select_option('#reportMode','portfolio')
    page.locator('#preparePortfolioButton').click()
    page.wait_for_function("portfolioState&&!portfolioState.loading",timeout=45000)
    print(q("()=>({failed:portfolioState.failed,entries:Object.fromEntries(Object.entries(portfolioState.entries).map(([k,v])=>[k,{pages:v.pages.length,error:v.error}]))})"))
    assert q("()=>portfolioState.entries['c_duties:0'].pages.length===3&&portfolioState.entries['c_duties:1'].pages.length===1&&portfolioState.failed===1")
    assert q("()=>document.querySelectorAll('#reportPaper .portfolio-image').length===4&&[...document.querySelectorAll('.portfolio-pair')].every(x=>x.children.length<=2)")
    assert q("()=>document.querySelector('#reportPaper').textContent.includes('ليست ملفات شواهد')")
    assert q("()=>[...document.querySelectorAll('#reportPaper .portfolio-image')].every(i=>i.complete&&i.naturalWidth>0)")
    out=Path(tempfile.mkdtemp(prefix='reports-v3-pdf-'))
    page.emulate_media(media='print')
    for mode in ['portfolio','summary','detailed']:
        if mode!='portfolio':page.evaluate("(mode)=>{document.getElementById('reportMode').value=mode;renderReport()}",mode)
        dest=out/(mode+'.pdf');page.pdf(path=str(dest),print_background=True,prefer_css_page_size=True)
        info=subprocess.check_output(['pdfinfo',str(dest)],text=True); print(mode,next(x for x in info.splitlines() if x.startswith('Pages:')))
        if mode=='portfolio':
            images=subprocess.check_output(['pdfimages','-list',str(dest)],text=True)
            # Check real document images in addition to the header logo; DOM-only
            # assertions wouldn't catch a beforeprint image-decode race.
            assert len([line for line in images.splitlines() if 'jpeg' in line])==4,images
        if mode=='summary':
            assert 'Pages:           3' in info,info
    assert q("()=>portfolioState===null"),'leaving portfolio releases rendered pages'
    assert q("()=>JSON.stringify(state.currentTeacher)")==before,'report must not edit record'
    assert not any('example.invalid/private' in u or '/api/' in u for u in network),network
    assert not errors,errors
    print('PDF output',out)

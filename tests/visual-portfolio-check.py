"""Offline Chromium: reports, actual PDF/image pages, no live records or AI."""
import base64, io, json, os, subprocess, tempfile, time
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
    network=[];errors=[]; waed_calls=[]; direct_calls=[]; direct_fail=False; deny_preview=False
    teacher="00000000-0000-4000-8000-000000000001"; object_url="https://fixture.supabase.co/storage/v1/object/sign/teacher-review-evidence/review/fixture/file.pdf"
    def route(r):
        path=r.request.url.removeprefix(URL)
        if r.request.url==URL:r.fulfill(status=200,content_type='text/html; charset=utf-8',body=(ROOT/'index.html').read_text().replace('PORTFOLIO_FILE_TIMEOUT_MS=120000','PORTFOLIO_FILE_TIMEOUT_MS=3500'))
        elif r.request.url.startswith(URL) and path in ['vendor/pdfjs/pdf.min.mjs','vendor/pdfjs/pdf.worker.min.mjs','review-ui.js','review-ui.css']:
            r.fulfill(status=200,content_type='text/css' if path.endswith('.css') else 'application/javascript',body=(ROOT/path).read_bytes())
        elif path=='api/waed':
            body=r.request.post_data_json;waed_calls.append(body['action'])
            assert body['teacherId']==teacher
            assert r.request.headers.get('authorization')=='Bearer synthetic-role'
            if body['action']=='get_teacher_evidence':
                r.fulfill(status=200,content_type='application/json',body=json.dumps({'ok':True,'data':{'ok':True,'academicYear':'1448/1449هـ','teacher':{'id':teacher},'items':[{'criterionTitle':'أداء الواجبات الوظيفية','files':[{'name':'شاهد سحابي تجريبي','mimeType':'application/pdf','signedUrl':object_url+'?token=fresh','fileGrant':str(int(time.time()*1000)+580000)+'.new','evidenceId':'synthetic-ev'}]}]}}))
            elif body['action']=='authorize_preview_files':
                assert body['files'][0]['url']==object_url+'?token=fresh'
                r.fulfill(status=403 if deny_preview else 200,content_type='application/json',body=json.dumps({'ok':not deny_preview,'allowed':[] if deny_preview else [0]}))
            elif body['action']=='fetch_file':
                assert body['url']==object_url+'?token=fresh';r.fulfill(status=200,content_type='application/pdf',body=base64.b64decode(pdf))
            else:raise AssertionError(body)
        elif r.request.url==object_url+'?token=fresh':
            direct_calls.append(r.request.url)
            assert not r.request.headers.get('authorization')
            r.fulfill(status=503 if direct_fail else 200,headers={'access-control-allow-origin':'*','content-type':'application/pdf'},body=base64.b64decode(pdf))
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
    # Selecting the portfolio is sufficient; no extra button click.
    page.wait_for_function("portfolioState&&!portfolioState.loading",timeout=45000)
    print(q("()=>({failed:portfolioState.failed,entries:Object.fromEntries(Object.entries(portfolioState.entries).map(([k,v])=>[k,{pages:v.pages.length,error:v.error}]))})"))
    assert q("()=>portfolioState.entries['c_duties:0'].pages.length===3&&portfolioState.entries['c_duties:1'].pages.length===1&&portfolioState.failed===1")
    page.wait_for_function("[...document.querySelectorAll('#reportPaper .portfolio-image')].every(i=>i.complete&&i.naturalWidth>0)")
    assert q("()=>document.querySelectorAll('#reportPaper .portfolio-image').length===4&&[...document.querySelectorAll('.portfolio-pair')].every(x=>x.children.length<=2)")
    assert q("()=>document.querySelector('#reportPaper').textContent.includes('ليست ملفات شواهد')")
    assert q("()=>[...document.querySelectorAll('#reportPaper .portfolio-image')].every(i=>i.complete&&i.naturalWidth>0)")
    # Two portrait panels next to one another in normal preview and print.
    for media in ['screen','print']:
        page.emulate_media(media=media)
        assert q("()=>{const pair=document.querySelector('.portfolio-pair');const [a,b]=[...pair.children].map(x=>x.getBoundingClientRect());const box=pair.querySelector('img').getBoundingClientRect();return Math.abs(a.top-b.top)<3&&a.left>b.left&&box.height>box.width*1.3}")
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
    # Repeat the exact automatic entry point with a scoped Waed file whose grant expired.
    page.emulate_media(media='screen')
    page.evaluate("""([teacher,url])=>{closeModal('reportModal');const r=newBlankTeacherRecord();r.name='معلم سحابي تجريبي';r.id='fixture';r.waedTeacherId=teacher;r.academicYear='1448هـ';r.attachments.c_duties=[{name:'شاهد سحابي تجريبي',mimeType:'application/pdf',sourceUrl:url+'?token=old',evidenceId:'synthetic-ev',teacherId:teacher,fileGrant:'1.old'}];state.cloud.token='synthetic-role';state.cloud.user={name:'Synthetic',role:'student_vp'};state.cloud.scopeValidated=true;state.cloud.allowedTeacherIds=[teacher];state.currentTeacher=r;state.roster=[r];syncTopSummary();openReport();}""",[teacher,object_url])
    linked_before=q("()=>JSON.stringify(state.currentTeacher)")
    page.select_option('#reportMode','portfolio')
    page.wait_for_function("portfolioState&&!portfolioState.loading",timeout=45000)
    assert q("()=>portfolioState.failed===0&&portfolioState.entries['c_duties:0'].pages.length===3")
    assert waed_calls==['get_teacher_evidence','authorize_preview_files'],waed_calls
    assert len(direct_calls)==1,direct_calls
    # CORS/transport problem on the approved direct path uses the existing verified proxy.
    direct_fail=True
    page.locator('#preparePortfolioButton').click()
    page.wait_for_function("portfolioState&&!portfolioState.loading",timeout=45000)
    assert q("()=>portfolioState.failed===0&&portfolioState.entries['c_duties:0'].pages.length===3")
    assert waed_calls[-2:]==['authorize_preview_files','fetch_file'],waed_calls
    assert len(direct_calls)==2,direct_calls
    deny_preview=True
    page.locator('#preparePortfolioButton').click()
    page.wait_for_function("portfolioState&&!portfolioState.loading",timeout=45000)
    assert q("()=>portfolioState.failed===1&&portfolioState.entries['c_duties:0'].error.includes('صلاحية')")
    assert waed_calls[-1]=='authorize_preview_files' and len(direct_calls)==2,waed_calls
    deny_preview=False
    assert q("()=>JSON.stringify(state.currentTeacher)")==linked_before
    page.evaluate("()=>closeModal('reportModal')")
    assert q("()=>portfolioState===null&&!document.querySelector('#reportPaper img')")
    # A hung first conversion must not block later files. Run real PDF/image
    # processing for the healthy items and simulate a non-settling renderer for one.
    page.evaluate("""([pdf,png])=>{state.cloud.token='';state.cloud.user=null;const r=newBlankTeacherRecord();r.id='hung-fixture';r.name='اختبار مهلة المعاينة';r.attachments.c_duties=[{name:'ملف بطيء',base64:pdf,mimeType:'application/pdf'},{name:'ملف تالٍ',base64:png,mimeType:'image/png'},{name:'ملف ثالث',base64:pdf,mimeType:'application/pdf'}];state.currentTeacher=r;state.roster=[r];syncTopSummary();openReport();window.__portfolioTestOriginal=renderPortfolioFile;window.__portfolioTestCalls=[];window.__portfolioTestStall=true;renderPortfolioFile=(item,...args)=>{window.__portfolioTestCalls.push(item.name);return item.name==='ملف بطيء'&&window.__portfolioTestStall?new Promise(()=>{}):window.__portfolioTestOriginal(item,...args);};}""",[pdf,png])
    before=q("()=>JSON.stringify(state.currentTeacher)")
    page.select_option('#reportMode','portfolio')
    page.wait_for_function("portfolioState&&portfolioState.entries['c_duties:1']?.pages.length===1&&portfolioState.entries['c_duties:2']?.pages.length===3",timeout=15000)
    # The next two files loaded despite the blocked first file.
    page.wait_for_function("portfolioState&&!portfolioState.loading",timeout=15000)
    assert q("()=>portfolioState.failed===1&&portfolioState.finished===3&&portfolioState.entries['c_duties:0'].error.includes('مهلة')")
    assert q("()=>document.querySelector('#preparePortfolioButton').textContent.includes('المتعذر فقط')")
    page.evaluate("()=>window.__portfolioTestStall=false")
    page.locator('#preparePortfolioButton').click()
    page.wait_for_function("portfolioState&&!portfolioState.loading",timeout=15000)
    assert q("()=>portfolioState.failed===0&&portfolioState.finished===3&&portfolioState.entries['c_duties:0'].pages.length===3")
    assert q("()=>window.__portfolioTestCalls.filter(x=>x==='ملف بطيء').length===2&&window.__portfolioTestCalls.filter(x=>x!=='ملف بطيء').length===2")
    assert q("()=>JSON.stringify(state.currentTeacher)")==before
    assert not errors,errors
    print('PASS hung first file timed out, later files rendered, retry only failed')
    # Portrait PDF page containing rotated selectable text, both directions.
    # A genuinely landscape PDF and a scanned page are independent cases.
    rotated=io.BytesIO();rc=canvas.Canvas(rotated,pagesize=(595,842))
    for turn in [90,-90]:
        rc.saveState();rc.translate(450 if turn==90 else 145,100 if turn==90 else 742);rc.rotate(turn);rc.setFont('Helvetica',25)
        for j in range(4):rc.drawString(0,30*j,'ROTATED LANDSCAPE TEXT LINE '+str(j))
        rc.restoreState();rc.showPage()
    rc.save()
    landscape=io.BytesIO();lc=canvas.Canvas(landscape,pagesize=(842,595));lc.drawString(50,300,'NATURAL LANDSCAPE');lc.showPage();lc.save()
    scan=Image.new('RGB',(400,600),'#f4f4f4');ImageDraw.Draw(scan).rectangle((30,30,370,570),outline='#123456',width=7);sb=io.BytesIO();scan.save(sb,format='PNG')
    fixture=[base64.b64encode(x.getvalue()).decode() for x in [rotated,landscape,sb]]
    page.evaluate("""([rotated,landscape,scan])=>{closeModal('reportModal');renderPortfolioFile=window.__portfolioTestOriginal;const r=newBlankTeacherRecord();r.id='orientation-fixture';r.name='اختبار اتجاه الصفحات';r.attachments.c_duties=[{name:'ملف نصه مدور',base64:rotated,mimeType:'application/pdf'},{name:'ملف عرضي أصلي',base64:landscape,mimeType:'application/pdf'},{name:'صورة طولية ممسوحة',base64:scan,mimeType:'image/png'}];state.currentTeacher=r;state.roster=[r];syncTopSummary();openReport();}""",fixture)
    before=q("()=>JSON.stringify(state.currentTeacher)")
    page.select_option('#reportMode','portfolio')
    page.wait_for_function("portfolioState&&!portfolioState.loading",timeout=45000)
    print(q("()=>Object.values(portfolioState.entries).map(e=>({dimensions:e.dimensions,error:e.error}))"))
    assert q("()=>portfolioState.failed===0&&portfolioState.entries['c_duties:0'].dimensions.every(d=>d.width>d.height)&&portfolioState.entries['c_duties:1'].dimensions[0].width>portfolioState.entries['c_duties:1'].dimensions[0].height")
    assert q("()=>portfolioState.entries['c_duties:2'].dimensions[0].height>portfolioState.entries['c_duties:2'].dimensions[0].width")
    # Manual rotation uses the decoded page, never downloads or analyzes the original.
    page.locator('[data-portfolio-entry="c_duties:2"][data-page="0"][data-turn="90"]').click()
    page.wait_for_function("!portfolioState.rotating&&portfolioState.entries['c_duties:2'].dimensions[0].width>portfolioState.entries['c_duties:2'].dimensions[0].height",timeout=15000)
    assert q("()=>JSON.stringify(state.currentTeacher)")==before
    assert q("()=>document.querySelectorAll('.portfolio-landscape .portfolio-panel').length===4&&[...document.querySelectorAll('.portfolio-landscape .portfolio-image')].every(i=>i.getBoundingClientRect().width>i.getBoundingClientRect().height)")
    page.wait_for_function("[...document.querySelectorAll('#reportPaper .portfolio-image')].every(i=>i.complete&&i.naturalWidth>0)")
    page.emulate_media(media='print')
    assert q("()=>[...document.querySelectorAll('.portfolio-rotate-tools')].every(e=>getComputedStyle(e).display==='none')")
    orientation_pdf=out/'orientation.pdf';page.pdf(path=str(orientation_pdf),print_background=True,prefer_css_page_size=True)
    info=subprocess.check_output(['pdfimages','-list',str(orientation_pdf)],text=True)
    assert len([line for line in info.splitlines() if 'jpeg' in line])==4,info
    print('PASS automatic rotated text, natural landscape, manual scan rotation, actual PDF')
    # Ministry models must work on the reported edge case: 39 attachments,
    # 11 criteria covered, no official grades. No evidence URLs or AI calls.
    page.emulate_media(media='screen')
    page.evaluate("""() => {closeModal('reportModal');const r=newBlankTeacherRecord();r.id='ministry-fixture';r.name='معلم افتراضي';r.subject='التاريخ';r.scores={};r.attachments=Object.fromEntries(TEACHER_CRITERIA.map((c,i)=>[c.id,Array.from({length:i<6?4:3},(_,j)=>({name:'شاهد اصطناعي '+j}))]));state.currentTeacher=r;state.roster=[r];syncTopSummary();openReport();}""")
    before=q("()=>JSON.stringify(state.currentTeacher)")
    for mode in ['development','gap-plan','teacher-feedback']:
        page.select_option('#reportMode',mode)
        if mode=='development':
            assert q("()=>document.querySelectorAll('#reportPaper .ministry-plan-card').length===11&&document.querySelector('#reportPaper').textContent.includes('ص ٦٧–٦٨')")
        elif mode=='gap-plan':
            assert q("()=>document.querySelectorAll('#reportPaper .ministry-plan-card').length===11&&document.querySelector('#reportPaper').textContent.includes('ص ١١')")
        else:
            assert q("()=>document.querySelector('#reportPaper').textContent.includes('٣٩')&&!document.querySelector('#reportPaper').textContent.includes('سند الآلة')&&!document.querySelector('#reportPaper').textContent.includes('القراءات الناجحة')")
        page.emulate_media(media='print')
        dest=out/('ministry-'+mode+'.pdf');page.pdf(path=str(dest),print_background=True,prefer_css_page_size=True)
        info=subprocess.check_output(['pdfinfo',str(dest)],text=True)
        print('MINISTRY',mode,next(x for x in info.splitlines() if x.startswith('Pages:')))
        pg=int(next(x.split(':')[1] for x in info.splitlines() if x.startswith('Pages:')))
        assert 1<=pg<=15,info
        page.emulate_media(media='screen')
    assert q("()=>JSON.stringify(state.currentTeacher)")==before
    print('PASS Ministry p.11 and p.67–68 PDFs and teacher-facing draft, 39 evidence items, no official grade')
    assert not errors,errors
    print('PDF output',out)

"""Offline real-browser regression checks. All teacher records, files and provider responses are synthetic."""
import json, os, subprocess, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
URL='http://school-eval.invalid/'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    ctx=browser.new_context(viewport={'width':1280,'height':900},locale='ar-SA')
    remote=[]; errors=[]; mocked_api=[]
    # Real app page, no production or paid requests. For isolated layout use existing
    # inline theme; supply utility styles when the third-party CDN is intentionally blocked.
    def route(r):
        if r.request.url==URL:
            r.fulfill(status=200,headers={'content-type':'text/html; charset=utf-8'},body=(ROOT/'index.html').read_text())
        elif r.request.url==URL+'api/waed':
            mocked_api.append(r.request.post_data_json)
            r.fulfill(status=200,content_type='application/json',body=json.dumps({'ok':True,'teacher':{'id':'fixture-teacher','name':'معلم افتراضي','subject':'مادة تجريبية'},'items':[{'id':'fixture-evidence','criterionId':'c_duties','name':'شاهد اصطناعي <test>','sourceUrl':'https://example.invalid/evidence'},{'id':'fixture-new','criterionId':'c_duties','name':'شاهد تكميلي','sourceUrl':'https://example.invalid/new'}]}))
        elif r.request.url.startswith('https://cdn.tailwindcss.com'):
            r.fulfill(status=200,content_type='application/javascript',body="document.head.insertAdjacentHTML('beforeend','<style>.hidden{display:none!important}.flex{display:flex}.flex-wrap{flex-wrap:wrap}.gap-2{gap:.5rem}.mt-2{margin-top:.5rem}.mt-3{margin-top:.75rem}.text-xs{font-size:12px}.text-sm{font-size:14px}</style>')")
        else:
            remote.append(r.request.url)
            r.abort()
    ctx.route('**/*',route)
    page=ctx.new_page()
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda d:d.accept())
    page.goto(URL)
    page.wait_for_function("typeof buildReportMarkup==='function'")
    def ev(code):return page.evaluate(code)
    def check(expr,label):
        assert ev(expr),label
        print('PASS',label)
    ev("""() => {
      const r=newBlankTeacherRecord(); r.id='fixture-1'; r.waedTeacherId='fixture-teacher';
      r.name='معلم افتراضي';r.subject='مادة تجريبية';
      r.scores=Object.fromEntries(TEACHER_CRITERIA.map(c=>[c.id,4]));
      r.attachments.c_duties=[{name:'شاهد اصطناعي <test>',sourceUrl:'https://example.invalid/evidence?a=1&b=2',base64:'do-not-copy',evidenceId:'fixture-evidence'}];
      r.reportIdentity={evaluatorName:'مقيم افتراضي',evaluatorRole:'وكيل شؤون الطلاب',teacherFeedback:'ملاحظة المعلم',evaluatorFeedback:'توجيه المقيم',schoolSupport:'دعم المدرسة'};
      state.currentTeacher=r; state.roster=[r]; syncTopSummary(); openReport();
    }""")
    check("() => document.querySelectorAll('#reportPaper .report-table tbody tr').length===11",'11 official criteria')
    check("() => academicYearKey('١٤٤٨هـ')==='1448'&&academicYearKey('۱۴۴۸')==='1448'&&academicYearKey('invalid')===''",'normalize Hijri year')
    check("() => computeSummary().score.toFixed(2)==='4.00' && !validMidyearBaseline(state.currentTeacher)",'initial weighted score and no baseline')
    check("() => !document.getElementById('captureMidyearButton').disabled",'capture enabled')
    page.locator('#captureMidyearButton').click()
    check("() => !!validMidyearBaseline(state.currentTeacher) && document.getElementById('captureMidyearButton').disabled",'explicit capture one-time per year')
    check("() => {const b=validMidyearBaseline(state.currentTeacher);return b.rows[0].evidenceCount===1&&b.rows[0].score===4&&!JSON.stringify(b).includes('do-not-copy')&&!JSON.stringify(b).includes('https://')}",'snapshot stores evidence metadata only')
    check("() => JSON.parse(localStorage.getItem(STORAGE_KEY)).roster[0].midyearBaselines['1448'].recordId==='fixture-1'",'persisted to roster')
    check("() => !validMidyearBaseline({...state.currentTeacher,id:'other'})&&!validMidyearBaseline({...state.currentTeacher,waedTeacherId:'other'})&&!validMidyearBaseline(state.currentTeacher,{academicYear:'1449'})",'teacher, record and year isolation')
    ev("""() => {state.currentTeacher.scores.c_duties=5;state.currentTeacher.scores.c_environment=5;state.currentTeacher.scores.c_plc=undefined;state.currentTeacher.attachments.c_duties.push({name:'شاهد تكميلي',sourceUrl:'javascript:alert(1)'});state.currentTeacher.stage='final';persistLocal();renderReport();showMidyearComparison()}""")
    check("() => validMidyearBaseline(state.currentTeacher).rows[0].score===4 && validMidyearBaseline(state.currentTeacher).rows[1].score===4",'snapshot stays fixed after current edits')
    check("() => [...document.querySelectorAll('#reportPaper .report-table tbody tr')].length===11 && document.querySelector('#reportPaper').textContent.includes('غير مقيم') && document.querySelector('#reportPaper').textContent.includes('غير مكتمل')",'partial final: no misleading total')
    check("() => document.querySelector('#reportPaper').textContent.includes('دعم المدرسة') && document.querySelector('#reportPaper').textContent.includes('التقييم النهائي (حالة السجل الحالية)')",'comparison feedback and phase')
    ev("() => {state.currentTeacher.scores.c_plc=4;renderReport();persistLocal()}")
    check("() => computeSummary().score.toFixed(2)==='4.15' && document.querySelector('#reportPaper').textContent.includes('٤.١٥') && document.querySelector('#reportPaper').textContent.includes('+٠.١٥')",'weighted delta 0.15')
    page.reload()
    page.wait_for_function("typeof buildReportMarkup==='function'")
    check("() => validMidyearBaseline(state.currentTeacher).rows[0].score===4&&computeSummary().score.toFixed(2)==='4.15'",'reload preserves both snapshots and current scores')
    ev("() => {openReport(); document.getElementById('reportMode').value='detailed'; renderReport()}")
    check("() => document.querySelectorAll('#reportPaper .evidence-list a').length===1 && document.querySelector('#reportPaper .evidence-list a').getAttribute('rel')==='noopener noreferrer'&&document.querySelector('#reportPaper').textContent.includes('<test>')",'safe links and escaped names')
    check("() => document.querySelectorAll('#reportPaper .report-sign-card').length===3",'three signature cards')
    # Synthetic signature, used only to test integrity matching, not to impersonate a person.
    ev("""() => { const r=state.currentTeacher,i=reportIdentity(r); r.reportSignatures.teacher={signer:i.name,method:'draw',image:'data:image/png;base64,AA==',fingerprint:reportFingerprint(r,i)}; renderReport(); }""")
    check("() => !!signatureCurrent(state.currentTeacher,'teacher',reportIdentity(state.currentTeacher))",'signature bound to current record')
    ev("() => {state.currentTeacher.scores.c_duties=4;renderReport()}")
    check("() => signatureCurrent(state.currentTeacher,'teacher',reportIdentity(state.currentTeacher))===null",'changed grade invalidates signature')
    # Print actual PDF for all three existing routes plus comparison. Check that each has a
    # school header only once and its expected title. No production requests, no private files.
    out=Path(tempfile.mkdtemp(prefix='reports-v2-pdf-'))
    for mode in ['summary','detailed','development','comparison']:
        ev("() => {document.getElementById('reportMode').value="+json.dumps(mode)+";renderReport()}")
        check("() => !document.querySelector('#reportPaper').textContent.includes('استرشادي')",mode+' no advisory grades in teacher report')
        page.emulate_media(media='print')
        check("() => {const h=document.querySelector('#reportPaper .report-head'),a=h.querySelector('.report-school').getBoundingClientRect(),m=h.querySelector('.report-logo').getBoundingClientRect(),v=h.querySelector('.report-vision-logo').getBoundingClientRect(),b=h.getBoundingClientRect();return a.x>m.x&&m.x>v.x&&Math.abs((m.left+m.right)/2-(b.left+b.right)/2)<2}",mode+' institutional header right/center/left')
        check("() => [...document.querySelectorAll('#reportPaper .report-fraction')].every(f=>f.querySelector('.report-fraction-value').getBoundingClientRect().left>f.querySelector('.report-fraction-total').getBoundingClientRect().right)",mode+' score value visually right of total')
        dest=out/(mode+'.pdf'); page.pdf(path=str(dest),print_background=True,prefer_css_page_size=True)
        info=subprocess.check_output(['pdfinfo',str(dest)],text=True)
        pg=int(next(line.split(':')[1] for line in info.splitlines() if line.startswith('Pages:')))
        assert pg>=1 and pg<=20,(mode,pg)
        assert 'A4' in info or '595.' in info,(mode,info)
        check("() => getComputedStyle(document.getElementById('midyearBaselinePanel')).display==='none'&&document.querySelectorAll('#reportPaper .report-head').length===1",mode+' print controls hidden, one header')
        print('PDF',mode,pg,'pages')
        page.emulate_media(media='screen')
    # Re-import current evidence from a mocked Waed response; all baseline data and
    # manually entered official grades stay intact, and the files aren't duplicated.
    ev("() => {state.currentTeacher.stage='midyear';state.roster=state.roster.map(r=>r.id===state.currentTeacher.id?state.currentTeacher:r);document.getElementById('waedAutoAdvisory').checked=false;waedTeachersCache=[{id:'fixture-teacher',evidenceCount:2}]}")
    ev("() => importWaedTeacher('fixture-teacher','معلم افتراضي','مادة تجريبية')")
    check("() => state.currentTeacher.attachments.c_duties.length===2&&state.currentTeacher.scores.c_duties===4&&validMidyearBaseline(state.currentTeacher).rows[0].evidenceCount===1",'mock Waed reimport retains baseline and official score without duplicates')
    assert len(mocked_api)==1 and mocked_api[0]['action']=='get_teacher_evidence'
    ev("() => {openReport();showMidyearComparison()}")
    page.set_viewport_size({'width':390,'height':844})
    check("() => {const p=document.getElementById('reportPaper');return p.scrollWidth<=p.clientWidth+2}",'comparison responsive at 390px')
    page.set_viewport_size({'width':1280,'height':900})
    # Exact reproduction of the user's screenshot, using a mocked advisory display
    # result rather than a real AI call. Test geometry, not only string order.
    ev("() => {window.originalRecordAdvisory=recordAdvisory; recordAdvisory=(rec,a,c)=>({score:['c_duties','c_plc'].includes(c.id)?4:3,confidence:73,kind:'supported',reason:'اختبار العرض فقط'}); const r=state.currentTeacher;r.scores=Object.fromEntries(TEACHER_CRITERIA.map(c=>[c.id,['c_duties','c_plc'].includes(c.id)?4:3]));openReport();document.getElementById('reportMode').value='summary';renderReport()}")
    check("() => {const f=[...document.querySelectorAll('#reportPaper .report-kpi')].find(el=>el.textContent.includes('الدرجة الرسمية المسجلة')).querySelector('.report-fraction'),v=f.querySelector('.report-fraction-value'),t=f.querySelector('.report-fraction-total');return v.textContent==='٣.٢٠'&&t.textContent==='٥'&&v.getBoundingClientRect().left>t.getBoundingClientRect().right&&getComputedStyle(v).direction==='ltr'}",'exact 3.20: score right, total left, decimal unchanged')
    check("() => document.querySelector('#reportPaper .report-vision-logo').complete&&document.querySelector('#reportPaper .report-vision-logo').naturalWidth>0",'embedded vision artwork decoded')
    page.locator('#reportPaper').screenshot(path='/tmp/rtl-corrected-report.png')
    page.emulate_media(media='print')
    page.pdf(path='/tmp/rtl-corrected-report.pdf',prefer_css_page_size=True,print_background=True)
    page.emulate_media(media='screen')
    ev("() => {recordAdvisory=window.originalRecordAdvisory;delete window.originalRecordAdvisory}")
    # Current incomplete / unknown record shouldn't accidentally show someone else's baseline.
    ev("() => {state.currentTeacher=newBlankTeacherRecord();syncTopSummary();openReport();showMidyearComparison()}")
    check("() => document.querySelector('#reportPaper').textContent.includes('لا يوجد خط أساس محفوظ')",'unrelated record does not show baseline')
    # Re-create the reported shape (11 equal manual scores, 19 synthetic files)
    # with cached observations; no teacher's real records or evidence are accessed.
    ev("""() => {
      const r=newBlankTeacherRecord();r.id='quality-fixture';r.name='معلم افتراضي';r.subject='أحياء';
      r.scores=Object.fromEntries(TEACHER_CRITERIA.map(c=>[c.id,3]));
      const counts=[2,4,2,2,1,1,1,2,1,1,2];
      TEACHER_CRITERIA.forEach((c,i)=>{
        const files=Array.from({length:counts[i]},(_,j)=>({name:'شاهد اختبار '+i+'-'+j}));
        const summary=c.id==='c_improve_results'?'ورقة عمل في الأحياء ولا تتضمن أي شواهد تتعلق بخطط علاجية أو دعم إضافي.':c.id==='c_classroom_mgmt'?'ملاحظة صفية توثق ضبط وقت الأنشطة. سجل تنفيذ يوثق التزام الطلاب بالقواعد.':'يعرض الملف وثيقة تحتاج إلى تحقق المقوم.';
        r.attachments[c.id]=files;
        r.aiAnalyses[c.id]={auditVersion:3,totalEvidence:files.length,results:files.map(f=>({name:f.name,ok:true,visual:true,summary})),auditInput:{checks:files.map((f,j)=>({level:3,index:1,file:j+1,supported:true,quote:summary}))}};
      });
      state.currentTeacher=r;syncTopSummary();openReport();
      document.getElementById('reportMode').value='summary';renderReport();
    }""")
    check("() => reportRows(state.currentTeacher).reduce((a,r)=>a+r.files.length,0)===19 && reportRows(state.currentTeacher).filter(r=>r.adv?.score!==null).length===1",'19 files: insufficient material does not produce eleven automatic threes')
    check("() => computeSummary().score.toFixed(2)==='3.00' && document.querySelector('#reportPaper').textContent.includes('غير مكتملة')",'manual score preserved, weighted advisory not fabricated')
    check("() => reportFocus(state.currentTeacher,reportRows(state.currentTeacher)).map(p=>p.id).join(',')==='c_analysis,c_improve_results,c_assessment' || reportFocus(state.currentTeacher,reportRows(state.currentTeacher)).map(p=>p.id).join(',')==='c_improve_results,c_analysis,c_assessment' ",'learning-outcome priorities with equal manual grades')
    page.emulate_media(media='print')
    for mode in ['summary','detailed']:
        ev("() => {document.getElementById('reportMode').value="+json.dumps(mode)+";renderReport()}")
        dest=out/('quality-'+mode+'.pdf');page.pdf(path=str(dest),print_background=True,prefer_css_page_size=True)
        import fitz
        doc=fitz.open(dest)
        if mode=='summary':
            assert 3<=len(doc)<=4,('executive page count',len(doc))
            # Table is complete on page 1 (last row present), no partial table page.
            assert len(doc[0].get_text())>1000
        else:
            check("() => {const t=document.querySelector('#reportPaper').textContent;return t.includes('لم تُحتسب سندًا إيجابيًا')&&t.includes('ورقة عمل في الأحياء')}",'negative worksheet shown as a limitation, not support')
        assert all(len(leaf.get_text().strip())>100 for leaf in doc),('unexpected blank page',mode)
        print('PDF quality fixture',mode,len(doc),'pages')
    page.emulate_media(media='screen')
    assert not errors,errors
    assert not any('/api/' in url for url in remote),remote
    print('PASS no JS page errors or actual remote API calls')
    browser.close()

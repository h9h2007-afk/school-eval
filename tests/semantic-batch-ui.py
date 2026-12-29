"""End-to-end synthetic UI: 10 cached criteria, a genuinely unrelated witness, one request."""
import json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
URL='http://semantic-batch-test.invalid/'
html=(Path(__file__).resolve().parents[1]/'index.html').read_text()
fixtures={
 'c_duties':['حضر المعلم دورة التطوير المهني.'],
 'c_plc':['شارك المعلم في لقاءات مهنية أسبوعية خلال عدة أسابيع.','قدم المعلم لزملائه طرقًا مجربة وتبادل الأدوات معهم.'],
 'c_parents':['أرسل المعلم تحديثات للأسر في مواعيد شهرية متتابعة.','يوضح التقرير للأسر مستوى أداء أبنائهم والخطوات اللاحقة.'],
 'c_strategies':['نفذ المعلم تعلمًا نشطًا ومجموعات نقاش ملائمة لهدف الدرس.','يوثق سجل التنفيذ تطبيق هذه الممارسات في حصص متعددة.'],
 'c_improve_results':['قدم المعلم جلسات علاجية موثقة للطلاب المتعثرين.','حدد هدف تحسين إتقان المهارة في البرنامج العلاجي.'],
 'c_lesson_plan':['أعد المعلم تحضيرًا يحدد نواتج قابلة للقياس.','أعد أنشطة متمايزة تتناسب مع القدرات المختلفة في التحضير.','يوثق توزيع المنهج على أسابيع الفصل وتغطية الموضوعات.'],
 'c_tech':['استخدم أدوات رقمية في حصص متعددة على مدار أسابيع.','وظف برنامج المحاكاة لنقل المفهوم العلمي إلى تجربة تفاعلية.'],
 'c_environment':['توثق ملاحظة صفية نشاط الطلاب ومشاركتهم في بيئة منظمة.','طبق المعلم أنشطة متنوعة تراعي الفروق الفردية.'],
 'c_analysis':['حلل المعلم درجات الطلاب واستخرج المهارات التي تحتاج دعمًا.','استخدم جدول بيانات ومخططًا إحصائيًا لمقارنة مستويات الطلاب.'],
 'c_assessment':['أعد المعلم قوائم رصد وسلّم تقدير بمعايير تصحيح محددة.','طبق أداة تقويم مرتبطة بنواتج التعلم وقياس إتقان المهارة.']
}
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    ctx=browser.new_context(locale='ar-SA');requests=[];errors=[];telemetry=[]
    def route(r):
        if r.request.url==URL:r.fulfill(status=200,content_type='text/html; charset=utf-8',body=html)
        elif r.request.url==URL+'api/gemini':
            data=r.request.post_data_json
            if data.get('action')=='rubric_diagnostics':
                telemetry.append(data['counts'])
                r.fulfill(status=200,content_type='application/json',body='{"ok":true}');return
            requests.append(data);parts=data['contents'][0]['parts']
            assert r.request.headers['authorization']=='Bearer synthetic-role'
            if any('inlineData' in part for part in parts):
                criteria='c_plc' if 'التفاعل مع المجتمع المهني' in parts[0]['text'] else 'c_tech'
                reply={'summary':fixtures[criteria][0],'score':3,'reason':'ممارسة مثبتة'}
                r.fulfill(status=200,content_type='application/json',body=json.dumps({'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':json.dumps(reply,ensure_ascii=False)}]}}]}))
                return
            assert len(parts)==1 and 'inlineData' not in parts[0]
            work=json.loads(parts[0]['text'].split('بيانات القراءة المحفوظة: ')[-1])
            assessments=[]
            for it in work:
                key=it['criterionId']
                checks=[] if key=='c_duties' else [{'level':3,'index':i+1,'file':f['file'],'supported':True,'kind':'plan' if key=='c_lesson_plan' or key=='c_improve_results' and i==1 else 'practice','quote':f['observation'],'explanation':'الممارسة المثبتة ترتبط بالشرط مباشرة.'} for i,f in enumerate(it['files'])]
                if key=='c_assessment' and len(it['files'])==1 and 'مقترحة' in it['files'][0]['observation']:
                    checks=[{'level':3,'index':1,'passage':1,'kind':'practice','explanation':'تحليل نتائج اختبار فعلي'},{'level':3,'index':2,'passage':1,'kind':'outcome','explanation':'نتائج الاختبار مرتبطة بالتقويم'}]
                    assessments.append({'criterionId':key,'proposal':3,'reason':'الاختبار مثبت والتنوع يحتاج شواهد أخرى.','checks':checks})
                elif key=='c_lesson_plan' and len(it['files'])==2:
                    checks=[{'level':3,'index':3,'passage':1,'kind':'plan','explanation':'توزيع المحتوى على الأسابيع الدراسية يثبت تغطية المنهج'}]
                    assessments.append({'criterionId':key,'proposal':0,'reason':'تغطية المحتوى مثبتة، ولم تثبت أهداف الدروس أو مراعاة الفروق.','checks':checks})
                else:
                    assessments.append({'criterionId':key,'proposal':3 if checks else 0,'reason':'ممارسة مثبتة' if checks else 'شهادة تدريب لا تثبت الواجبات الوظيفية','checks':checks})
            reply={'assessments':assessments}
            r.fulfill(status=200,content_type='application/json',body=json.dumps({'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':json.dumps(reply,ensure_ascii=False)}]}}]}))
        elif r.request.url.startswith('https://cdn.tailwindcss.com'):
            r.fulfill(status=200,content_type='application/javascript',body="document.head.insertAdjacentHTML('beforeend','<style>.hidden{display:none!important}</style>')")
        else:r.abort()
    ctx.route('**/*',route);page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
    page.goto(URL);page.wait_for_function("typeof semanticRubricAdvisory==='function'")
    page.evaluate("""data=>{state.cloud.token='synthetic-role';state.cloud.user={name:'Synthetic',role:'principal'};state.cloud.scopeValidated=true;
      const r=newBlankTeacherRecord();r.id='fixture';r.name='معلم تجريبي';
      for(const [id,rows] of Object.entries(data)){r.scores[id]=4;r.attachments[id]=rows.map((_,i)=>({name:'شاهد تجريبي '+i}));r.aiAnalyses[id]={totalEvidence:rows.length,results:rows.map((summary,i)=>({name:'شاهد تجريبي '+i,summary,visual:true,ok:true})),summary:'قراءات محفوظة',auditVersion:4,auditInput:{checks:[]}};}
      state.currentTeacher=r;state.roster=[r];persistLocal();renderActiveTab();}""",fixtures)
    page.reload();page.wait_for_function("state.currentTeacher.id==='fixture'")
    page.get_by_role('button',name='استكمال التحليل الناقص').click()
    page.wait_for_function("activeAnalysis===null && Object.values(state.currentTeacher.aiAnalyses).every(a=>a.semanticAssessment)")
    assert len(requests)==1
    page.wait_for_timeout(200)
    assert telemetry[0]['requested']==10 and telemetry[0]['received']==10 and telemetry[0]['supported']==9 and telemetry[0]['noEvidence']==1,telemetry
    head=page.locator('.advisory-overview-title').inner_text()
    assert 'درجة مدعومة 9 من 11' in head and 'تقدير موحد 10/10' in head,head
    assert page.evaluate("Object.values(state.currentTeacher.scores).every(v=>v===4)")
    assert page.evaluate("liveAdvisory(state.currentTeacher,TEACHER_CRITERIA[0]).score===null")
    page.reload();page.wait_for_function("state.currentTeacher.id==='fixture'")
    assert 'درجة مدعومة 9 من 11' in page.locator('.advisory-overview-title').inner_text()
    page.get_by_role('button',name='التقدير الموحد من التحليل المحفوظ').click()
    assert len(requests)==1 and not errors,errors
    assert page.evaluate("state.currentTeacher.aiAnalyses.c_duties.results[0].summary.includes('دورة التطوير')")
    page.evaluate("""()=>{const r=newBlankTeacherRecord();r.id='fresh';r.name='معلم جديد تجريبي';const dataUrl='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO9X0boAAAAASUVORK5CYII=';for(const id of ['c_plc','c_tech'])r.attachments[id]=[{name:'شاهد اصطناعي',mimeType:'image/png',dataUrl}];state.currentTeacher=r;renderActiveTab();}""")
    page.get_by_role('button',name='إعادة تحليل جميع العناصر').click()
    page.wait_for_function("activeAnalysis===null && state.currentTeacher.aiAnalyses.c_plc?.semanticAssessment && state.currentTeacher.aiAnalyses.c_tech?.semanticAssessment")
    assert len(requests)==4
    assert sum(any('inlineData' in part for part in req['contents'][0]['parts']) for req in requests)==2
    assert not errors,errors
    page.evaluate("""()=>{const r=newBlankTeacherRecord();r.id='plan';r.name='معلم تجريبي';r.scores.c_lesson_plan=4;
    const rows=['يثبت الشاهد وجود خطة توزيع منهج لمادة العلوم تتضمن توزيع المحتوى على الأسابيع الدراسية، ولكنه لا يثبت وجود أهداف واضحة ومحددة تراعي الفروق الفردية داخل خطط الدروس التفصيلية.','يوضح الشاهد وثيقة توزيع منهج تتضمن تقسيم الأسابيع والموضوعات والمحتوى المقرر للفصل، بينما لا يثبت تفاصيل الأهداف التعليمية لكل درس.'];
    r.attachments.c_lesson_plan=rows.map((_,i)=>({name:'خطة اصطناعية '+i}));r.aiAnalyses.c_lesson_plan={totalEvidence:2,results:rows.map((summary,i)=>({name:'خطة اصطناعية '+i,summary,visual:true,ok:true})),summary:'قراءتان محفوظتان'};
    state.currentTeacher=r;renderActiveTab();}""")
    page.get_by_role('button',name='التقدير الموحد من التحليل المحفوظ').click()
    page.wait_for_function("activeAnalysis===null && state.currentTeacher.aiAnalyses.c_lesson_plan?.semanticAssessment?.version===3")
    assert 'أولية 1' in page.locator('.advisory-overview-title').inner_text()
    assert page.evaluate("state.currentTeacher.scores.c_lesson_plan===4")
    assert page.evaluate("displayAdvisory(state.currentTeacher,currentAnalysis(state.currentTeacher,TEACHER_CRITERIA.find(c=>c.id==='c_lesson_plan')),TEACHER_CRITERIA.find(c=>c.id==='c_lesson_plan')).missing.length===2")
    assert len(requests)==5
    page.evaluate("""()=>{const r=newBlankTeacherRecord();r.id='mixed';r.name='معلم تجريبي';r.scores.c_assessment=4;
    const summary='يوضح المحتوى تقريرًا لتحليل نتائج اختبار مادة العلوم متضمنًا توزيع الدرجات، المؤشرات الإحصائية، وخطة علاجية للطلاب، بالإضافة إلى آلية تنفيذ ومتابعة مقترحة. ولا يثبت المحتوى استخدام أدوات تقويم أخرى.';
    r.attachments.c_assessment=[{name:'تقرير اصطناعي'}];r.aiAnalyses.c_assessment={totalEvidence:1,results:[{name:'تقرير اصطناعي',summary,visual:true,ok:true}],summary};state.currentTeacher=r;renderActiveTab();}""")
    page.get_by_role('button',name='التقدير الموحد من التحليل المحفوظ').click()
    page.wait_for_function("activeAnalysis===null && state.currentTeacher.aiAnalyses.c_assessment.semanticAssessment?.responseState==='grounded'")
    assert 'أولية 1' in page.locator('.advisory-overview-title').inner_text()
    assert page.evaluate("!state.currentTeacher.aiAnalyses.c_assessment.semanticFailure")
    assert len(requests)==6
    page.wait_for_timeout(200)
    assert telemetry[-1]['provisional']==1 and telemetry[-1]['received']==1
    browser.close()
    print('PASS mixed real report and proposed follow-up: provisional estimate, no retry loop, count-only actual-result telemetry')
    print('PASS curriculum-distribution reading yields an explicitly partial level-3 estimate without inventing objectives or differentiation')
    print('PASS new readings: two file reads and one joint synthesis, no per-criterion audit')
    print('PASS actual UI: ten cached criteria synthesized together once; nine supported, irrelevant certificate withheld, no files uploaded, reload no model requests, official grades unchanged')

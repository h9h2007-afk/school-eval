/**
 * خادم مزامنة بوابة «واعد» على Vercel (Serverless Function)
 * يتصل خادم-إلى-خادم بجسر eval-sync في Lovable Cloud باستخدام WAED_SYNC_SECRET
 * محمي برمز دخول المدرسة المشترك SCHOOL_CODE ويمنع أي وصول مباشر غير مصرح به
 */

import leadershipScope from '../lib/leadership-scope.cjs';
import continuity from '../lib/final-continuity.cjs';
import evidenceProgress from '../lib/evidence-progress.cjs';
const {validateFinalResponse}=continuity;
const { verifyRequestSession, readRoster, teacherScopeIds, assertTeacherScope, academicYear, fileGrant, verifyFileGrant }=leadershipScope;
const REQUEST_TIMEOUT_MS = 30000;
const MAX_PROXY_FILE_BYTES = 4.1 * 1024 * 1024;

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  // Keep the deadline active while consuming the upstream body, not just headers.
  return fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
}

function isAllowedWaedFileUrl(fileUrl, bridgeUrl) {
  try {
    const parsedFile = new URL(fileUrl);
    const parsedBridge = new URL(bridgeUrl);
    return (
      parsedFile.protocol === 'https:' &&
      parsedFile.origin === parsedBridge.origin &&
      parsedFile.pathname.includes('/storage/')
    );
  } catch (_) {
    return false;
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-School-Code, Authorization, X-Cloud-Token');
  res.setHeader('Access-Control-Expose-Headers', 'X-Proxy-Source, Content-Type');
  res.setHeader('X-Proxy-Source', 'school-eval-waed-vercel');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const expectedCode = (process.env.SCHOOL_CODE || '').trim();
  const providedCode = (req.headers['x-school-code'] || '').trim();
  const bridgeUrl = (process.env.WAED_BRIDGE_URL || '').trim();
  const syncSecret = (process.env.WAED_SYNC_SECRET || '').trim();

  if (req.method === 'GET') {
    const authorized = !expectedCode || providedCode === expectedCode;
    if (!authorized) {
      return res.status(200).json({
        ok: true,
        proxyReached: true,
        service: 'school-eval-waed-proxy',
        requiresSchoolCode: true,
        hasBridgeUrl: Boolean(bridgeUrl),
        hasSyncSecret: Boolean(syncSecret)
      });
    }

    if (!bridgeUrl || !syncSecret) {
      return res.status(200).json({
        ok: false,
        proxyReached: true,
        hasBridgeUrl: Boolean(bridgeUrl),
        hasSyncSecret: Boolean(syncSecret),
        error: 'يرجى إضافة المتغيرين WAED_BRIDGE_URL و WAED_SYNC_SECRET في إعدادات Vercel ثم إعادة النشر.'
      });
    }

    try {
      const bridgeRes = await fetchWithTimeout(bridgeUrl, {
        method: 'GET',
        headers: { 'x-sync-key': syncSecret }
      });
      const bridgeData = await bridgeRes.json().catch(() => ({}));
      return res.status(bridgeRes.ok ? 200 : bridgeRes.status).json({
        ok: bridgeRes.ok,
        proxyReached: true,
        hasBridgeUrl: true,
        hasSyncSecret: true,
        bridgeStatus: bridgeRes.status,
        bridgeData
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        proxyReached: true,
        error: `تعذر الوصول إلى جسر بوابة واعد: ${['AbortError','TimeoutError'].includes(err.name) ? 'انتهت مهلة الاتصال' : err.message}`
      });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ proxyReached: true, error: 'Method Not Allowed' });
  }

  // The shared school code alone cannot authorize access to personnel evidence.
  const session=verifyRequestSession(req);
  if(!session)return res.status(401).json({proxyReached:true,error:'سجّل الدخول بصفة المدير أو الوكيل المخوّل أولًا.'});
  const principal=session.role==='principal';

  if (!bridgeUrl) {
    return res.status(500).json({
      proxyReached: true,
      error: 'متغير WAED_BRIDGE_URL غير مضاف في إعدادات Environment Variables في Vercel.'
    });
  }
  if (!syncSecret) {
    return res.status(500).json({
      proxyReached: true,
      error: 'متغير WAED_SYNC_SECRET غير مضاف في إعدادات Environment Variables في Vercel.'
    });
  }

  let body = req.body || {};
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (_) {
      return res.status(400).json({ proxyReached: true, error: 'صيغة الطلب غير صالحة (JSON).' });
    }
  }

  const action = String(body.action || '').trim();

  if (action === 'health') {
    try {
      const bridgeRes = await fetchWithTimeout(bridgeUrl, {
        method: 'GET',
        headers: { 'x-sync-key': syncSecret }
      });
      const bridgeData = await bridgeRes.json().catch(() => ({}));
      if (!bridgeRes.ok) {
        return res.status(bridgeRes.status).json({
          ok: false,
          proxyReached: true,
          error: bridgeData?.error || `رفض جسر واعد طلب الفحص (رمز ${bridgeRes.status}). تحقق من تطابق WAED_SYNC_SECRET.`
        });
      }
      return res.status(200).json({
        ok: true,
        proxyReached: true,
        bridgeStatus: bridgeRes.status,
        bridgeData
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        proxyReached: true,
        error: `تعذر الاتصال بجسر واعد: ${['AbortError','TimeoutError'].includes(err.name) ? 'انتهت مهلة الاتصال' : err.message}`
      });
    }
  }

  // Scope-checked metadata only; do not return signed URLs or evidence content.
  if(action==='evidence_progress'){
    const ids=body.teacherIds;
    if(!Array.isArray(ids)||!ids.length||ids.length>8||ids.some(id=>typeof id!=='string')||new Set(ids).size!==ids.length)return res.status(400).json({ok:false,error:'قائمة طلب المتابعة غير صالحة.'});
    let snapshot;try{snapshot=await readRoster();const allowed=teacherScopeIds(snapshot,session.role);for(const id of ids)assertTeacherScope(allowed,id);}
    catch(e){return res.status(e.status||503).json({ok:false,error:e.message});}
    const request=async(payload,timeout=32000)=>{const r=await fetchWithTimeout(bridgeUrl,{method:'POST',headers:{'Content-Type':'application/json','x-sync-key':syncSecret},body:JSON.stringify({...payload,academicYear:snapshot.year})},timeout);if(!r.ok)throw Error('bridge_unavailable');const d=await r.json();if(d?.ok===false||d?.success===false||d?.error)throw Error('bridge_unavailable');return d;};
    // The legacy bridge may omit links. Cross-check the declared total rather
    // than interpreting a missing response as zero. Schema 2 has its own totals.
    const directory=request({action:'list_teachers'},14000).catch(()=>null);
    const manifests=await Promise.all(ids.map(teacherId=>request({action:'get_teacher_evidence',teacherId,teacher_id:teacherId}).then(body=>({body})).catch(e=>({reason:['TimeoutError','AbortError'].includes(e?.name)?'timeout':'bridge_unavailable'}))));
    const list=await directory;
    const count=t=>{const v=t?.evidenceCount??t?.evidence_count??t?.evidencesCount??t?.count;return v!=null&&String(v).trim()!==''&&Number.isInteger(Number(v))&&Number(v)>=0?Number(v):null;};
    const rows=ids.map((id,i)=>{const expected=count(Array.isArray(list?.teachers)?list.teachers.find(t=>String(t.id||t.teacherId)===id):null);return manifests[i].body?evidenceProgress.summarize(id,manifests[i].body,snapshot.year,expected,new URL(bridgeUrl).origin):evidenceProgress.unknown(id,manifests[i].reason,expected);});
    return res.status(200).json({ok:true,academicYear:snapshot.year,rows});
  }

  if (action === 'list_teachers' || action === 'get_teacher_evidence' || action==='get_teacher_final_evidence') {
    let allowed=null;
    try{if(!principal)allowed=teacherScopeIds(await readRoster(),session.role)}catch(e){return res.status(e.status||503).json({ok:false,proxyReached:true,error:e.message})}
    const forwardPayload = { action, academicYear:academicYear() };
    if (action === 'get_teacher_evidence' || action==='get_teacher_final_evidence') {
      const tid = String(body.teacherId || body.teacher_id || '').trim();
      if (!tid) {
        return res.status(400).json({ proxyReached: true, error: 'معرّف المعلم (teacherId) مطلوب.' });
      }
      try{if(allowed)assertTeacherScope(allowed,tid)}catch(e){return res.status(e.status||403).json({ok:false,proxyReached:true,error:e.message})}
      forwardPayload.teacherId = tid;
      forwardPayload.teacher_id = tid;
      // A selector only. The bridge still owns the teacher inventory and signs matching files.
      if(principal && action==='get_teacher_evidence' && typeof body.previewPath==='string' && body.previewPath.length<=2048 &&
         body.previewPath && !/[?#\\\x00-\x1f]/.test(body.previewPath) && !body.previewPath.split('/').some(p=>!p||p==='.'||p==='..'))forwardPayload.previewPath=body.previewPath;
    }

    try {
      const bridgeRes = await fetchWithTimeout(bridgeUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-sync-key': syncSecret
        },
        body: JSON.stringify(forwardPayload)
      });

      const rawText = await bridgeRes.text();
      let data = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch (_) {
        return res.status(502).json({ ok: false, proxyReached: true, error: 'استجابة جسر واعد ليست JSON صالحًا؛ لا يمكن اعتبار الشواهد مفقودة.' });
      }

      if (!bridgeRes.ok || data?.ok === false || data?.success === false || data?.error) {
        const msg =
          data?.error?.message ||
          (typeof data?.error === 'string' ? data.error : '') ||
          data?.message ||
          `تعذر تنفيذ الطلب من جسر واعد (رمز ${bridgeRes.status}).`;
        return res.status(bridgeRes.ok || bridgeRes.status === 404 ? 502 : bridgeRes.status).json({
          ok: false,
          proxyReached: true,
          error: msg
        });
      }

      if(action==='list_teachers'){
        if(!Array.isArray(data.teachers))return res.status(502).json({ok:false,error:'بيانات المعلمين غير متسقة.'});
        if(allowed)data.teachers=data.teachers.filter(t=>allowed.has(String(t.id)));
        data.academicYear=academicYear();
      }else{
        if(String(data?.teacher?.id||'')!==forwardPayload.teacherId||!Array.isArray(data.items))return res.status(502).json({ok:false,error:'هوية استجابة الشواهد غير مطابقة.'});
        if(action==='get_teacher_final_evidence'){try{validateFinalResponse(data,forwardPayload.teacherId,forwardPayload.academicYear)}catch(e){return res.status(e.status||502).json({ok:false,error:e.message})}}
        for(const item of data.items)for(const f of (Array.isArray(item.files)?item.files:[])){
          const url=f.signedUrl||f.sourceUrl||f.url;
          delete f.previewAuthorized;
          if(url){
            f.fileGrant=fileGrant(url,forwardPayload.teacherId,session.role);
            if(action==='get_teacher_evidence'&&isAllowedWaedFileUrl(url,bridgeUrl)&&verifyFileGrant(url,forwardPayload.teacherId,session.role,f.fileGrant)){
              const parsed=new URL(url);
              if(!parsed.username&&!parsed.password&&parsed.pathname.startsWith('/storage/v1/object/sign/teacher-review-evidence/'))f.previewAuthorized=url;
            }
          }
        }
        data.academicYear=academicYear();
      }
      return res.status(200).json({ok:true,proxyReached:true,data});
    } catch (err) {
      return res.status(502).json({
        ok: false,
        proxyReached: true,
        error: `خطأ أثناء الاتصال بجسر واعد: ${['AbortError','TimeoutError'].includes(err.name) ? 'انتهت مهلة الاستجابة' : err.message}`
      });
    }
  }

  // One lightweight authorization for a single teacher's portrait preview batch.
  // No new access is granted: each URL must pass the existing proxy origin check
  // and role-bound, teacher-bound grant verification. Return indexes only, no URLs.
  if (action === 'authorize_preview_files') {
    const tid=String(body.teacherId||'').trim(),files=body.files;
    if(!tid||!Array.isArray(files)||!files.length||files.length>40)return res.status(400).json({ok:false,error:'طلب معاينة غير صالح.'});
    try{if(!principal)assertTeacherScope(teacherScopeIds(await readRoster(),session.role),tid)}
    catch(e){return res.status(e.status||503).json({ok:false,error:e.message})}
    const allowed=[];
    for(let i=0;i<files.length;i++){
      const f=files[i],url=String(f?.url||'').trim();
      if(!url||!isAllowedWaedFileUrl(url,bridgeUrl)||!verifyFileGrant(url,tid,session.role,f?.fileGrant))continue;
      let parsed;try{parsed=new URL(url)}catch{continue}
      if(parsed.username||parsed.password||!parsed.pathname.startsWith('/storage/v1/object/sign/teacher-review-evidence/'))continue;
      allowed.push(i);
    }
    return res.status(200).json({ok:true,allowed});
  }

  if (action === 'fetch_file') {
    const fileUrl = String(body.url || '').trim();
    if(!principal&&!verifyFileGrant(fileUrl,String(body.teacherId||''),session.role,body.fileGrant)){
      return res.status(403).json({proxyReached:true,error:'انتهى تصريح فتح الشاهد أو لا يخص حسابك. أعد استيراد شواهد المعلم المخوّل.'});
    }
    if (!fileUrl || !isAllowedWaedFileUrl(fileUrl, bridgeUrl)) {
      return res.status(400).json({
        proxyReached: true,
        error: 'رابط الملف غير صالح أو لا يتبع مساحة تخزين بوابة واعد المعتمدة.'
      });
    }

    try {
      const fileRes = await fetchWithTimeout(fileUrl, { method: 'GET', redirect: 'error' }, 40000);
      if (!fileRes.ok) {
        return res.status(fileRes.status === 404 ? 410 : fileRes.status).json({
          proxyReached: true,
          error: `تعذر تحميل ملف الشاهد (رمز ${fileRes.status}). قد تكون انتهت صلاحية الرابط المؤقت؛ أعد الاستيراد من بوابة واعد.`
        });
      }

      const contentLength = Number(fileRes.headers.get('content-length') || 0);
      if (contentLength > MAX_PROXY_FILE_BYTES) {
        return res.status(413).json({
          proxyReached: true,
          tooLargeForProxy: true,
          sizeBytes: contentLength,
          error: 'حجم الملف أكبر من 4.1 ميجابايت؛ يمكنك فتحه مباشرة من رابط واعد أو تحميله وضغطه محليًا.'
        });
      }

      const arrayBuffer = await fileRes.arrayBuffer();
      if (arrayBuffer.byteLength > MAX_PROXY_FILE_BYTES) {
        return res.status(413).json({
          proxyReached: true,
          tooLargeForProxy: true,
          sizeBytes: arrayBuffer.byteLength,
          error: 'حجم الملف أكبر من 4.1 ميجابايت؛ يمكنك فتحه مباشرة من رابط واعد.'
        });
      }

      const mimeType = fileRes.headers.get('content-type') || 'application/octet-stream';
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(Buffer.from(arrayBuffer));
    } catch (err) {
      return res.status(502).json({
        proxyReached: true,
        error: `تعذر جلب ملف الشاهد من التخزين: ${['AbortError','TimeoutError'].includes(err.name) ? 'انتهت المهلة' : err.message}`
      });
    }
  }

  return res.status(400).json({
    proxyReached: true,
    error: `إجراء غير معروف: ${action}`
  });
}

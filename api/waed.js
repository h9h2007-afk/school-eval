/**
 * خادم مزامنة بوابة «واعد» على Vercel (Serverless Function)
 * يتصل خادم-إلى-خادم بجسر eval-sync في Lovable Cloud باستخدام WAED_SYNC_SECRET
 * محمي برمز دخول المدرسة المشترك SCHOOL_CODE ويمنع أي وصول مباشر غير مصرح به
 */

const REQUEST_TIMEOUT_MS = 25000;
const MAX_PROXY_FILE_BYTES = 4.1 * 1024 * 1024; // حد آمن أقل من سقف Vercel البالغ 4.5 ميجابايت

/**
 * تنفيذ طلب fetch مع مهلة زمنية محددة لمنع تعليق الخادم
 */
async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * التحقق من أن رابط الملف المطلوب جلبه ينتمي لنفس نطاق جسر واعد (حماية ضد SSRF)
 */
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
  // ترويسات السماح لصفحة منصتنا وتعريف مصدر الخادم للتشخيص الدقيق
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-School-Code');
  res.setHeader('Access-Control-Expose-Headers', 'X-Proxy-Source, Content-Type');
  res.setHeader('X-Proxy-Source', 'school-eval-waed-vercel');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const expectedCode = (process.env.SCHOOL_CODE || '').trim();
  const providedCode = (req.headers['x-school-code'] || '').trim();
  const bridgeUrl = (process.env.WAED_BRIDGE_URL || '').trim();
  const syncSecret = (process.env.WAED_SYNC_SECRET || '').trim();

  // فحص سريع عند فتح الرابط /api/waed عبر GET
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
        error: `تعذر الوصول إلى جسر بوابة واعد: ${err.name === 'AbortError' ? 'انتهت مهلة الاتصال' : err.message}`
      });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ proxyReached: true, error: 'Method Not Allowed' });
  }

  // التحقق الصارم من رمز دخول المدرسة المشترك
  if (expectedCode && providedCode !== expectedCode) {
    return res.status(401).json({
      proxyReached: true,
      error: 'رمز دخول المدرسة (SCHOOL_CODE) غير صحيح أو غير مُدخل في تبويب الإعدادات.'
    });
  }

  // التحقق من توفر متغيرات ربط بوابة واعد في Vercel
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

  // تحليل جسم الطلب بأمان
  let body = req.body || {};
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (_) {
      return res.status(400).json({ proxyReached: true, error: 'صيغة الطلب غير صالحة (JSON).' });
    }
  }

  const action = String(body.action || '').trim();

  // 1) إجراء فحص الجسر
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
        error: `تعذر الاتصال بجسر واعد: ${err.name === 'AbortError' ? 'انتهت مهلة الاتصال' : err.message}`
      });
    }
  }

  // 2) إجراء جلب قائمة المعلمين أو شواهد معلم محدد من جسر eval-sync
  if (action === 'list_teachers' || action === 'get_teacher_evidence') {
    const forwardPayload = { action };
    if (action === 'get_teacher_evidence') {
      const tid = String(body.teacherId || body.teacher_id || '').trim();
      if (!tid) {
        return res.status(400).json({ proxyReached: true, error: 'معرّف المعلم (teacherId) مطلوب.' });
      }
      forwardPayload.teacherId = tid;
      forwardPayload.teacher_id = tid;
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
        data = { rawText };
      }

      if (!bridgeRes.ok) {
        const msg =
          data?.error?.message ||
          (typeof data?.error === 'string' ? data.error : '') ||
          data?.message ||
          `تعذر تنفيذ الطلب من جسر واعد (رمز ${bridgeRes.status}).`;
        return res.status(bridgeRes.status === 404 ? 502 : bridgeRes.status).json({
          ok: false,
          proxyReached: true,
          error: msg
        });
      }

      return res.status(200).json({
        ok: true,
        proxyReached: true,
        data
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        proxyReached: true,
        error: `خطأ أثناء الاتصال بجسر واعد: ${err.name === 'AbortError' ? 'انتهت مهلة الاستجابة' : err.message}`
      });
    }
  }

  // 3) إجراء سحب ملف شاهد واحد عبر الرابط المؤقت (لضمان عمله دون مشاكل CORS في المتصفح)
  if (action === 'fetch_file') {
    const fileUrl = String(body.url || '').trim();
    if (!fileUrl || !isAllowedWaedFileUrl(fileUrl, bridgeUrl)) {
      return res.status(400).json({
        proxyReached: true,
        error: 'رابط الملف غير صالح أو لا يتبع مساحة تخزين بوابة واعد المعتمدة.'
      });
    }

    try {
      const fileRes = await fetchWithTimeout(fileUrl, { method: 'GET' }, 30000);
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
        error: `تعذر جلب ملف الشاهد من التخزين: ${err.name === 'AbortError' ? 'انتهت المهلة' : err.message}`
      });
    }
  }

  return res.status(400).json({
    proxyReached: true,
    error: `إجراء غير معروف: ${action}`
  });
}

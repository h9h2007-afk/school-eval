/**
 * خادم المدرسة الوسيط على Vercel (Serverless Function)
 * يحمي مفتاح GEMINI_API_KEY على الخادم ويتحقق من رمز المدرسة المشترك SCHOOL_CODE
 * مزوّد بمهلة سريعة لكل نموذج (18 ثانية) وتبديل فوري للنموذج الأسرع لتفادي التأخير
 */

const PER_MODEL_TIMEOUT_MS = 18000;

function extractReplyText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  const answerPart =
    parts.find(p => p && typeof p.text === 'string' && !p.thought) ||
    parts.find(p => p && typeof p.text === 'string');
  return answerPart?.text || '';
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-School-Code');
  res.setHeader('Access-Control-Expose-Headers', 'X-Proxy-Source');
  res.setHeader('X-Proxy-Source', 'school-eval-vercel');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const expectedCode = (process.env.SCHOOL_CODE || '').trim();

  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      proxyReached: true,
      service: 'school-eval-gemini-proxy',
      hasApiKey: Boolean(apiKey),
      requiresSchoolCode: Boolean(expectedCode)
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ proxyReached: true, error: { message: 'Method Not Allowed' } });
  }

  const providedCode = (req.headers['x-school-code'] || '').trim();
  if (expectedCode && providedCode !== expectedCode) {
    return res.status(401).json({
      proxyReached: true,
      error: { message: 'رمز دخول المدرسة (SCHOOL_CODE) غير صحيح أو غير مُدخل في تبويب الإعدادات.' }
    });
  }

  if (!apiKey) {
    return res.status(500).json({
      proxyReached: true,
      error: { message: 'مفتاح GEMINI_API_KEY غير مضاف في إعدادات Environment Variables في Vercel.' }
    });
  }

  let geminiBody = req.body || {};
  if (typeof geminiBody === 'string') {
    try {
      geminiBody = JSON.parse(geminiBody);
    } catch (_) {
      return res.status(400).json({
        proxyReached: true,
        error: { message: 'صيغة الطلب المرسل للخادم غير صالحة (JSON).' }
      });
    }
  }

  if (!Array.isArray(geminiBody.contents) || !geminiBody.contents.length) {
    return res.status(400).json({
      proxyReached: true,
      error: { message: 'محتوى الطلب (contents) مفقود.' }
    });
  }

  // قائمة النماذج الفعّالة مرتبة حسب التوازن بين الدقة والسرعة مع التبديل الفوري عند البطء أو الضغط
  const models = [
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.6-flash',
    'gemini-4-hydrogen'
  ];

  let lastStatus = 500;
  let lastErrorMsg = 'فشل الاتصال بنماذج الذكاء الاصطناعي';

  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PER_MODEL_TIMEOUT_MS);
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(geminiBody),
          signal: controller.signal
        }
      );
      clearTimeout(timer);

      const data = await response.json().catch(() => ({}));
      const replyText = extractReplyText(data);

      if (response.ok && replyText) {
        return res.status(200).json({ ...data, proxyReached: true, usedModel: model });
      }

      lastStatus = response.status;
      lastErrorMsg = data?.error?.message || `رمز الخطأ من Google (${response.status})`;

      const shouldFallback =
        [404, 429, 500, 502, 503, 504].includes(response.status) ||
        /high demand|overloaded|unavailable|not found|no longer available|deprecated/i.test(lastErrorMsg);

      if (!shouldFallback) {
        return res.status(response.status).json({
          proxyReached: true,
          error: { message: lastErrorMsg }
        });
      }
    } catch (err) {
      clearTimeout(timer);
      lastStatus = err.name === 'AbortError' ? 504 : 500;
      lastErrorMsg = err.name === 'AbortError'
        ? `تجاوز النموذج (${model}) مهلة الاستجابة السريعة`
        : (err.message || 'خطأ في الاتصال بخوادم Google');
    }
  }

  return res.status(lastStatus === 404 ? 502 : lastStatus).json({
    proxyReached: true,
    error: { message: `تعذر الاستجابة من نماذج Gemini: ${lastErrorMsg}` }
  });
}

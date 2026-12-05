/**
 * خادم المدرسة الوسيط على Vercel (Serverless Function)
 * يحمي مفتاح GEMINI_API_KEY على الخادم ويتحقق من رمز المدرسة المشترك SCHOOL_CODE
 */
function extractReplyText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  const answerPart =
    parts.find(p => p && typeof p.text === 'string' && !p.thought) ||
    parts.find(p => p && typeof p.text === 'string');
  return answerPart?.text || '';
}

export default async function handler(req, res) {
  // ترويسات السماح بالاتصال وتعريف مصدر الخادم للتشخيص الدقيق
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-School-Code');
  res.setHeader('Access-Control-Expose-Headers', 'X-Proxy-Source');
  res.setHeader('X-Proxy-Source', 'school-eval-vercel');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // استجابة فحص سريع عند فتح الرابط /api/gemini مباشرة من المتصفح
  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      proxyReached: true,
      service: 'school-eval-gemini-proxy',
      hasApiKey: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      hasSchoolCode: Boolean((process.env.SCHOOL_CODE || '').trim())
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ proxyReached: true, error: 'Method Not Allowed' });
  }

  // التحقق من رمز دخول المدرسة المشترك
  const expectedCode = (process.env.SCHOOL_CODE || '').trim();
  const providedCode = (req.headers['x-school-code'] || '').trim();
  if (expectedCode && providedCode !== expectedCode) {
    return res.status(401).json({
      proxyReached: true,
      error: 'رمز دخول المدرسة غير صحيح، تأكد من مطابقته لمتغير SCHOOL_CODE في Vercel.'
    });
  }

  // التحقق من وجود مفتاح Gemini API في متغيرات Vercel
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(500).json({
      proxyReached: true,
      error: 'مفتاح GEMINI_API_KEY غير مضاف في إعدادات Environment Variables في Vercel.'
    });
  }

  // تحليل جسم الطلب بأمان سواء وصل ككائن JSON أو كنص
  let parsedBody = req.body || {};
  if (typeof parsedBody === 'string') {
    try {
      parsedBody = JSON.parse(parsedBody);
    } catch (_) {
      return res.status(400).json({ proxyReached: true, error: 'صيغة الطلب غير صالحة (JSON).' });
    }
  }

  const body = parsedBody?.payload || parsedBody || {};
  if (!Array.isArray(body.contents) || !body.contents.length) {
    return res.status(400).json({ proxyReached: true, error: 'محتوى الطلب (contents) فارغ أو غير صالح.' });
  }

  const geminiBody = {
    contents: body.contents,
    ...(body.systemInstruction ? { systemInstruction: body.systemInstruction } : {}),
    ...(body.generationConfig ? { generationConfig: body.generationConfig } : {})
  };

  // قائمة النماذج الفعّالة والمعتمدة في Gemini API مع التبديل التلقائي عند الضغط أو عدم التوفر
  const models = [
    'gemini-3.8-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash-lite',
    'gemini-4-hydrogen'
  ];

  let lastStatus = 500;
  let lastErrorMsg = 'فشل الاتصال بنماذج الذكاء الاصطناعي';

  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(geminiBody)
        }
      );

      const data = await response.json().catch(() => ({}));
      const replyText = extractReplyText(data);

      if (response.ok && replyText) {
        return res.status(200).json({ ...data, proxyReached: true, usedModel: model });
      }

      lastStatus = response.status;
      lastErrorMsg = data?.error?.message || `رمز الخطأ من Google (${response.status})`;

      // التبديل للنموذج التالي عند عدم توفر النموذج (404) أو الضغط المؤقت (429/500/503)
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
      lastStatus = 500;
      lastErrorMsg = err.message || 'خطأ في الاتصال بخوادم Google';
    }
  }

  // إرجاع خطأ واضح مع تأكيد وصول الطلب للخادم (تجنب إرجاع 404 مضلل للواجهة)
  return res.status(lastStatus === 404 ? 502 : lastStatus).json({
    proxyReached: true,
    error: { message: `تعذر الاستجابة من نماذج Gemini: ${lastErrorMsg}` }
  });
}

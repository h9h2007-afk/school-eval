/**
 * خادم المدرسة الوسيط على Vercel (Serverless Function)
 * يحمي مفتاح GEMINI_API_KEY على الخادم ويتحقق من رمز المدرسة المشترك SCHOOL_CODE
 * مضبوط على أسرع نماذج الجيل الثالث (3.5 Flash-Lite ← 3.6 Flash ← 3.8 Flash)
 * مع تقليل مستوى التفكير (minimal/low) لإتمام تحليل الشواهد خلال ثوانٍ دون بلوغ مهلة الانتظار
 */

export const maxDuration = 60;

function extractReplyText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  const answerPart =
    parts.find(p => p && typeof p.text === 'string' && !p.thought) ||
    parts.find(p => p && typeof p.text === 'string');
  return answerPart?.text || '';
}

async function callSingleGeminiModel(apiKey, modelName, bodyObj, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyObj),
        signal: controller.signal
      }
    );
    const data = await response.json().catch(() => ({}));
    return { response, data };
  } finally {
    clearTimeout(timer);
  }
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

  // ترتيب النماذج من الأسرع والأكثر استقرارًا مع ضبط مستوى التفكير السريع لتفادي التأخير
  const models = [
    { name: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal', timeoutMs: 14000 },
    { name: 'gemini-3.6-flash', thinkingLevel: 'low', timeoutMs: 15000 },
    { name: 'gemini-3.8-flash', thinkingLevel: 'low', timeoutMs: 16000 },
    { name: 'gemini-3.1-flash-lite', thinkingLevel: 'minimal', timeoutMs: 12000 }
  ];

  let lastStatus = 500;
  let lastErrorMsg = 'فشل الاتصال بنماذج الذكاء الاصطناعي';

  for (const model of models) {
    const baseGenConfig = {
      ...(geminiBody.generationConfig || {}),
      // رفع حد المخرجات لئلا تستهلك رموز التفكير السقف وتقطع JSON
      maxOutputTokens: Math.max(Number(geminiBody.generationConfig?.maxOutputTokens || 0), 1400)
    };

    const bodyWithThinking = {
      ...geminiBody,
      generationConfig: {
        ...baseGenConfig,
        thinkingConfig: { thinkingLevel: model.thinkingLevel }
      }
    };

    try {
      let { response, data } = await callSingleGeminiModel(
        apiKey,
        model.name,
        bodyWithThinking,
        model.timeoutMs
      );

      // في حال رفض نموذج معامل thinkingConfig لأي سبب نعيد المحاولة بدونه مباشرة
      if (
        response.status === 400 &&
        /thinking/i.test(data?.error?.message || '')
      ) {
        const retryBody = { ...geminiBody, generationConfig: baseGenConfig };
        ({ response, data } = await callSingleGeminiModel(
          apiKey,
          model.name,
          retryBody,
          model.timeoutMs
        ));
      }

      const replyText = extractReplyText(data);
      if (response.ok && replyText) {
        return res.status(200).json({ ...data, proxyReached: true, usedModel: model.name });
      }

      lastStatus = response.status;
      lastErrorMsg = data?.error?.message || `رمز الخطأ من Google (${response.status})`;

      const shouldFallback =
        [404, 429, 500, 502, 503, 504].includes(response.status) ||
        /high demand|overloaded|unavailable|not found|no longer available|deprecated|quota/i.test(lastErrorMsg);

      if (!shouldFallback) {
        return res.status(response.status).json({
          proxyReached: true,
          error: { message: lastErrorMsg }
        });
      }
    } catch (err) {
      lastStatus = err.name === 'AbortError' ? 504 : 500;
      lastErrorMsg =
        err.name === 'AbortError'
          ? `تجاوز النموذج (${model.name}) مهلة الاستجابة السريعة`
          : err.message || 'خطأ في الاتصال بخوادم Google';
    }
  }

  return res.status(lastStatus === 404 ? 502 : lastStatus).json({
    proxyReached: true,
    error: { message: `تعذر الاستجابة من نماذج Gemini: ${lastErrorMsg}` }
  });
}

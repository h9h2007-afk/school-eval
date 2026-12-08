/**
 * خادم المدرسة الوسيط على Vercel (Serverless Function)
 * يحمي مفتاح GEMINI_API_KEY على الخادم ويتحقق من رمز المدرسة المشترك SCHOOL_CODE
 * مضبوط على أسرع نماذج الجيل الثالث (3.5 Flash-Lite ← 3.6 Flash ← 3.8 Flash ← 3.1 Flash-Lite)
 * مع إعدادات Gemini 3.x المثلى (درجة حرارة افتراضية ومهلة كافية تمنع إعادة المحاولة المبكرة)
 */

export const maxDuration = 60;
const PROXY_VERSION = 'fast-v4';

function extractReplyText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  const answerPart =
    parts.find(p => p && typeof p.text === 'string' && !p.thought && p.text.trim()) ||
    parts.find(p => p && typeof p.text === 'string' && p.text.trim());
  return answerPart?.text || '';
}

async function callSingleGeminiModel(apiKey, modelName, bodyObj, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(bodyObj),
        signal: controller.signal
      }
    );
    const data = await response.json().catch(() => ({}));
    return { response, data, elapsedMs: Date.now() - startedAt };
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-School-Code');
  res.setHeader('Access-Control-Expose-Headers', 'X-Proxy-Source, X-Proxy-Version');
  res.setHeader('X-Proxy-Source', 'school-eval-vercel');
  res.setHeader('X-Proxy-Version', PROXY_VERSION);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const expectedCode = (process.env.SCHOOL_CODE || '').trim();

  // فحص فوري لحالة الخادم دون استهلاك حصة Gemini
  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      proxyReached: true,
      version: PROXY_VERSION,
      service: 'school-eval-gemini-proxy',
      hasApiKey: Boolean(apiKey),
      requiresSchoolCode: Boolean(expectedCode)
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ proxyReached: true, version: PROXY_VERSION, error: { message: 'Method Not Allowed' } });
  }

  const providedCode = (req.headers['x-school-code'] || '').trim();
  if (expectedCode && providedCode !== expectedCode) {
    return res.status(401).json({
      proxyReached: true,
      version: PROXY_VERSION,
      error: { message: 'رمز دخول المدرسة (SCHOOL_CODE) غير صحيح أو غير مُدخل في تبويب الإعدادات.' }
    });
  }

  if (!apiKey) {
    return res.status(500).json({
      proxyReached: true,
      version: PROXY_VERSION,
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
        version: PROXY_VERSION,
        error: { message: 'صيغة الطلب المرسل للخادم غير صالحة (JSON).' }
      });
    }
  }

  if (!Array.isArray(geminiBody.contents) || !geminiBody.contents.length) {
    return res.status(400).json({
      proxyReached: true,
      version: PROXY_VERSION,
      error: { message: 'محتوى الطلب (contents) مفقود.' }
    });
  }

  const requestStart = Date.now();
  const totalBudgetMs = 42000;

  const models = [
    { name: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal', timeoutMs: 18000 },
    { name: 'gemini-3.6-flash', thinkingLevel: 'minimal', timeoutMs: 14000 },
    { name: 'gemini-3.8-flash', thinkingLevel: 'low', timeoutMs: 12000 },
    { name: 'gemini-3.1-flash-lite', thinkingLevel: 'minimal', timeoutMs: 10000 }
  ];

  const attempts = [];
  let lastStatus = 500;
  let lastErrorMsg = 'فشل الاتصال بنماذج الذكاء الاصطناعي';

  for (const model of models) {
    const remainingMs = totalBudgetMs - (Date.now() - requestStart);
    if (remainingMs < 4000) break;

    const perModelTimeout = Math.min(model.timeoutMs, remainingMs);
    const baseGenConfig = {
      ...(geminiBody.generationConfig || {}),
      maxOutputTokens: Math.max(Number(geminiBody.generationConfig?.maxOutputTokens || 0), 2048)
    };
    // وفق إرشادات Google الرسمية لجيل Gemini 3.x: تجنب فرض temperature منخفضة لتفادي بطء التوليد أو اضطراب JSON
    if (typeof baseGenConfig.temperature === 'number' && baseGenConfig.temperature < 0.5) {
      delete baseGenConfig.temperature;
    }

    const bodyWithThinking = {
      ...geminiBody,
      generationConfig: {
        ...baseGenConfig,
        thinkingConfig: { thinkingLevel: model.thinkingLevel }
      }
    };

    try {
      let { response, data, elapsedMs } = await callSingleGeminiModel(
        apiKey,
        model.name,
        bodyWithThinking,
        perModelTimeout
      );

      if (response.status === 400 && /thinking/i.test(data?.error?.message || '')) {
        const retryTimeout = Math.max(4000, totalBudgetMs - (Date.now() - requestStart));
        const retryBody = { ...geminiBody, generationConfig: baseGenConfig };
        ({ response, data, elapsedMs } = await callSingleGeminiModel(
          apiKey,
          model.name,
          retryBody,
          Math.min(perModelTimeout, retryTimeout)
        ));
      }

      const replyText = extractReplyText(data);
      if (response.ok && replyText) {
        return res.status(200).json({
          ...data,
          proxyReached: true,
          version: PROXY_VERSION,
          usedModel: model.name,
          elapsedMs,
          attempts
        });
      }

      lastStatus = response.ok ? 502 : response.status;
      lastErrorMsg =
        data?.error?.message ||
        (response.ok ? `رد النموذج (${model.name}) بمحتوى فارغ (${data?.candidates?.[0]?.finishReason || 'EMPTY'})` : `رمز الخطأ (${response.status})`);

      attempts.push(`${model.name}: ${lastErrorMsg} (${(elapsedMs / 1000).toFixed(1)}ث)`);

      const shouldFallback =
        response.ok ||
        [404, 429, 500, 502, 503, 504].includes(response.status) ||
        /high demand|overloaded|unavailable|not found|no longer available|deprecated|quota|resource_exhausted/i.test(lastErrorMsg);

      if (!shouldFallback) {
        return res.status(response.status).json({
          proxyReached: true,
          version: PROXY_VERSION,
          attempts,
          error: { message: lastErrorMsg }
        });
      }
    } catch (err) {
      const isAbort = err.name === 'AbortError';
      lastStatus = isAbort ? 504 : 500;
      lastErrorMsg = isAbort
        ? `تجاوز المهلة (${Math.round(perModelTimeout / 1000)}ث)`
        : err.message || 'خطأ شبكة مع خوادم Google';
      attempts.push(`${model.name}: ${lastErrorMsg}`);
    }
  }

  return res.status(lastStatus === 404 ? 502 : lastStatus).json({
    proxyReached: true,
    version: PROXY_VERSION,
    attempts,
    error: {
      message: `تعذر الاستجابة من نماذج Gemini — التفاصيل: ${attempts.join(' | ') || lastErrorMsg}`
    }
  });
}

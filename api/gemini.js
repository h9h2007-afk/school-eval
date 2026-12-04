export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb'
    }
  },
  maxDuration: 60
};

export default async function handler(req, res) {
  // السماح بالاتصال من واجهة الموقع
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-School-Code');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  // التحقق من رمز دخول المدرسة المشترك
  const expectedCode = (process.env.SCHOOL_CODE || '').trim();
  const providedCode = (req.headers['x-school-code'] || '').trim();
  if (expectedCode && providedCode !== expectedCode) {
    return res.status(401).json({ error: 'رمز دخول المدرسة غير صحيح' });
  }

  // التحقق من وجود مفتاح Gemini API في متغيرات Vercel
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(500).json({ error: 'مفتاح GEMINI_API_KEY غير مضاف في إعدادات Vercel' });
  }

  const body = req.body?.payload || req.body || {};
  const geminiBody = {
    contents: body.contents,
    ...(body.systemInstruction ? { systemInstruction: body.systemInstruction } : {}),
    ...(body.generationConfig ? { generationConfig: body.generationConfig } : {})
  };

  // قائمة النماذج بالتسلسل للتبديل التلقائي عند وجود ضغط عالٍ
  const models = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
  let lastStatus = 500;
  let lastData = { error: 'فشل الاتصال بنماذج الذكاء الاصطناعي' };

  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(geminiBody)
        }
      );

      const data = await response.json();

      if (response.ok && data?.candidates?.[0]?.content?.parts?.[0]?.text) {
        return res.status(200).json(data);
      }

      lastStatus = response.status;
      lastData = data;
      const msg = data?.error?.message || '';

      // إذا كان الخطأ غير متعلق بالضغط المؤقت (مثل مفتاح خاطئ) نتوقف ونعيد الخطأ مباشرة
      if (![429, 500, 503].includes(response.status) && !/high demand|overloaded|unavailable/i.test(msg)) {
        return res.status(response.status).json(data);
      }
    } catch (err) {
      lastStatus = 500;
      lastData = { error: err.message };
    }
  }

  return res.status(lastStatus).json(lastData);
}

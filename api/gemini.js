/**
 * خادم المدرسة الوسيط على Vercel (Serverless Function)
 * يحمي مفتاح GEMINI_API_KEY على الخادم ويتحقق من رمز المدرسة المشترك SCHOOL_CODE
 * النسخة المحدّثة (fast-v5):
 * - إعادة محاولة ذكية تلقائية عند ضغط الخدمة المؤقت (503 High Demand)
 * - مهلة كافية (22–28ث) للنماذج البديلة لمنع إجهاض التحليل المبكر مع الصور
 * - إضافة gemini-3-flash-preview كخيار احتياطي إضافي بحصة مستقلة
 * - تفعيل دقة الصور السريعة (MEDIA_RESOLUTION_LOW) لخفض زمن معالجة الصور إلى النصف
 * - تخطي فوري للنماذج المستنفدة يوميًا + دعم مفاتيح احتياطية (GEMINI_API_KEY_2 / 3)
 */

import leadershipScope from '../lib/leadership-scope.cjs';
const {verifyRequestSession,safeEqual}=leadershipScope;

export const maxDuration = 60;
const PROXY_VERSION = 'evidence-quality-v11';

// ذاكرة مؤقتة داخل الحاوية لتخطي النماذج التي استنفدت حصتها اليومية (429 Daily) فورًا
const dailyQuotaCooldown = new Map();

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getConfiguredApiKeys() {
  const rawSources = [
    process.env.GEMINI_API_KEY || '',
    process.env.GEMINI_API_KEY_2 || '',
    process.env.GEMINI_API_KEY_3 || ''
  ];
  const keys = [];
  for (const src of rawSources) {
    for (const part of String(src).split(/[\n,;]+/)) {
      const cleaned = part.trim();
      if (cleaned && !keys.includes(cleaned)) {
        keys.push(cleaned);
      }
    }
  }
  return keys;
}

function hasInlineImages(contents) {
  if (!Array.isArray(contents)) return false;
  return contents.some(
    turn => Array.isArray(turn?.parts) && turn.parts.some(p => Boolean(p?.inlineData?.data))
  );
}

function extractReplyText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts.filter(p=>p&&typeof p.text==='string'&&!p.thought).map(p=>p.text).join('').trim();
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
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-School-Code, Authorization, X-Analysis-Purpose');
  res.setHeader('Access-Control-Expose-Headers', 'X-Proxy-Source, X-Proxy-Version');
  res.setHeader('X-Proxy-Source', 'school-eval-vercel');
  res.setHeader('X-Proxy-Version', PROXY_VERSION);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const apiKeys = getConfiguredApiKeys();
  const expectedCode = (process.env.SCHOOL_CODE || '').trim();

  // فحص فوري لحالة الخادم دون استهلاك حصة Gemini
  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      proxyReached: true,
      version: PROXY_VERSION,
      service: 'school-eval-gemini-proxy',
      hasApiKey: apiKeys.length > 0,
      keysCount: apiKeys.length,
      requiresSchoolCode: Boolean(expectedCode), acceptsRoleSession: true
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({
      proxyReached: true,
      version: PROXY_VERSION,
      error: { message: 'Method Not Allowed' }
    });
  }

  const providedCode = (req.headers['x-school-code'] || '').trim();
  const hasRoleToken=Boolean(req.headers.authorization || req.headers['x-cloud-token']);
  const verified=verifyRequestSession(req);
  // A valid school role session replaces the separate shared code; an invalid or expired
  // supplied token must not silently fall back to a shared code.
  if (hasRoleToken ? !verified : (expectedCode ? !safeEqual(providedCode,expectedCode) : true)) {
    return res.status(401).json({
      proxyReached: true,
      version: PROXY_VERSION,
      error: { code: 'SCHOOL_AUTH_REQUIRED', message: 'جلسة الدخول غير صالحة أو رمز المدرسة غير صحيح؛ سجّل الدخول بالحساب المخوّل مجددًا.' }
    });
  }

  if (!apiKeys.length) {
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

  if(geminiBody.action==='rubric_diagnostics'){
    const allowed=['requested','received','omitted','supported','provisional','unverified','noEvidence'];
    const counts=Object.create(null);
    for(const key of allowed){
      const n=geminiBody.counts?.[key];
      if(!Number.isInteger(n)||n<0||n>11)return res.status(400).json({ok:false,error:'Invalid aggregate counts'});
      counts[key]=n;
    }
    console.info(JSON.stringify({event:'rubric_client',...counts}));
    return res.status(200).json({ok:true,recorded:true});
  }

  if (!Array.isArray(geminiBody.contents) || !geminiBody.contents.length) {
    return res.status(400).json({
      proxyReached: true,
      version: PROXY_VERSION,
      error: { message: 'محتوى الطلب (contents) مفقود.' }
    });
  }

  return runProvider(geminiBody,res,{rubricSynthesis:req.headers['x-analysis-purpose']==='rubric-synthesis'&&!hasInlineImages(geminiBody.contents)});
}

// Internal provider entry only; the public route above still requires authentication.
export async function runProvider(geminiBody,res,{rubricSynthesis=false,queued=false}={}){
  const apiKeys=getConfiguredApiKeys();
  if(!apiKeys.length)return res.status(502).json({error:{code:'PROVIDER_AUTH_FAILED'}});
  const requestStart = Date.now();
  const totalBudgetMs = queued?35000:52000;
  const containsImages = hasInlineImages(geminiBody.contents);

  // ترتيب النماذج حسب السرعة وتوفر الحصص المستقلة، مع مهلة واقعية للصور والنصوص
  const imageModels = [
    { name: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal', timeoutMs: 22000, retryOn503: true },
    { name: 'gemini-3.1-flash-lite', thinkingLevel: 'minimal', timeoutMs: 22000, retryOn503: false },
    { name: 'gemini-3-flash-preview', thinkingLevel: 'minimal', timeoutMs: 22000, retryOn503: false },
    { name: 'gemini-3.6-flash', thinkingLevel: 'minimal', timeoutMs: 22000, retryOn503: false },
    { name: 'gemini-3.8-flash', thinkingLevel: 'low', timeoutMs: 28000, retryOn503: false }
  ];

  // Rubric synthesis is text-only and merits substantive reasoning rather
  // than the minimum-image-reading configuration. Keep the existing models
  // as bounded fallbacks; no new provider or credential is introduced.
  const models=rubricSynthesis?[
    {name:'gemini-3.6-flash',thinkingLevel:'medium',timeoutMs:14000,retryOn503:false},
    // Production telemetry shows this fallback returning all 11 rows in 5–10s.
    {name:'gemini-3.1-flash-lite',thinkingLevel:'low',timeoutMs:18000,retryOn503:false},
    {name:'gemini-3.5-flash-lite',thinkingLevel:'low',timeoutMs:12000,retryOn503:false},
    {name:'gemini-3.8-flash',thinkingLevel:'low',timeoutMs:12000,retryOn503:false}
  ]:imageModels;
  if(queued&&rubricSynthesis){
    const fast=models.find(m=>m.name==='gemini-3.1-flash-lite');
    models.splice(models.indexOf(fast),1);models.unshift(fast);
  }
  function logRubric(status,model,finishReason,elapsedMs,replyText=''){
    if(!rubricSynthesis)return;
    let rows=null,checks=null;
    try{const raw=JSON.parse(replyText.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));if(Array.isArray(raw.assessments)){rows=raw.assessments.length;checks=raw.assessments.reduce((n,r)=>n+(Array.isArray(r?.checks)?r.checks.length:0),0);}}catch(_){}
    // Operational metadata only: never log prompts, source text, names, URLs, or secrets.
    console.info(JSON.stringify({event:'rubric_synthesis',status,model,finishReason,elapsedMs,rows,checks}));
  }
  const attempts = [];
  let lastStatus = 500;
  let lastErrorMsg = 'فشل الاتصال بنماذج الذكاء الاصطناعي';
  let sawDailyQuotaLimit = false;
  let providerCalls = 0;

  for (let keyIdx = 0; keyIdx < apiKeys.length; keyIdx++) {
    const apiKey = apiKeys[keyIdx];
    const keyTag = apiKeys.length > 1 ? ` [مفتاح ${keyIdx + 1}]` : '';

    for (const model of models) {
      const remainingMs = totalBudgetMs - (Date.now() - requestStart);
      if (remainingMs < 5000 || queued&&providerCalls>=2) break;

      // تخطي فوري للنموذج إذا استنفد حصته اليومية مؤخرًا على نفس المفتاح
      const cooldownKey = `${keyIdx}:${model.name}`;
      const cooldownUntil = dailyQuotaCooldown.get(cooldownKey) || 0;
      if (cooldownUntil > Date.now()) {
        sawDailyQuotaLimit = true;
        attempts.push(`${model.name}${keyTag}: تخطي تلقائي (نفدت الحصة اليومية)`);
        continue;
      }

      const maxTries = model.retryOn503 ? 2 : 1;

      for (let tryNum = 1; tryNum <= maxTries; tryNum++) {
        const tryRemainingMs = totalBudgetMs - (Date.now() - requestStart);
        if (tryRemainingMs < 5000 || queued&&providerCalls>=2) break;

        const perModelTimeout = Math.min(model.timeoutMs, tryRemainingMs);
        const baseGenConfig = {
          ...(geminiBody.generationConfig || {}),
          maxOutputTokens: Math.max(Number(geminiBody.generationConfig?.maxOutputTokens || 0), 2048)
        };

        // وفق إرشادات Google لجيل Gemini 3.5+ / 3.6+ / 3.8: معاملات temperature/topP/topK مهملة ويجب حذفها
        delete baseGenConfig.temperature;
        delete baseGenConfig.topP;
        delete baseGenConfig.topK;

        // تسريع معالجة الصور في جيل Gemini 3.x بتفعيل دقة القراءة المنخفضة الموفّرة للتوكنات
        if (containsImages && !baseGenConfig.mediaResolution) {
          baseGenConfig.mediaResolution = 'MEDIA_RESOLUTION_HIGH';
        }

        const bodyWithThinking = {
          ...geminiBody,
          generationConfig: {
            ...baseGenConfig,
            thinkingConfig: { thinkingLevel: model.thinkingLevel }
          }
        };

        try {
          providerCalls++;
          let { response, data, elapsedMs } = await callSingleGeminiModel(
            apiKey,
            model.name,
            bodyWithThinking,
            perModelTimeout
          );

          // إذا رفض النموذج thinkingConfig أو mediaResolution برمز 400 نعيد الطلب بدونهما
          if (
            response.status === 400 &&
            /thinking|mediaResolution|media_resolution|responseJsonSchema|response_json_schema|responseSchema|schema/i.test(data?.error?.message || '')
          ) {
            const cleanConfig = { ...baseGenConfig };
            delete cleanConfig.mediaResolution;
            if(/schema/i.test(data?.error?.message||'')){delete cleanConfig.responseJsonSchema;delete cleanConfig.responseSchema;}
            const retryRemaining = totalBudgetMs - (Date.now() - requestStart);
            // Do not consume the entire route budget on a schema negotiation.
            if (rubricSynthesis && (retryRemaining < 5000||queued&&providerCalls>=2)) {
              lastStatus=504;
              lastErrorMsg='انتهت مهلة خدمة التقدير';
              break;
            }
            const retryTimeout = rubricSynthesis ? Math.min(6000,retryRemaining) : Math.max(5000,retryRemaining);
            providerCalls++;
            ({ response, data, elapsedMs } = await callSingleGeminiModel(
              apiKey,
              model.name,
              { ...geminiBody, generationConfig: cleanConfig },
              Math.min(perModelTimeout, retryTimeout)
            ));
          }

          const replyText = extractReplyText(data);
          logRubric(response.status,model.name,data?.candidates?.[0]?.finishReason||'EMPTY',elapsedMs,replyText);
          if (response.ok && replyText && data?.candidates?.[0]?.finishReason === 'STOP') {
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
          const rawErr =
            data?.error?.message ||
            (response.ok
              ? `رد فارغ (${data?.candidates?.[0]?.finishReason || 'EMPTY'})`
              : `رمز الخطأ (${response.status})`);

          const isDailyLimit =
            response.status === 429 &&
            /per day|free_tier_requests|limit:\s*20|daily/i.test(rawErr);
          const isTransientSpike =
            response.status === 503 ||
            /high demand|overloaded|unavailable/i.test(rawErr);

          if (isDailyLimit) {
            sawDailyQuotaLimit = true;
            dailyQuotaCooldown.set(cooldownKey, Date.now() + 15 * 60 * 1000);
            lastErrorMsg = 'نفدت الحصة اليومية المجانية للنموذج';
          } else if (isTransientSpike) {
            lastErrorMsg = 'ضغط مؤقت على خوادم النموذج (503)';
          } else {
            lastErrorMsg = rawErr.slice(0, 160);
          }

          attempts.push(`${model.name}${keyTag}: ${lastErrorMsg} (${(elapsedMs / 1000).toFixed(1)}ث)`);

          // إعادة محاولة سريعة لمرة واحدة عند ضغط 503 المؤقت إذا تبقّى وقت كافٍ
          if (isTransientSpike && tryNum < maxTries && (totalBudgetMs - (Date.now() - requestStart)) > 16000) {
            await sleep(1200);
            continue;
          }

          const shouldFallback =
            response.ok ||
            [401, 403, 404, 429, 500, 502, 503, 504].includes(response.status) ||
            /high demand|overloaded|unavailable|not found|no longer available|deprecated|quota|resource_exhausted/i.test(rawErr);

          if (!shouldFallback) {
            return res.status(response.status).json({
              proxyReached: true,
              version: PROXY_VERSION,
              attempts,
              error: { message: lastErrorMsg }
            });
          }

          break;
        } catch (err) {
          const isAbort = err.name === 'AbortError';
          lastStatus = isAbort ? 504 : (rubricSynthesis ? 503 : 500);
          logRubric(lastStatus,model.name,isAbort?'TIMEOUT':'NETWORK_ERROR',Math.round(perModelTimeout));
          lastErrorMsg = isAbort
            ? `تجاوز المهلة (${Math.round(perModelTimeout / 1000)}ث)`
            : err.message || 'خطأ شبكة مع خوادم Google';
          attempts.push(`${model.name}${keyTag}: ${lastErrorMsg}`);
          break;
        }
      }
    }
  }

  const quotaHint = sawDailyQuotaLimit
    ? ' 💡 ملاحظة: الباقة المجانية في Google AI Studio محدودة بـ 20 طلبًا يوميًا لبعض النماذج؛ للعمل المستقر بلا انقطاع يُنصح بتفعيل الفوترة (Tier 1) أو إضافة مفتاح ثانٍ في Vercel باسم GEMINI_API_KEY_2.'
    : '';

  // A warm instance can skip every exhausted model; this is quota, not an internal 500.
  if (rubricSynthesis && providerCalls===0 && sawDailyQuotaLimit) lastStatus=429;
  const providerAuthFailed=[401,403].includes(lastStatus);
  const finalStatus=providerAuthFailed||lastStatus===404 ? 502 : (rubricSynthesis&&lastStatus===500?503:lastStatus);
  if(rubricSynthesis) console.info(JSON.stringify({event:'rubric_synthesis_failed',status:finalStatus,providerCalls,quota:sawDailyQuotaLimit,elapsedMs:Date.now()-requestStart}));
  return res.status(finalStatus).json({
    proxyReached: true,
    version: PROXY_VERSION,
    attempts,
    quota:sawDailyQuotaLimit,
    error: {
      code:providerAuthFailed?'PROVIDER_AUTH_FAILED':'PROVIDER_UNAVAILABLE',
      message: `تعذر الاستجابة من نماذج Gemini — التفاصيل: ${attempts.join(' | ') || lastErrorMsg}.${quotaHint}`
    }
  });
}

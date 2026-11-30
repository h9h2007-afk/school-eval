module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-School-Code");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      platform: "vercel",
      hasKey: Boolean(process.env.GEMINI_API_KEY),
      hasCode: Boolean(process.env.SCHOOL_CODE)
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const code = String(req.headers["x-school-code"] || "").trim();
  const expectedCode = String(process.env.SCHOOL_CODE || "").trim();
  if (!expectedCode || code !== expectedCode) {
    return res.status(401).json({ error: "رمز الدخول للمدرسة غير صحيح" });
  }

  const apiKey = String(process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return res.status(500).json({ error: "مفتاح GEMINI_API_KEY غير مضبوط في إعدادات Vercel" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const model = body.model || "gemini-3-flash-preview";
    const apiUrl = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(apiKey);
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body.payload)
    });
    const text = await response.text();
    res.status(response.status).setHeader("Content-Type", "application/json").send(text);
  } catch (err) {
    res.status(500).json({ error: err.message || "خطأ داخلي في الخادم الوسيط" });
  }
};

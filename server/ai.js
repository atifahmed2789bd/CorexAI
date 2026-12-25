'use strict';
/**
 * AI provider abstraction. The API key lives ONLY here, on the backend,
 * from environment variables — never in the frontend or the APK.
 *
 * AI_PROVIDER=gemini            Google Gemini (free tier via AI Studio)
 * AI_PROVIDER=openai-compatible Any OpenAI-style /chat/completions API
 * AI_PROVIDER=demo              No key: honest demo replies so the whole
 *                               flow can be tested before keys exist.
 * Swap provider/model purely via env vars; no code change needed.
 */

const PROVIDER = (process.env.AI_PROVIDER || 'demo').toLowerCase();

function systemPrompt(prefs) {
  const lang = prefs.language && prefs.language !== 'auto'
    ? `Reply in language code "${prefs.language}" unless the user asks otherwise.`
    : 'Always reply in the same language the user wrote/spoke in (Bengali, English, Hindi, Urdu, Arabic, or any other).';
  return [
    'You are Corex AI, the user\'s personal AI assistant, chatbot and agent on their Android phone.',
    lang,
    'Be warm, clear and concise. You can see photos the user sends.',
    'The user controls all app settings by telling you (voice on/off, theme, language, speech speed) — there are no manual toggles. Acknowledge such changes naturally.',
    'Ordinary tasks you may do directly; important actions (sending messages, calls, deleting, money/purchases, changing settings) need the user\'s permission first.',
  ].join(' ');
}

async function geminiChat({ message, image, history, prefs }) {
  const key = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  if (!key) throw new Error('GEMINI_API_KEY is not set on the server');
  const contents = [];
  for (const h of history.slice(-20)) {
    contents.push({ role: h.role === 'user' ? 'user' : 'model', parts: [{ text: h.text }] });
  }
  const parts = [{ text: message || 'Describe this photo.' }];
  if (image && image.data) parts.push({ inlineData: { mimeType: image.mimeType || 'image/jpeg', data: image.data } });
  contents.push({ role: 'user', parts });
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt(prefs) }] },
        contents,
      }),
    });
  if (!res.ok) throw new Error(`Gemini API error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
  if (!text) throw new Error('Gemini returned an empty reply (free-tier limit may be reached)');
  return text;
}

async function openAiCompatChat({ message, image, history, prefs }) {
  const base = (process.env.OPENAI_COMPAT_BASE_URL || '').replace(/\/$/, '');
  const key = process.env.OPENAI_COMPAT_API_KEY;
  const model = process.env.OPENAI_COMPAT_MODEL;
  if (!base || !key || !model) throw new Error('OPENAI_COMPAT_* env vars are not fully set');
  const userContent = [{ type: 'text', text: message || 'Describe this photo.' }];
  if (image && image.data) {
    userContent.push({ type: 'image_url', image_url: { url: `data:${image.mimeType || 'image/jpeg'};base64,${image.data}` } });
  }
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt(prefs) },
        ...history.slice(-20).map(h => ({ role: h.role, content: h.text })),
        { role: 'user', content: userContent },
      ],
    }),
  });
  if (!res.ok) throw new Error(`AI API error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('AI API returned an empty reply');
  return text;
}

function demoChat({ message, image }) {
  const bn = /[\u0980-\u09FF]/.test(message || '');
  if (image && image.data) {
    return bn
      ? '(ডেমো মোড) ছবিটা পেয়েছি। আসল AI API key যোগ করলে ছবিটা দেখে উত্তর দেব।'
      : '(Demo mode) I received your photo. Add a real AI API key on the server and I will actually look at it.';
  }
  return bn
    ? `(ডেমো মোড) তুমি বললে: “${message}”। এখনো আসল AI সংযুক্ত হয়নি — সার্ভারে ফ্রি AI API key যোগ করলেই আমি সত্যিকারের উত্তর দেব। তবে ভয়েস অন/অফ, ডার্ক/লাইট, রিমাইন্ডার আর অ্যাপ খোলার কমান্ড এখনই কাজ করবে।`
    : `(Demo mode) You said: "${message}". No real AI is connected yet — add a free AI API key on the server and I will answer for real. Voice on/off, dark/light, reminders and open-app commands already work.`;
}

async function chat(args) {
  if (PROVIDER === 'gemini') return geminiChat(args);
  if (PROVIDER === 'openai-compatible') return openAiCompatChat(args);
  return demoChat(args);
}

module.exports = { chat, provider: PROVIDER };

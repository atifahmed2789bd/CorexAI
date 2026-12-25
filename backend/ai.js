'use strict';
/**
 * AI: Groq API only. The API key lives ONLY here, on the backend, from
 * environment variables — never in the frontend or the APK.
 *
 *   GROQ_API_KEY   free key from https://console.groq.com/keys
 *   GROQ_MODEL     optional; default is a Groq vision model so photos work
 *
 * With no key set the app runs in honest DEMO mode (fake replies) so the
 * whole flow can be tested before the key exists.
 * Endpoint/model per Groq official docs: https://console.groq.com/docs/vision
 */

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_MODEL = 'qwen/qwen3.8-27b'; // Groq multimodal (text + image) model

function provider() {
  return process.env.GROQ_API_KEY ? 'groq' : 'demo';
}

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

async function groqChat({ message, image, history, prefs }) {
  const key = process.env.GROQ_API_KEY;
  const model = process.env.GROQ_MODEL || DEFAULT_MODEL;
  const userContent = [{ type: 'text', text: message || 'Describe this photo.' }];
  if (image && image.data) {
    // Groq vision: image_url with a base64 data URI (or a public URL).
    userContent.push({
      type: 'image_url',
      image_url: { url: `data:${image.mimeType || 'image/jpeg'};base64,${image.data}` },
    });
  }
  const res = await fetch(GROQ_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt(prefs) },
        ...history.slice(-20).map(h => ({ role: h.role, content: h.text })),
        { role: 'user', content: userContent },
      ],
      max_completion_tokens: 1024,
    }),
  });
  if (!res.ok) throw new Error(`Groq API error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('Groq returned an empty reply (free-tier limit may be reached)');
  return text;
}

function demoChat({ message, image }) {
  const bn = /[\u0980-\u09FF]/.test(message || '');
  if (image && image.data) {
    return bn
      ? '(ডেমো মোড) ছবিটা পেয়েছি। সার্ভারে Groq API key যোগ করলে ছবিটা দেখে উত্তর দেব।'
      : '(Demo mode) I received your photo. Add the Groq API key on the server and I will actually look at it.';
  }
  return bn
    ? `(ডেমো মোড) তুমি বললে: “${message}”। এখনো Groq AI সংযুক্ত হয়নি — সার্ভারে ফ্রি Groq API key যোগ করলেই আমি সত্যিকারের উত্তর দেব। তবে ভয়েস অন/অফ, ডার্ক/লাইট, রিমাইন্ডার আর অ্যাপ খোলার কমান্ড এখনই কাজ করবে।`
    : `(Demo mode) You said: "${message}". Groq AI is not connected yet — add the free Groq API key on the server and I will answer for real. Voice on/off, dark/light, reminders and open-app commands already work.`;
}

async function chat(args) {
  if (provider() === 'groq') return groqChat(args);
  return demoChat(args);
}

module.exports = { chat, get provider() { return provider(); } };

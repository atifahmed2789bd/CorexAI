/**
 * Corex AI backend on Cloudflare Workers (free tier) — same API contract as
 * the Node server (backend/server.js, kept as the Render fallback):
 *   GET    /api/config      -> public config (Firebase web config, demo flag)
 *   POST   /api/auth/demo   -> demo login token (only if ALLOW_DEMO_LOGIN=1)
 *   POST   /api/chat        -> {message, image?} -> {reply, mode, actions, prefs}
 *   GET    /api/history     -> chat history for the signed-in Google account
 *   DELETE /api/history     -> delete history
 *   GET    /api/prefs       -> remembered preferences
 * Everything else is served from the static frontend assets (../frontend)
 * on the same workers.dev link; wrangler.toml routes only /api/* here.
 *
 * Secrets/vars come from the Cloudflare dashboard (Settings > Variables and
 * Secrets), never from this repo:
 *   GROQ_API_KEY (secret), AUTH_SECRET (secret),
 *   FIREBASE_PROJECT_ID, FIREBASE_API_KEY, FIREBASE_AUTH_DOMAIN,
 *   FIREBASE_APP_ID, FIREBASE_MESSAGING_SENDER_ID,
 *   GROQ_MODEL (optional), ALLOW_DEMO_LOGIN ("1" only for local testing)
 * History+prefs live in the COREX_KV Workers KV binding (free). If the
 * binding is missing, chat still works, just without persistence.
 * AI: Groq API only. No key -> honest demo mode.
 */
import commands from './commands.js';

const { parsePreferenceCommand, parseOpenApp, parseReminder, detectMode } = commands;

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_MODEL = 'qwen/qwen3.8-27b'; // Groq multimodal (text + image)
const GOOGLE_JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const DEFAULT_PREFS = {
  voiceReplies: false,
  speechRate: 1.0,
  theme: 'dark',
  language: 'auto',
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

/* ---------------- base64url helpers ---------------- */
function b64urlEncode(bytes) {
  let bin = '';
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
function b64urlDecodeJson(str) {
  return JSON.parse(new TextDecoder().decode(b64urlDecode(str)));
}

/* ---------------- auth ---------------- */
async function hmacKey(secret) {
  return crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function issueDemoToken(env) {
  const payload = {
    uid: 'demo-user', email: 'demo@corex.local', name: 'Demo User',
    demo: true, exp: Date.now() + 7 * 24 * 3600 * 1000,
  };
  const body = b64urlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await hmacKey(env.AUTH_SECRET || 'dev-only-secret');
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return `demo.${body}.${b64urlEncode(sig)}`;
}

async function verifyDemoToken(env, token) {
  const [, body, sig] = token.split('.');
  if (!body || !sig) return null;
  const key = await hmacKey(env.AUTH_SECRET || 'dev-only-secret');
  const ok = await crypto.subtle.verify(
    'HMAC', key, b64urlDecode(sig), new TextEncoder().encode(body));
  if (!ok) return null;
  const payload = b64urlDecodeJson(body);
  if (payload.exp < Date.now()) return null;
  return payload;
}

let jwkCache = { at: 0, keys: null };
async function googleKeys() {
  if (jwkCache.keys && Date.now() - jwkCache.at < 3600 * 1000) return jwkCache.keys;
  const res = await fetch(GOOGLE_JWK_URL);
  if (!res.ok) throw new Error('Could not fetch Google signing keys');
  const data = await res.json();
  jwkCache = { at: Date.now(), keys: data.keys || [] };
  return jwkCache.keys;
}

async function verifyFirebaseToken(env, token) {
  const projectId = env.FIREBASE_PROJECT_ID || '';
  if (!projectId) return null;
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) return null;
  const header = b64urlDecodeJson(h);
  const payload = b64urlDecodeJson(p);
  if (header.alg !== 'RS256') return null;
  if (payload.aud !== projectId) return null;
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
  if (!payload.sub || payload.exp * 1000 < Date.now()) return null;
  const jwk = (await googleKeys()).find(k => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey(
    'jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5', key, b64urlDecode(s), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) return null;
  return { uid: payload.sub, email: payload.email || '', name: payload.name || '', demo: false };
}

async function authenticate(env, request) {
  const header = request.headers.get('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return null;
  try {
    if (token.startsWith('demo.')) return await verifyDemoToken(env, token);
    return await verifyFirebaseToken(env, token);
  } catch { return null; }
}

/* ---------------- storage (Workers KV, optional) ---------------- */
async function loadUser(env, uid) {
  const fresh = { prefs: { ...DEFAULT_PREFS }, history: [], createdAt: Date.now() };
  if (!env.COREX_KV) return fresh;
  try {
    const raw = await env.COREX_KV.get(`user:${uid}`);
    if (!raw) return fresh;
    const data = JSON.parse(raw);
    return {
      prefs: { ...DEFAULT_PREFS, ...(data.prefs || {}) },
      history: Array.isArray(data.history) ? data.history : [],
      createdAt: data.createdAt || Date.now(),
    };
  } catch { return fresh; }
}
async function saveUser(env, uid, user) {
  if (!env.COREX_KV) return; // ephemeral mode: chat works, nothing persists
  try { await env.COREX_KV.put(`user:${uid}`, JSON.stringify(user)); } catch { /* keep replying */ }
}

/* ---------------- AI (Groq only; demo without key) ---------------- */
function systemPrompt(prefs) {
  const lang = prefs.language && prefs.language !== 'auto'
    ? `Reply in language code "${prefs.language}" unless the user asks otherwise.`
    : 'Always reply in the same language the user wrote/spoke in (Bengali, English, Hindi, Urdu, Arabic, or any other).';
  return [
    "You are Corex AI, the user's personal AI assistant, chatbot and agent on their Android phone.",
    lang,
    'Be warm, clear and concise. You can see photos the user sends.',
    'The user controls all app settings by telling you (voice on/off, theme, language, speech speed) — there are no manual toggles. Acknowledge such changes naturally.',
    "Ordinary tasks you may do directly; important actions (sending messages, calls, deleting, money/purchases, changing settings) need the user's permission first.",
  ].join(' ');
}

async function groqChat(env, { message, image, history, prefs }) {
  const userContent = [{ type: 'text', text: message || 'Describe this photo.' }];
  if (image && image.data) {
    userContent.push({
      type: 'image_url',
      image_url: { url: `data:${image.mimeType || 'image/jpeg'};base64,${image.data}` },
    });
  }
  const res = await fetch(GROQ_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model: env.GROQ_MODEL || DEFAULT_MODEL,
      messages: [
        { role: 'system', content: systemPrompt(prefs) },
        ...history.slice(-20).map(m => ({ role: m.role, content: m.text })),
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

/* ---------------- chat (mirrors backend/server.js handleChat) ---------------- */
async function handleChat(env, request, user) {
  const body = await request.json().catch(() => ({}));
  const text = String(body.message || '').slice(0, 8000);
  const image = body.image || null;
  const record = await loadUser(env, user.uid);
  const prefsBefore = { ...record.prefs };
  const actions = [];
  let reply = null;

  const pref = parsePreferenceCommand(text);
  if (pref.prefs) {
    record.prefs = { ...record.prefs, ...pref.prefs };
    reply = pref.reply;
  }

  const appName = parseOpenApp(text);
  if (appName) {
    actions.push({ type: 'openApp', name: appName });
    reply = reply || `${appName} খুলছি… / Opening ${appName}…`;
  }
  const reminder = parseReminder(text);
  if (reminder) {
    const at = Date.now() + reminder.inMinutes * 60 * 1000;
    actions.push({ type: 'reminder', text: reminder.text, at });
    reply = reply || `ঠিক আছে, ${reminder.inMinutes} মিনিট পরে মনে করিয়ে দেব: ${reminder.text} / Reminder set in ${reminder.inMinutes} minute(s): ${reminder.text}`;
  }

  const mode = detectMode(text);
  if (mode === 'agent' && !reply) {
    reply = 'এটা Agent মোডের কাজ — অন্য অ্যাপে ধাপে ধাপে করতে হবে। সেই ক্ষমতাটা ধাপ ৩-এ আসছে; এখন আমি অ্যাপটা খুলে দিতে পারি, বাকিটা তুমি করে নাও। / This is an Agent-mode task inside another app; that ability arrives in phase 3. For now I can open the app for you.';
    const m = text.match(/(youtube|whatsapp|facebook|messenger|chrome|gmail|instagram|telegram)/i);
    if (m) actions.push({ type: 'openApp', name: m[1] });
  }

  if (!reply) {
    try {
      reply = env.GROQ_API_KEY
        ? await groqChat(env, { message: text, image, history: record.history, prefs: prefsBefore })
        : demoChat({ message: text, image });
    } catch (err) {
      reply = `দুঃখিত, AI-এর সাথে যোগাযোগে সমস্যা হলো: ${err.message} / Sorry, the AI request failed: ${err.message}`;
    }
  }

  record.history.push({ role: 'user', text: text || '[photo]', at: Date.now() });
  record.history.push({ role: 'assistant', text: reply, at: Date.now() });
  if (record.history.length > 500) record.history = record.history.slice(-500);
  await saveUser(env, user.uid, record);

  if (record.prefs.voiceReplies) {
    actions.push({ type: 'speak', text: reply, rate: record.prefs.speechRate, language: record.prefs.language });
  }
  return json({
    reply, mode, actions, prefs: record.prefs,
    demo: Boolean(user.demo), aiProvider: env.GROQ_API_KEY ? 'groq' : 'demo',
  });
}

/* ---------------- router ---------------- */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/api/config') {
        return json({
          firebase: env.FIREBASE_PROJECT_ID && env.FIREBASE_API_KEY ? {
            apiKey: env.FIREBASE_API_KEY,
            authDomain: env.FIREBASE_AUTH_DOMAIN,
            projectId: env.FIREBASE_PROJECT_ID,
            appId: env.FIREBASE_APP_ID,
            messagingSenderId: env.FIREBASE_MESSAGING_SENDER_ID,
          } : null,
          allowDemoLogin: env.ALLOW_DEMO_LOGIN === '1',
          aiProvider: env.GROQ_API_KEY ? 'groq' : 'demo',
        });
      }
      if (url.pathname === '/api/auth/demo' && request.method === 'POST') {
        if (env.ALLOW_DEMO_LOGIN !== '1') return json({ error: 'Demo login disabled' }, 403);
        return json({
          token: await issueDemoToken(env),
          user: { name: 'Demo User', email: 'demo@corex.local' },
        });
      }
      if (url.pathname.startsWith('/api/')) {
        const user = await authenticate(env, request);
        if (!user) return json({ error: 'Not signed in' }, 401);
        if (url.pathname === '/api/chat' && request.method === 'POST') {
          return await handleChat(env, request, user);
        }
        if (url.pathname === '/api/history' && request.method === 'GET') {
          const record = await loadUser(env, user.uid);
          return json({ history: record.history, prefs: record.prefs, user });
        }
        if (url.pathname === '/api/history' && request.method === 'DELETE') {
          const record = await loadUser(env, user.uid);
          record.history = [];
          await saveUser(env, user.uid, record);
          return json({ ok: true });
        }
        if (url.pathname === '/api/prefs' && request.method === 'GET') {
          const record = await loadUser(env, user.uid);
          return json({ prefs: record.prefs });
        }
        return json({ error: 'Unknown API route' }, 404);
      }
      // Non-API: static frontend assets (normally served before the Worker
      // via run_worker_first = ["/api/*"]; this is the fallthrough).
      if (env.ASSETS) return env.ASSETS.fetch(request);
      return new Response('Not found', { status: 404 });
    } catch (err) {
      return json({ error: String(err.message || err) }, 500);
    }
  },
};

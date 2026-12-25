'use strict';
/**
 * Corex AI backend + frontend on ONE link.
 *   GET  /                  -> frontend (cached by service worker on phone)
 *   GET  /api/config        -> public config (Firebase web config, demo flag)
 *   POST /api/auth/demo     -> demo login token (only if ALLOW_DEMO_LOGIN=1)
 *   POST /api/chat          -> {message, image?} -> {reply, mode, actions, prefs}
 *   GET  /api/history       -> chat history for the signed-in Google account
 *   DELETE /api/history     -> delete history
 *   GET  /api/prefs         -> remembered preferences
 * Zero dependencies: runs with plain `node backend/server.js` (or `npm start` inside backend/) on any host.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

// Minimal .env loader (no dependency)
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^"|"$/g, '');
  }
} catch { /* no .env file: use real environment variables */ }

const store = require('./store');
const auth = require('./auth');
const ai = require('./ai');
const { parsePreferenceCommand, parseOpenApp, parseReminder, detectMode } = require('./commands');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, '..', 'frontend');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 12 * 1024 * 1024) reject(new Error('Body too large')); else chunks.push(c); });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); }
      catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

async function handleChat(req, res, user) {
  const { message = '', image = null } = await readBody(req);
  const text = String(message).slice(0, 8000);
  const prefsBefore = store.getPrefs(user.uid);
  const actions = [];
  let reply = null;

  // 1) Preference commands: "ভয়েস অন কর", "শুধু লিখে পাঠাও", theme, language...
  const pref = parsePreferenceCommand(text);
  if (pref.prefs) {
    store.savePrefs(user.uid, pref.prefs);
    reply = pref.reply;
  }

  // 2) Device actions the shell/frontend must perform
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

  // 3) Normal AI reply
  if (!reply) {
    const history = store.getHistory(user.uid);
    try {
      reply = await ai.chat({ message: text, image, history, prefs: prefsBefore });
    } catch (err) {
      reply = `দুঃখিত, AI-এর সাথে যোগাযোগে সমস্যা হলো: ${err.message} / Sorry, the AI request failed: ${err.message}`;
    }
  }

  store.addMessage(user.uid, { role: 'user', text: text || '[photo]' });
  store.addMessage(user.uid, { role: 'assistant', text: reply });

  const prefs = store.getPrefs(user.uid);
  if (prefs.voiceReplies) actions.push({ type: 'speak', text: reply, rate: prefs.speechRate, language: prefs.language });
  sendJson(res, 200, { reply, mode, actions, prefs, demo: user.demo, aiProvider: ai.provider });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/api/config') {
      return sendJson(res, 200, {
        firebase: auth.firebaseConfigured && process.env.FIREBASE_API_KEY ? {
          apiKey: process.env.FIREBASE_API_KEY,
          authDomain: process.env.FIREBASE_AUTH_DOMAIN,
          projectId: process.env.FIREBASE_PROJECT_ID,
          appId: process.env.FIREBASE_APP_ID,
          messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID,
        } : null,
        allowDemoLogin: process.env.ALLOW_DEMO_LOGIN !== '0',
        aiProvider: ai.provider,
      });
    }
    if (url.pathname === '/api/auth/demo' && req.method === 'POST') {
      if (process.env.ALLOW_DEMO_LOGIN === '0') return sendJson(res, 403, { error: 'Demo login disabled' });
      return sendJson(res, 200, { token: auth.issueDemoToken(), user: { name: 'Demo User', email: 'demo@corex.local' } });
    }
    if (url.pathname.startsWith('/api/')) {
      const user = await auth.authenticate(req);
      if (!user) return sendJson(res, 401, { error: 'Not signed in' });
      if (url.pathname === '/api/chat' && req.method === 'POST') return await handleChat(req, res, user);
      if (url.pathname === '/api/history' && req.method === 'GET') return sendJson(res, 200, { history: store.getHistory(user.uid), prefs: store.getPrefs(user.uid), user });
      if (url.pathname === '/api/history' && req.method === 'DELETE') { store.clearHistory(user.uid); return sendJson(res, 200, { ok: true }); }
      if (url.pathname === '/api/prefs' && req.method === 'GET') return sendJson(res, 200, { prefs: store.getPrefs(user.uid) });
      return sendJson(res, 404, { error: 'Unknown API route' });
    }
    // Static frontend (the part that downloads/caches to the phone)
    let file = url.pathname === '/' ? '/index.html' : url.pathname;
    const full = path.normalize(path.join(PUBLIC, file));
    if (!full.startsWith(PUBLIC) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      file = '/index.html';
    }
    const target = path.join(PUBLIC, file);
    const ext = path.extname(target);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      // sw.js must never be cached by HTTP cache so updates arrive
      'Cache-Control': file === '/sw.js' ? 'no-cache' : 'public, max-age=300',
    });
    fs.createReadStream(target).pipe(res);
  } catch (err) {
    sendJson(res, 500, { error: String(err.message || err) });
  }
});

server.listen(PORT, () => {
  console.log(`Corex AI running at http://localhost:${PORT}  (AI provider: ${ai.provider}, Firebase: ${auth.firebaseConfigured ? 'configured' : 'demo mode'})`);
});

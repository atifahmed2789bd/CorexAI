/**
 * Worker handler test: imports backend/worker.js with mock env + mock KV.
 * worker.js is an ES module for Wrangler, but backend/package.json is
 * CommonJS (Node/Render server), so copy it to a temp .mjs with the
 * commands.js import pointed at the real file, then import that.
 * Run: node test/worker-test.mjs   (from backend/)
 */
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '..', 'worker.js'), 'utf8')
  .replace("from './commands.js'", `from '${pathToFileURL(join(here, '..', 'commands.js')).href}'`);
const tmp = join(mkdtempSync(join(tmpdir(), 'corex-worker-')), 'worker.mjs');
writeFileSync(tmp, src);
const worker = (await import(pathToFileURL(tmp).href)).default;

function mockKV() {
  const map = new Map();
  return {
    map,
    async get(k) { return map.has(k) ? map.get(k) : null; },
    async put(k, v) { map.set(k, v); },
  };
}
const req = (path, opts = {}) =>
  new Request('https://corex-ai.test' + path, opts);
const post = (path, body, token) => req(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  body: JSON.stringify(body || {}),
});

let passed = 0;
const ok = (name, cond) => { assert(cond, name); passed++; console.log('ok -', name); };

// --- config: demo mode, demo login off by default shape ---
let env = { ALLOW_DEMO_LOGIN: '0', COREX_KV: mockKV() };
let r = await worker.fetch(req('/api/config'), env);
let cfg = await r.json();
ok('config demo provider', cfg.aiProvider === 'demo');
ok('config demo login off', cfg.allowDemoLogin === false);
ok('config firebase null without env', cfg.firebase === null);

// --- config: groq + firebase when env set ---
env = {
  ALLOW_DEMO_LOGIN: '0', GROQ_API_KEY: 'test-key', COREX_KV: mockKV(),
  FIREBASE_PROJECT_ID: 'aaa-corex-ai', FIREBASE_API_KEY: 'public-key',
  FIREBASE_AUTH_DOMAIN: 'aaa-corex-ai.firebaseapp.com',
  FIREBASE_APP_ID: '1:123:web:abc', FIREBASE_MESSAGING_SENDER_ID: '123',
};
cfg = await (await worker.fetch(req('/api/config'), env)).json();
ok('config groq provider', cfg.aiProvider === 'groq');
ok('config firebase shape', cfg.firebase.projectId === 'aaa-corex-ai' && cfg.firebase.apiKey === 'public-key');

// --- unauthenticated + demo login gating ---
r = await worker.fetch(post('/api/chat', { message: 'hi' }), env);
ok('unauthenticated chat 401', r.status === 401);
r = await worker.fetch(post('/api/auth/demo'), env);
ok('demo login forbidden when ALLOW_DEMO_LOGIN=0', r.status === 403);

// --- demo login + chat flows (mock KV) ---
env = { ALLOW_DEMO_LOGIN: '1', AUTH_SECRET: 'test-secret', COREX_KV: mockKV() };
r = await worker.fetch(post('/api/auth/demo'), env);
const { token } = await r.json();
ok('demo token issued', typeof token === 'string' && token.startsWith('demo.'));

let chat = await (await worker.fetch(post('/api/chat', { message: 'হ্যালো, কেমন আছো?' }, token), env)).json();
ok('Bengali demo chat reply', /ডেমো মোড/.test(chat.reply) && chat.mode === 'chatbot');

chat = await (await worker.fetch(post('/api/chat', { message: 'ভয়েস অন কর' }, token), env)).json();
ok('voice on command + speak action',
  chat.prefs.voiceReplies === true && chat.actions.some(a => a.type === 'speak'));

chat = await (await worker.fetch(post('/api/chat', { message: 'বলার দরকার নেই, শুধু লিখে পাঠাও' }, token), env)).json();
ok('voice off / text only', chat.prefs.voiceReplies === false &&
  !chat.actions.some(a => a.type === 'speak'));

chat = await (await worker.fetch(post('/api/chat', { message: 'YouTube খোলো' }, token), env)).json();
ok('openApp routing assistant mode',
  chat.mode === 'assistant' && chat.actions.some(a => a.type === 'openApp' && /youtube/i.test(a.name)));

chat = await (await worker.fetch(post('/api/chat', { message: '১০ মিনিট পরে পানি খেতে মনে করিয়ে দাও' }, token), env)).json();
ok('Bengali-digit reminder action',
  chat.actions.some(a => a.type === 'reminder' && a.at > Date.now()));

// --- history persists in KV, then deletes ---
let hist = await (await worker.fetch(req('/api/history', { headers: { Authorization: 'Bearer ' + token } }), env)).json();
ok('history persisted via KV', hist.history.length >= 10 && hist.prefs.voiceReplies === false);
ok('KV record written', env.COREX_KV.map.has('user:demo-user'));
r = await worker.fetch(req('/api/history', { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } }), env);
ok('history delete ok', (await r.json()).ok === true);
hist = await (await worker.fetch(req('/api/history', { headers: { Authorization: 'Bearer ' + token } }), env)).json();
ok('history empty after delete', hist.history.length === 0);

const prefs = await (await worker.fetch(req('/api/prefs', { headers: { Authorization: 'Bearer ' + token } }), env)).json();
ok('prefs endpoint', prefs.prefs.theme === 'dark');

// --- no KV binding: chat still works, no crash ---
env = { ALLOW_DEMO_LOGIN: '1', AUTH_SECRET: 'test-secret' };
const t2 = (await (await worker.fetch(post('/api/auth/demo'), env)).json()).token;
chat = await (await worker.fetch(post('/api/chat', { message: 'hello' }, t2), env)).json();
ok('chat works without KV binding', typeof chat.reply === 'string' && chat.reply.length > 0);

// --- Groq path with mocked fetch ---
const realFetch = globalThis.fetch;
let groqCall = null;
globalThis.fetch = async (url, opts) => {
  groqCall = { url, opts };
  return new Response(JSON.stringify({ choices: [{ message: { content: 'Groq উত্তর' } }] }),
    { headers: { 'Content-Type': 'application/json' } });
};
env = { ALLOW_DEMO_LOGIN: '1', AUTH_SECRET: 'test-secret', GROQ_API_KEY: 'k', COREX_KV: mockKV() };
const t3 = (await (await worker.fetch(post('/api/auth/demo'), env)).json()).token;
chat = await (await worker.fetch(post('/api/chat', { message: 'প্রশ্ন', image: { data: 'AAAA', mimeType: 'image/jpeg' } }, t3), env)).json();
globalThis.fetch = realFetch;
ok('groq reply used', chat.reply === 'Groq উত্তর' && chat.aiProvider === 'groq');
const sentBody = JSON.parse(groqCall.opts.body);
ok('groq endpoint + vision image_url',
  groqCall.url === 'https://api.groq.com/openai/v1/chat/completions' &&
  sentBody.model === 'qwen/qwen3.8-27b' &&
  JSON.stringify(sentBody.messages).includes('data:image/jpeg;base64,AAAA'));

// --- static asset fallthrough ---
env = { ASSETS: { fetch: async () => new Response('<html>Corex AI</html>', { headers: { 'Content-Type': 'text/html' } }) } };
r = await worker.fetch(req('/'), env);
ok('static fallthrough to ASSETS', r.status === 200 && (await r.text()).includes('Corex AI'));
r = await worker.fetch(req('/nope'), {});
ok('404 without ASSETS binding', r.status === 404);

console.log(`\nALL WORKER TESTS PASSED (${passed})`);

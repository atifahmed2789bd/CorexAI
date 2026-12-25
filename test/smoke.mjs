// Smoke test: boots the server on a test port with demo mode and checks
// config, demo login, chat, preference commands, actions, history, delete.
import { spawn } from 'child_process';
import assert from 'assert';

const PORT = 3456;
const base = `http://localhost:${PORT}`;
const env = { ...process.env, PORT: String(PORT), AI_PROVIDER: 'demo', DATA_FILE: '/tmp/corex-test-data.json', ALLOW_DEMO_LOGIN: '1' };
delete env.FIREBASE_PROJECT_ID; delete env.GEMINI_API_KEY;
const server = spawn('node', ['server/server.js'], { env, cwd: new URL('..', import.meta.url).pathname });
const wait = ms => new Promise(r => setTimeout(r, ms));

try {
  await wait(700);
  // Frontend loads
  const home = await (await fetch(base + '/')).text();
  assert(home.includes('Corex AI'), 'frontend HTML');
  const sw = await (await fetch(base + '/sw.js')).text();
  assert(sw.includes('corex-frontend'), 'service worker');
  console.log('ok frontend + service worker served');

  const cfg = await (await fetch(base + '/api/config')).json();
  assert.strictEqual(cfg.firebase, null);
  assert.strictEqual(cfg.allowDemoLogin, true);
  console.log('ok /api/config (demo mode, no Firebase)');

  // Unauthenticated chat rejected
  const unauth = await fetch(base + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.strictEqual(unauth.status, 401);
  console.log('ok unauthenticated chat -> 401');

  const login = await (await fetch(base + '/api/auth/demo', { method: 'POST' })).json();
  assert(login.token.startsWith('demo.'));
  const auth = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.token };
  const chat = async message => (await fetch(base + '/api/chat', { method: 'POST', headers: auth, body: JSON.stringify({ message }) })).json();

  let r = await chat('হ্যালো, তুমি কেমন আছো?');
  assert(r.reply.includes('ডেমো'), 'demo reply in Bengali: ' + r.reply);
  assert.strictEqual(r.mode, 'chatbot');
  console.log('ok chatbot reply (demo AI):', r.reply.slice(0, 60) + '…');

  r = await chat('ভয়েস অন কর');
  assert.strictEqual(r.prefs.voiceReplies, true);
  assert(r.actions.some(a => a.type === 'speak'), 'speak action after voice on');
  console.log('ok "ভয়েস অন কর" -> voiceReplies=true + speak action');

  r = await chat('বলার দরকার নেই, শুধু লিখে পাঠাও');
  assert.strictEqual(r.prefs.voiceReplies, false);
  assert(!r.actions.some(a => a.type === 'speak'), 'no speak action after text-only');
  console.log('ok "শুধু লিখে পাঠাও" -> voiceReplies=false, no speak action');

  r = await chat('লাইট মোড করো');
  assert.strictEqual(r.prefs.theme, 'light');
  console.log('ok theme preference by telling AI');

  r = await chat('YouTube খোলো');
  assert.strictEqual(r.mode, 'assistant');
  assert(r.actions.some(a => a.type === 'openApp' && /youtube/i.test(a.name)), JSON.stringify(r.actions));
  console.log('ok open-app command -> assistant mode + openApp action');

  r = await chat('১০ মিনিট পরে পানি খেতে মনে করিয়ে দাও');
  const rem = r.actions.find(a => a.type === 'reminder');
  assert(rem && rem.at > Date.now() + 9 * 60 * 1000, JSON.stringify(r.actions));
  console.log('ok Bengali reminder (Bengali digits) -> reminder action:', rem.text);

  r = await chat('YouTube-এ গিয়ে গান সার্চ করে চালাও');
  assert.strictEqual(r.mode, 'agent');
  console.log('ok agent-mode recognition (phase 3 executes)');

  const hist = await (await fetch(base + '/api/history', { headers: auth })).json();
  assert(hist.history.length >= 12, 'history stored: ' + hist.history.length);
  assert.strictEqual(hist.prefs.theme, 'light', 'prefs remembered per account');
  console.log('ok history + prefs stored per account (' + hist.history.length + ' messages)');

  await fetch(base + '/api/history', { method: 'DELETE', headers: auth });
  const hist2 = await (await fetch(base + '/api/history', { headers: auth })).json();
  assert.strictEqual(hist2.history.length, 0);
  console.log('ok history delete');

  console.log('\nALL SMOKE TESTS PASSED');
} finally {
  server.kill();
}

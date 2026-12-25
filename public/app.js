'use strict';
/* Corex AI frontend. NO manual on/off toggles anywhere:
   every preference is changed by telling the AI. Only exceptions in UI:
   login, logout, delete history (account actions). */
const $ = id => document.getElementById(id);
const native = window.CorexNative || null; // Android shell bridge, if present
let token = localStorage.getItem('corexToken') || '';
let prefs = { voiceReplies: false, speechRate: 1, theme: 'dark', language: 'auto' };
let pendingPhoto = null;
let config = null;

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

function applyPrefs(p) {
  prefs = { ...prefs, ...p };
  document.body.classList.toggle('light', prefs.theme === 'light');
}
function addMsg(role, text, imgUrl) {
  const div = document.createElement('div');
  div.className = 'msg ' + role;
  if (imgUrl) { const img = document.createElement('img'); img.src = imgUrl; div.appendChild(img); }
  div.appendChild(document.createTextNode(text || ''));
  $('messages').appendChild(div);
  $('messages').scrollTop = $('messages').scrollHeight;
  return div;
}
async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...(opts.headers || {}) },
  });
  if (res.status === 401) { logout(); throw new Error('Session expired, please sign in again'); }
  return res.json();
}

/* ---------- device actions (native shell first, web fallback) ---------- */
function speak(text, rate, language) {
  if (native && native.speak) { native.speak(text, rate || prefs.speechRate, language || prefs.language); return; }
  if ('speechSynthesis' in window) {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = rate || prefs.speechRate;
    if (language && language !== 'auto') u.lang = language;
    else if (/[\u0980-\u09FF]/.test(text)) u.lang = 'bn-BD';
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  }
}
function runActions(actions) {
  for (const a of actions || []) {
    if (a.type === 'speak') speak(a.text, a.rate, a.language);
    else if (a.type === 'openApp') {
      if (native && native.openApp) native.openApp(a.name);
      else addMsg('assistant', `(${a.name} অ্যাপ খোলা শুধু Android অ্যাপের ভিতর থেকে হবে / Opening apps works inside the Android app.)`);
    } else if (a.type === 'reminder') {
      if (native && native.scheduleReminder) native.scheduleReminder(a.text, a.at);
      else {
        const delay = Math.max(0, a.at - Date.now());
        setTimeout(() => { addMsg('assistant', '⏰ ' + a.text); speak(a.text); }, delay);
        if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
      }
    }
  }
}

/* ---------- chat ---------- */
async function send(text) {
  text = (text || '').trim();
  if (!text && !pendingPhoto) return;
  addMsg('user', text, pendingPhoto ? pendingPhoto.url : null);
  const image = pendingPhoto ? { data: pendingPhoto.data, mimeType: pendingPhoto.mimeType } : null;
  pendingPhoto = null; $('photoPreview').hidden = true;
  $('input').value = '';
  const thinking = addMsg('assistant', '…');
  try {
    const r = await api('/api/chat', { method: 'POST', body: JSON.stringify({ message: text, image }) });
    thinking.textContent = r.reply;
    $('modeBadge').textContent = r.mode;
    applyPrefs(r.prefs);
    runActions(r.actions);
  } catch (e) {
    thinking.textContent = 'সমস্যা হলো: ' + e.message + ' (ইন্টারনেট আছে তো?)';
  }
  $('messages').scrollTop = $('messages').scrollHeight;
}

/* ---------- voice input ---------- */
window.onNativeSpeech = text => { $('micBtn').classList.remove('listening'); if (text) send(text); };
window.onNativeSpeechError = () => $('micBtn').classList.remove('listening');
$('micBtn').onclick = () => {
  if (native && native.startListening) {
    $('micBtn').classList.add('listening');
    native.startListening(prefs.language === 'auto' ? '' : prefs.language);
    return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { addMsg('assistant', 'এই ব্রাউজারে ভয়েস ইনপুট নেই; Android অ্যাপে কাজ করবে।'); return; }
  const rec = new SR();
  rec.lang = prefs.language === 'bn' ? 'bn-BD' : (prefs.language !== 'auto' ? prefs.language : 'bn-BD');
  $('micBtn').classList.add('listening');
  rec.onresult = e => send(e.results[0][0].transcript);
  rec.onend = () => $('micBtn').classList.remove('listening');
  rec.onerror = () => $('micBtn').classList.remove('listening');
  rec.start();
};

/* ---------- photo ---------- */
$('photoInput').onchange = e => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    pendingPhoto = { data: reader.result.split(',')[1], mimeType: file.type, url: reader.result };
    $('photoImg').src = reader.result;
    $('photoPreview').hidden = false;
  };
  reader.readAsDataURL(file);
};
$('photoRemove').onclick = () => { pendingPhoto = null; $('photoPreview').hidden = true; };

/* ---------- wiring ---------- */
$('sendBtn').onclick = () => send($('input').value);
$('input').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send($('input').value); } });
document.querySelectorAll('#chips button').forEach(b => b.onclick = () => send(b.dataset.cmd));
$('deleteHistoryBtn').onclick = async () => {
  if (!confirm('সব চ্যাট হিস্ট্রি ডিলিট করবে? / Delete all chat history?')) return;
  await api('/api/history', { method: 'DELETE' });
  $('messages').innerHTML = '';
  addMsg('assistant', 'হিস্ট্রি ডিলিট হয়ে গেছে। / History deleted.');
};
function logout() {
  token = ''; localStorage.removeItem('corexToken');
  if (window.firebase && firebase.auth) firebase.auth().signOut().catch(() => {});
  $('app').hidden = true; $('login').hidden = false;
}
$('logoutBtn').onclick = logout;

async function enterApp() {
  $('login').hidden = true; $('app').hidden = false;
  const r = await api('/api/history');
  applyPrefs(r.prefs);
  $('demoBanner').hidden = !(r.user && r.user.demo);
  $('messages').innerHTML = '';
  for (const h of r.history) addMsg(h.role, h.text);
  if (!r.history.length) {
    addMsg('assistant', 'হ্যালো! আমি Corex AI। আমাকে লিখে বা ভয়েসে বলো — প্রশ্ন, ফটো, রিমাইন্ডার, অ্যাপ খোলা, সবই বললেই হবে। সেটিংস বদলাতেও শুধু বলো, যেমন “ভয়েস অন কর”।');
  }
}

/* ---------- login: Gmail account select only ---------- */
function loadScript(src) { return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); }); }
async function initFirebase(cfg) {
  await loadScript('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
  await loadScript('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js');
  firebase.initializeApp(cfg);
  firebase.auth().onAuthStateChanged(async user => {
    if (user) { token = await user.getIdToken(); localStorage.setItem('corexToken', token); enterApp(); }
  });
  $('googleBtn').hidden = false;
  $('googleBtn').onclick = async () => {
    const provider = new firebase.auth.GoogleAuthProvider();
    try { await firebase.auth().signInWithPopup(provider); }
    catch { await firebase.auth().signInWithRedirect(provider); } // WebView fallback
  };
}

(async function boot() {
  config = await (await fetch('/api/config')).json();
  if (config.firebase) {
    $('loginNote').textContent = 'শুধু তোমার Gmail অ্যাকাউন্টটা সিলেক্ট করলেই লগইন হয়ে যাবে।';
    try { await initFirebase(config.firebase); }
    catch { $('loginNote').textContent = 'Google লগইন লোড হতে সমস্যা হলো, ইন্টারনেট চেক করো।'; }
  } else {
    $('loginNote').textContent = 'Gmail লগইন এখনো সেটআপ হয়নি (সার্ভারে Firebase config বাকি)। ততক্ষণ ডেমো দিয়ে টেস্ট করা যাবে।';
  }
  if (config.allowDemoLogin) {
    $('demoBtn').hidden = false;
    $('demoBtn').onclick = async () => {
      const r = await (await fetch('/api/auth/demo', { method: 'POST' })).json();
      token = r.token; localStorage.setItem('corexToken', token); enterApp();
    };
  }
  if (token && token.startsWith('demo.')) enterApp().catch(() => {});
})();

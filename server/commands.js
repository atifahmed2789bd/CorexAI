'use strict';
/**
 * "AI controls everything" command layer.
 *
 * There are NO manual on/off toggles in the UI. The user tells the AI what
 * to change ("ভয়েস অন কর", "বলার দরকার নেই, শুধু লিখে পাঠাও",
 * "speak slower", "light mode করো"...) and this layer turns that into
 * preference updates + device actions that the frontend/native shell runs.
 *
 * It also routes each message to a mode:
 *   chatbot   - normal conversation (default when the app opens)
 *   assistant - direct phone task (open an app, reminder, ...)
 *   agent     - multi-step task inside another app (phase 3 executes it;
 *               phase 1 recognises it and says so honestly)
 */

const BN_DIGITS = { '০': 0, '১': 1, '২': 2, '৩': 3, '৪': 4, '৫': 5, '৬': 6, '৭': 7, '৮': 8, '৯': 9 };
function normalize(text) {
  return String(text || '')
    .replace(/[০-৯]/g, d => BN_DIGITS[d])
    .trim();
}
function has(text, words) {
  const t = text.toLowerCase();
  return words.some(w => t.includes(w.toLowerCase()));
}

/** Returns { prefs: {...changed} | null, reply: string | null } */
function parsePreferenceCommand(raw) {
  const t = normalize(raw);
  const lower = t.toLowerCase();

  // Voice replies on
  if (has(lower, ['ভয়েস অন', 'ভয়েস অন', 'voice on', 'কথা বলো', 'ভয়েসে বলো', 'ভয়েসে বলো', 'speak the replies', 'read aloud', 'শুনিয়ে দাও', 'শুনিয়ে দাও'])) {
    return { prefs: { voiceReplies: true }, reply: 'ঠিক আছে, এখন থেকে উত্তরগুলো ভয়েসে বলব। / OK, I will speak my replies from now on.' };
  }
  // Voice replies off / text only
  if (has(lower, ['ভয়েস অফ', 'ভয়েস অফ', 'voice off', 'বলার দরকার নেই', 'বলার দরকার নাই', 'শুধু লিখে', 'শুধু লেখা', 'text only', 'just write', 'চুপ থাকো', 'কথা বলো না'])) {
    return { prefs: { voiceReplies: false }, reply: 'ঠিক আছে, এখন থেকে শুধু লিখে পাঠাব, ভয়েসে বলব না। / OK, text only from now on.' };
  }
  // Speech rate
  if (has(lower, ['আস্তে বলো', 'ধীরে বলো', 'speak slower', 'slow down'])) {
    return { prefs: { speechRate: 0.8 }, reply: 'ঠিক আছে, এখন থেকে আস্তে বলব। / OK, I will speak more slowly.' };
  }
  if (has(lower, ['তাড়াতাড়ি বলো', 'তাড়াতাড়ি বলো', 'দ্রুত বলো', 'speak faster'])) {
    return { prefs: { speechRate: 1.3 }, reply: 'ঠিক আছে, এখন থেকে দ্রুত বলব। / OK, I will speak faster.' };
  }
  if (has(lower, ['স্বাভাবিক গতিতে বলো', 'normal speed'])) {
    return { prefs: { speechRate: 1.0 }, reply: 'ঠিক আছে, স্বাভাবিক গতিতে বলব। / OK, normal speaking speed.' };
  }
  // Theme
  if (has(lower, ['লাইট মোড', 'light mode', 'সাদা করো', 'উজ্জ্বল করো'])) {
    return { prefs: { theme: 'light' }, reply: 'ঠিক আছে, লাইট মোড করে দিলাম। / Light mode on.' };
  }
  if (has(lower, ['ডার্ক মোড', 'dark mode', 'কালো করো', 'অন্ধকার করো'])) {
    return { prefs: { theme: 'dark' }, reply: 'ঠিক আছে, ডার্ক মোড করে দিলাম। / Dark mode on.' };
  }
  // Language preference
  const langMatch = lower.match(/(?:reply|speak|answer|কথা বলো|উত্তর দাও).*?(bengali|bangla|বাংলা|english|ইংরেজি|hindi|হিন্দি|urdu|উর্দু|arabic|আরবি)/)
    || lower.match(/(বাংলায়|বাংলায়|english-এ|ইংরেজিতে|hindi-তে|হিন্দিতে)\s*(?:বলো|উত্তর|কথা)/);
  if (langMatch) {
    const map = { bengali: 'bn', bangla: 'bn', 'বাংলা': 'bn', 'বাংলায়': 'bn', 'বাংলায়': 'bn', english: 'en', 'ইংরেজি': 'en', 'ইংরেজিতে': 'en', hindi: 'hi', 'হিন্দি': 'hi', 'হিন্দিতে': 'hi', urdu: 'ur', 'উর্দু': 'ur', arabic: 'ar', 'আরবি': 'ar' };
    const code = map[langMatch[1]];
    if (code) return { prefs: { language: code }, reply: `OK, language preference saved (${code}).` };
  }
  if (has(lower, ['যে ভাষায় বলি সেই ভাষায়', 'যে ভাষায় বলি সেই ভাষায়', 'same language as me', 'auto language'])) {
    return { prefs: { language: 'auto' }, reply: 'ঠিক আছে, তুমি যে ভাষায় বলবে সেই ভাষাতেই উত্তর দেব। / OK, I will reply in your language.' };
  }
  return { prefs: null, reply: null };
}

/** "open YouTube" / "YouTube খোলো" / "whatsapp ওপেন করো" -> app name or null */
function parseOpenApp(raw) {
  const t = normalize(raw);
  let m = t.match(/^(?:please\s+)?open\s+(.+?)(?:\s+app)?[.!]?$/i);
  if (m) return m[1].trim();
  m = t.match(/^(.+?)\s*(?:অ্যাপটা\s*)?(?:খোলো|খুলো|ওপেন করো|ওপেন কর|চালু করো|open করো)[.!]?$/i);
  if (m) return m[1].replace(/অ্যাপটা|অ্যাপ/g, '').trim();
  return null;
}

/** Reminder: "remind me in 10 minutes to X" / "10 মিনিট পরে X মনে করিয়ে দাও" */
function parseReminder(raw) {
  const t = normalize(raw);
  let m = t.match(/remind me in (\d+)\s*(minute|min|hour|hr)s?\s*(?:to\s+)?(.*)/i);
  if (m) {
    const mins = m[2].startsWith('h') ? +m[1] * 60 : +m[1];
    return { text: m[3] || 'Reminder', inMinutes: mins };
  }
  m = t.match(/(\d+)\s*(মিনিট|ঘণ্টা|ঘন্টা)\s*(?:পরে|পর)\s*(.*?)\s*(?:মনে করিয়ে দাও|মনে করিয়ে দাও|রিমাইন্ডার দাও|মনে করিয়ে দিও)/);
  if (m) {
    const mins = m[2] === 'মিনিট' ? +m[1] : +m[1] * 60;
    return { text: m[3] || 'রিমাইন্ডার', inMinutes: mins };
  }
  m = t.match(/রিমাইন্ডার দাও[:\s]*(.+)/);
  if (m) return { text: m[1].trim(), inMinutes: 60 };
  return null;
}

/** Mode routing: chatbot | assistant | agent */
function detectMode(raw) {
  const t = normalize(raw).toLowerCase();
  // Agent: task inside another app ("youtube-এ গিয়ে ...", "whatsapp-এ ... পাঠাও")
  if (/(youtube|whatsapp|facebook|messenger|chrome|gmail|instagram|telegram).*(গিয়ে|গিয়ে|ঢুকে|খুঁজে|খুজে|সার্চ|search|play|চালাও|পাঠাও|send|লিখে দাও|type)/.test(t)
      || /(গিয়ে|গিয়ে)\s+.*(করো|চালাও|খোঁজো|খোজো)/.test(t)) {
    return 'agent';
  }
  if (parseOpenApp(raw) || parseReminder(raw)
      || has(t, ['কল করো', 'call ', 'অ্যালার্ম', 'alarm', 'টর্চ', 'torch', 'রিমাইন্ডার', 'remind'])) {
    return 'assistant';
  }
  return 'chatbot';
}

module.exports = { parsePreferenceCommand, parseOpenApp, parseReminder, detectMode, normalize };

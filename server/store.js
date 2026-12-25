'use strict';
/**
 * Storage adapter.
 * Phase 1: JSON file on the server (works on any free host with a disk,
 * and locally). History is keyed by the Google account uid, so it follows
 * the account, not the phone.
 *
 * Phase 1.5 TODO: replace this implementation with Firestore
 * (firebase-admin + service account from env) keeping the same interface:
 *   getUser(uid) / savePrefs(uid, prefs) / addMessage(uid, msg)
 *   getHistory(uid) / clearHistory(uid)
 * Nothing else in the codebase needs to change.
 */
const fs = require('fs');
const path = require('path');

const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'corex-data.json');

let db = { users: {} };
try {
  db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
} catch { /* first run */ }

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
  }, 150);
}

const DEFAULT_PREFS = {
  voiceReplies: false,     // speak answers aloud (toggled by telling the AI)
  speechRate: 1.0,         // 0.5 .. 2.0
  theme: 'dark',           // 'dark' | 'light'
  language: 'auto',        // 'auto' = reply in the user's language
};

function getUser(uid) {
  if (!db.users[uid]) {
    db.users[uid] = { prefs: { ...DEFAULT_PREFS }, history: [], createdAt: Date.now() };
    save();
  }
  return db.users[uid];
}

module.exports = {
  DEFAULT_PREFS,
  getPrefs(uid) { return getUser(uid).prefs; },
  savePrefs(uid, prefs) {
    const u = getUser(uid);
    u.prefs = { ...u.prefs, ...prefs };
    save();
    return u.prefs;
  },
  addMessage(uid, msg) {
    const u = getUser(uid);
    u.history.push({ ...msg, at: Date.now() });
    if (u.history.length > 500) u.history = u.history.slice(-500);
    save();
  },
  getHistory(uid) { return getUser(uid).history; },
  clearHistory(uid) { getUser(uid).history = []; save(); },
};

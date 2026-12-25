'use strict';
/**
 * Authentication.
 *
 * Real mode (FIREBASE_PROJECT_ID set): the frontend signs in with Google
 * via Firebase Auth (user just picks their Gmail account — no password,
 * no OTP, no form) and sends the Firebase ID token. Here we verify that
 * token's RS256 signature against Google's public certificates and check
 * issuer/audience/expiry. No external dependencies.
 *
 * Demo mode (no Firebase config): POST /api/auth/demo issues a locally
 * signed token so the UI/chat flow can be tested before the user creates
 * their Firebase project. Disable with ALLOW_DEMO_LOGIN=0.
 */
const crypto = require('crypto');

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || '';
const SECRET = process.env.AUTH_SECRET || 'dev-only-secret';
const CERT_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let certCache = { at: 0, certs: null };

function b64url(buf) { return Buffer.from(buf).toString('base64url'); }

function issueDemoToken() {
  const payload = { uid: 'demo-user', email: 'demo@corex.local', name: 'Demo User', demo: true, exp: Date.now() + 7 * 24 * 3600 * 1000 };
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `demo.${body}.${sig}`;
}

function verifyDemoToken(token) {
  const [, body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
  if (payload.exp < Date.now()) return null;
  return payload;
}

async function getCerts() {
  if (certCache.certs && Date.now() - certCache.at < 3600 * 1000) return certCache.certs;
  const res = await fetch(CERT_URL);
  if (!res.ok) throw new Error('Could not fetch Google signing certificates');
  certCache = { at: Date.now(), certs: await res.json() };
  return certCache.certs;
}

async function verifyFirebaseToken(token) {
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) return null;
  const header = JSON.parse(Buffer.from(h, 'base64url').toString());
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  if (header.alg !== 'RS256') return null;
  if (payload.aud !== PROJECT_ID) return null;
  if (payload.iss !== `https://securetoken.google.com/${PROJECT_ID}`) return null;
  if (!payload.sub || payload.exp * 1000 < Date.now()) return null;
  const certs = await getCerts();
  const cert = certs[header.kid];
  if (!cert) return null;
  const ok = crypto.createVerify('RSA-SHA256').update(`${h}.${p}`)
    .verify(cert, Buffer.from(s, 'base64url'));
  if (!ok) return null;
  return { uid: payload.sub, email: payload.email || '', name: payload.name || '', demo: false };
}

/** Returns {uid,email,name,demo} or null. */
async function authenticate(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return null;
  try {
    if (token.startsWith('demo.')) return verifyDemoToken(token);
    if (PROJECT_ID) return await verifyFirebaseToken(token);
    return null;
  } catch { return null; }
}

module.exports = { authenticate, issueDemoToken, firebaseConfigured: Boolean(PROJECT_ID) };

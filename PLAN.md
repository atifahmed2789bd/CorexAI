# Corex AI — পরিকল্পনা

- **অ্যাপের নাম:** Corex AI
- **Package name:** `aaa.corex.ai`
- **প্ল্যাটফর্ম:** Android, শুধু নিজের ব্যবহারের জন্য

## মূল ধারণা
একটাই অ্যাপ, কাজ অনুযায়ী নিজে নিজে মোড বদলাবে:
1. **Chatbot মোড** — অ্যাপ খুললে সাধারণ চ্যাট, প্রশ্নের উত্তর, ফটো দেখে কথা।
2. **Assistant মোড** — অ্যাপ খোলা, রিমাইন্ডার, কলের মতো সরাসরি ফোনের কাজ।
3. **Agent মোড** — অন্য অ্যাপে ধাপে ধাপে কাজ করা। সাধারণ কাজ নিজে করবে, গুরুত্বপূর্ণ কাজে (মেসেজ পাঠানো, কল, ডিলিট, টাকা/কেনাকাটা, সেটিংস বদল) আগে অনুমতি নেবে।

## ঠিক করা প্রয়োজনীয়তা
- লগইন: শুধু Gmail/Google অ্যাকাউন্ট সিলেক্ট করলেই লগইন; পাসওয়ার্ড/OTP/ফর্ম নয়।
- ফটো দেখতে পারবে (আপলোড/ক্যামেরা), ভয়েসে শুনবে ও বলবে, রিমাইন্ডার দেবে।
- সব অ্যাপই সমান গুরুত্বপূর্ণ — কোনো একটা অ্যাপের জন্য নয়, সাধারণ (generic) Agent হবে।
- সব ভাষা: যে ভাষায় বলা হবে, সেই ভাষায় উত্তর (বড় ভাষাগুলোতে মান সবচেয়ে ভালো; ভয়েস সব ভাষায় সমান নাও হতে পারে)।
- AI শুধু **Groq API** (ফ্রি স্তর দিয়ে শুরু); Gemini ব্যবহার হবে না। Model `GROQ_MODEL` env দিয়ে বদলানো যাবে।
- চ্যাট হিস্ট্রি/স্মৃতি Gmail অ্যাকাউন্টের সাথে ক্লাউডে; হিস্ট্রি ডিলিটের অপশন থাকবে।
- Gemini-র মতো হোম ও লক স্ক্রিন থেকে ডাকা যাবে (Android default assistant হিসেবে সেট করে)।
- **সব নিয়ন্ত্রণ AI-এর হাতে, ম্যানুয়াল অন/অফ নয়:** অ্যাপের ভিতরে সেটিংসের টগল/সুইচ থাকবে না; সবকিছু AI-কে বলে/লিখে নিয়ন্ত্রণ করা হবে। যেমন "ভয়েস অন কর" বললে উত্তর ভয়েসে বলবে, "বলার দরকার নেই, শুধু লিখে পাঠাও" বললে শুধু লেখা পাঠাবে। এভাবে ভাষা, বলার গতি, ডার্ক/লাইট, রিমাইন্ডারের ধরনসহ সব পছন্দ AI-কে বললেই বদলাবে, আর AI সেই পছন্দ ক্লাউডে মনে রাখবে।
  - ব্যতিক্রম: Android-এর সিস্টেম পারমিশন (মাইক, নোটিফিকেশন, Accessibility, default assistant) AI নিজে নিজেকে দিতে পারে না — এগুলো একবার ফোনের সেটিংস থেকে তোমাকেই অনুমতি দিতে হবে। এছাড়া নিরাপত্তার জন্য Agent থামানোর জরুরি বাটন এবং লগআউট/হিস্ট্রি ডিলিটের মতো অ্যাকাউন্টের কাজ হাতে করার অপশন থাকা উচিত।

## সীমাবদ্ধতা (Android-এর নিয়ম)
- ফোনের লক, পাসওয়ার্ড, ফিঙ্গারপ্রিন্ট বাইপাস করা যাবে না।
- লক স্ক্রিনে ব্যক্তিগত কাজ/অন্য অ্যাপ চালাতে আনলক লাগতে পারে।
- ব্যাংক/পেমেন্ট/OTP-র মতো সংবেদনশীল জায়গায় Agent নিজে কাজ করবে না; কিছু অ্যাপ Accessibility ব্লক করে।
- অন্য অ্যাপের গোপন ডেটা সরাসরি নেওয়া যায় না; স্ক্রিনে যা দেখা যায় তার ওপর কাজ হয়।
- সবসময় নাম শুনে জেগে ওঠা (wake word) ব্যাটারি/প্রাইভেসির কারণে প্রথম সংস্করণে নয়।

## আর্কিটেকচার — এক লিঙ্কে ফ্রন্টএন্ড + ব্যাকএন্ড
ব্যবহারকারীর চাওয়া অনুযায়ী অ্যাপের ভিতরে তেমন কিছু থাকবে না; একটা লিঙ্ক (ডোমেইন) দিয়েই অ্যাপ চলবে:
- **সার্ভারে একসাথে ফ্রন্টএন্ড ও ব্যাকএন্ড** থাকবে — একই লিঙ্কে ওয়েব UI (ফ্রন্টএন্ড) এবং API (ব্যাকএন্ড)।
- **প্রথমবার অ্যাপ খুললে ফ্রন্টএন্ড ডাউনলোড/ক্যাশ হয়ে ফোনে থাকবে**, তাই পরের বার দ্রুত খুলবে এবং আপডেট দিলে নতুন করে APK ইনস্টল না করেই নতুন UI পাওয়া যাবে।
- **ব্যাকএন্ড কখনো ডাউনলোড হবে না** — AI API key, লগইন যাচাই, ক্লাউড হিস্ট্রি সব সার্ভারেই থাকবে; এতে API key চুরির ঝুঁকি থাকে না।
- **ছোট্ট Native Android খোলস (shell)** থাকবে শুধু যেসব কাজ ওয়েব দিয়ে হয় না তার জন্য: default assistant হিসেবে হোম/লক স্ক্রিন থেকে ডাকা, Accessibility দিয়ে অন্য অ্যাপ চালানো, ভয়েস শোনা/বলা, রিমাইন্ডার নোটিফিকেশন, অ্যাপ খোলা। খোলসটা ফ্রন্টএন্ডের সাথে ব্রিজ দিয়ে কথা বলবে।
- ইন্টারনেট লাগবে: AI উত্তর ও ব্যাকএন্ডের কাজ অনলাইনেই হবে; অফলাইনে শুধু ক্যাশ করা UI খুলবে, AI চলবে না।
- সার্ভার হোস্টিং লাগবে — ব্যবহারকারীর সিদ্ধান্ত: ফ্রি হোস্টিংয়ের লিঙ্ক দিয়ে শুরু, পরে চাইলে নিজের ডোমেইন। সেই লিঙ্কটাই অ্যাপের ঠিকানা হবে।

## প্রস্তাবিত প্রযুক্তি
- ছোট Native Android (Kotlin) খোলস + WebView-তে হোস্ট করা ফ্রন্টএন্ড (ক্যাশসহ)।
- একই সার্ভারে ব্যাকএন্ড API; Firebase Authentication (Google Sign-In) + Firestore (ক্লাউড হিস্ট্রি), ফ্রি স্তর দিয়ে শুরু।
- শুধু Groq API (ছবি বোঝে এমন vision মডেল, ডিফল্ট `qwen/qwen3.8-27b`), API key (`GROQ_API_KEY`) শুধু ব্যাকএন্ডে; কখনো চ্যাটে পাসওয়ার্ড/OTP দেওয়া যাবে না।
- Android SpeechRecognizer (শোনা) + TextToSpeech (বলা), native খোলসের মাধ্যমে।

## ধাপে ধাপে বানানো
### ধাপ ১ — মূল অ্যাপ (MVP)
Google লগইন, চ্যাট (সব ভাষা), ফটো, ভয়েস ইন/আউট, ক্লাউড হিস্ট্রি, রিমাইন্ডার, নাম বলে অ্যাপ খোলা।
### ধাপ ২ — Assistant
Default assistant হিসেবে সেটআপ, হোম/লক স্ক্রিন থেকে ডাকা, কল/অ্যালার্ম/সেটিংসের মতো সরাসরি কমান্ড।
### ধাপ ৩ — Agent
Accessibility দিয়ে অন্য অ্যাপে ট্যাপ/টাইপ/স্ক্রল/সার্চ, কাজের ধাপ দেখানো, গুরুত্বপূর্ণ কাজে অনুমতি, যেকোনো সময় থামানোর বাটন।

## বানানো শুরুর আগে লাগবে
- তোমার ফোনের Android ভার্সন: ১৫ (ফোনের মডেল এখনো জানা হয়নি; টেস্টের সময় লাগতে পারে)।
- Firebase প্রজেক্ট ও ফ্রি Groq API key (console.groq.com) সেটআপ — ধাপে ধাপে গাইড করা হবে, তোমার নিজের অ্যাকাউন্ট দিয়েই হবে।

## Build status (2026-12-25, phase 1)
- Backend+frontend built in this folder: zero-dependency Node server
  (`backend/`), separate HTML/CSS/JS frontend with service-worker caching
  (`frontend/`),
  demo mode when no keys are set. Smoke tests pass (`npm test`):
  frontend/SW served, config, 401 unauthenticated, demo chat (Bengali),
  voice on/off + theme preference commands, open-app + reminder actions,
  agent-mode recognition, history/prefs per account, history delete.
- Android Kotlin shell built (`android/`, package `aaa.corex.ai`, no
  dependencies): WebView + native bridge (voice listen/speak, reminders,
  open app by name), phase 2/3 hooks only.
- Debug APK built and signature-verified: `corex-ai-debug.apk`
  (693 KB, minSdk 26, targetSdk 35) — but with placeholder COREX_URL;
  rebuild with the real hosting link. Gradle itself could not run in the
  build environment (Java network access blocked by policy), so the APK
  was built manually via `android/manual-build.sh` (kotlinc+aapt2+d8).
- NOT done / needs user: free hosting deploy, Firebase project +
  Google Sign-In config, free Groq API key, authorized domain,
  rebuild APK with real link, on-phone test. See README.md steps.
- Known limits: history in server JSON file (Firestore = phase 1.5),
  Google sign-in inside WebView may need native Credential Manager
  (phase 1.5), free AI daily limits.

- Restructure (2026-12-25, user decision): Gemini removed — Groq API only
  (`GROQ_API_KEY`/`GROQ_MODEL`, default vision model `qwen/qwen3.8-27b`,
  endpoint `https://api.groq.com/openai/v1/chat/completions`, photo via
  `image_url` base64 data URI; demo mode when no key). Repository now has
  exactly three top-level folders: `backend/` (all backend files incl.
  package.json, .env.example, tests), `frontend/` (index.html, styles.css,
  app.js, service worker, manifest, icon), `android/` (standalone Android
  project, buildable with any app builder / Android Studio). Backend serves
  `../frontend` on the same link; start with `node backend/server.js`.

- Cloudflare migration (2026-12-26, user decision): backend ported to
  Cloudflare Workers free tier — `backend/worker.js` (same API contract,
  Firebase RS256 verify via Google JWK + WebCrypto, Groq fetch, demo mode
  without key, demo login only when ALLOW_DEMO_LOGIN=1) +
  `backend/wrangler.toml` (static assets from `../frontend`,
  `run_worker_first=["/api/*"]`, `keep_vars=true`, KV binding `COREX_KV`
  declared without id so Cloudflare auto-provisions it on dashboard/Git
  deploy). History+prefs per account in Workers KV; chat still works
  without the binding (ephemeral). Node server + render.yaml kept as
  Render fallback (live: https://corex-ai-u4bz.onrender.com/, Firebase
  project aaa-corex-ai, GROQ_API_KEY not yet set there). Worker tests
  (23 checks, mock KV/fetch) and Node smoke tests pass. NOT done: user
  must import the repo in dash.cloudflare.com (root directory `backend`,
  deploy `npx wrangler deploy`), set GROQ_API_KEY/AUTH_SECRET/Firebase
  vars in dashboard, authorize the workers.dev domain in Firebase Auth,
  then rebuild APK with the workers.dev link.

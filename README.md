# Corex AI — ধাপ ১ (Phase 1 MVP)

তোমার নিজের Android AI Assistant / Chatbot / Agent অ্যাপ।
Package: `aaa.corex.ai` · ফোন: Android 15

## কীভাবে কাজ করে (এক লিঙ্কের কাঠামো)

```
ফোনের ছোট্ট Android অ্যাপ (খোলস)
        │  একটা লিঙ্ক খোলে
        ▼
সার্ভার (ফ্রি হোস্টিং) ── ফ্রন্টএন্ড (প্রথমবার ডাউনলোড/ক্যাশ হয়ে ফোনে থাকে)
                     └─ ব্যাকএন্ড (কখনো ডাউনলোড হয় না: AI key, লগইন যাচাই, হিস্ট্রি)
```

- অ্যাপের ভিতরে তেমন কিছু নেই; আপডেট দিলে নতুন APK লাগে না, লিঙ্ক থেকেই আসে।
- **কোনো ম্যানুয়াল অন/অফ বাটন নেই।** সব সেটিংস AI-কে বলে বদলাতে হয়:
  "ভয়েস অন কর", "বলার দরকার নেই, শুধু লিখে পাঠাও", "লাইট মোড করো",
  "আস্তে বলো", "বাংলায় উত্তর দাও" — AI পছন্দ মনে রাখে।
- কাজ অনুযায়ী মোড নিজে বদলায়: Chatbot → Assistant (অ্যাপ খোলা, রিমাইন্ডার)
  → Agent (অন্য অ্যাপে কাজ; ধাপ ৩-এ আসবে, এখন চিনতে পারে মাত্র)।

## এখন যা যা আছে (ধাপ ১)

- Gmail সিলেক্ট করে লগইন (Firebase Google Sign-In) — পাসওয়ার্ড/OTP/ফর্ম নেই
- সব ভাষায় চ্যাট (যে ভাষায় বলবে সেই ভাষায় উত্তর), ফটো পাঠানো/ক্যামেরা
- ভয়েসে শোনা ও বলা (Android অ্যাপে native, ব্রাউজারে Web Speech)
- ক্লাউডে চ্যাট হিস্ট্রি (Gmail অ্যাকাউন্টের সাথে), হিস্ট্রি ডিলিটের অপশন
- রিমাইন্ডার নোটিফিকেশন, নাম বলে অ্যাপ খোলা ("YouTube খোলো")
- AI শুধু **Groq API** (ফ্রি স্তর), model `GROQ_MODEL` env দিয়ে বদলানো যায়
- **ডেমো মোড:** কোনো key না থাকলেও UI ও কমান্ডগুলো টেস্ট করা যায়

## লোকালি চালানো (টেস্ট)

```bash
cd corex-ai/backend
npm start                    # http://localhost:3000  (node server.js)
npm test                     # smoke test
```
কোনো `npm install` লাগে না (zero dependency, Node 18+)।

## তোমাকে যা যা করতে হবে (একবার, নিজের অ্যাকাউন্ট দিয়ে)

> ⚠️ পাসওয়ার্ড, OTP বা API key কখনো চ্যাটে কাউকে দেবে না। Key শুধু
> হোস্টিং সার্ভারের Environment Variables-এ বসাবে। (`.env.example` ফাইলটা `backend/` ফোল্ডারে আছে।)

### ১) ফ্রি AI API key (Groq)
1. https://console.groq.com/keys -তে যাও, অ্যাকাউন্ট খুলে লগইন করো।
2. "Create API Key" চাপ দাও, key-টা কপি করে রাখো (কারো সাথে শেয়ার করো না)।

### ২) Firebase প্রজেক্ট (Gmail লগইন + ক্লাউড হিস্ট্রির ভিত্তি)
1. https://console.firebase.google.com → "Add project" → নাম দাও `corex-ai`।
2. বাম মেনু **Authentication → Get started → Sign-in method → Google → Enable**।
3. **Project settings (⚙) → Your apps → Web (</>)** অ্যাপ যোগ করো।
   সেখানে `apiKey`, `authDomain`, `projectId`, `appId` পাবে।
4. **Authentication → Settings → Authorized domains**-এ তোমার হোস্টিং
   লিঙ্কের ডোমেইনটা যোগ করো (নিচের ধাপ ৩-এর পর)।

### ৩) ফ্রি হোস্টিংয়ে এক লিঙ্কে তোলা (Cloudflare — মূল পথ)
Cloudflare ফ্রি-তে সাইট ঘুমিয়ে পড়ে না, তাই প্রথমবার খুলতেও দেরি হয় না।
1. https://dash.cloudflare.com -এ অ্যাকাউন্ট খুলে লগইন করো।
2. বাম মেনু **Workers & Pages → Create → Import a repository**
   (Connect to Git) বেছে GitHub যুক্ত করো, শুধু `CorexAI` repo-টা
   select করো।
3. সেটিংস ঠিক এভাবে দাও:
   - Project name: `corex-ai`
   - Production branch: `main`
   - Root directory: `backend`
   - Build command: **খালি রাখো**
   - Deploy command: `npx wrangler deploy`
4. **Deploy** চাপ দাও। চ্যাট হিস্ট্রির জায়গা (KV) Cloudflare নিজেই
   বানিয়ে নেবে — আলাদা করে কিছু করতে হবে না।
5. Deploy শেষে `corex-ai` Worker-টা খুলে **Settings → Variables and
   Secrets**-এ এই মানগুলো যোগ করো (Render-এর Environment থেকে
   Firebase মানগুলো কপি করে আনতে পারো):
   `GROQ_API_KEY` (Secret), `AUTH_SECRET` (Secret — লম্বা এলোমেলো
   লেখা), `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY`,
   `FIREBASE_AUTH_DOMAIN`, `FIREBASE_APP_ID`,
   `FIREBASE_MESSAGING_SENDER_ID`।
   `ALLOW_DEMO_LOGIN=0` আগেই বসানো আছে।
6. আবার Deploy করো (বা GitHub-এ ছোট্ট একটা commit push করলেই
   নিজে deploy হবে)। লিঙ্ক পাবে যেমন
   `https://corex-ai.<তোমার-নাম>.workers.dev` — এটাই অ্যাপের লিঙ্ক।
7. Firebase-এ **Authentication → Settings → Authorized domains**-এ
   ওই workers.dev ডোমেইনটা যোগ করো, নাহলে Google লগইনে error আসবে।
8. ব্রাউজারে লিঙ্কটা খুলে Gmail দিয়ে লগইন করে টেস্ট করো।

> বিকল্প (fallback): Render-এও চলবে — repo-তে `render.yaml` আছে,
> Render → New → Blueprint → CorexAI repo, তারপর Environment-এ
> একই মানগুলো বসালেই হবে (start command নিজে বসে যাবে:
> `node backend/server.js`)। তবে Render ফ্রি-তে সাইট ঘুমিয়ে পড়ে,
> প্রথমবার খুলতে দেরি হয়।

### ৪) Android অ্যাপ (APK) বানানো
লিঙ্কটা পাওয়ার পর APK-তে সেই লিঙ্ক বসাতে হয়:
```bash
cd corex-ai/android
gradle assembleDebug -PcorexUrl=https://তোমার-লিঙ্ক
# অথবা Gradle ছাড়া: COREX_URL=https://তোমার-লিঙ্ক bash manual-build.sh
# APK: app/build/outputs/apk/debug/app-debug.apk
```
ফোনে ইনস্টল করে মাইক ও নোটিফিকেশনের অনুমতি দাও (একবারই লাগে)।
Android Studio দিয়েও খুলে Run করা যায়।
একটা তৈরি debug APK আছে `corex-ai-debug.apk` — তবে তাতে এখনো
placeholder লিঙ্ক বসানো, আসল লিঙ্ক পাওয়ার পর আবার বানাতে হবে।

## জানা সীমাবদ্ধতা (সত্যি কথা)

- ফ্রি AI-এর দৈনিক সীমা শেষ হলে সেদিন উত্তর থামতে পারে।
- Cloudflare-এ হিস্ট্রি KV-তে থাকে (অ্যাকাউন্ট অনুযায়ী আলাদা, ফ্রি)।
  Render fallback-এ হিস্ট্রি সার্ভারের ফাইলে থাকে, ডিস্ক মুছে গেলে
  হারাতে পারে।
- Android WebView-এর ভিতরে Google লগইন মাঝে মাঝে আটকায়; তখন
  native Google Sign-In (Credential Manager) যোগ করতে হবে (ধাপ ১.৫)।
  ব্রাউজারে লগইন ঠিকমতো কাজ করবে।
- ইন্টারনেট ছাড়া AI চলবে না (শুধু ক্যাশ করা UI খুলবে)।

## পরের ধাপ

- **ধাপ ১.৫:** Firestore হিস্ট্রি, native Google Sign-In, রিলিজ APK সাইনিং।
- **ধাপ ২:** Default assistant — হোম/লক স্ক্রিন থেকে Gemini-র মতো ডাকা,
  কল/অ্যালার্মের মতো সরাসরি কমান্ড। (`android/.../Hooks.kt`-এ hook তৈরি)
- **ধাপ ৩:** Agent — Accessibility দিয়ে অন্য অ্যাপে ট্যাপ/টাইপ/স্ক্রল/সার্চ,
  গুরুত্বপূর্ণ কাজে অনুমতি, জরুরি থামানোর বাটন। লক/পাসওয়ার্ড/OTP/ব্যাংক
  জাতীয় জায়গায় Agent কাজ করবে না।

## ফোল্ডার পরিচিতি

Repository-তে মাত্র ৩টা ফোল্ডার:

- `backend/` — ব্যাকএন্ডের সব ফাইল: `worker.js` + `wrangler.toml`
  Cloudflare Workers (মূল হোস্টিং, হিস্ট্রি KV-তে), `server.js` + `ai.js`
  + `auth.js` + `store.js` Node সার্ভার (Render fallback),
  `commands.js` "AI-কে বলে নিয়ন্ত্রণ" + মোড রাউটিং (দুই জায়গাতেই ব্যবহৃত),
  `package.json`, `.env.example`, `test/` অটোমেটিক টেস্ট
- `frontend/` — ফ্রন্টএন্ডের সব ফাইল (ফোনে ক্যাশ হয়), ডিজাইন আলাদা
  আলাদা ফাইলে: `index.html`, `styles.css`, `app.js`, সাথে `sw.js`
  (service worker), `manifest.webmanifest`, `icon.svg`
- `android/` — আলাদা Android প্রজেক্ট (Kotlin খোলস: WebView + native
  bridge — ভয়েস, রিমাইন্ডার, অ্যাপ খোলা), package `aaa.corex.ai`।
  এই ফোল্ডারটা যেকোনো app builder / Android Studio দিয়ে খুলে অ্যাপ
  বিল্ড করা যাবে।

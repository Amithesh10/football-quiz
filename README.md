# Football Quiz — by Amithesh

AI-powered FIFA & UEFA quiz. Groq API key is hidden server-side. Leaderboard and settings are shared across all players in a real database (Vercel KV / Upstash Redis).

## Architecture

```
Browser  ──POST /api/groq──────────► Vercel function  ──► Groq API (key never leaves server)
Browser  ──GET/POST /api/leaderboard► Vercel function  ──► Vercel KV  (shared across all players)
Browser  ──GET/POST /api/settings───► Vercel function  ──► Vercel KV
```

## Folder structure

```
football-quiz/
├── index.html             player app
├── style.css
├── app.js                 calls /api/* only — no keys in client code
├── api/
│   ├── groq.js            proxies Groq (reads GROQ_API_KEY env var)
│   ├── leaderboard.js     GET / POST / DELETE  →  Vercel KV
│   └── settings.js        GET / POST           →  Vercel KV
├── admin/
│   ├── index.html         admin dashboard
│   ├── admin.css
│   └── admin.js           password salted+SHA256 hashed, rate-limited login
├── .env.example
├── .gitignore
└── README.md
```

---

## Deploy to Vercel (step by step)

### 1 — Push to GitHub

```bash
cd football-quiz
git init
git add .
git commit -m "init"
# create a repo on github.com, then:
git remote add origin https://github.com/YOUR_USERNAME/football-quiz.git
git push -u origin main
```

### 2 — Import on Vercel

1. Go to **vercel.com/new** → Import your repo
2. Framework preset: **Other** (no build step)
3. Add environment variable before deploying:
   - `GROQ_API_KEY` = your Groq key (`gsk_...`)
4. Click **Deploy** — you'll get a live URL in ~30 seconds

### 3 — Add Vercel KV (shared database)

Without this step the leaderboard and settings APIs will error. KV is free on Vercel's hobby tier.

1. In your Vercel project → **Storage** tab → **Create Database** → choose **KV**
2. Name it anything (e.g. `football-quiz-kv`), click Create
3. On the KV dashboard → **Settings** → **Environment Variables** → click **Sync** to push the KV connection variables (`KV_URL`, `KV_REST_API_URL`, `KV_REST_API_TOKEN`, etc.) into your project automatically
4. Go back to **Deployments** → ⋯ → **Redeploy** (so the new env vars take effect)

That's it — the leaderboard is now shared across every player's browser.

### 4 — Change the admin password

Visit `https://YOUR-URL.vercel.app/admin/`, log in with the default password `amithesh123`, then go to **Quiz settings → Change admin password** and set a new one immediately.

---

## Run locally (with all APIs working)

```bash
npm i -g vercel
cd football-quiz
cp .env.example .env.local
# edit .env.local — add your GROQ_API_KEY
# also add the KV vars from your Vercel project's Settings → Environment Variables → copy .env.local
vercel dev
```

Open `http://localhost:3000`. The KV calls will hit your real Vercel KV database even locally.

> `python -m http.server` only serves static files — `/api/*` won't work. Use `vercel dev`.

---

## Admin dashboard

URL: `/admin/`  
Default password: `amithesh123` — change it immediately after first login.

Password is salted + SHA-256 hashed in localStorage (client-side, not plaintext).  
Login is rate-limited: 5 wrong attempts → 1 minute lockout.

### Features
| Tab | What you can do |
|-----|----------------|
| **Overview** | Live stats (games, players, avg score, top score), recent results, one-click quiz lock/unlock |
| **Leaderboard** | Full table from KV, remove individual entries, export CSV, clear all |
| **Settings** | Number of questions, MCQ timer, open-ended timer, lock message, change admin password |

---

## Updating after deploy

```bash
git add . && git commit -m "update" && git push
```
Vercel auto-redeploys on every push. To change the Groq key, update it in **Vercel → Settings → Environment Variables** → Redeploy.

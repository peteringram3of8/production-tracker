# Production Tracker — Deployment Guide

## What you need (all free)
- A GitHub account → github.com
- A Railway account → railway.app (sign up with GitHub)

---

## Step 1 — Upload to GitHub

1. Go to **github.com** and sign in (or create a free account)
2. Click the **+** button (top right) → **New repository**
3. Name it `production-tracker`
4. Leave it **Private**, click **Create repository**
5. On the next page, click **uploading an existing file**
6. Drag and drop ALL the files and folders from this zip into the upload area
   - Make sure to include: `server.js`, `db.js`, `package.json`, `vercel.json`, `public/` folder
7. Click **Commit changes**

---

## Step 2 — Deploy on Railway

Railway is simpler than Vercel for apps that need a database.

1. Go to **railway.app** and click **Start a New Project**
2. Choose **Deploy from GitHub repo**
3. Authorise Railway to access your GitHub, then select `production-tracker`
4. Railway will auto-detect it's a Node.js app and start deploying
5. Once deployed (takes ~2 min), click **Settings** → **Domains** → **Generate Domain**
6. You'll get a URL like `production-tracker-abc123.up.railway.app`

That's your shareable link. Share it with your team — they can open it in any browser.

---

## Step 3 — Share with your team

Send your team the Railway URL. No login required by default — anyone with the link can use it.

---

## Notes

- **Data is saved** in a SQLite database on Railway's server — it persists between sessions
- **Free tier** on Railway includes 500 hours/month — plenty for a team of 3
- If you need the app password-protected, let Claude know and it can add a simple login page

---

## Need help?

If you get stuck at any step, paste the error message into your Claude chat and Claude will walk you through it.

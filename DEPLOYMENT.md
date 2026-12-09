# Zev++ Live Quiz — Setup & Deployment Guide

Follow these steps in order to connect your Supabase database, test locally, and deploy to Vercel.

---

## Step 1: Create Your Supabase Project & Database

1. Open [https://supabase.com/dashboard](https://supabase.com/dashboard) and sign in.
2. Click **New project**, pick your organization, enter a project name (e.g. `zev-live-quiz`), choose a strong database password, select a region close to your students, and click **Create new project**.
3. Wait ~1–2 minutes for the database to finish provisioning.
4. In the left sidebar, click **SQL Editor** → **New query**.
5. Open [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql), paste its entire contents into the SQL Editor, and click **Run**. Then run [`supabase/migrations/0003_question_types_and_images.sql`](supabase/migrations/0003_question_types_and_images.sql) as well (this adds question types, reference diagram uploads, the `question-images` storage bucket, and table permissions).
   - Confirm you see **Success. No rows returned**.
6. In the left sidebar, click **Authentication** → **Providers** → **Email** and ensure **Enable Email provider** is turned **ON**.
   - *(Tip for faster testing)*: Under **Authentication** → **Providers** → **Email**, you can temporarily turn **Confirm email** OFF while testing locally so new teacher accounts sign in immediately, and turn it back ON for production.

---

## Step 2: Get Your Supabase API Keys & Configure `.env.local`

1. In Supabase Dashboard, go to **Project Settings** (gear icon at bottom-left) → **API** (or **Data API** / **API Keys**).
2. Create a new file named `.env.local` in the root folder (`Quiz app/.env.local`) by copying `.env.example`.
3. Fill in these values:
   - `NEXT_PUBLIC_SUPABASE_URL` = your **Project URL** (e.g. `https://xxxx.supabase.co`)
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = your **anon / public** key
   - `SUPABASE_SERVICE_ROLE_KEY` = your **service_role** secret key *(keep secret — never put `NEXT_PUBLIC_` on this key)*
   - `GUEST_SESSION_SECRET` = a random 32+ character string. Generate one in PowerShell with:
     ```powershell
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```
   - `ADMIN_TEACHER_EMAIL` = your single teacher email (e.g. `zevcodes@gmail.com`) so no other account can access `/teacher`
   - `NEXT_PUBLIC_APP_URL` = `http://localhost:3000` (for local testing)

---

## Step 3: Run & Test Locally

> **Windows Note:** On Windows systems where Application Control blocks native `.node` SWC binaries, start the dev server using Webpack + the installed WASM SWC package:

```powershell
$env:NEXT_TEST_WASM_DIR="$PWD\node_modules\@next\swc-wasm-nodejs"
npx.cmd next dev --webpack
```

Then open [http://localhost:3000](http://localhost:3000):
1. Click **Teacher Login** → **Create Account** to register your teacher account.
2. Create a quiz at `/teacher/quizzes/new`.
3. Click **Start Live Session** to display your 6-character join code and QR code.
4. Open an incognito window (or phone on the same network) to `/join`, enter the code and a student name, and play through the quiz!

---

## Step 4: Push to GitHub

1. Create a new empty repository on [https://github.com/new](https://github.com/new) (e.g. `zev-live-quiz`).
2. In PowerShell inside `Quiz app`:
   ```powershell
   git init
   git add .
   git commit -m "Initial Zev++ Live Quiz application"
   git branch -M main
   git remote add origin https://github.com/<your-username>/zev-live-quiz.git
   git push -u origin main
   ```
   *(Verify `.env.local` is NOT listed by `git status` before committing—`.gitignore` already excludes `.env*` while keeping `.env.example`.)*

---

## Step 5: Deploy to Vercel

1. Open [https://vercel.com/new](https://vercel.com/new) and import your `zev-live-quiz` GitHub repository.
2. Under **Environment Variables**, add all 5 variables from your `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GUEST_SESSION_SECRET`
   - `NEXT_PUBLIC_APP_URL` → set this to your Vercel URL (e.g. `https://zev-live-quiz.vercel.app`) after your first deploy (and redeploy once so QR links use the production URL).
3. Click **Deploy**.
4. Once deployed, go back to **Supabase Dashboard** → **Authentication** → **URL Configuration**:
   - Set **Site URL** to `https://your-vercel-domain.vercel.app`
   - Add `https://your-vercel-domain.vercel.app/auth/callback` under **Redirect URLs**.

---

## Optional: Adding Your Original Zev++ Logo

Place your original logo image at `public/images/zev-logo.png` (or `.svg`) and update `src/components/brand/zev-logo.tsx` to render it with `next/image`.

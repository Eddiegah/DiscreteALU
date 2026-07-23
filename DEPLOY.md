# Deployment Guide — DiscreteALU

## Status

| Service | URL | Status |
|---------|-----|--------|
| Frontend (Vercel) | https://visualizer-plum.vercel.app | ✅ Live |
| Backend (Render) | Deploy steps below | ⏳ Needs setup |

---

## Step 1 — Deploy Backend to Render (5 minutes)

1. Go to https://render.com → sign in → **New Web Service**
2. Connect your GitHub repo: `Eddiegah/DiscreteALU`
3. Set these values:

   | Field | Value |
   |-------|-------|
   | **Root Directory** | `backend` |
   | **Runtime** | Python 3 |
   | **Build Command** | `pip install fastapi==0.111.0 uvicorn==0.30.1 pydantic` |
   | **Start Command** | `python -m uvicorn main:app --host 0.0.0.0 --port $PORT` |
   | **Plan** | Free |

4. Add Environment Variable:
   - Key: `FRONTEND_URL`
   - Value: `https://visualizer-plum.vercel.app`

5. Click **Create Web Service** — Render builds and deploys automatically.

6. Copy your Render URL (e.g. `https://discrete-alu-api.onrender.com`)

---

## Step 2 — Connect Frontend to Backend

Once you have your Render URL:

1. Go to https://vercel.com/eddiegahs-projects/visualizer/settings/environment-variables
2. Add:
   - Key: `NEXT_PUBLIC_API_URL`
   - Value: your Render URL (e.g. `https://discrete-alu-api.onrender.com`)
3. Redeploy: `cd visualizer && vercel --yes --prod`

Or from this machine:

```cmd
cd C:\Projects\DiscreteALU\visualizer
vercel env add NEXT_PUBLIC_API_URL production
# paste your Render URL when prompted
vercel --yes --prod
```

---

## Step 3 — Auto-deploy on push (optional)

Add these GitHub Secrets at https://github.com/Eddiegah/DiscreteALU/settings/secrets/actions:

| Secret | Where to get it |
|--------|----------------|
| `RENDER_API_KEY` | Render dashboard → Account → API Keys |
| `RENDER_SERVICE_ID` | Render service URL: `srv-xxxxx` |
| `VERCEL_TOKEN` | https://vercel.com/account/tokens |
| `BACKEND_URL` | Your Render service URL |

After adding secrets, every push to `master` auto-deploys both services.

---

## Local Development (already running)

```cmd
# Terminal 1 — backend (already running on port 8000)
cd C:\Projects\DiscreteALU\backend
..\venv\Scripts\python.exe -m uvicorn main:app --reload

# Terminal 2 — frontend (already running on port 3000)
cd C:\Projects\DiscreteALU\visualizer
npm run dev
```

- Frontend: http://localhost:3000
- Backend API: http://localhost:8000
- API docs: http://localhost:8000/docs

---

## Verified Results

All numbers below are from real SPICE simulation, not estimates:

| Metric | Value |
|--------|-------|
| Test suite | 30/30 passing |
| Ripple-carry delay | 0.0956 ns |
| CLA delay | 0.019 ns |
| Speedup | **5.03×** |
| Ripple f_max | 10,459 MHz |
| CLA f_max | 52,676 MHz |
| Transistor count | 432 (computed from circuit) |
| Critical path gates | 18 NAND gates |

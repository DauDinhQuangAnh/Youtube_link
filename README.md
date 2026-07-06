# FastVideo Downloader

Local MVP full-stack app for the core flow:

Paste video URL -> analyze video -> show metadata -> choose quality -> download -> show progress -> download completed file.

On supported Chromium browsers such as Microsoft Edge, clicking `Download` opens a save-file picker first; when the backend download completes, the frontend writes the completed file to the selected location. If the browser does not support this API, use the `Download file` button after completion.

This MVP intentionally does not include login, accounts, database storage, history, batch downloads, deployment, admin screens, DRM bypass, captcha bypass, paywall bypass, private video access, or anti-bot circumvention.

## Stack

- Frontend: Next.js, TypeScript, Tailwind CSS
- Backend: FastAPI, Python, yt-dlp
- Merge/post-processing: FFmpeg
- Job storage: in-memory only
- Output folder: `downloads`

## Prerequisites

Install:

- Python 3.10+
- Node.js 18+
- FFmpeg and FFprobe on your `PATH`
- yt-dlp, installed through the backend Python dependencies below

Check FFmpeg:

```powershell
ffmpeg -version
ffprobe -version
```

If yt-dlp extractors become outdated later, update it:

```powershell
backend\.venv\Scripts\python -m pip install --upgrade yt-dlp
```

## Backend Setup

From the project root:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

If you want to use the provided local Python at `D:\hoctap\python`, run:

```powershell
D:\hoctap\python\python.exe -m pip install --upgrade -r backend\requirements.txt
cd backend
D:\hoctap\python\python.exe -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

If FFmpeg is not globally on `PATH` but you have a local FFmpeg `bin` folder, prepend it before starting the backend:

```powershell
$env:Path = "D:\path\to\ffmpeg\bin;$env:Path"
```

The backend will run at:

```text
http://localhost:8000
```

## Frontend Setup

Open a second terminal from the project root:

```powershell
cd frontend
npm install
npm run dev
```

If PowerShell blocks `npm.ps1`, use `npm.cmd install` and `npm.cmd run dev`.

The frontend will run at:

```text
http://localhost:3000
```

Optional environment override:

```powershell
Copy-Item ..\.env.example .env.local
```

## API

- `POST /api/analyze`
  - Input: `{ "url": string }`
  - Output: metadata and simplified quality options
- `POST /api/download`
  - Input: `{ "url": string, "quality": string }`
  - Output: `{ "job_id": string }`
- `GET /api/jobs/{job_id}`
  - Output: status, progress, speed, ETA, error, file name, availability
- `POST /api/jobs/{job_id}/cancel`
  - Cancels active jobs where possible
- `GET /api/files/{job_id}`
  - Returns the completed downloaded file

## Manual Test Checklist

- Run the automated browser smoke test while backend and frontend are running:

```powershell
cd frontend
npm run smoke:e2e
```

- Analyze a public YouTube video and confirm thumbnail, title, duration, author, source, and quality options appear.
- Download best quality and confirm the progress bar updates.
- Download 720p when available.
- Try an invalid URL and confirm a friendly error appears.
- Cancel an active download and confirm the status changes to cancelled where possible.
- After completion, click `Download file` and confirm the downloaded file opens.

## Notes

- Only download content you own, have permission to use, or are allowed to download by law/platform terms.
- Jobs are kept in memory; restarting the backend clears job status.
- Downloads are saved under `downloads` unless `DOWNLOAD_DIR` is set.
- Concurrency is limited to two active downloads.

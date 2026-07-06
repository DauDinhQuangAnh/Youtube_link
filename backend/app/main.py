from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from .downloader import analyze_video, cancel_job, create_download, get_job
from .models import AnalyzeRequest, DownloadRequest, DownloadResponse, JobStatus, VideoMetadata
from .utils import check_ffmpeg


app = FastAPI(title="FastVideo Downloader API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/analyze", response_model=VideoMetadata)
def analyze(request: AnalyzeRequest) -> VideoMetadata:
    try:
        return analyze_video(str(request.url))
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/download", response_model=DownloadResponse)
def download(request: DownloadRequest) -> DownloadResponse:
    ffmpeg_error = check_ffmpeg()
    if ffmpeg_error:
        raise HTTPException(status_code=500, detail=ffmpeg_error)

    try:
        job_id = create_download(str(request.url), request.quality)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return DownloadResponse(job_id=job_id)


@app.get("/api/jobs/{job_id}", response_model=JobStatus)
def job_status(job_id: str) -> JobStatus:
    job = get_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    return job.snapshot()


@app.post("/api/jobs/{job_id}/cancel", response_model=JobStatus)
def cancel(job_id: str) -> JobStatus:
    snapshot = cancel_job(job_id)
    if snapshot is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    return snapshot


@app.get("/api/files/{job_id}")
def file(job_id: str) -> FileResponse:
    job = get_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found.")

    snapshot = job.snapshot()
    if not snapshot.available or job.file_path is None:
        raise HTTPException(status_code=404, detail="Completed file is not available.")

    return FileResponse(path=job.file_path, filename=job.file_name or job.file_path.name)


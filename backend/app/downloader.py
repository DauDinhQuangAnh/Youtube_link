from __future__ import annotations

import threading
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional

import yt_dlp

from .models import JobStatus, QualityOption, VideoMetadata
from .utils import (
    friendly_yt_dlp_error,
    get_download_dir,
    human_bytes_per_second,
    human_eta,
    clean_yt_dlp_text,
    normalize_video_url,
    parse_percent,
    sanitize_filename,
)


QUALITY_FORMATS = {
    "best": "bestvideo+bestaudio/best",
    "1080p": "bestvideo[height<=1080]+bestaudio/best[height<=1080]",
    "720p": "bestvideo[height<=720]+bestaudio/best[height<=720]",
    "480p": "bestvideo[height<=480]+bestaudio/best[height<=480]",
    "audio": "bestaudio[ext=m4a]/bestaudio/best",
}

QUALITY_FALLBACKS = {
    "best": [
        "bestvideo+bestaudio/best",
        "best[ext=mp4]/best",
        "bestvideo[height<=720]+bestaudio/best[height<=720]",
        "best[height<=720]/best",
    ],
    "1080p": [
        "bestvideo[height<=1080]+bestaudio/best[height<=1080]",
        "best[height<=1080]/best",
        "bestvideo[height<=720]+bestaudio/best[height<=720]",
        "best[height<=720]/best",
    ],
    "720p": [
        "bestvideo[height<=720]+bestaudio/best[height<=720]",
        "best[height<=720]/best",
        "bestvideo[height<=480]+bestaudio/best[height<=480]",
        "best[height<=480]/best",
    ],
    "480p": [
        "bestvideo[height<=480]+bestaudio/best[height<=480]",
        "best[height<=480]/best",
        "worst[ext=mp4]/worst",
    ],
    "audio": [
        "bestaudio[ext=m4a]/bestaudio/best",
        "bestaudio/best",
    ],
}

QUALITY_LABELS = {
    "best": "Best video",
    "1080p": "1080p",
    "720p": "720p",
    "480p": "480p",
    "audio": "Audio only",
}


class DownloadCancelled(Exception):
    pass


@dataclass
class DownloadJob:
    job_id: str
    url: str
    quality: str
    status: str = "queued"
    progress: float = 0.0
    speed: Optional[str] = None
    eta: Optional[str] = None
    error: Optional[str] = None
    file_name: Optional[str] = None
    file_path: Optional[Path] = None
    cancel_requested: bool = False
    lock: threading.RLock = field(default_factory=threading.RLock)

    def snapshot(self) -> JobStatus:
        with self.lock:
            available = self.file_path is not None and self.file_path.exists()
            return JobStatus(
                job_id=self.job_id,
                status=self.status,
                progress=round(self.progress, 2),
                speed=self.speed,
                eta=self.eta,
                error=self.error,
                file_name=self.file_name,
                available=available,
            )


jobs: dict[str, DownloadJob] = {}
jobs_lock = threading.RLock()
download_semaphore = threading.Semaphore(2)


def analyze_video(url: str) -> VideoMetadata:
    url = normalize_video_url(url)
    opts = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "noplaylist": True,
    }

    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False)
    except Exception as exc:
        raise RuntimeError(friendly_yt_dlp_error(str(exc))) from exc

    if info is None:
        raise RuntimeError("Could not read video metadata.")

    formats = info.get("formats") or []
    heights = {
        fmt.get("height")
        for fmt in formats
        if fmt.get("vcodec") not in (None, "none") and isinstance(fmt.get("height"), int)
    }
    has_audio = any(fmt.get("acodec") not in (None, "none") for fmt in formats)

    qualities = [QualityOption(id="best", label=QUALITY_LABELS["best"], format=QUALITY_FORMATS["best"])]
    max_height = max(heights) if heights else None
    for quality_id, height in (("1080p", 1080), ("720p", 720), ("480p", 480)):
        if max_height and max_height >= height:
            qualities.append(
                QualityOption(
                    id=quality_id,
                    label=QUALITY_LABELS[quality_id],
                    format=QUALITY_FORMATS[quality_id],
                )
            )
    if has_audio:
        qualities.append(QualityOption(id="audio", label=QUALITY_LABELS["audio"], format=QUALITY_FORMATS["audio"]))

    return VideoMetadata(
        url=url,
        title=info.get("title") or "Untitled video",
        thumbnail=info.get("thumbnail"),
        duration=info.get("duration"),
        uploader=info.get("uploader") or info.get("channel") or info.get("creator"),
        source=info.get("extractor_key") or info.get("extractor"),
        qualities=qualities,
    )


def create_download(url: str, quality: str) -> str:
    if quality not in QUALITY_FORMATS:
        raise ValueError("Unknown quality option.")

    url = normalize_video_url(url)
    job_id = str(uuid.uuid4())
    job = DownloadJob(job_id=job_id, url=url, quality=quality)
    with jobs_lock:
        jobs[job_id] = job

    thread = threading.Thread(target=_run_download, args=(job,), daemon=True)
    thread.start()
    return job_id


def get_job(job_id: str) -> Optional[DownloadJob]:
    with jobs_lock:
        return jobs.get(job_id)


def cancel_job(job_id: str) -> Optional[JobStatus]:
    job = get_job(job_id)
    if job is None:
        return None

    with job.lock:
        if job.status in ("completed", "failed", "cancelled"):
            return job.snapshot()
        job.cancel_requested = True
        if job.status == "queued":
            job.status = "cancelled"
            job.error = "Download cancelled."
        return job.snapshot()


def _run_download(job: DownloadJob) -> None:
    with download_semaphore:
        with job.lock:
            if job.cancel_requested:
                job.status = "cancelled"
                job.error = "Download cancelled."
                return
            job.status = "downloading"

        try:
            _download_with_yt_dlp(job)
        except DownloadCancelled:
            _cleanup_job_files(get_download_dir(), job.job_id)
            with job.lock:
                job.status = "cancelled"
                job.error = "Download cancelled."
        except Exception as exc:
            with job.lock:
                job.status = "failed"
                job.error = friendly_yt_dlp_error(str(exc))


def _download_with_yt_dlp(job: DownloadJob) -> None:
    download_dir = get_download_dir()
    output_template = str(download_dir / f"{job.job_id}-%(title).80s.%(ext)s")

    def progress_hook(data: dict[str, Any]) -> None:
        with job.lock:
            if job.cancel_requested:
                raise DownloadCancelled()

            status = data.get("status")
            if status == "downloading":
                total = data.get("total_bytes") or data.get("total_bytes_estimate")
                downloaded = data.get("downloaded_bytes") or 0
                if total:
                    job.progress = min(99.0, downloaded / total * 100)
                else:
                    text_percent = parse_percent(data.get("_percent_str"))
                    if text_percent is not None:
                        job.progress = min(99.0, text_percent)
                    else:
                        job.progress = max(job.progress, 1.0)
                job.status = "downloading"
                job.speed = human_bytes_per_second(data.get("speed")) or clean_yt_dlp_text(data.get("_speed_str"))
                job.eta = human_eta(data.get("eta")) or clean_yt_dlp_text(data.get("_eta_str"))
            elif status == "finished":
                job.status = "processing"
                job.progress = max(job.progress, 99.0)
                job.speed = None
                job.eta = None

    errors: list[str] = []
    formats = QUALITY_FALLBACKS.get(job.quality, [QUALITY_FORMATS[job.quality]])
    for index, format_selector in enumerate(formats):
        try:
            with job.lock:
                if index > 0:
                    job.status = "retrying"
                    job.progress = 0.0
                    job.speed = None
                    job.eta = None
                    job.error = "Selected stream failed. Trying another compatible format..."

            opts = _build_yt_dlp_options(job, output_template, format_selector, progress_hook)
            with yt_dlp.YoutubeDL(opts) as ydl:
                ydl.download([job.url])
            break
        except DownloadCancelled:
            raise
        except Exception as exc:
            errors.append(str(exc))
            _cleanup_job_files(download_dir, job.job_id)
            if index == len(formats) - 1:
                raise RuntimeError(friendly_yt_dlp_error("; ".join(errors))) from exc

    final_path = _find_completed_file(download_dir, job.job_id)
    if final_path is None:
        raise RuntimeError("Download finished, but the completed file could not be found.")
    final_path = _sanitize_completed_file(final_path, job.job_id)

    with job.lock:
        job.status = "completed"
        job.progress = 100.0
        job.speed = None
        job.eta = None
        job.file_path = final_path
        job.file_name = final_path.name


def _build_yt_dlp_options(
    job: DownloadJob,
    output_template: str,
    format_selector: str,
    progress_hook: Any,
) -> dict[str, Any]:
    opts: dict[str, Any] = {
        "format": format_selector,
        "outtmpl": output_template,
        "continuedl": True,
        "retries": 5,
        "fragment_retries": 5,
        "concurrent_fragment_downloads": 4,
        "merge_output_format": "mp4",
        "nooverwrites": True,
        "noplaylist": True,
        "restrictfilenames": True,
        "windowsfilenames": True,
        "quiet": True,
        "no_warnings": True,
        "progress_hooks": [progress_hook],
    }

    if job.quality == "audio":
        opts["postprocessors"] = [
            {
                "key": "FFmpegExtractAudio",
                "preferredcodec": "m4a",
                "preferredquality": "0",
            }
        ]

    return opts


def _find_completed_file(download_dir: Path, job_id: str) -> Optional[Path]:
    candidates = [
        path
        for path in download_dir.glob(f"{job_id}-*")
        if path.is_file()
        and not path.name.endswith((".part", ".ytdl", ".temp"))
        and ".part-" not in path.name
    ]
    if not candidates:
        return None
    return max(candidates, key=lambda path: path.stat().st_mtime)


def _sanitize_completed_file(path: Path, job_id: str) -> Path:
    name_without_prefix = path.stem.removeprefix(f"{job_id}-")
    safe_stem = sanitize_filename(name_without_prefix)
    safe_name = f"{job_id}-{safe_stem}{path.suffix}"
    safe_path = path.with_name(safe_name)
    if safe_path == path:
        return path

    counter = 1
    while safe_path.exists():
        safe_name = f"{job_id}-{safe_stem}-{counter}{path.suffix}"
        safe_path = path.with_name(safe_name)
        counter += 1
    return path.rename(safe_path)


def _cleanup_job_files(download_dir: Path, job_id: str) -> None:
    for path in download_dir.glob(f"{job_id}-*"):
        if path.is_file():
            try:
                path.unlink()
            except OSError:
                pass

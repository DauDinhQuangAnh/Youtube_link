import os
import re
import shutil
from pathlib import Path
from typing import Optional
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse


ROOT_DIR = Path(__file__).resolve().parents[2]
DEFAULT_DOWNLOAD_DIR = ROOT_DIR / "downloads"


def get_download_dir() -> Path:
    configured = os.getenv("DOWNLOAD_DIR")
    path = Path(configured).expanduser() if configured else DEFAULT_DOWNLOAD_DIR
    path.mkdir(parents=True, exist_ok=True)
    return path.resolve()


def check_ffmpeg() -> Optional[str]:
    missing = [name for name in ("ffmpeg", "ffprobe") if not shutil.which(name)]
    if missing:
        return (
            "FFmpeg is required before downloads can run. Missing: "
            f"{', '.join(missing)}. Install FFmpeg and make sure it is available on PATH."
        )
    return None


def sanitize_filename(name: str) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", name)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .")
    return cleaned[:160] or "download"


def normalize_video_url(url: str) -> str:
    parsed = urlparse(url)
    host = parsed.netloc.lower()
    if "youtube.com" not in host:
        return url

    query = parse_qs(parsed.query)
    video_id = query.get("v", [None])[0]
    if not video_id:
        return url

    clean_query = urlencode({"v": video_id})
    return urlunparse((parsed.scheme, parsed.netloc, parsed.path, "", clean_query, ""))


def human_bytes_per_second(value: Optional[float]) -> Optional[str]:
    if value is None:
        return None

    units = ["B/s", "KB/s", "MB/s", "GB/s"]
    size = float(value)
    for unit in units:
        if size < 1024 or unit == units[-1]:
            return f"{size:.1f} {unit}"
        size /= 1024
    return None


def human_eta(seconds: Optional[float]) -> Optional[str]:
    if seconds is None:
        return None

    total = int(seconds)
    minutes, secs = divmod(total, 60)
    hours, minutes = divmod(minutes, 60)
    if hours:
        return f"{hours}h {minutes}m {secs}s"
    if minutes:
        return f"{minutes}m {secs}s"
    return f"{secs}s"


def parse_percent(value: Optional[str]) -> Optional[float]:
    if not value:
        return None

    match = re.search(r"(\d+(?:\.\d+)?)\s*%", value)
    if not match:
        return None
    return float(match.group(1))


def clean_yt_dlp_text(value: Optional[str]) -> Optional[str]:
    if not value:
        return None
    return re.sub(r"\x1b\[[0-9;]*m", "", value).strip() or None


def friendly_yt_dlp_error(message: str) -> str:
    lower = message.lower()
    outdated_markers = [
        "unable to extract",
        "signature",
        "player response",
        "please report this issue",
        "updating yt-dlp",
    ]
    if any(marker in lower for marker in outdated_markers):
        return (
            "yt-dlp could not extract this video. The extractor may be outdated; "
            "try updating yt-dlp, then retry."
        )
    if "unsupported url" in lower:
        return "This URL is not supported by yt-dlp."
    if "private" in lower:
        return "This video is private or unavailable to public yt-dlp access."
    if "http error 403" in lower or "forbidden" in lower:
        return (
            "YouTube refused this download stream. Try again, or choose 720p, 480p, "
            "or Audio only. Some public videos block specific high-quality streams."
        )
    return message

from typing import Optional

from pydantic import BaseModel, HttpUrl


class AnalyzeRequest(BaseModel):
    url: HttpUrl


class DownloadRequest(BaseModel):
    url: HttpUrl
    quality: str


class QualityOption(BaseModel):
    id: str
    label: str
    format: str


class VideoMetadata(BaseModel):
    url: str
    title: str
    thumbnail: Optional[str] = None
    duration: Optional[int] = None
    uploader: Optional[str] = None
    source: Optional[str] = None
    qualities: list[QualityOption]


class DownloadResponse(BaseModel):
    job_id: str


class JobStatus(BaseModel):
    job_id: str
    status: str
    progress: float
    speed: Optional[str] = None
    eta: Optional[str] = None
    error: Optional[str] = None
    file_name: Optional[str] = None
    available: bool = False


const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export type QualityOption = {
  id: string;
  label: string;
  format: string;
};

export type VideoMetadata = {
  url: string;
  title: string;
  thumbnail?: string | null;
  duration?: number | null;
  uploader?: string | null;
  source?: string | null;
  qualities: QualityOption[];
};

export type JobStatus = {
  job_id: string;
  status: string;
  progress: number;
  speed?: string | null;
  eta?: string | null;
  error?: string | null;
  file_name?: string | null;
  available: boolean;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let message = "Request failed. Please try again.";
    try {
      const body = (await response.json()) as { detail?: string };
      message = body.detail ?? message;
    } catch {
      message = response.statusText || message;
    }
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

export function analyzeVideo(url: string) {
  return request<VideoMetadata>("/api/analyze", {
    method: "POST",
    body: JSON.stringify({ url }),
  });
}

export async function startDownload(url: string, quality: string) {
  return request<{ job_id: string }>("/api/download", {
    method: "POST",
    body: JSON.stringify({ url, quality }),
  });
}

export function getJob(jobId: string) {
  return request<JobStatus>(`/api/jobs/${jobId}`);
}

export function cancelJob(jobId: string) {
  return request<JobStatus>(`/api/jobs/${jobId}/cancel`, {
    method: "POST",
  });
}

export function fileUrl(jobId: string) {
  return `${API_BASE_URL}/api/files/${jobId}`;
}


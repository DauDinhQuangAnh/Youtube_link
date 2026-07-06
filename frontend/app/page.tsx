"use client";

import { KeyboardEvent, useCallback, useEffect, useMemo, useState } from "react";
import { ProgressPanel } from "@/components/ProgressPanel";
import { VideoPreview } from "@/components/VideoPreview";
import { WorkflowProgress } from "@/components/WorkflowProgress";
import {
  analyzeVideo,
  cancelJob,
  fileUrl,
  getJob,
  startDownload,
  type JobStatus,
  type VideoMetadata,
} from "@/lib/api";

type SaveFileHandle = {
  createWritable: () => Promise<{
    write: (data: Blob) => Promise<void>;
    close: () => Promise<void>;
  }>;
};

type SaveFilePickerOptions = {
  suggestedName?: string;
  types?: Array<{
    description: string;
    accept: Record<string, string[]>;
  }>;
};

declare global {
  interface Window {
    showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<SaveFileHandle>;
  }
}

function safeFileName(value: string) {
  return (
    value
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120) || "video"
  );
}

function suggestedFileName(video: VideoMetadata, quality: string) {
  const extension = quality === "audio" ? "m4a" : "mp4";
  return `${safeFileName(video.title)}.${extension}`;
}

export default function Home() {
  const [url, setUrl] = useState("");
  const [video, setVideo] = useState<VideoMetadata | null>(null);
  const [selectedQuality, setSelectedQuality] = useState("best");
  const [job, setJob] = useState<JobStatus | null>(null);
  const [saveHandle, setSaveHandle] = useState<SaveFileHandle | null>(null);
  const [savedJobId, setSavedJobId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isSavingFile, setIsSavingFile] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeJob = job && ["queued", "downloading", "processing", "retrying"].includes(job.status);
  const completedDownloadUrl = useMemo(() => {
    if (!job || job.status !== "completed" || !job.available) {
      return undefined;
    }
    return fileUrl(job.job_id);
  }, [job]);

  useEffect(() => {
    if (!job || !saveHandle || !completedDownloadUrl || savedJobId === job.job_id || isSavingFile) {
      return;
    }

    let cancelled = false;

    async function saveCompletedFile() {
      if (!saveHandle || !completedDownloadUrl || !job) {
        return;
      }

      setIsSavingFile(true);
      setSaveStatus("Saving file to your selected location...");
      try {
        const response = await fetch(completedDownloadUrl);
        if (!response.ok) {
          throw new Error("Could not fetch the completed file from the backend.");
        }
        const blob = await response.blob();
        const writable = await saveHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        if (!cancelled) {
          setSavedJobId(job.job_id);
          setSaveStatus("Saved to your selected location.");
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not save the file.");
          setSaveStatus("Automatic save failed. Use Download file as a fallback.");
        }
      } finally {
        if (!cancelled) {
          setIsSavingFile(false);
        }
      }
    }

    void saveCompletedFile();

    return () => {
      cancelled = true;
    };
  }, [completedDownloadUrl, isSavingFile, job, saveHandle, savedJobId]);

  const runAnalyze = useCallback(async (nextUrl: string) => {
    const submittedUrl = nextUrl.trim();

    if (!submittedUrl) {
      setError("Please paste a public video URL first.");
      return;
    }

    setUrl(submittedUrl);
    setError(null);
    setJob(null);
    setVideo(null);
    setSaveHandle(null);
    setSavedJobId(null);
    setSaveStatus(null);
    setIsAnalyzing(true);

    try {
      const metadata = await analyzeVideo(submittedUrl);
      setVideo(metadata);
      setSelectedQuality(metadata.qualities[0]?.id ?? "best");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analyze failed.");
    } finally {
      setIsAnalyzing(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlFromQuery = params.get("url");
    if (!urlFromQuery) {
      return;
    }

    window.history.replaceState(null, "", window.location.pathname);
    void runAnalyze(urlFromQuery);
  }, [runAnalyze]);

  useEffect(() => {
    if (!activeJob) {
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const nextJob = await getJob(job.job_id);
        setJob(nextJob);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not refresh job status.");
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [activeJob, job]);

  async function handleAnalyzeClick() {
    await runAnalyze(url);
  }

  async function handleUrlKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") {
      return;
    }

    event.preventDefault();
    await runAnalyze(event.currentTarget.value);
  }

  async function handleDownload() {
    if (!video) {
      return;
    }

    setError(null);
    setIsStarting(true);
    setJob(null);
    setSaveHandle(null);
    setSavedJobId(null);
    setSaveStatus(null);

    try {
      if (window.showSaveFilePicker) {
        try {
          const handle = await window.showSaveFilePicker({
            suggestedName: suggestedFileName(video, selectedQuality),
            types:
              selectedQuality === "audio"
                ? [
                    {
                      description: "Audio file",
                      accept: { "audio/mp4": [".m4a"], "audio/mpeg": [".mp3"] },
                    },
                  ]
                : [
                    {
                      description: "MP4 video",
                      accept: { "video/mp4": [".mp4"] },
                    },
                  ],
          });
          setSaveHandle(handle);
          setSaveStatus("Save location selected. Downloading...");
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            setSaveStatus("Save location selection was cancelled.");
            return;
          }
          throw err;
        }
      } else {
        setSaveStatus(
          "This browser cannot choose a save path before downloading. When finished, use Download file."
        );
      }

      const result = await startDownload(video.url, selectedQuality);
      const initialJob = await getJob(result.job_id);
      setJob(initialJob);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download could not start.");
    } finally {
      setIsStarting(false);
    }
  }

  async function handleCancel() {
    if (!job) {
      return;
    }

    setIsCancelling(true);
    setError(null);
    try {
      const cancelled = await cancelJob(job.job_id);
      setJob(cancelled);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancel failed.");
    } finally {
      setIsCancelling(false);
    }
  }

  return (
    <main className="min-h-screen">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <header className="pt-4">
          <p className="text-sm font-semibold uppercase tracking-wide text-teal-800">
            Local MVP
          </p>
          <h1 className="mt-2 text-4xl font-bold leading-tight text-stone-950 sm:text-5xl">
            FastVideo Downloader
          </h1>
          <p className="mt-3 max-w-3xl text-base leading-7 text-stone-700">
            Only download content you own, have permission to use, or are allowed to download
            by law/platform terms.
          </p>
        </header>

        <section
          className="rounded-md border border-stone-200 bg-white p-4 shadow-soft sm:p-5"
        >
          <label htmlFor="video-url" className="text-sm font-medium text-stone-900">
            Video URL
          </label>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <input
              id="video-url"
              name="url"
              type="url"
              required
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              onKeyDown={handleUrlKeyDown}
              placeholder="Paste a YouTube, Shorts, Douyin, or TikTok public URL"
              className="min-h-12 flex-1 rounded-md border border-stone-300 bg-white px-3 text-base text-stone-950 outline-none transition placeholder:text-stone-400 focus:border-teal-700 focus:ring-4 focus:ring-teal-100"
            />
            <button
              type="button"
              onClick={handleAnalyzeClick}
              disabled={isAnalyzing}
              className="min-h-12 rounded-md bg-teal-700 px-5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-stone-400"
            >
              {isAnalyzing ? "Analyzing..." : "Analyze"}
            </button>
          </div>
        </section>

        <WorkflowProgress
          isAnalyzing={isAnalyzing}
          isStarting={isStarting}
          video={video}
          job={job}
        />

        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        ) : null}

        {isAnalyzing ? (
          <section className="rounded-md border border-stone-200 bg-white p-5 shadow-soft">
            <div className="h-5 w-44 animate-pulse rounded bg-stone-200" />
            <div className="mt-4 h-32 animate-pulse rounded-md bg-stone-100" />
          </section>
        ) : null}

        {video ? (
          <>
            {job ? (
              <ProgressPanel
                job={job}
                onCancel={handleCancel}
                cancelling={isCancelling}
                downloadUrl={completedDownloadUrl}
                saveStatus={saveStatus}
                isSavingFile={isSavingFile}
              />
            ) : null}

            <VideoPreview
              video={video}
              selectedQuality={selectedQuality}
              onQualityChange={setSelectedQuality}
            />

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-stone-600">
                Choose a save location when you click Download. The backend also keeps a temporary
                copy in the local <span className="font-medium">downloads</span> folder.
              </p>
              <button
                type="button"
                onClick={handleDownload}
                disabled={isStarting || Boolean(activeJob)}
                className="min-h-12 rounded-md bg-teal-700 px-5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-stone-400"
              >
                {isStarting ? "Starting..." : "Download"}
              </button>
            </div>
          </>
        ) : null}

      </div>
    </main>
  );
}

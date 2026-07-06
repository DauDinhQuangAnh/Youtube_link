import type { JobStatus } from "@/lib/api";

type ProgressPanelProps = {
  job: JobStatus;
  onCancel: () => void;
  downloadUrl?: string;
  cancelling: boolean;
  saveStatus?: string | null;
  isSavingFile?: boolean;
};

const activeStatuses = new Set(["queued", "downloading", "processing", "retrying"]);

function readableStatus(status: string) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function ProgressPanel({
  job,
  onCancel,
  downloadUrl,
  cancelling,
  saveStatus,
  isSavingFile,
}: ProgressPanelProps) {
  const isActive = activeStatuses.has(job.status);
  const isPreparing = isActive && job.progress <= 0;
  const barWidth = isPreparing ? 18 : Math.max(0, Math.min(100, job.progress));

  return (
    <section className="rounded-md border border-stone-200 bg-white p-4 shadow-soft sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-stone-500">Download progress</p>
          <p className="text-lg font-semibold text-stone-950">{readableStatus(job.status)}</p>
        </div>
        {isActive ? (
          <button
            type="button"
            onClick={onCancel}
            disabled={cancelling}
            className="min-h-11 rounded-md border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {cancelling ? "Cancelling..." : "Cancel"}
          </button>
        ) : null}
        {job.status === "completed" && job.available && downloadUrl ? (
          <a
            href={downloadUrl}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800"
          >
            Download file
          </a>
        ) : null}
      </div>

      <div className="mt-5">
        <div className="h-3 overflow-hidden rounded-full bg-stone-200">
          <div
            className={`h-full rounded-full bg-teal-700 transition-all ${
              isPreparing ? "animate-pulse" : ""
            }`}
            style={{ width: `${barWidth}%` }}
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-stone-600">
          <span>{isPreparing ? "Preparing..." : `${Math.round(job.progress)}%`}</span>
          {job.speed ? <span>Speed: {job.speed}</span> : null}
          {job.eta ? <span>ETA: {job.eta}</span> : null}
          {job.file_name ? <span className="break-all">File: {job.file_name}</span> : null}
        </div>
      </div>

      {job.error ? (
        <div
          className={`mt-4 rounded-md border px-3 py-2 text-sm ${
            job.status === "failed"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-amber-300 bg-amber-50 text-amber-900"
          }`}
        >
          <p className="font-semibold">
            {job.status === "failed" ? "Download failed" : "Download notice"}
          </p>
          <p className="mt-1">{job.error}</p>
        </div>
      ) : null}

      {saveStatus ? (
        <p className="mt-4 rounded-md border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-900">
          {isSavingFile ? "Saving..." : saveStatus}
        </p>
      ) : null}
    </section>
  );
}

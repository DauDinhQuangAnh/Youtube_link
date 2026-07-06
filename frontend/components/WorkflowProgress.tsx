import type { JobStatus, VideoMetadata } from "@/lib/api";

type WorkflowProgressProps = {
  isAnalyzing: boolean;
  isStarting: boolean;
  video: VideoMetadata | null;
  job: JobStatus | null;
};

const steps = ["URL", "Analyze", "Quality", "Download", "Done"];

function getProgress({
  isAnalyzing,
  isStarting,
  video,
  job,
}: WorkflowProgressProps) {
  if (job?.status === "completed") {
    return { percent: 100, label: "Completed", activeIndex: 4 };
  }
  if (job?.status === "failed") {
    return { percent: Math.max(60, job.progress), label: "Failed", activeIndex: 3 };
  }
  if (job?.status === "cancelled") {
    return { percent: Math.max(40, job.progress), label: "Cancelled", activeIndex: 3 };
  }
  if (job?.status === "processing") {
    return { percent: 95, label: "Processing file", activeIndex: 3 };
  }
  if (job?.status === "retrying") {
    return { percent: 60, label: "Retrying download", activeIndex: 3 };
  }
  if (job?.status === "downloading") {
    return {
      percent: Math.max(55, Math.min(94, 55 + job.progress * 0.39)),
      label: "Downloading",
      activeIndex: 3,
    };
  }
  if (job?.status === "queued" || isStarting) {
    return { percent: 55, label: "Starting download", activeIndex: 3 };
  }
  if (video) {
    return { percent: 45, label: "Choose quality", activeIndex: 2 };
  }
  if (isAnalyzing) {
    return { percent: 25, label: "Analyzing video", activeIndex: 1 };
  }
  return { percent: 0, label: "Paste a URL to begin", activeIndex: 0 };
}

export function WorkflowProgress(props: WorkflowProgressProps) {
  const progress = getProgress(props);

  return (
    <section className="rounded-md border border-stone-200 bg-white p-4 shadow-soft sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-stone-500">Process</p>
          <p className="text-base font-semibold text-stone-950">{progress.label}</p>
        </div>
        <p className="text-sm font-semibold text-teal-800">{Math.round(progress.percent)}%</p>
      </div>

      <div className="mt-4 h-3 overflow-hidden rounded-full bg-stone-200">
        <div
          className="h-full rounded-full bg-teal-700 transition-all duration-500"
          style={{ width: `${progress.percent}%` }}
        />
      </div>

      <div className="mt-4 grid grid-cols-5 gap-2">
        {steps.map((step, index) => {
          const isDone = index < progress.activeIndex || progress.percent === 100;
          const isActive = index === progress.activeIndex && progress.percent < 100;
          return (
            <div key={step} className="min-w-0">
              <div
                className={`mx-auto h-2 rounded-full ${
                  isDone || isActive ? "bg-teal-700" : "bg-stone-200"
                }`}
              />
              <p
                className={`mt-2 truncate text-center text-xs font-medium ${
                  isDone || isActive ? "text-teal-900" : "text-stone-500"
                }`}
              >
                {step}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

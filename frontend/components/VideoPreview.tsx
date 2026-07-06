import type { QualityOption, VideoMetadata } from "@/lib/api";

type VideoPreviewProps = {
  video: VideoMetadata;
  selectedQuality: string;
  onQualityChange: (quality: string) => void;
};

function formatDuration(value?: number | null) {
  if (!value) {
    return "Unknown duration";
  }

  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const seconds = value % 60;
  if (hours) {
    return `${hours}:${minutes.toString().padStart(2, "0")}:${seconds
      .toString()
      .padStart(2, "0")}`;
  }
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function QualityButton({
  option,
  selected,
  onSelect,
}: {
  option: QualityOption;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`min-h-11 rounded-md border px-3 py-2 text-sm font-medium transition ${
        selected
          ? "border-teal-700 bg-teal-700 text-white shadow-sm"
          : "border-stone-300 bg-white text-stone-800 hover:border-teal-500 hover:text-teal-800"
      }`}
    >
      {option.label}
    </button>
  );
}

export function VideoPreview({ video, selectedQuality, onQualityChange }: VideoPreviewProps) {
  return (
    <section className="rounded-md border border-stone-200 bg-white shadow-soft">
      <div className="grid gap-5 p-4 sm:grid-cols-[220px_1fr] sm:p-5">
        <div className="aspect-video overflow-hidden rounded-md bg-stone-100">
          {video.thumbnail ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={video.thumbnail}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-stone-500">
              No thumbnail
            </div>
          )}
        </div>

        <div className="min-w-0">
          <h2 className="break-words text-xl font-semibold leading-tight text-stone-950">
            {video.title}
          </h2>
          <div className="mt-3 grid gap-2 text-sm text-stone-600 sm:grid-cols-2">
            <p>
              <span className="font-medium text-stone-900">Duration:</span>{" "}
              {formatDuration(video.duration)}
            </p>
            <p>
              <span className="font-medium text-stone-900">Source:</span>{" "}
              {video.source ?? "Unknown"}
            </p>
            <p className="sm:col-span-2">
              <span className="font-medium text-stone-900">Author:</span>{" "}
              {video.uploader ?? "Unknown"}
            </p>
          </div>

          <div className="mt-5">
            <p className="mb-2 text-sm font-medium text-stone-900">Quality</p>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {video.qualities.map((option) => (
                <QualityButton
                  key={option.id}
                  option={option}
                  selected={selectedQuality === option.id}
                  onSelect={() => onQualityChange(option.id)}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}


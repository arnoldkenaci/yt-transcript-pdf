import type { JobStatus } from "../lib/api";

export function Spinner() {
  return (
    <div className="flex justify-center py-12">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent-200 border-t-accent-500" />
    </div>
  );
}

const STATUS_LABEL: Record<JobStatus, string> = {
  pending: "Në pritje",
  fetching_captions: "Duke marrë titrat",
  organizing: "Duke organizuar në paragrafë",
  rendering: "Duke krijuar PDF-në",
  done: "Përfunduar",
  failed: "Dështoi",
};

const STATUS_STYLE: Record<JobStatus, string> = {
  pending: "bg-gray-50 text-gray-600 ring-gray-200",
  fetching_captions: "bg-accent-50 text-accent-600 ring-accent-200",
  organizing: "bg-accent-50 text-accent-600 ring-accent-200",
  rendering: "bg-accent-50 text-accent-600 ring-accent-200",
  done: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  failed: "bg-red-50 text-red-700 ring-red-200",
};

export function StatusBadge({ status }: { status: JobStatus }) {
  return <span className={`badge ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function isTerminal(status: JobStatus): boolean {
  return status === "done" || status === "failed";
}

export function formatTimestamp(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

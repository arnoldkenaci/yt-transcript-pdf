import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api, TERMINAL_STATUSES, type VideoJob } from "../lib/api";
import { Spinner, StatusBadge } from "../components/ui";

function hasNonTerminalJobs(jobs: VideoJob[] | undefined): boolean {
  return (jobs ?? []).some((j) => !TERMINAL_STATUSES.includes(j.status));
}

export function Jobs() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["jobs"],
    queryFn: api.jobs,
    refetchInterval: (query) => (hasNonTerminalJobs(query.state.data?.jobs) ? 2500 : false),
  });

  async function remove(id: string) {
    if (!confirm("Të fshihet kjo video dhe PDF-ja e saj?")) return;
    await api.deleteJob(id);
    void queryClient.invalidateQueries({ queryKey: ["jobs"] });
  }

  if (isLoading) return <Spinner />;
  const jobs = data?.jobs ?? [];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Videot e tua</h1>
        <Link to="/new" className="btn-primary">
          + Video e re
        </Link>
      </div>

      {jobs.length === 0 && (
        <div className="card p-8 text-center text-sm text-ink/50">
          Ende pa video. Ngjit një link YouTube për të filluar.
        </div>
      )}

      <ul className="space-y-2">
        {jobs.map((job) => (
          <li key={job.id} className="card flex items-center gap-3 p-4">
            {job.thumbnailUrl ? (
              <img src={job.thumbnailUrl} alt="" className="h-12 w-20 flex-shrink-0 rounded object-cover" />
            ) : (
              <div className="h-12 w-20 flex-shrink-0 rounded bg-accent-50" />
            )}

            <div className="min-w-0 flex-1">
              <Link to={`/videos/${job.id}`} className="block truncate font-medium hover:underline">
                {job.title ?? job.youtubeUrl}
              </Link>
              <div className="mt-1 flex items-center gap-2">
                <StatusBadge status={job.status} />
                {job.channel && <span className="text-xs text-ink/50">{job.channel}</span>}
              </div>
              {job.status === "failed" && job.error && (
                <p className="mt-1 truncate text-xs text-red-600">{job.error}</p>
              )}
            </div>

            <button className="btn-ghost text-xs" onClick={() => void remove(job.id)}>
              Fshij
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

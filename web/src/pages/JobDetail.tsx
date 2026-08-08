import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { Spinner, StatusBadge, formatTimestamp, isTerminal } from "../components/ui";

export function JobDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["job", id],
    queryFn: () => api.job(id!),
    enabled: !!id,
    refetchInterval: (query) => (query.state.data && isTerminal(query.state.data.job.status) ? false : 2000),
  });

  if (isLoading) return <Spinner />;
  if (!data) return null;

  const { job, chapters } = data;

  async function remove() {
    if (!confirm("Të fshihet kjo video dhe PDF-ja e saj?")) return;
    await api.deleteJob(id!);
    await queryClient.invalidateQueries({ queryKey: ["jobs"] });
    navigate("/");
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link to="/" className="text-sm text-ink/50 hover:underline">
        &larr; Kthehu
      </Link>

      <div className="card p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold">{job.title ?? job.youtubeUrl}</h1>
            {job.channel && <p className="text-sm text-ink/50">{job.channel}</p>}
          </div>
          <StatusBadge status={job.status} />
        </div>

        {job.status === "failed" && job.error && (
          <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{job.error}</p>
        )}

        {job.status !== "done" && job.status !== "failed" && (
          <p className="mt-3 text-sm text-ink/60">
            Duke punuar — kjo faqe përditësohet automatikisht ndërsa merr titrat, organizon transkriptin dhe
            krijon PDF-në.
          </p>
        )}

        <div className="mt-4 flex gap-2">
          {job.status === "done" && (
            <a href={api.pdfUrl(job.id)} className="btn-primary">
              Shkarko PDF-në
            </a>
          )}
          <button className="btn-danger" onClick={() => void remove()}>
            Fshij
          </button>
        </div>
      </div>

      {job.status === "done" && chapters.length > 0 && (
        <div className="space-y-4">
          {chapters.map((chapter) => (
            <div key={chapter.id} className="card p-5">
              <h2 className="font-semibold">{chapter.title}</h2>
              {chapter.overview && <p className="mt-1 text-sm italic text-ink/50">{chapter.overview}</p>}
              <div className="mt-3 space-y-3">
                {chapter.paragraphs.map((p) => (
                  <p key={p.id} className="text-sm leading-relaxed">
                    <a
                      href={`https://youtu.be/${job.videoId}?t=${Math.floor(p.startTime)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mr-1 font-mono text-xs text-accent-600 no-underline hover:underline"
                    >
                      [{formatTimestamp(p.startTime)}]
                    </a>
                    {p.text}
                  </p>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

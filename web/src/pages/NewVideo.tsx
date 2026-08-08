import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ApiError, api } from "../lib/api";

export function NewVideo() {
  const [url, setUrl] = useState("");
  const [language, setLanguage] = useState("en");
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () => api.createJob(url.trim(), language.trim()),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ["jobs"] });
      navigate(`/videos/${res.job.id}`);
    },
  });

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <h1 className="text-lg font-semibold">Video e re</h1>
      <p className="text-sm text-ink/60">
        Ngjit një link YouTube. Transkripti merret, organizohet në kapituj dhe paragrafë nga IA, dhe krijohet
        një PDF për shkarkim.
      </p>

      <form
        className="card space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
      >
        <div>
          <label className="label" htmlFor="url">
            URL e YouTube
          </label>
          <input
            id="url"
            type="url"
            required
            placeholder="https://www.youtube.com/watch?v=…"
            className="field"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </div>

        <div>
          <label className="label" htmlFor="language">
            Gjuha e titrave
          </label>
          <input
            id="language"
            type="text"
            className="field"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
          />
          <p className="mt-1 text-xs text-ink/40">
            Kalon automatikisht në një gjuhë tjetër nëse kjo gjuhë nuk është e disponueshme për videon.
          </p>
        </div>

        {mutation.isError && (
          <p className="text-sm text-red-600">
            {mutation.error instanceof ApiError && mutation.error.code === "ai_not_configured"
              ? "Asnjë ofrues IA nuk është konfiguruar në server (vendos OPENAI_API_KEY ose ANTHROPIC_API_KEY)."
              : mutation.error instanceof ApiError && mutation.error.code === "not_a_youtube_url"
                ? "Ky nuk duket si një URL YouTube."
                : "Përpunimi nuk mund të fillojë. Provo përsëri."}
          </p>
        )}

        <button type="submit" disabled={mutation.isPending} className="btn-primary w-full">
          {mutation.isPending ? "Duke filluar…" : "Gjenero PDF"}
        </button>
      </form>
    </div>
  );
}

import { useState } from "react";
import { ApiError, api } from "../lib/api";

export function Login({ onSuccess }: { onSuccess: () => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "login") {
        await api.login(email, password);
      } else {
        await api.signup(email, password);
      }
      onSuccess();
    } catch (err) {
      if (err instanceof ApiError && err.code === "signup_disabled") {
        setError("Regjistrimi është i çaktivizuar. Kërkoji pronarit të krijojë një llogari me skriptin create-user.");
      } else if (err instanceof ApiError && err.code === "invalid_credentials") {
        setError("Email ose fjalëkalim i gabuar.");
      } else if (err instanceof ApiError && err.code === "email_taken") {
        setError("Ekziston tashmë një llogari me këtë email.");
      } else {
        setError("Diçka shkoi keq. Provo përsëri.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-sm p-6">
        <h1 className="mb-1 text-lg font-semibold">YT Transcript PDF</h1>
        <p className="mb-6 text-sm text-ink/60">
          {mode === "login" ? "Identifikohu për të vazhduar." : "Krijo një llogari."}
        </p>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="label" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              className="field"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="password">
              Fjalëkalimi
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              className="field"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy ? "Ju lutem prisni…" : mode === "login" ? "Identifikohu" : "Krijo llogari"}
          </button>
        </form>

        <button
          type="button"
          className="mt-4 text-xs text-ink/50 underline underline-offset-2"
          onClick={() => {
            setMode(mode === "login" ? "signup" : "login");
            setError(null);
          }}
        >
          {mode === "login" ? "Nuk ke llogari? Regjistrohu" : "Ke tashmë një llogari? Identifikohu"}
        </button>
      </div>
    </div>
  );
}

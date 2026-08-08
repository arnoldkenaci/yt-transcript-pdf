import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import { ApiError, api } from "./lib/api";
import { Spinner } from "./components/ui";
import { Login } from "./pages/Login";
import { Jobs } from "./pages/Jobs";
import { NewVideo } from "./pages/NewVideo";
import { JobDetail } from "./pages/JobDetail";

export function App() {
  const queryClient = useQueryClient();
  const session = useQuery({
    queryKey: ["me"],
    queryFn: api.me,
    retry: false,
  });

  if (session.isLoading) return <Spinner />;

  if (session.isError) {
    const status = session.error instanceof ApiError ? session.error.status : 0;
    if (status !== 401) console.error(session.error);
    return <Login onSuccess={() => void session.refetch()} />;
  }

  async function logout() {
    await api.logout();
    queryClient.clear();
    void session.refetch();
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-accent-100 bg-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <Link to="/" className="font-semibold">
            YT Transcript PDF
          </Link>
          <div className="flex items-center gap-3 text-sm text-ink/60">
            <span>{session.data?.user.email}</span>
            <button className="hover:underline" onClick={() => void logout()}>
              Dilni
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-6">
        <Routes>
          <Route path="/" element={<Jobs />} />
          <Route path="/new" element={<NewVideo />} />
          <Route path="/videos/:id" element={<JobDetail />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

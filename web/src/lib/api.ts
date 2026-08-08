export type JobStatus = "pending" | "fetching_captions" | "organizing" | "rendering" | "done" | "failed";

export interface VideoJob {
  id: string;
  userId: string;
  youtubeUrl: string;
  videoId: string | null;
  title: string | null;
  channel: string | null;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  language: string;
  status: JobStatus;
  error: string | null;
  pdfPath: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Paragraph {
  id: string;
  chapterId: string;
  order: number;
  startTime: number;
  text: string;
}

export interface Chapter {
  id: string;
  jobId: string;
  order: number;
  title: string;
  overview: string;
  startTime: number;
  endTime: number;
  paragraphs: Paragraph[];
}

export interface User {
  id: string;
  email: string;
}

export const TERMINAL_STATUSES: JobStatus[] = ["done", "failed"];

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public detail?: unknown,
  ) {
    super(code);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: "same-origin",
    headers: init?.body ? { "content-type": "application/json" } : undefined,
    ...init,
  });

  const text = await res.text();
  const payload = text ? (JSON.parse(text) as Record<string, unknown>) : {};

  if (!res.ok) {
    throw new ApiError(res.status, String(payload.error ?? "request_failed"), payload.detail);
  }
  return payload as T;
}

const get = <T,>(path: string) => request<T>(path);
const post = <T,>(path: string, body?: unknown) =>
  request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
const del = <T,>(path: string) => request<T>(path, { method: "DELETE" });

export const api = {
  signup: (email: string, password: string) => post<{ user: User }>("/auth/signup", { email, password }),
  login: (email: string, password: string) => post<{ user: User }>("/auth/login", { email, password }),
  logout: () => post<{ ok: true }>("/auth/logout"),
  me: () => get<{ user: User }>("/auth/me"),

  jobs: () => get<{ jobs: VideoJob[] }>("/videos"),
  job: (id: string) => get<{ job: VideoJob; chapters: Chapter[] }>(`/videos/${id}`),
  createJob: (youtubeUrl: string, language?: string) =>
    post<{ job: VideoJob }>("/videos", { youtubeUrl, language: language || undefined }),
  deleteJob: (id: string) => del<{ ok: true }>(`/videos/${id}`),
  pdfUrl: (id: string) => `/api/videos/${id}/pdf`,
};

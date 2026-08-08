# YT Transcript PDF

Paste a YouTube link, get back a PDF: the video's captions are fetched
directly from YouTube, an LLM organizes them into chapters and paragraphs,
and the result is rendered to a downloadable PDF you can read away from the
video.

The AI is never asked to rewrite the transcript. It only returns chapter
titles and paragraph-break timestamps; the original caption text is grouped
into paragraphs deterministically from those timestamps. That keeps the PDF
source-faithful and keeps the LLM call cheap even for long videos.

Deployed as a static frontend + serverless functions on **Netlify**, backed
by **Supabase** (Postgres + file storage).

---

## Architecture

- **Netlify** hosts the built frontend (`web/dist`) and the API as small,
  standalone serverless functions (`netlify/functions/`) — one function per
  route, native `Request`/`Response`, no Express. Frontend and API share one
  domain, so auth cookies stay same-origin (no CORS).
- Creating a video job (`POST /api/videos`) triggers a **Background
  Function** (`process-video-background.ts`, up to 15 min execution) that
  does the actual work: fetch captions → AI chaptering → render PDF → upload
  to Storage. The frontend polls `GET /api/videos/:id` for status.
- **Supabase Postgres** holds users/jobs/chapters/paragraphs. **Supabase
  Storage** (bucket `pdfs`) holds the rendered PDFs — serverless functions
  have no persistent disk between invocations.
- Captions/metadata come from a direct HTTP fetch of the video's watch page
  (no `yt-dlp` binary — see [Configuration](#configuration) for the
  trade-off). PDF rendering uses `puppeteer-core` +
  `@sparticuz/chromium-min` (a Lambda-compatible Chromium build that fetches
  its binary from a remote pack at cold start, instead of bundling the ~130MB
  browser inline — keeps each function well under Netlify's 50MB limit).

---

## One-time setup

### 1. Supabase project

1. Create a project at [supabase.com](https://supabase.com) (free tier is fine).
2. Create a **Storage** bucket named `pdfs` (private is fine — the app
   always accesses it server-side via the service role key, never a public
   URL).
3. Grab three things from the project settings:
   - **Session Pooler** connection string (Database settings → Connection
     pooling, port `5432`) — used once, to run the schema migration.
   - **Transaction Pooler** connection string (same page, port `6543`) —
     used by the deployed app at runtime.
   - **Project URL** and **service role key** (API settings) — used for
     Storage access.

### 2. Local `.env`

```bash
cp .env.example .env
```

Fill in `SESSION_SECRET`, `DATABASE_URL` (Transaction Pooler string),
`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and at least one of
`OPENAI_API_KEY` / `ANTHROPIC_API_KEY`.

### 3. Create the database schema

Temporarily point `DATABASE_URL` at the **Session Pooler** string (IPv4-
compatible; the Transaction Pooler works too in practice, but Session Pooler
is the documented-safe choice for one-off DDL), then:

```bash
npm install
npm run db:migrate
```

Switch `DATABASE_URL` back to the Transaction Pooler string afterward — that's
what the app should use at runtime.

### 4. Create your account

Signup is disabled by default:

```bash
npm run create-user -- --email you@example.com --password "…"
```

(Or set `ALLOW_SIGNUP=true` to let anyone with access to the app register.)

---

## Local development

```bash
npm run dev
```

This runs `netlify dev`, which serves the frontend and emulates all the
functions (including the background function) locally with the same
`/api/*` routing as production. Netlify's local emulation of background
functions runs them **synchronously**, though — it doesn't reproduce the
real async/202 behavior, so treat that specific piece as unverified until
you test against an actual deployed site.

`npm run dev:web` runs the Vite dev server alone (UI only, no working `/api`
calls) if you just want to iterate on frontend styling.

---

## Deploying

1. Push this repo to GitHub/GitLab and connect it as a new Netlify site (or
   use `netlify deploy` from the CLI).
2. In the Netlify site's environment variables, set everything from
   `.env.example`: `SESSION_SECRET`, `DATABASE_URL` (Transaction Pooler),
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ALLOW_SIGNUP`,
   `OPENAI_API_KEY`/`ANTHROPIC_API_KEY`, etc.
3. Netlify builds via `npm run build` (root `netlify.toml`) and publishes
   `web/dist`, bundling `netlify/functions/*` alongside it.
4. After the first deploy, check the deploy log for function-size warnings
   — `process-video-background` is the one to watch, since it bundles the
   AI SDKs + Postgres driver + Chromium launcher together.

**Known constraint:** the 15-minute Background Function ceiling requires a
Pro-tier (or above) Netlify plan; lower tiers cap background execution
shorter. Confirm this fits before relying on it for long videos.

---

## Configuration

| Variable | Required | Purpose |
|---|---|---|
| `SESSION_SECRET` | production | Signs session cookies. Without it sessions are invalidated on every restart. |
| `DATABASE_URL` | yes | Supabase Postgres connection string — Transaction Pooler (6543) at runtime, Session Pooler (5432) for `db:migrate`. |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | yes | Server-side access to the `pdfs` Storage bucket. Service role key is a privileged secret — never expose it to the frontend. |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | yes (one of) | Organizes transcripts into chapters/paragraphs. |
| `AI_PROVIDER` | no | Force `openai` or `anthropic` when both keys are set. |
| `OPENAI_MODEL` / `ANTHROPIC_MODEL` | no | Override the default model. |
| `CHAPTER_LANGUAGE` | no | Language for AI-written chapter titles/overviews. Defaults to Albanian. Transcript text itself is never translated. |
| `ALLOW_SIGNUP` | no | `true` to allow open self-registration. Defaults to `false`. |
| `DEFAULT_CAPTION_LANGUAGE` | no | Requested caption language when none is specified. Defaults to `en`. |
| `CHROMIUM_PACK_URL` | no | Override the remote Chromium binary pack URL for `@sparticuz/chromium-min`. Defaults to Sparticuz's GitHub release matching the pinned package version. |

**v1 scope:** only videos with existing captions (manual or YouTube
auto-generated) are supported. A video with no captions at all fails with a
clear error — there's no audio-transcription fallback yet.

**Caption fetching trade-off:** captions/metadata are fetched by scraping the
YouTube watch page's embedded player-response JSON directly, rather than
shelling out to `yt-dlp` (a ~15-20MB binary that doesn't fit comfortably in a
serverless function bundle). This is lighter and serverless-friendly, but
more fragile to YouTube changing its page structure than yt-dlp's actively
maintained extraction logic — worth keeping in mind if caption fetching
starts failing broadly.

---

## How it works

1. **`pipeline/youtube.ts`** fetches the video's watch page and extracts the
   embedded `ytInitialPlayerResponse` JSON for metadata and caption track
   URLs, then fetches the chosen track as VTT (preferring a manual track,
   falling back to auto-generated, falling back to whatever language track
   exists).
2. YouTube's auto-captions render as a rolling "karaoke" window where each
   caption cue repeats the previous one's text plus a bit more.
   `pipeline/vtt.ts` collapses that into clean, non-duplicated segments.
3. **One LLM call** (`ai/provider.ts` via `ai/`) looks at the timestamped
   segments and returns chapter titles, one-line overviews, and
   paragraph-break timestamps — never rewritten transcript text. A JSON
   schema plus a repair/validation pass keeps the chapters contiguous and
   paragraph breaks in range even if the model's output isn't perfectly
   clean.
4. **`pipeline/paragraphs.ts`** deterministically buckets the original
   segments into paragraphs based on those break timestamps — pure, AI-free,
   and unit-tested.
5. **`pipeline/render.ts`** builds a styled HTML document (numbered chapters,
   paragraphs, page numbers) and renders it to PDF with headless Chromium —
   `puppeteer-core` + `@sparticuz/chromium-min` when deployed, full
   `puppeteer` locally.
6. **`pipeline/runner.ts`** (`runJob`) orchestrates all of the above,
   updating the job's status at each phase, then uploads the rendered PDF to
   Supabase Storage. Invoked by `process-video-background.ts`.

---

## Where things live

```
netlify/
  functions/       one file per API route (native Request/Response) + the background job processor
  tsconfig.json    type-checks netlify/functions + server/src together
server/
  src/
    pipeline/      caption fetch, VTT parsing, chaptering, paragraph grouping, PDF render, job runner
    ai/            provider-agnostic (OpenAI/Anthropic) chaptering call
    db/            drizzle schema + repositories (Postgres via postgres.js)
    lib/           env loading, session auth, Supabase Storage helpers
    scripts/       create-user, one-off db:migrate
  test/            vitest — vtt parsing and paragraph grouping run against real caption fixtures
web/
  src/
    pages/         Login, Jobs (list), NewVideo, JobDetail
    lib/api.ts     typed fetch wrapper
```

The domain pipeline (`vtt.ts`, `paragraphs.ts`) is pure and covered by tests
run against real downloaded caption files (`server/test/fixtures/`), so
changes to the dedup/grouping logic are checked against actual YouTube output,
not synthetic data.

## Not currently used

`Dockerfile` / `.dockerignore` are left over from before this app moved to
Netlify + Supabase. They're stale (the `CMD` points at `server/dist/src/index.js`,
which no longer exists — the single-process Express entrypoint was replaced
by the standalone Netlify functions) and not maintained as a deployment path
— kept only in case self-hosting via Docker is wanted again later, in which
case they'd need real rework, not just an env var fix.

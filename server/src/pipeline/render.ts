import type { Browser } from "puppeteer-core";
import type { RenderedChapter, VideoMetadata } from "./types.js";

// The chromium-min pack matching the installed @sparticuz/chromium-min
// version (server/package.json) — bump both together. Netlify Functions run
// on x64 Lambda (confirmed via process.arch); packs for v141+ are split by
// architecture, unlike the single generic .tar older releases shipped.
// Override via env if self-hosting the pack instead of using Sparticuz's
// GitHub release.
const DEFAULT_CHROMIUM_PACK_URL =
  "https://github.com/Sparticuz/chromium/releases/download/v149.0.0/chromium-v149.0.0-pack.x64.tar";

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatTimestamp(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function buildHtml(metadata: VideoMetadata, chapters: RenderedChapter[]): string {
  const chapterHtml = chapters
    .map((chapter, i) => {
      const paragraphHtml = chapter.paragraphs
        .map((p) => `<p class="paragraph">${escapeHtml(p.text)}</p>`)
        .join("\n");

      return `
      <section class="chapter">
        <div class="chapter-number">${String(i + 1).padStart(2, "0")}</div>
        <h2>${escapeHtml(chapter.title)}</h2>
        ${chapter.overview ? `<p class="overview">${escapeHtml(chapter.overview)}</p>` : ""}
        ${paragraphHtml}
      </section>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="sq">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(metadata.title)}</title>
<style>
  body {
    font-family: "Georgia", "Times New Roman", serif;
    color: #232019;
    line-height: 1.7;
    font-size: 12pt;
  }
  .cover {
    min-height: 75vh;
    display: flex;
    flex-direction: column;
    justify-content: center;
    page-break-after: always;
  }
  .cover h1 { font-size: 26pt; line-height: 1.25; margin-bottom: 10pt; }
  .cover .meta { color: #6b665e; font-size: 10.5pt; }
  .chapter { margin-bottom: 28pt; page-break-inside: avoid; }
  .chapter-number {
    font-family: "Helvetica", "Arial", sans-serif;
    font-size: 9pt;
    letter-spacing: 0.1em;
    color: #b0a99d;
    margin-bottom: 2pt;
  }
  .chapter h2 {
    font-size: 16pt;
    margin: 0 0 8pt;
    padding-bottom: 6pt;
    border-bottom: 1px solid #e4dfd6;
  }
  .overview { font-style: italic; color: #6b665e; margin: 0 0 12pt; }
  .paragraph { margin: 0 0 12pt; text-align: left; }
</style>
</head>
<body>
  <div class="cover">
    <h1>${escapeHtml(metadata.title)}</h1>
    <div class="meta">${escapeHtml(metadata.channel)} &middot; ${formatTimestamp(metadata.durationSeconds)} &middot; youtu.be/${metadata.videoId}</div>
  </div>
  ${chapterHtml}
</body>
</html>`;
}

const FOOTER_TEMPLATE = `
  <div style="width:100%; font-family: Helvetica, Arial, sans-serif; font-size:8pt; color:#a39c8f; text-align:center;">
    <span class="pageNumber"></span> / <span class="totalPages"></span>
  </div>`;

/**
 * NETLIFY=true is a build-time-only variable — Netlify docs confirm it (and
 * everything else except URL) is unset in the actual function runtime, so
 * this always fell through to the local-dev branch in production, crashing
 * with "Could not find Chrome" since the full puppeteer package isn't
 * bundled there. AWS_LAMBDA_FUNCTION_NAME is an implementation detail
 * Netlify could change, but it's confirmed present at runtime (Netlify
 * Functions currently run on Lambda) and there's no documented alternative.
 */
async function launchBrowser(): Promise<Browser> {
  if (process.env.AWS_LAMBDA_FUNCTION_NAME) {
    const [{ default: puppeteer }, { default: chromium }] = await Promise.all([
      import("puppeteer-core"),
      import("@sparticuz/chromium-min"),
    ]);
    const packUrl = process.env.CHROMIUM_PACK_URL || DEFAULT_CHROMIUM_PACK_URL;
    // v149's chromium-min dropped defaultViewport/headless from its exported
    // API (only args/executablePath remain) — headless is set directly.
    return puppeteer.launch({
      args: chromium.args,
      executablePath: await chromium.executablePath(packUrl),
      headless: true,
    });
  }

  // Local dev only — full `puppeteer` (bundled Chromium download), imported
  // dynamically so it never ends up in the deployed function's bundle graph.
  const { default: puppeteer } = await import("puppeteer");
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
  });
  return browser as unknown as Browser;
}

export async function renderPdf(metadata: VideoMetadata, chapters: RenderedChapter[], outputPath: string): Promise<void> {
  const html = buildHtml(metadata, chapters);
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    await page.pdf({
      path: outputPath,
      format: "A4",
      printBackground: true,
      margin: { top: "22mm", bottom: "18mm", left: "20mm", right: "20mm" },
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate: FOOTER_TEMPLATE,
    });
  } finally {
    await browser.close();
  }
}

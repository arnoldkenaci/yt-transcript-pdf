import { index, integer, pgTable, real, text, timestamp } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
});

export const videoJobs = pgTable(
  "video_jobs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    youtubeUrl: text("youtube_url").notNull(),
    videoId: text("video_id"),
    title: text("title"),
    channel: text("channel"),
    durationSeconds: real("duration_seconds"),
    thumbnailUrl: text("thumbnail_url"),
    language: text("language").notNull().default("en"),
    status: text("status", {
      enum: ["pending", "fetching_captions", "organizing", "rendering", "done", "failed"],
    })
      .notNull()
      .default("pending"),
    error: text("error"),
    pdfPath: text("pdf_path"),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (t) => ({
    userIdx: index("video_jobs_user_idx").on(t.userId),
    statusIdx: index("video_jobs_status_idx").on(t.status),
  }),
);

export const chapters = pgTable(
  "chapters",
  {
    id: text("id").primaryKey(),
    jobId: text("job_id").notNull(),
    order: integer("order").notNull(),
    title: text("title").notNull(),
    overview: text("overview").notNull().default(""),
    startTime: real("start_time").notNull(),
    endTime: real("end_time").notNull(),
  },
  (t) => ({
    jobIdx: index("chapters_job_idx").on(t.jobId),
  }),
);

export const paragraphs = pgTable(
  "paragraphs",
  {
    id: text("id").primaryKey(),
    chapterId: text("chapter_id").notNull(),
    order: integer("order").notNull(),
    startTime: real("start_time").notNull(),
    text: text("text").notNull(),
  },
  (t) => ({
    chapterIdx: index("paragraphs_chapter_idx").on(t.chapterId),
  }),
);

export type UserRow = typeof users.$inferSelect;
export type VideoJobRow = typeof videoJobs.$inferSelect;
export type ChapterRow = typeof chapters.$inferSelect;
export type ParagraphRow = typeof paragraphs.$inferSelect;

import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import type { DB } from "./index.js";
import { chapters, paragraphs, users, videoJobs } from "./schema.js";
import type { ChapterRow, ParagraphRow, UserRow, VideoJobRow } from "./schema.js";

export class UserRepo {
  constructor(private db: DB) {}

  async findByEmail(email: string): Promise<UserRow | undefined> {
    const rows = await this.db.select().from(users).where(eq(users.email, email.toLowerCase()));
    return rows[0];
  }

  async findById(id: string): Promise<UserRow | undefined> {
    const rows = await this.db.select().from(users).where(eq(users.id, id));
    return rows[0];
  }

  async count(): Promise<number> {
    const rows = await this.db.select().from(users);
    return rows.length;
  }

  async create(input: { email: string; passwordHash: string }): Promise<UserRow> {
    const row: UserRow = {
      id: randomUUID(),
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
      createdAt: new Date(),
    };
    await this.db.insert(users).values(row);
    return row;
  }
}

export type VideoJobStatus = VideoJobRow["status"];

export class VideoJobRepo {
  constructor(private db: DB) {}

  async create(input: { userId: string; youtubeUrl: string; language: string }): Promise<VideoJobRow> {
    const row: VideoJobRow = {
      id: randomUUID(),
      userId: input.userId,
      youtubeUrl: input.youtubeUrl,
      videoId: null,
      title: null,
      channel: null,
      durationSeconds: null,
      thumbnailUrl: null,
      language: input.language,
      status: "pending",
      error: null,
      pdfPath: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    await this.db.insert(videoJobs).values(row);
    return row;
  }

  async listForUser(userId: string): Promise<VideoJobRow[]> {
    return this.db.select().from(videoJobs).where(eq(videoJobs.userId, userId)).orderBy(desc(videoJobs.createdAt));
  }

  async findForUser(id: string, userId: string): Promise<VideoJobRow | undefined> {
    const rows = await this.db
      .select()
      .from(videoJobs)
      .where(and(eq(videoJobs.id, id), eq(videoJobs.userId, userId)));
    return rows[0];
  }

  /** Unscoped lookup for the pipeline runner, which already has the job id in hand. */
  async findById(id: string): Promise<VideoJobRow | undefined> {
    const rows = await this.db.select().from(videoJobs).where(eq(videoJobs.id, id));
    return rows[0];
  }

  async update(id: string, patch: Partial<Omit<VideoJobRow, "id" | "userId" | "createdAt">>): Promise<void> {
    await this.db
      .update(videoJobs)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(videoJobs.id, id));
  }

  async delete(id: string, userId: string): Promise<void> {
    await this.db.delete(chapters).where(eq(chapters.jobId, id));
    await this.db.delete(videoJobs).where(and(eq(videoJobs.id, id), eq(videoJobs.userId, userId)));
  }
}

export interface ChapterInput {
  order: number;
  title: string;
  overview: string;
  startTime: number;
  endTime: number;
  paragraphs: Array<{ order: number; startTime: number; text: string }>;
}

export class ChapterRepo {
  constructor(private db: DB) {}

  async replaceForJob(jobId: string, input: ChapterInput[]): Promise<void> {
    const existing = await this.db.select().from(chapters).where(eq(chapters.jobId, jobId));
    for (const ch of existing) {
      await this.db.delete(paragraphs).where(eq(paragraphs.chapterId, ch.id));
    }
    await this.db.delete(chapters).where(eq(chapters.jobId, jobId));

    for (const ch of input) {
      const chapterId = randomUUID();
      await this.db.insert(chapters).values({
        id: chapterId,
        jobId,
        order: ch.order,
        title: ch.title,
        overview: ch.overview,
        startTime: ch.startTime,
        endTime: ch.endTime,
      });

      for (const p of ch.paragraphs) {
        await this.db.insert(paragraphs).values({
          id: randomUUID(),
          chapterId,
          order: p.order,
          startTime: p.startTime,
          text: p.text,
        });
      }
    }
  }

  async listForJob(jobId: string): Promise<Array<ChapterRow & { paragraphs: ParagraphRow[] }>> {
    const chapterRows = await this.db.select().from(chapters).where(eq(chapters.jobId, jobId)).orderBy(chapters.order);

    return Promise.all(
      chapterRows.map(async (ch) => ({
        ...ch,
        paragraphs: await this.db
          .select()
          .from(paragraphs)
          .where(eq(paragraphs.chapterId, ch.id))
          .orderBy(paragraphs.order),
      })),
    );
  }
}

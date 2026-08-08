import { z } from "zod";
import { createDb } from "../../server/src/db/index.js";
import { UserRepo } from "../../server/src/db/repositories.js";
import { hashPassword, sessionCookieHeader } from "../../server/src/lib/auth.js";
import { asyncHandler, fail, json } from "./_shared.js";

// Module scope: created once per cold start, reused across warm invocations.
const { db } = createDb();
const users = new UserRepo(db);

const emailSchema = z.string().trim().toLowerCase().email();
const passwordSchema = z.string().min(8).max(200);
const bodySchema = z.object({ email: emailSchema, password: passwordSchema });

export default asyncHandler(async (req) => {
  if (req.method !== "POST") return fail(405, "method_not_allowed");
  if (process.env.ALLOW_SIGNUP !== "true") return fail(403, "signup_disabled");

  const raw = await req.json().catch(() => undefined);
  const body = bodySchema.safeParse(raw);
  if (!body.success) return fail(400, "invalid_request", body.error.flatten());

  if (await users.findByEmail(body.data.email)) return fail(409, "email_taken");

  const user = await users.create({
    email: body.data.email,
    passwordHash: await hashPassword(body.data.password),
  });
  return json(201, { user: { id: user.id, email: user.email } }, { "set-cookie": sessionCookieHeader(user.id) });
});

import { z } from "zod";
import { createDb } from "../../server/src/db/index.js";
import { UserRepo } from "../../server/src/db/repositories.js";
import { sessionCookieHeader, verifyLogin } from "../../server/src/lib/auth.js";
import { asyncHandler, fail, json } from "./_shared.js";

const { db } = createDb();
const users = new UserRepo(db);

const bodySchema = z.object({ email: z.string().min(1), password: z.string().min(1) });

export default asyncHandler(async (req) => {
  if (req.method !== "POST") return fail(405, "method_not_allowed");

  const raw = await req.json().catch(() => undefined);
  const body = bodySchema.safeParse(raw);
  if (!body.success) return fail(400, "invalid_request", body.error.flatten());

  const result = await verifyLogin(users, body.data.email, body.data.password);
  if (!result) return fail(401, "invalid_credentials");

  const user = await users.findById(result.userId);
  if (!user) return fail(401, "invalid_credentials");

  return json(200, { user: { id: user.id, email: user.email } }, { "set-cookie": sessionCookieHeader(user.id) });
});

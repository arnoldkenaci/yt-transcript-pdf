import { createDb } from "../../server/src/db/index.js";
import { UserRepo } from "../../server/src/db/repositories.js";
import { requireAuth } from "../../server/src/lib/auth.js";
import { asyncHandler, fail, json } from "./_shared.js";

const { db } = createDb();
const users = new UserRepo(db);

export default asyncHandler(async (req) => {
  if (req.method !== "GET") return fail(405, "method_not_allowed");

  const userId = requireAuth(req);
  if (!userId) return fail(401, "not_authenticated");

  const user = await users.findById(userId);
  if (!user) return fail(401, "not_authenticated");

  return json(200, { user: { id: user.id, email: user.email } });
});

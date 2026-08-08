import { clearSessionCookieHeader } from "../../server/src/lib/auth.js";
import { asyncHandler, fail, json } from "./_shared.js";

export default asyncHandler(async (req) => {
  if (req.method !== "POST") return fail(405, "method_not_allowed");
  return json(200, { ok: true }, { "set-cookie": clearSessionCookieHeader() });
});

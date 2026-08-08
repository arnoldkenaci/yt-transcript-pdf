import "../lib/env.js";
import { createDb } from "../db/index.js";
import { UserRepo } from "../db/repositories.js";
import { hashPassword } from "../lib/auth.js";

/**
 * Create a login manually, for when ALLOW_SIGNUP=false (the default).
 * Usage: npm run create-user -- --email you@example.com --password "…"
 */
async function main() {
  const args = process.argv.slice(2);
  const get = (flag: string): string | undefined => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };

  const email = get("--email");
  const password = get("--password");

  if (!email || !password) {
    console.error("Usage: create-user --email <email> --password <password>");
    process.exitCode = 1;
    return;
  }
  if (password.length < 8) {
    console.error("Password must be at least 8 characters.");
    process.exitCode = 1;
    return;
  }

  const { db, sql } = createDb();
  const users = new UserRepo(db);

  try {
    if (await users.findByEmail(email)) {
      console.error(`A user with email ${email} already exists.`);
      process.exitCode = 1;
      return;
    }

    const user = await users.create({ email, passwordHash: await hashPassword(password) });
    console.log(`Created user ${user.email} (${user.id})`);
  } finally {
    await sql.end();
  }
}

main();

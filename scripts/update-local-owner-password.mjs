import { readFileSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { randomBytes, pbkdf2Sync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const config = Object.fromEntries(readFileSync(".dev.vars", "utf8").split(/\r?\n/).filter(Boolean).map((line) => {
  const separator = line.indexOf("=");
  return [line.slice(0, separator), line.slice(separator + 1)];
}));
const password = config.VEX_ACCOUNT_PASSWORD;
if (!password || password.length < 6) throw new Error("Set VEX_ACCOUNT_PASSWORD in .dev.vars first.");
const ownerId = config.VEX_OWNER_ACCOUNT_ID;
const databaseDir = resolve(".wrangler/state/v3/d1/miniflare-D1DatabaseObject");
const files = readdirSync(databaseDir).filter((name) => name.endsWith(".sqlite") && name !== "metadata.sqlite");
if (!ownerId || !/^[\da-f-]{36}$/i.test(ownerId) || files.length !== 1) throw new Error("Run `npm run setup:local` first.");

const db = new DatabaseSync(join(databaseDir, files[0]));
db.exec("PRAGMA busy_timeout = 10000; PRAGMA foreign_keys = ON; BEGIN IMMEDIATE;");
try {
  const owner = db.prepare("SELECT id, username_key FROM accounts WHERE id = ?").get(ownerId);
  if (!owner || owner.username_key !== "vex") throw new Error("The pinned vex owner account was not found.");
  const salt = randomBytes(16);
  const digest = pbkdf2Sync(password, salt, 310_000, 32, "sha256");
  const passwordHash = `pbkdf2-sha256$310000$${salt.toString("base64url")}$${digest.toString("base64url")}`;
  db.prepare("UPDATE accounts SET password_hash = ?, updated_at = ? WHERE id = ?").run(passwordHash, new Date().toISOString(), ownerId);
  db.prepare("DELETE FROM sessions WHERE account_id = ?").run(ownerId);
  db.prepare("DELETE FROM admin_unlock_attempts WHERE account_id = ?").run(ownerId);
  db.exec("COMMIT;");
  console.log("Updated vex password hash and revoked active sessions.");
} catch (error) {
  db.exec("ROLLBACK;");
  throw error;
} finally {
  db.close();
}

import { readFileSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { randomBytes, pbkdf2Sync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const vars = Object.fromEntries(readFileSync(".dev.vars", "utf8").split(/\r?\n/).filter(Boolean).map((line) => {
  const separator = line.indexOf("=");
  return [line.slice(0, separator), line.slice(separator + 1)];
}));
const password = vars.VEX_ACCOUNT_PASSWORD;
if (!password || password.length < 6) throw new Error("Set VEX_ACCOUNT_PASSWORD in the ignored .dev.vars file first.");
const ownerId = vars.VEX_OWNER_ACCOUNT_ID;
if (!ownerId || !/^[\da-f-]{36}$/i.test(ownerId)) throw new Error("Set a valid VEX_OWNER_ACCOUNT_ID in the ignored .dev.vars file first.");
const databaseDir = resolve(".wrangler/state/v3/d1/miniflare-D1DatabaseObject");
const databaseFiles = readdirSync(databaseDir).filter((name) => name.endsWith(".sqlite") && name !== "metadata.sqlite");
if (databaseFiles.length !== 1) throw new Error("Run `npm run db:migrate` first so the local D1 database exists.");

const db = new DatabaseSync(join(databaseDir, databaseFiles[0]));
db.exec("PRAGMA busy_timeout = 10000; PRAGMA foreign_keys = ON;");
const byLogin = db.prepare("SELECT id, username_key FROM accounts WHERE username_key = ?").get("vex");
const byId = db.prepare("SELECT id, username_key FROM accounts WHERE id = ?").get(ownerId);
if (byLogin && byLogin.id !== ownerId) throw new Error(`A vex login already exists with a different ID (${byLogin.id}). Set VEX_OWNER_ACCOUNT_ID to that account ID before migration and setup.`);
if (byId && byId.username_key !== "vex") throw new Error("The pinned owner ID is already used by a different login.");

const now = new Date().toISOString();
if (byLogin) {
  db.prepare("UPDATE accounts SET role = 'owner', updated_at = ? WHERE id = ?").run(now, ownerId);
  console.log("Pinned vex account found; its password and existing balance were preserved.");
} else {
  const iterations = 310_000;
  const salt = randomBytes(16);
  const digest = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const passwordHash = `pbkdf2-sha256$${iterations}$${salt.toString("base64url")}$${digest.toString("base64url")}`;
  const game = JSON.stringify({ balance: "1500", inventory: [], xp: 0, clicks: 0, earned: "1500", casesOpened: 0, upgradesWon: 0, upgradesTotal: 0, sold: 0, soundEnabled: true, upgradeChance: 20, fastUpgrade: false, pending: null });
  db.prepare(`INSERT INTO accounts (id, username, username_key, password_hash, role, balance_decimal, game_json, created_at, updated_at)
    VALUES (?, 'vex', 'vex', ?, 'owner', '1500', ?, ?, ?)`)
    .run(ownerId, passwordHash, game, now, now);
  console.log(`Created local owner account vex (${ownerId}) with 1500 FC. Its login password is configured in .dev.vars.`);
}
db.close();

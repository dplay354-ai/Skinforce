CREATE TABLE IF NOT EXISTS admin_unlock_attempts (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  failures INTEGER NOT NULL DEFAULT 0 CHECK (failures BETWEEN 0 AND 5),
  locked_until TEXT
);

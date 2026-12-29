-- Email/password accounts registered through the app. Firebase Authentication
-- owns the credential; this table mirrors the profile and enforces uniqueness
-- of email and phone at the database level.
CREATE TABLE IF NOT EXISTS app_accounts (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS app_accounts_email ON app_accounts(email);
CREATE INDEX IF NOT EXISTS app_accounts_phone ON app_accounts(phone);
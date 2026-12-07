ALTER TABLE accounts
  ADD COLUMN email_verified_at TIMESTAMPTZ,
  ADD COLUMN auth_version INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN verified_42_role TEXT;

ALTER TABLE accounts
  ADD CONSTRAINT accounts_verified_42_role_check
  CHECK (verified_42_role IS NULL OR verified_42_role IN ('student', 'staff'));

CREATE TABLE account_action_tokens (
  token_hash BYTEA PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX account_action_tokens_account_purpose_idx
  ON account_action_tokens (account_id, purpose, created_at DESC);

CREATE TABLE account_deletion_tombstones (
  account_id INTEGER PRIMARY KEY,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

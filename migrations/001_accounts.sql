CREATE TABLE accounts (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username TEXT NOT NULL,
  email TEXT,
  display_name TEXT NOT NULL,
  password_salt BYTEA,
  password_hash BYTEA,
  address TEXT,
  phone TEXT,
  intra_id BIGINT UNIQUE,
  intra_login TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT accounts_username_format CHECK (username ~ '^[A-Za-z0-9_-]{1,50}$'),
  CONSTRAINT accounts_password_pair CHECK ((password_salt IS NULL) = (password_hash IS NULL)),
  CONSTRAINT accounts_login_method CHECK (email IS NOT NULL OR intra_id IS NOT NULL)
);

CREATE UNIQUE INDEX accounts_username_lower_unique ON accounts (lower(username));
CREATE UNIQUE INDEX accounts_email_lower_unique ON accounts (lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX accounts_intra_login_lower_unique ON accounts (lower(intra_login)) WHERE intra_login IS NOT NULL;

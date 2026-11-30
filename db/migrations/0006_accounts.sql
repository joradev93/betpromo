-- S10d: one operator account, its sessions, onboarding extras. One operator per installation,
-- so none of these tables carries a workspace id.

CREATE TABLE users (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,         -- scrypt: "scrypt$N$r$p$salt$hash", base64
  created_at timestamptz NOT NULL
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,         -- sha256 of the cookie token; the token itself is never stored
  user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);

ALTER TABLE workspace ADD COLUMN region text;          -- NULL on rows from before S10d

CREATE TABLE own_sources (
  id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('website', 'document')),
  ref text NOT NULL,                    -- the URL, or the stored file name under the uploads dir
  name text NOT NULL,                   -- what the operator sees: the URL or the original file name
  size_bytes integer,                   -- documents only
  added_at timestamptz NOT NULL
);

-- The page a competitor is learned from, and the last failed attempt. The worker's
-- scan_targets stays unchanged (it reads manifests, not URLs).
CREATE TABLE competitor_learning (
  competitor_id text PRIMARY KEY REFERENCES scan_targets (competitor_id) ON DELETE CASCADE,
  url text NOT NULL,                    -- the promotions-page URL as the operator gave it
  last_failure text,                    -- plain-language reason; NULL when none or after success
  last_attempt_at timestamptz
);

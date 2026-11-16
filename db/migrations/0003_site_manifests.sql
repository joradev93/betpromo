-- S07 site manifests (owner decision D8, 2026-11-16): how one competitor site is read, learned
-- once by the extension and replayed server-side (decision 34). One row per domain, so a domain
-- learned for one customer is "ready to scan" for the next (decision 6).
CREATE TABLE site_manifests (
  domain text PRIMARY KEY,
  version integer NOT NULL,
  manifest jsonb NOT NULL,
  learned_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

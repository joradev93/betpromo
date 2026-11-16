-- S08 worker: what is scanned, how each resource is doing, the nightly job queue and the record
-- of every run (docs/phases/S08-fetcher.md). The site manifests themselves are S07
-- (0003_site_manifests.sql); this file never stores a manifest.

-- One row per monitored competitor. Only the operator's active verticals are read
-- (CLAUDE.md rule 8). Egress is per competitor (gate G6); only {"kind":"direct"} exists today.
CREATE TABLE scan_targets (
  competitor_id text PRIMARY KEY,
  domain text NOT NULL,
  active_verticals jsonb NOT NULL,
  egress jsonb NOT NULL DEFAULT '{"kind":"direct"}',
  enabled boolean NOT NULL DEFAULT true
);

-- Health of one resource of a site manifest: a list ("list:<id>") or the item pages it leads
-- to ("item:<id>"). A tier verdict is revocable: a resource that fails at its tier is demoted and
-- the override is kept until a newer reconnaissance (manifest_learned_at) replaces the manifest.
CREATE TABLE resource_health (
  domain text NOT NULL,
  resource_id text NOT NULL,
  state text NOT NULL CHECK (state IN ('working', 'stale', 'needs_browser')),
  tier_override text CHECK (tier_override IN ('ssr', 'endpoint', 'browser')),
  manifest_learned_at timestamptz NOT NULL,
  consecutive_failures integer NOT NULL CHECK (consecutive_failures >= 0),
  last_ok_at timestamptz,
  last_error text,
  PRIMARY KEY (domain, resource_id)
);

-- The nightly queue: one job per competitor per night, started no earlier than run_after so the
-- night's requests are spread over the window, never fired as one burst.
CREATE TABLE scan_jobs (
  id bigserial PRIMARY KEY,
  competitor_id text NOT NULL,
  night date NOT NULL,
  run_after timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('queued', 'running', 'done', 'failed')),
  claimed_at timestamptz,
  error text,
  UNIQUE (competitor_id, night)
);
CREATE INDEX scan_jobs_due ON scan_jobs (status, run_after);

-- One row per scan of one competitor: completeness and the per-resource report (S08b measures
-- the completeness metric and the tier-refusal rate from these rows).
CREATE TABLE scan_runs (
  id bigserial PRIMARY KEY,
  competitor_id text NOT NULL,
  night date NOT NULL,
  started_at timestamptz NOT NULL,
  finished_at timestamptz NOT NULL,
  complete boolean NOT NULL,
  report jsonb NOT NULL
);
CREATE INDEX scan_runs_competitor ON scan_runs (competitor_id, night);

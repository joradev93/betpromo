-- S10b data screens: the operator's workspace, its own promotions, the changes found by the
-- nightly scan (with the operator's decision) and the compliance result per own promotion.
-- Compliance results exist for the operator's own promotions only (decision "Compliance scope",
-- 2026-11-27); competitor promotions never get a row here.

-- One workspace per installation (no accounts yet). The CHECK keeps it to a single row.
CREATE TABLE workspace (
  id text PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  name text NOT NULL,
  website text,
  products jsonb NOT NULL,
  jurisdictions jsonb NOT NULL,
  competitor_limit integer NOT NULL DEFAULT 3 CHECK (competitor_limit > 0),
  created_at timestamptz NOT NULL
);

CREATE TABLE own_promotions (
  id text PRIMARY KEY,
  source text NOT NULL CHECK (source IN ('website', 'document')),
  source_ref text NOT NULL,
  promotion jsonb NOT NULL,
  added_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE promotion_changes (
  id bigserial PRIMARY KEY,
  competitor_id text NOT NULL,
  scan_run_id bigint NOT NULL REFERENCES scan_runs (id),
  night date NOT NULL,
  promotion_id text NOT NULL,
  name text NOT NULL,
  diff jsonb NOT NULL,
  provisional jsonb,
  decision text CHECK (decision IN ('confirmed', 'rejected')),
  recorded_at timestamptz NOT NULL
);

CREATE INDEX promotion_changes_competitor_recorded_idx
  ON promotion_changes (competitor_id, recorded_at);

CREATE TABLE compliance_results (
  promotion_id text PRIMARY KEY REFERENCES own_promotions (id) ON DELETE CASCADE,
  observed_on date NOT NULL,
  ruleset_version text NOT NULL,
  jurisdictions jsonb NOT NULL,
  report jsonb NOT NULL,
  checked_at timestamptz NOT NULL
);

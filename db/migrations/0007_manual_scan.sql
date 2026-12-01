CREATE TABLE manual_scans (
  id bigserial PRIMARY KEY,
  status text NOT NULL CHECK (status IN ('learning','queued','running','done','stopped','failed')),
  created_at timestamptz NOT NULL,
  started_at timestamptz,               -- worker claim
  claimed_by text,                      -- '<worker>:<pid>' of the worker that claimed it (dead-worker check)
  finished_at timestamptz,
  stop_requested boolean NOT NULL DEFAULT false,
  limits jsonb NOT NULL,                -- {run_usd, month_usd, model_calls} at start
  spent_usd numeric(10,4) NOT NULL DEFAULT 0,
  model_calls integer NOT NULL DEFAULT 0,
  end_reason text,                      -- reason code for stopped / failed (words live in the web app)
  driver_tab text,                      -- the browser tab that drives learning (one tab only)
  driver_seen_at timestamptz
);
CREATE UNIQUE INDEX manual_scans_one_active ON manual_scans ((true))
  WHERE status IN ('learning','queued','running');

-- One row per source in the run, in reading order.
CREATE TABLE manual_scan_items (
  run_id bigint NOT NULL REFERENCES manual_scans (id) ON DELETE CASCADE,
  item_key text NOT NULL,               -- 'own-website' | 'doc:<own_sources.id>' | 'competitor:<id>' | 'compliance' | 'comparison'
  position integer NOT NULL,
  learn boolean NOT NULL,               -- the site is learned in this run
  PRIMARY KEY (run_id, item_key)
);

CREATE TABLE manual_scan_steps (
  id bigserial PRIMARY KEY,
  run_id bigint NOT NULL REFERENCES manual_scans (id) ON DELETE CASCADE,
  item_key text NOT NULL,
  phase text NOT NULL CHECK (phase IN ('learn','read','check')),
  kind text NOT NULL,                   -- an event kind of §6.4, or 'recon_line'
  data jsonb NOT NULL,
  state text NOT NULL CHECK (state IN ('in_progress','done','skipped','failed')),
  at timestamptz NOT NULL
);
CREATE INDEX manual_scan_steps_run ON manual_scan_steps (run_id, id);

CREATE TABLE worker_heartbeat (
  worker text PRIMARY KEY,              -- one row per worker process name
  pid integer NOT NULL,
  seen_at timestamptz NOT NULL
);

-- Which manual run wrote a competitor scan; NULL for night runs. S08b measures nights only.
ALTER TABLE scan_runs ADD COLUMN manual_scan_id bigint REFERENCES manual_scans (id);

ALTER TABLE own_sources
  ADD COLUMN last_failure text,         -- website learning, as competitor_learning
  ADD COLUMN last_attempt_at timestamptz,
  ADD COLUMN read_at timestamptz,       -- documents: read successfully
  ADD COLUMN read_sha256 text;

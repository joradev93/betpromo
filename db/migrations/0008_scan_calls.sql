-- Manual scan diagnosis (owner requests, 2026-12-01). Worker only: the web app never reads these.

-- Every model call of a manual run: what the API reported and what the budget guard counted, so
-- the run's spend can be compared with the provider's console call by call.
CREATE TABLE manual_scan_calls (
  id bigserial PRIMARY KEY,
  run_id bigint NOT NULL REFERENCES manual_scans (id) ON DELETE CASCADE,
  item_key text NOT NULL,               -- the source being read when the call was made
  at timestamptz NOT NULL,
  model text NOT NULL,                  -- the answering model, or the requested one without a reply
  input_tokens integer,                 -- usage as the API reported it; NULL when it reported none
  output_tokens integer,
  cache_read_tokens integer,
  cache_write_tokens integer,
  cost_usd numeric(10,6) NOT NULL,      -- what the guard counted for this call
  worst_case boolean NOT NULL,          -- counted at its worst case (a failure without usage or status)
  status integer,                       -- HTTP status of an error answer
  error text                            -- the error of a failed call
);
CREATE INDEX manual_scan_calls_run ON manual_scan_calls (run_id, id);

-- Why a page of a manual run was not read, in the fetcher's or parser's words. Steps keep codes
-- only (the page shows words from the web app); this keeps the reason for diagnosis.
CREATE TABLE manual_scan_failures (
  id bigserial PRIMARY KEY,
  run_id bigint NOT NULL REFERENCES manual_scans (id) ON DELETE CASCADE,
  item_key text NOT NULL,
  page_index integer NOT NULL,          -- the page's number in the source's reading order, from 1
  failure text NOT NULL,                -- the step's code: unreadable | redirected | parse_failed | not_sure
  reason text NOT NULL,
  at timestamptz NOT NULL
);
CREATE INDEX manual_scan_failures_run ON manual_scan_failures (run_id, id);

-- Real AI chat (S10g, design 2026-12-01). The chat messages keep what the model did in a turn
-- (steps, reasoning summary, drafted values, notices) beside the reply text. Existing rows are
-- complete turns. ai_calls records every model call of the chat so the day and month spending
-- limits can be enforced and shown, apart from the scan limit.

ALTER TABLE generation_chat_messages
  ADD COLUMN steps jsonb,
  ADD COLUMN thinking text,
  ADD COLUMN drafts jsonb,
  ADD COLUMN notices jsonb,
  ADD COLUMN status text NOT NULL DEFAULT 'complete'
    CHECK (status IN ('complete', 'stopped', 'failed')),
  ADD COLUMN model text;

CREATE TABLE ai_calls (
  id bigserial PRIMARY KEY,
  feature text NOT NULL CHECK (feature = 'generation_chat'),
  -- Kept when the promotion is deleted: the spending stays counted.
  promotion_id bigint REFERENCES generated_promotions (id) ON DELETE SET NULL,
  at timestamptz NOT NULL,
  model text NOT NULL,
  -- reserved: the worst-case cost held before the call; settled: the real cost after it.
  state text NOT NULL CHECK (state IN ('reserved', 'settled')),
  input_tokens integer,
  output_tokens integer,
  cache_read_tokens integer,
  cache_write_tokens integer,
  cost_usd numeric(10, 6) NOT NULL,
  -- True when the cost is the worst-case estimate, not a measured one.
  worst_case boolean NOT NULL,
  status integer,
  error text
);

CREATE INDEX ai_calls_feature_at_idx ON ai_calls (feature, at);

-- S09 generation and scoped chat (docs/phases/S09-generation.md; decisions 31, 32; design doc
-- 2026-12-01, Part 2). A batch is one click of "Generate promotions"; each generated promotion is a
-- ParsedPromotion with the reason behind every value stored beside it, never inside it.

CREATE TABLE generation_batches (
  id bigserial PRIMARY KEY,
  -- {count, verticals, stance}: the settings row the batch was generated with.
  settings jsonb NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE TABLE generated_promotions (
  id bigserial PRIMARY KEY,
  batch_id bigint NOT NULL REFERENCES generation_batches (id) ON DELETE CASCADE,
  -- Its order in the batch.
  position integer NOT NULL CHECK (position >= 0),
  -- Why it was proposed: {kind: gap | common | starter, vertical, row, form, covered_by}.
  origin jsonb NOT NULL,
  -- The ParsedPromotion. Changed only by a structured patch (decision 32).
  promotion jsonb NOT NULL,
  -- One reason per set value: the competitor values and the stance rule, or the chat edit.
  reasons jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  -- Bumped by every chat edit. A chat turn is interpreted without holding the row, then written
  -- only if the version is still the one it read, so a concurrent edit is never lost.
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  UNIQUE (batch_id, position)
);

-- Compliance results of generated promotions, apart from compliance_results (own promotions), so
-- the own-promotion queries do not change. Same columns, same staleness rule.
CREATE TABLE generated_compliance_results (
  promotion_id bigint PRIMARY KEY REFERENCES generated_promotions (id) ON DELETE CASCADE,
  observed_on date NOT NULL,
  ruleset_version text NOT NULL,
  jurisdictions jsonb NOT NULL,
  report jsonb NOT NULL,
  checked_at timestamptz NOT NULL
);

-- The chat of one generated promotion. A reply is stored here only, never as promotion content;
-- `patch` is the structured change an assistant message applied, if any.
CREATE TABLE generation_chat_messages (
  id bigserial PRIMARY KEY,
  promotion_id bigint NOT NULL REFERENCES generated_promotions (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  text text NOT NULL,
  patch jsonb,
  created_at timestamptz NOT NULL,
  CHECK (patch IS NULL OR role = 'assistant')
);

CREATE INDEX generation_chat_messages_promotion_idx ON generation_chat_messages (promotion_id, id);

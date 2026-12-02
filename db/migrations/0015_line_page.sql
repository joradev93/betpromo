-- S10h line page (docs/superpowers/specs/2026-12-02-line-page-design.md; owner decisions
-- 2026-12-02). The AI chat is about one comparison line (vertical, row, form), not one generated
-- promotion: one conversation per line, shown whether or not the line has a draft. A message keeps
-- the draft its change or creation applied to; the draft may later be deleted, the message stays.
-- The chat's model calls stay under the same spending limits: ai_calls keeps its feature and now
-- names the line instead of a promotion. The stance moves from the generate form to Settings.

CREATE TABLE line_chat_messages (
  id bigserial PRIMARY KEY,
  vertical text NOT NULL,
  row text NOT NULL,
  form text NOT NULL,
  draft_id bigint REFERENCES generated_promotions (id) ON DELETE SET NULL,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  text text NOT NULL,
  patch jsonb,
  steps jsonb,
  thinking text,
  drafts jsonb,
  notices jsonb,
  status text NOT NULL DEFAULT 'complete' CHECK (status IN ('complete', 'stopped', 'failed')),
  model text,
  created_at timestamptz NOT NULL,
  CHECK (patch IS NULL OR role = 'assistant')
);

CREATE INDEX line_chat_messages_line_idx ON line_chat_messages (vertical, row, form, id);

-- 'vertical:row:form' of a line chat call; NULL for a call of the chat on a generated promotion.
ALTER TABLE ai_calls ADD COLUMN line_key text;

ALTER TABLE workspace
  ADD COLUMN generation_stance text CHECK (generation_stance IN ('conservative', 'aggressive'));

-- The operator's own compliance rules (S10c settings, docs/compliance-rules.md "The operator's own
-- rules"): one rule record per row, in the same format as the bundled regulatory rules, with
-- jurisdiction "internal". The record is validated with the rule schema on every read and write.
-- One workspace per installation, so no workspace column.

CREATE TABLE own_rules (
  id text PRIMARY KEY,                  -- the rule id, OWN-001, OWN-002, ... assigned by the app
  record jsonb NOT NULL,                -- one rule record (packages/compliance/src/rule.ts)
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CHECK (record ->> 'id' = id)
);

-- The number behind a rule id. Standalone (owned by no column), so TRUNCATE ... RESTART IDENTITY
-- does not reset it and an id is never given out twice, also after a delete.
CREATE SEQUENCE own_rule_number;

-- Generation limits (backlog design 2026-12-01, item 2): the operator's business limits for the
-- promotions the generator drafts. They are not compliance rules: they change generated values
-- only and never flag anything, and a compliance rule is stronger than a limit. One row per
-- installation, like the workspace; a column left NULL is no limit.

CREATE TABLE generation_limits (
  id text PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  min_wagering numeric CHECK (min_wagering > 0),          -- lowest wagering multiplier (x)
  max_wagering numeric CHECK (max_wagering > 0),          -- highest wagering multiplier (x)
  max_bonus_amount numeric CHECK (max_bonus_amount > 0),  -- highest bonus amount ...
  max_bonus_currency text CHECK (max_bonus_currency ~ '^[A-Z]{3}$'),  -- ... in this currency
  max_match_percent numeric CHECK (max_match_percent > 0),
  max_free_spins integer CHECK (max_free_spins > 0),
  updated_at timestamptz NOT NULL,
  CHECK ((max_bonus_amount IS NULL) = (max_bonus_currency IS NULL)),
  CHECK (min_wagering IS NULL OR max_wagering IS NULL OR min_wagering <= max_wagering)
);

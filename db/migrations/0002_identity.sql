-- S04 identity (docs/promotion-identity.md, "What to store"; decisions 38-40).
-- One row per competitor promotion, carried across scans by its permanent id.
CREATE TABLE competitor_promotions (
  id text PRIMARY KEY,
  competitor_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'pending_removal')),
  first_seen timestamptz NOT NULL,
  last_seen timestamptz NOT NULL,
  name text NOT NULL,
  position integer NOT NULL,
  anchors jsonb NOT NULL,
  known_fingerprints jsonb NOT NULL,
  known_names jsonb NOT NULL,
  rejected_matches jsonb NOT NULL,
  -- NULL only while the promotion has been seen only on a list.
  promotion jsonb,
  -- An unanswered provisional match: {signature, previous record}; NULL when there is none.
  provisional jsonb
);
CREATE INDEX competitor_promotions_competitor ON competitor_promotions (competitor_id);

-- The last observations of each page and the hash of its cleaned text (owner decision D11):
-- an unchanged hash reuses these instead of calling the parser.
CREATE TABLE competitor_pages (
  competitor_id text NOT NULL,
  url text NOT NULL,
  position integer NOT NULL,
  text_hash text NOT NULL,
  observations jsonb NOT NULL,
  PRIMARY KEY (competitor_id, url)
);

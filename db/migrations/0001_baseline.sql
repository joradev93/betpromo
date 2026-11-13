-- Baseline. Establishes the migration history on an empty database.
-- Domain tables (PromotionRecord and friends) arrive with the phases that own them, from S01.
-- The runner creates schema_migrations itself; nothing else exists yet.
SELECT 1;

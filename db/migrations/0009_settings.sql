-- Settings (S10c, decision 24): the products the operator added after setup that competitors have
-- not been read for yet. The re-scan banner shows while the list is not empty and no manual scan
-- created at or after `rescan_since` has finished ('done'). Removing a product needs no banner.
ALTER TABLE workspace ADD COLUMN rescan_products jsonb NOT NULL DEFAULT '[]';
ALTER TABLE workspace ADD COLUMN rescan_since timestamptz;  -- the latest change that added a product

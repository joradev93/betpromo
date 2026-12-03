-- Reading a page again (owner request, 2026-12-03): on the /scan page every "Not read" promotion
-- line has a button that starts a run reading only that page.

-- The run item that reads one page again: the run (the first, full one) whose page is read again,
-- and that page's number in its reading order. Both NULL for an ordinary item.
ALTER TABLE manual_scan_items
  ADD COLUMN retry_of bigint REFERENCES manual_scans (id) ON DELETE CASCADE,
  ADD COLUMN retry_index integer,
  ADD CONSTRAINT manual_scan_items_retry CHECK ((retry_of IS NULL) = (retry_index IS NULL));

-- The page that was not read, so a later run can read it again. Older rows start with it in the
-- reason ("<url>: ...").
ALTER TABLE manual_scan_failures ADD COLUMN page_url text;
UPDATE manual_scan_failures
   SET page_url = substring(reason FROM '^(https?://[^ ]+): ')
 WHERE page_url IS NULL;

-- Demand signals (S10c export dialog; decision 33, design brief §7a "Unavailable features are
-- visible, not hidden"). Open Jira ticket and Send webhook render disabled with a "soon" badge; a
-- click on one is recorded here as interest in that option, and does nothing else. One row per
-- click: which option, and when. Nothing about who clicked or what was open.

CREATE TABLE demand_signals (
  option_id text NOT NULL CHECK (option_id IN ('jira', 'webhook')),
  created_at timestamptz NOT NULL
);

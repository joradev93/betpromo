# Sonnet 5.5, corpus run 3 (archived)

Recordings of the third full-corpus run with `claude-sonnet-5-5` (S03, 2026-11-14, Message
Batches, effort medium, cost $0.5152). Pages scored field 81.3%, type 89.1%, invented 40.

The Opus 5.5 run later replaced these files in `../../acceptance/full/`. They are kept here so
Sonnet can be re-scored offline after ground-truth corrections, without a new paid run.

Nothing reads this folder automatically. To score it, copy the files over
`fixtures/parser-runs/acceptance/full/` (or point a scratch script at this folder) and run
`pnpm eval:corpus`. They show as stale: two extraction rules changed after this run (component
order, whole-clause text fields).

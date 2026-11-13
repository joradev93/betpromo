## Idea: Sports event calendar for promo planning

**Why**
Promotions Managers plan around the sports calendar. Job postings mention
"own the promotional calendar" and "schedule promotions around sporting
events" (Fliff), and "own the weekly generosity schedule" (PointsBet). Most
competitor promos are also tied to events (Champions League nights, Grand Slams,
derbies). BetPromoAI currently shows promos as a flat list with no time context.

**What it does**
1. **Calendar view**: upcoming major sports events for the operator's
   region and sports, laid out by week/month
2. **Competitor promos on the timeline**: event-based promotions captured from
   competitors are pinned to the matching event ("bet365 ran a free bet on
   El Clásico")
3. **Gaps per event**: "Big event in 9 days — 2 of 3 competitors usually run
   a promo, you have none planned"
4. **Generate for an event**: pick an event → generate promotions tailored to
   it (sport, markets, timing), with the usual compliance check

**Data**
- Fixtures source: needs a sports data API (options to evaluate:
  API-Football, TheSportsDB, Sportradar/Genius — check price, coverage,
  licence terms). Start with a curated list of top-tier events only
- Event matching for competitor promos: parser extracts event names, teams
  and dates from promo text where present → fuzzy-match to fixtures
- Filter by operator profile: region, licence markets, product mix
  (skip sports the operator doesn't run, and show why it was skipped)

**Honesty rules (per Design Brief §7a)**
- A competitor promo is pinned to an event only when the match is clear;
  ambiguous matches are marked provisional with confirm/reject controls
- "No promo from competitor X for this event" only when we actually scanned
  them in that window; otherwise show "not scanned"
- History-based hints ("usually run a promo") show "—" until there is enough
  history

**Where in the UI**
- New sidebar item "Calendar" (or a tab inside Compare)
- Dashboard: a "Next big events" strip with gap indicators
- Generate screen: an "For event" selector

**Scope**
- Not in V1. Depends on scheduled monitoring (needs history over time to
  be useful)
- First version: read-only calendar + generate-for-event. Gap hints come later,
  once monitoring history exists

**Open questions**
- Which fixtures API, and what does it cost at our scale?
- Which leagues/events count as "major" per region?
- Casino side: should casino events (new game launches, provider tournaments)
  share the same calendar?

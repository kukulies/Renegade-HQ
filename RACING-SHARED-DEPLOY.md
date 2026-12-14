# Racing shared schedule candidate (v1.0.27)

Development branch only; not a live deployment and not part of the locked v1.0.22 faction release.

## Worker integration
Do **not** deploy the legacy worker-beta.mjs checked into main. Obtain the actual deployed Cloudflare worker source and its configuration first. The local hot-worker fixture is a test approximation, NOT verified production source.

1. Back up/export the live source and deployment identifier; retain existing bindings, database, secret and routes.
2. Bundle racing-schedule.mjs into that source (or import using the existing Worker module build). Add /v1/beta/racing to the allowed paths. Dispatch **after** the existing verified identity, faction membership and role checks:
   `return racingSchedule(request, env.DB, {id, faction: FACTION, role: entry.role}, now);`
3. The module lazily creates one additive table (hq_racing_revisions). No existing tables or tokens are modified. Do not route unauthenticated requests to it. The actor must be server-derived, not supplied by a client. No guest entitlements implemented.
4. Test staging and live health/report/events/roles behavior before any production rollout. Check report and event retention, existing member sessions, nonleader POST rejection, concurrent revision conflicts, and started-race immutability. Test client on PDA and desktop; only then promote owner script, then faction checkpoint separately.

Client behavior: explicit leader load/publish; saved local month and saved scoring only; revision conflict requires reload; opt-in members read current and next month; cache no longer than 5 minutes for notifications; no automatic in-game action. Schedule includes race password only for authenticated members requesting the endpoint. No API keys sent to this endpoint. Results, standings, guest access and race creation assistance are separate future work.

Tests: node test-racing-schedule.mjs and node test-racing-shared-client.cjs. Integration fixture regression tests were also run locally against existing report/event/role/registration and retention behaviors; fixture not production.

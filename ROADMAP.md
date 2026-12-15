# Renegade HQ — Master Roadmap

Last reviewed: 2026-12-13 (TCT). Canonical planning document on `main`. This is a living backlog, not authorization to implement experimental features. Preserve previous requirements and update this document after owner feedback; move completed items between sections rather than deleting them. Record disputes, decisions, test evidence and regressions. Owner: Kukulies / Rabbit River Renegades.

## Development and release philosophy

- Clean, simple, intuitive, lightweight and mobile-friendly. Show information only where relevant; favor visual score bars, optional information buttons and minimal screen space. Preserve mobile placement.
- All Torn actions remain manual. Verify current Torn rules, API permissions and mechanics before developing new helpers; no hidden endpoints, unattended scraping, automated actions or unauthorized multi-action clicks. Obtain staff clarification where uncertain.
- Save automatically, fetch incrementally where possible, retain historical reports, keys, permissions and settings through updates and failures. Never treat missing data as zero. Detect bugs, loopholes, unfair scoring and stale evidence proactively.
- Owner tests major changes on `main` first; faction testers use `beta`. Normal faction releases around 00:00 TCT daily; critical fixes may ship sooner. Do not indefinitely delay useful releases for unrelated future features. Public testing after initial owner testing when approved.
- Roadmap-only changes do not trigger script releases or change game functionality.

## Permanent architecture and data-readiness rules

- Build shared infrastructure once: identity, authorization, API budget, cache, data normalization, scheduling, notifications, settings and persistence. Keep features modular with isolated failures; package as one installable userscript. Load/run modules only when relevant.
- **Data ready when needed:** prioritize urgent actionable state (active events, notification eligibility) and user-visible requests over routine sync and historical backfill. Use a shared priority queue, freshness requirements per field, and event-aware scheduling; avoid starving lower-priority tasks.
- Maintain indexed, deduplicated, timestamped normalized records and reusable derived views; sort/filter existing data locally, render immediately from last-good evidence, refresh only stale/missing portions, and update affected derived results incrementally. Do not present stale data as live or permit actions based on unconfirmed eligibility.
- Coalesce concurrent requests across modules, cache by identity/scope, use cursors/checkpoints and idempotent writes; never repeat completed collection without a demonstrated reconciliation, freshness or correctness reason. Respect Torn/third-party rate limits and approved collection rules; prioritize work within supported active sessions and infrastructure.
- Design for long-term growth: bounded resource usage, mobile responsiveness, faction isolation, least privilege, historical retention, periodic profiling/refactoring, automated regression tests and safe migrations. New feature proposals must state data dependencies, freshness/priority, cache reuse, API cost, failure behavior and relevant UI location. Keep code and data ownership explicit; do not silently change scoring or discard history.
- Owner direction: optimize readiness and efficient reuse continuously, not only during performance releases. No guarantee of instantaneous fresh external data when sources are delayed, offline or unavailable; display accurate freshness and gracefully degrade.

## Active release checkpoint (2026-12-14)

- Owner-approved candidate v1.0.22: immutable commit `3a4b12086940bb0f2bb040c84f3f9c9f42628ca3`, branch [release/v1.0.22](https://github.com/kukulies/Renegade-HQ/tree/release/v1.0.22), userscript blob `79d2f18464c6ded9e867fb1147e18777027b239b`. Faction beta currently v1.0.9. Next scheduled release 2026-12-15 00:05 TCT (December 14 19:05 Detroit).
- Release automation updated to promote this exact checkpoint only, preserving beta update/download URLs and reconciling beta-specific changes. Future experimental main changes, including racing, excluded until explicitly approved checkpoint. Never downgrade beta or deploy legacy checked-in worker.
- Local Node syntax check and 14 targeted assertions passed covering stacking boundaries, gym target, playtime retention/rollover/isolation, OC threshold, score pace and retained totals. Live backend, PDA navigation, concurrent sync and migration are not independently verified by these tests. Last scheduled release held for retention and total mismatches; revalidate before release.
- Known deviations from earlier approved design: code uses 85 rather than 90 for yellow pace cutoff; stacking still has start/full popups, and the actual navigation is native Drugs-tab/manual selection rather than custom item button. Record as follow-up, do not silently change tested checkpoint. Release remains conditional on normal safety/regression checks.
- Racing may be developed separately on main once owner requests implementation; default-off/dormant module, no changes to this checkpoint.

### Critical playtime hotfix candidate — awaiting live validation (2026-12-15 TCT)
- Owner explicitly authorized an expedited fix. Isolated v1.0.30, immutable commit `43cb9f6fd70f8fac810632178f36204dbe675481`, branch `release/v1.0.30`, userscript blob `191566d51346d0fc48167cd32aae45013edef0c4`. Exactly one userscript commit beyond locked v1.0.22; no racing or moving-main changes.
- Fixes reuse of valid UTC daily snapshots including delays, bounds/deduplication, and early HQ retry for a newly available comparable playtime sample, respecting the five-minute attempt limit. Adds local live estimate and sanitized diagnostics. No scoring formula, consent, access or backend schema changes.
- Syntax, 24 targeted playtime assertions and existing stacking reminder/layout tests passed. Actual Torn API sample timing and member-to-HQ cohort score still require live verification. Hold both checkpoints for beta until the P0 evidence is reviewed. Beta remains v1.0.9. No worker deployed. Production worker subtotal is intentionally legacy/unadjusted; modern score display recomputes components. Adjusted stored subtotal migration needs independent verification.
- Owner validation: https://raw.githubusercontent.com/kukulies/Renegade-HQ/release/v1.0.30/Renegade-HQ.user.js . Once validated, document this immutable commit as approved replacement checkpoint; preserve beta URLs. Future main owner builds must exceed v1.0.30 to avoid version conflicts. Preserve existing settings/reports.

### Shareable report repair (owner validation, 2026-12-15 TCT)
- Owner reported unresponsive Show shareable text button. v1.0.31 isolated candidate, commit `b834c6779fed40175e976b93684881e12d58f86f`, branch `release/v1.0.31`, blob `c823658f81fb6df54298fb61eb6acec8d28f6f8d`. Based exclusively on v1.0.30; opens copyable report independent of dashboard refresh, supports cached reports with freshness label, includes sanitized playtime samples, and closes on key change/removal. Full report export unchanged. Syntax and 13 shareable report / 24 playtime regression assertions passed. Live PDA verification and actual playtime evidence remain pending. Beta hold unchanged; no racing or backend deployment. Subsequent owner builds must exceed v1.0.31.

## Released and verified

Repository audit (static source inspection, not live gameplay test): beta userscript v1.0.0, blob `368c8418b1ddae26c0527e0e07481d2a6d15e427`; owner main v1.0.1, blob `8d33c80907c2eb06cb0454e0c4c9bc3a4f778bd8`. Owner confirms official faction v1.0.0 released. Both branches have distinct update URLs. No previous README or ROADMAP in either tree; existing GitHub issue #1 preserved below. No individual feature is claimed live-verified merely because it exists in source.

## Released but awaiting broader testing

Present in beta v1.0.0 source; validate actual member experience, backend deployment and data accuracy:
- Weekly score: 100 baseline, **not maximum**. Energy 40, nerve 10, playtime 20, OC 10, donator 5, war/chain 15. Extra eligible energy, nerve, playtime and event effort can exceed baseline. Gym target 600 energy/day on average (4,200 standard week); at least 50% of applicable energy in gym, exclude verified war energy from ratio. Nerve target at least two full bars/day. OC participation 24/7, penalty for observed non-enrollment, not absent evidence; donator/subscriber status. War/chain scored only when designated/appropriate; prior minimums 10 war hits and 10 hits in designated chains at 999+, retain for policy review.
- Historical weekly scores, averages and individual metric bars; last week, month (4 weeks), 3 months (13), 6 months (26), year (52). Historical performance initially collapsed. Incomplete or missing data marked pending/provisional; no invented zeros.
- Sunday 00:00 TCT rollover, report retention, cached/retained event and playtime evidence, automatic background updates within active Torn sessions; verify weeks across reset, refresh failure and upgrade. Target leadership reporting at least every 12 hours where infrastructure allows, weekly snapshot/export.
- Playtime benchmarking against available faction observations; account for delayed and missing snapshots, do not present stale comparisons as current.
- Searchable/sortable leadership dashboard, expandable metric bars; owner-controlled leadership promotion/removal, full parity for authorized leaders regardless of in-game titles; verify server authorization, not just UI.
- Onboarding: Full Access API key then explicit HQ connection consent; secure local storage, no unnecessary re-entry; desktop and PDA detection, desktop left/right/movable position and saved preferences, unchanged mobile placement. Test native PDA storage and browser refresh behavior.
- Existing OC badge/reminder in beta; centered reminder and preference changes are owner-only below.

## Owner-only testing

Main v1.0.1 source includes more than the centered OC reminder:
- Centered OC reminder except on OC page or during attacks; default on, opt-out allowed, automatically re-enable if current OC score falls below 9.25 with sufficient evidence.
- Xanax stacking reminders default on with opt-out; leadership re-enable capability required (verify end-to-end).
- Event scheduler and stacking UI, individual evidence-based gym target credit, overdose handling, incremental log cache and revised shared score logic are present in main. Do not assume these are faction released.
- Scheduled wars/chains: leadership can schedule/view/edit/delete, TCT explicitly labeled; default 40-hour stacking window, target 1,000 energy. Notify at start, cooldown expiry or full stack; button directs to faction Xanax with manual actions. Credit only observed stacking; non-stackers retain ordinary gym targets; prevent overdose/exemption exploits and overlapping credits. Verify event editing/deletion rules and permissions.
- Known upcoming chain: December 18, 2026 at 16:00 TCT; default stacking start December 17 at 00:00 TCT. This is a planning fact, not confirmation that an event has been entered in live HQ.
- Test reminder navigation, attack suppression, opt-out/re-enable, stale snapshots, duplicate reminders, PDA placement and persisted settings before promotion.

## Known bugs and verification gaps

- **Release risk:** comparison at review showed main/beta diverged (23 main-only, 8 beta-only commits). Review both sides; never blindly overwrite beta or force-push.
- **Backend mismatch risk:** checked-in `worker-beta.mjs` on main is a legacy closed-beta implementation with fixed identities, limited report history and no events endpoint, while current main client calls an events endpoint. Live worker deployment/version, dynamic leadership, history retention and scheduling are unverified; don't deploy this older file over a working service. Reconcile source/deployment separately with owner approval.
- **Session availability:** automatic refresh is not guaranteed while hidden, closed, offline or suspended; main autoRefresh skips hidden documents. No promise of 24/7 monitoring without permitted infrastructure.
- **Scoring validation:** prove coverage vs lower bounds, missing/pending semantics, overlap of war/chain energy, late reports, donor status, OC observation gaps, partial weeks, fractional stacking credit, overdose evidence and cross-member consistency. Avoid ranking incomplete reports as zero. Confirm extra points and fair benchmarking.
- **Tester feedback:** owner reported a button worked despite not appearing in screenshot; exact button/context not established, so keep as regression check rather than confirmed defect.
- No runtime tests or live backend calls performed in this roadmap audit. Record reproducible bugs with version, platform, expected/actual behavior and status.

## Next implementation priorities

Only implement when explicitly requested. Owner reports the interface is much cleaner; the next feature priority is the overall performance information tag bundled with a system-wide performance and synchronization upgrade; critical stability fixes and owner-only stacking validation may continue in parallel. Preserve the following attack-helper order after the interface pass.

### 0. Interface simplification and scalable navigation (owner feedback positive; ongoing)
- Owner feedback 2026-12-13: too many dropdowns are returning; adding features without clutter must remain a continuous design constraint.
- Audit existing mobile/PDA and desktop menus before adding features. Consolidate nested dropdowns into a small, stable navigation structure; prefer one level of navigation with contextual screens, not a new dropdown for every feature.
- Proposed for owner review: compact score at a glance; Performance, Member tools and role-gated Leadership views; settings behind the existing gear; scheduled events, war and chain tools surfaced only when relevant. Keep optional history and explanations out of the default view.
- Keep frequent actions reachable within one or two taps where practicable; show urgent actionable reminders separately without obscuring attacks or normal Torn controls. Preserve existing placement, settings, permissions and data. Avoid duplicating controls across sections.
- Acceptance: compare before/after dropdown count and interaction depth; verify every existing action remains discoverable, no horizontal overflow on PDA, stable desktop positioning, accessible touch targets, no regressions in onboarding or role visibility. Owner reviews layout before implementation; test owner build before faction release.
- Permanent design gate: every new feature must identify its relevant existing screen, visibility conditions and impact on clutter; add a top-level item only when justified.

### 0a. Overall performance information tag and system-wide performance upgrade (next)
- Owner feedback: members repeatedly ask what score bars mean. Add one small information icon beside the overall performance score/heading, not another dropdown; accessible on desktop and PDA.
- Proposed concise member-facing copy: "These bars represent our faction minimum requirements. Aim for a total score of 100 or higher by the end of every Saturday (TCT). How you get there is up to you! Each category helps the faction, and going above and beyond in some can make up for falling short in others. One of the easiest ways to earn extra points is to exceed your 1% share of scheduled wars and chains."
- 100 is the weekly baseline, not a cap; cutoff Sunday 00:00 TCT (end of Saturday). Categories are ways to contribute, not a mandated playstyle; surplus points may offset shortfalls where scoring permits. Retain existing individual metric help and independent participation rules; verify that the 1% war/chain example matches current event scoring before releasing, and clarify that it applies to scheduled/scored events.
- Owner reports interface is much cleaner; retain the anti-clutter design gate. No implementation authorized by roadmap feedback alone.

#### Performance and synchronization upgrade
- Owner feedback: every member who successfully connects to HQ must appear immediately in the authorized leadership dashboard, even before their first complete score report. Register connection independently of report completion; display pending/collecting data, connection time and freshness rather than zero scores. Refresh leadership view promptly without requiring manual refresh; verify identity, membership, permissions and deduplication. If network unavailable, show pending connection until server confirmation rather than claiming success.
- Audit end-to-end latency from onboarding to dashboard visibility, collection to upload, and upload to leadership display. Prioritize first useful report and pending-data completion; collect as quickly as permitted and efficiently in active sessions without redundant calls, excessive polling, rate-limit pressure, UI jank or battery drain.
- Reuse incremental logs, cursors, caches and existing evidence; fetch only new or missing information, batch independent work where allowed, coalesce concurrent refreshes, use appropriate backoff/retries and preserve last-good data. Distinguish freshness per metric; reconcile delayed snapshots and rollover without data loss.
- Profile client/UI rendering, network, worker/database queries and report merging; optimize demonstrated bottlenecks across desktop and PDA. Avoid unbounded history reads, unnecessary rerenders or unnecessary key/permission changes. Preserve all features and scoring semantics.
- Acceptance: newly connected member appears promptly with pending status before first report; measure connect-to-visible and update-to-visible latency, API call volume, load/render time and failure recovery before/after; test simultaneous onboarding, stale reports, offline/reconnect, rate limits, role changes and weekly rollover. No promises of background activity while sessions are suspended; verify actual backend capabilities. Owner tests first, then faction release.

### 0b. Data confidence and playtime reliability (P0 — highest priority, confirmed unresolved)
- Owner follow-up after v1.0.9 rollout: TornPDA screenshot confirms Playtime remains Pending and only 65/100 category weight available (war/chain also pending). Owner recalls successful counting on Torn stats page during earlier testing. Treat as regression/critical blocker; investigate prior successful stats-page implementation and commit history. Current source gates score on matching cohort timestamps, at least two members and positive mean; distinguish raw time collection from benchmark/scoring failure. Verify live sample handling, report timestamps, cohort membership, server aggregation and cache retention, and test actual member and leadership screens. Do not assume more members will fix this or replace pending with invented points. Prioritize above all other planned work until diagnosed and tested.
- Owner feedback 2026-12-13: most displayed data appears correct, but playtime is not updating; prioritize removing blanket provisional labels before rollover testing. Validate each metric against available evidence and replace generic uncertainty with precise freshness or missing-data status. Do not erase historical records or disguise incomplete/estimated data as verified.
- Main source requests timeplayed snapshots at previous/current week boundaries and current UTC day, plus a live sample and prior-day fallback. Diagnose timestamp alignment, API snapshot publication delays, parsing, cache/retention, refresh scheduling, report upload and shared benchmarking separately. More members can improve benchmark coverage, but cannot repair an individual stale source or refresh bug.
- Acceptance: compare known member playtime with source observations across refreshes; confirm last-updated time, correct weekly delta, handling of delayed snapshots, rollover and shared benchmark consistency. Verify all other metric coverage before removing generic provisional wording; retain specific pending/stale/partial markers only where warranted. No code change authorized by this roadmap update.

- Include a comprehensive consistency pass across all information tags, tooltips, headings, score bars, status labels, settings, historical views, leadership dashboards, reminders and onboarding. Align terminology, thresholds, units, TCT deadlines, freshness and confidence wording with actual scoring behavior; remove obsolete blanket provisional wording and contradictory explanations. Keep concise optional help, consistent icon placement and desktop/PDA behavior. Compare member and leadership views against the same underlying data; preserve independently enforced rules and expose genuinely missing/stale evidence honestly. Acceptance: inventory and review every user-facing string and state, verify against current implementation, and test representative complete/pending/stale/error states before release.

### 0c. Xanax stacking reminder redesign (high priority; owner-approved concept; before attack helpers)
- During a scheduled stacking window, show actionable reminder only when drug cooldown is confirmed expired, member is eligible to take faction Xanax and energy is below 1,000. Do not prompt when eligibility is unknown, cooldown active, full stack, event expired or game restrictions prevent use. No separate intrusive stacking-start/full-stack popups; show passive status/countdown in relevant UI.
- Owner-approved concept: compact notification with current energy/1,000 bar, event countdown, red "Go to faction Xanax" button and dismissal. One user click performs one action: first click navigates to correct faction Xanax screen; notification persists across navigation and changes to "Take faction Xanax" only once correct screen and eligibility are confirmed. Separate explicit click for item action; any required Torn confirmation remains a separate manual user action. Verify Torn rules and permitted native interactions before coding; if custom action isn't permitted, highlight/direct to native control instead. Never automate item consumption, confirmations, retries or multiple game actions.
- Proposed review items: dedicated snooze/dismiss until next actionable opportunity, stock availability and permissions checks, suppress during attack/travel/hospital when ineligible, no duplicate alerts across tabs, revalidate eligibility immediately before offering action, close/update on successful consumption, passive full-stack and cooldown status, handle overdose and navigation failures safely. Keep scoring independent of notifications and preserve observed stacking credit.
- Acceptance: verify cooldown, energy, stock, role and location eligibility; correct page detection, persistent alert state, native confirmation, failure recovery, desktop/PDA responsiveness and compliance. Owner tests first.

### 0d. Weekly performance pace indicators (owner approved; member and leadership views)
- Owner suggestion: color the existing member score text green when projected to reach 100+ by Saturday end (Sunday 00:00 TCT), yellow when narrowly behind, red when materially behind and unlikely to reach target at current pace. Preserve compact rows; no additional dropdown. Neutral/gray for insufficient, stale or unsynced data; distinguish status with accessible text or optional info, not color alone.
- Owner-approved initial thresholds: projected >=100 green; 90–<100 yellow; <90 red. Compute pace by category, accounting for fixed points (donator), elapsed OC coverage, scheduled war/chain opportunities, stacking adjustments and missing playtime/other evidence; never simply multiply total score by seven/elapsed days. Avoid speculative bonus points, early-week false alarms, and red flags from incomplete reports; use a conservative minimum observation period and explicit confidence. At week end use actual final score, retaining missing-data warnings. A score already >=100 is on target if reliable, subject to any independently enforced requirements.
- Apply the identical pace status/color logic to each member’s personal overall score and leadership’s member rows; explain the projection via existing optional information controls. Reuse existing normalized scores and timestamps; calculate locally from shared evidence without extra API calls. Optional concise projected score/pace explanation on expansion; consider pace sorting only if useful. Test early/late week, event days, stacking, stale/partial data and rollover. Existing scoring remains unchanged; this is an advisory indicator, not a membership enforcement decision.
- Do after P0 playtime reliability and data-confidence issues, before new major features if practical.

### Foundation completion gate (owner priority)
- Owner direction: refine existing functionality to a reasonable, reliable standard before exploring or implementing new feature concepts. Prioritize data accuracy/playtime, OC retention, rollover, connection/sync efficiency, consistent information tags, and actionable Xanax reminder redesign. Validate existing behavior on desktop/PDA and with faction feedback; prioritize the upcoming chain's stacking readiness. Avoid perfectionism: noncritical cosmetic polish and isolated low-risk enhancements may remain in backlog; do not block stable releases indefinitely.
- Advance to retaliation only when key existing workflows are reliable, significant regressions resolved or explicitly accepted by owner, and remaining issues documented. No new feature implementation without explicit request.

### 1. Intelligent retaliation assistant
- Detect incoming faction attacks using permitted sources; verify Torn retaliation window and respect mechanics. Select three best available members via FF Scouter, aim at favorable FF ~2.5–2.8 subject to verification; consider online status, location, energy, health and attack availability.
- Prominent retaliation button; one-hour temporary snooze rather than permanent disablement. Operate around the clock only while supported by active sessions and compliant infrastructure. Disable during war by default, leadership override.
- First acceptance atomically reserves opportunity and removes others' alerts; if attempt fails and time remains, reopen. Direct to target and highlight hospitalize; no automated attack or finish.
- Requirements: freshness, deduplication, expiry, reliable acceptance leases, reassignment and unavailable-member fallback; verify FF Scouter terms and data access.

### 2. Leadership target-player assistant
- Leadership activates/removes designated in-game targets. Notify three best eligible available members when attackable; reuse acceptance, expiration and reassignment logic; avoid duplicate assignments and wasted energy. Manual attacks only.

### 3. Intelligent war helper
- Suggest suitable opponents when member wants to attack; prioritize online opponents where appropriate, favorable FF Scouter matches, war terms and leadership restrictions. Fair distribution so weaker members are not sidelined; coordinate reservations to avoid unnecessary duplicates. All game actions manual.

### 4. Intelligent group attack coordination
- Immediately follow simpler attack helpers as part of war helper. Identify stronger online opponents requiring groups; estimate number and combination needed; prioritize strongest active threats when appropriate.
- Check energy, health, hospital and medical cooldown availability; invite eligible members; show waiting state until enough accept. Coordinate manual hospital exits, attack joins and turns via clear large buttons/countdowns; recommend actions and finishing options.
- Validate mechanics, feasibility and Torn rules; no automation or unauthorized multi-action clicks. Handle missed invitations, timeouts, unavailable members and cancel safely.

## Future features

### Chain Watcher
- Monitor active chain and time remaining; alert available members to save it and distribute participation fairly.
- Coordinate milestone/bonus hits: verify milestone and merit mechanics, check each member's eligibility for the specific milestone merit; prioritize and reserve for those who still need it, warn other members, reassign unavailable individuals. Advisory reservation only (no unauthorized game blocking); emergency and leadership override to preserve chain first.

### Renegade Racing League integration (owner approved; future module)
- Integrate the existing faction racing league into HQ without cluttering performance, war, chain or OC functions. Reuse event scheduling, notifications, settings, cached data, permissions and priority infrastructure. Racing is optional and OFF by default, including for existing members on upgrade; only explicit opt-in enables racing reminders and member-facing racing controls. Reminders and participation preferences persist until the member changes them. Keep a discoverable opt-in setting available without drawing attention elsewhere.
- Leadership can configure leagues, schedules/race times (TCT), eligible tracks and rotation, car/class/upgrade restrictions, laps, race naming, access/password distribution, rules/forum link, scoring and tie-breakers, prizes, exclusions (e.g. war days), and eligible hosts. Retain versioned rules and historical results rather than retroactively changing scores silently. Existing league context to preserve: stock Tridents, 15 laps, rotating tracks, 01:00 TCT daily except war days, naming R3 league YY-MM-DD; all configurable, not hardcoded assumptions for future seasons.
- Member opt-in/out and configurable reminder lead time saved next to racing toggle, analogous to personal stacking preference. Default lead time 30 minutes; selectable options are exactly 30 minutes and 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 or 12 hours before the scheduled race. Persist personal selection until changed; opt-in remains OFF by default. When opted in and relevant, show a small actionable racing button/reminder; click opens racing page and highlights the confirmed matching league race. Suppress duplicates, already-joined reminders, stale/cancelled races and conflicting urgent alerts. Do not interrupt unrelated gameplay; no new permanent top-level tab unless justified.
- If no correct race exists, provide a manual setup route for an authorized eligible host: open custom race creation, prefill approved fields where Torn rules permit, and leave creation/start and any confirmations as separate explicit user actions. Never auto-create, auto-join or auto-start races; verify rules and native interaction permissions before implementation. Ordinary members without host rights see waiting/host-needed status instead.
- Prevent duplicate races via shared event identity/date, fresh race discovery and expiring host reservation; recheck before manual creation; account for externally created races, wrong settings, cancellations, time zones and ambiguous matches. Use confirmed race ID when available; do not highlight a mismatched race. Maintain race result ingestion, standings/points calculations, tie handling and configurable historical season views; reuse verified results, recalculate only affected entries, mark incomplete results accurately. Include optional finishing-position/points-earned notification and Discord-ready copyable standings/export, not automatic posting without authorization. Racing alerts lower priority than urgent war/chain alerts.
- Support RRR members temporarily guesting at other factions: investigate a narrowly scoped, time-limited league-only entitlement tied to verified Torn player ID and explicit RRR leadership approval, allowing opted-in guests to view/join league races and receive reminders without exposing current RRR member dashboards, armory, banking, war/chain or other faction data. Do not bypass current membership authorization or expose destination faction information; revoke/expire guest access promptly, preserve standings by player ID across departure/return, and test returning members. Verify existing HQ eligibility gate, permitted API access and racing/password visibility before implementation. Provide manual race-link fallback if full guest integration is not feasible.
- Acceptance: default off, persisted opt-in and lead time across updates, scoped guest access and revocation, leadership-only setup, correct race detection and manual join/create flow on PDA/desktop, no duplicate race creation or reminder interference, verified scoring against existing league rules and preserved history. Dormant when not relevant; lightweight, no redundant polling. No implementation until explicitly requested after foundation stabilization.

### AFK scheduling
Members submit dates and optional reason; leadership reviews absences; approved AFK affects requirements fairly. Define timezone, overlap, audit and privacy.

### Request funds
Simple faction fund requests; leadership approval/management; display only in relevant faction tabs, manually perform any in-game transfer.

### Armory and equipment
Display currently loaned faction gear, identify missing equipment (visual warning when appropriate), only on relevant armory pages.

### Probation and mentoring
Assign new members mentor/buddy, convenient communication link, leadership management of probation and promotion.

### War energy and activity intelligence (existing [issue #1](https://github.com/kukulies/Renegade-HQ/issues/1))
Backlog after core scoring, member tools, interface and beta readiness. Research permitted sources and obtain Torn staff clarification before implementation/rollout.
- Track publicly observable enemy war attacks and score changes; correlate timestamps for possible stealth attribution, explicitly label ambiguous matches.
- Estimate energy expenditure and possible remaining ranges accounting for unknown initial energy, recovery, refills, boosts and unobserved attacks. Display observable overdose status with time and confidence.
- Investigate permitted sharing of observations between active clients, deduplication, freshness and faction isolation; do not assume cross-client sharing/background collection permitted.
- No hidden endpoints, unattended scraping, automated actions or opponent private API data. Approved collection only; disable unapproved functionality.
- Acceptance: confirmed vs inferred clearly distinguished; no exact-energy or certain stealth-identity claims without evidence; no implementation/release until compliance review.

## Ideas requiring discussion

- Potential licensing to other factions: previously proposed 1 Xanax per 14 days or 26 per year; explore permitted in-game payment/verification and access expiry only after Torn rules review. Strict faction isolation, permissions and data retention; no automatic game transactions.
- Historical lifetime average was previously floated; retain as optional beyond existing 52-week range.
- Define event scoring thresholds, neutral treatment during weeks without designated events, approved AFK and stacking credit policy with owner; don't silently change current scoring.
- Agree on notification expiry, fairness rotation, privacy/consent, stale-data thresholds, API budgets and reliable manual fallback before attack helpers. Never expose member API keys or unnecessary personal data; use least privilege and secure authorization.
- Establish automated regression tests for scoring, event boundaries, persistence, permissions and desktop/PDA UI; verify live behavior with owner before faction release.

## Roadmap maintenance

For each future feedback item record date, feature, status, affected branch/version, evidence and acceptance criteria; retain earlier requirements unless owner explicitly supersedes them. Mark unverified assumptions, separate confirmed bugs from risks, and record why priorities change. Review this file before changing code or releasing. Keep planning changes on main; no experimental implementation unless owner explicitly requests it.

### Change log
- 2026-12-14: Locked v1.0.22 candidate, verified syntax and targeted logic, updated scheduled release selection and documented remaining live verification/design discrepancies. No beta publication or racing implementation.
- 2026-12-14: Owner specifies racing reminder lead-time options: 30 minutes, then hourly from 1 through 12 hours. Documentation only.
- 2026-12-14: Owner approves racing suggestions, requires default OFF and support for members guesting elsewhere; documented scoped guest-only authorization and optional alerts. Documentation only.
- 2026-12-14: Owner requests future Renegade Racing League module with persistent opt-in/custom lead time, configurable leadership rules, race highlighting and manual race setup; recorded standings and duplicate-prevention proposals. Documentation only.
- 2026-12-14 TCT: Owner approves all proposed pace-indicator behavior, thresholds and matching personal/leadership display. Documentation only.
- 2026-12-14 TCT: Owner suggests green/yellow/red weekly pace indicators in Members view; recorded category-aware projection, neutral unknown state and proposed thresholds. Documentation only.
- Owner follow-up after v1.0.9 rollout: Playtime still pending on PDA; promoted to P0, documented screenshot evidence and source-level cohort gating as diagnostic lead. Documentation only.
- 2026-12-13: Owner establishes permanent modular architecture and prioritized data-readiness rules, shared cache/reuse and no unnecessary repeated work. Documentation only.
- 2026-12-13: Owner elevates Xanax notification redesign and establishes reasonable foundation-completion gate before new concepts. Documentation only.
- 2026-12-13: Owner approves actionable-only Xanax reminder concept with persistent two-step navigation/item action and separate native confirmations; records proposed refinements. Documentation only.
- 2026-12-13: Owner adds comprehensive information-tag and interface terminology consistency audit to data-confidence update. Documentation only.
- 2026-12-13: Owner prioritizes data confidence and stale playtime diagnosis before rollover verification; remove blanket provisional labeling only after validation. Documentation only.
- 2026-12-13: Bundled overall info tag with system-wide performance/synchronization upgrade; immediate connected-member visibility and efficient background collection are next-priority acceptance requirements. Documentation only.
- 2026-12-13: Positive interface feedback; overall performance info tag becomes next priority, with flexible contribution and weekly 100+ explanation. Documentation only.
- 2026-12-13: Owner prioritizes interface decluttering next; recorded scalable navigation proposal and acceptance criteria. No code changes.
- 2026-12-13: Initial master roadmap; inspected both branch trees and userscripts, checked-in worker and existing issue #1. Recorded owner requirements, branch status and verification gaps. Documentation only.

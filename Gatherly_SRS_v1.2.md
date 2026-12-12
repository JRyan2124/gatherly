# GATHERLY — Objectives and Software Requirements Specification

**Version 1.2 | Consolidated development baseline | Status: Proposed, not implemented**

Centralized Group Outing, Event Planning, Expense Management, and Digital Memories System

Tagline: Good plans. Great company. Better memories.

This document supersedes the earlier 1.0 specification and 1.1 administration extension as the consolidated requirements baseline. It incorporates the latest private RSVP option and liquid-glass visual direction. Examples are not actual event data. Requirements use SHALL for mandatory behavior; SHOULD for recommended behavior. The implementation is planned, not yet deployed or tested.

# Part I. Objectives

## General objective

To design and develop Gatherly, a secure, centralized, configurable and mobile-first web application that enables group members and administrators to collaboratively plan, coordinate, finance, conduct and document outings and social events through privacy-aware attendance management, anonymous consultations, personalized preparation, automated reminders, transparent financial records and shared digital memories.

## Specific objectives

1. Establish secure registration, authentication and onboarding with individual profiles, contact information, usual starting locations and transportation preferences.
2. Support dynamic group membership and multiple events without a hardcoded number of participants or unnecessary classifications of current and former classmates.
3. Provide separate Admin and Participant portals with server-enforced, scoped role-based authorization.
4. Enable administrators to configure supported event modules, activities, polls, forms, itineraries, assignments and contributions without redeploying code.
5. Provide attendance confirmation through Going, Undecided and Pass, requiring reasons for Undecided and Pass and accepting Filipino, English and Taglish.
6. Display accurate aggregate attendance counts to authorized participants while allowing each user to hide their own named RSVP from other members without hiding it from authorized administrators.
7. Enable collaborative general and event-specific suggestions with identified or anonymous submission and review workflows.
8. Protect anonymous preference voting for faculty invitations, games, dates, venues, budgets and other sensitive consultations from individual identification through administrative and participant interfaces.
9. Allow independent participation in optional activities such as overnight stays, videoke, drinks, games and camping, with separate requirements and costs.
10. Coordinate voluntary pasakay and angkas, ride requests, driver approvals, safe seat limits, pickup arrangements and fuel sharing.
11. Support collaborative meal planning, food groups, assignments, quantities, grocery purchasing and preparation monitoring.
12. Manage volunteered equipment, tents, accommodation capacity, borrowing, supplies and returns.
13. Generate personalized readiness checklists, task assignments, deadlines and preparation progress.
14. Enable team-building game suggestions, voting, mechanics, committees, teams, materials, prizes and live scoring.
15. Establish separate game and prize fund allocations and purchasing accountability.
16. Provide Splitwise-inspired selected-member expense splitting, multi-payer records, settlements and exact financial calculations.
17. Centralize official event contributions through the designated organizer's GCash account with manual payment verification, partial and combined payments and receipt tracking.
18. Provide personal budget planning, separate event-fund and personal-debt ledgers, reimbursement, refund and financial transparency tools.
19. Enable administrators to build and publish multi-day itineraries linked to activities, polls, budgets and assignments.
20. Deliver permission-based device notifications, automatic attendance-related reminders and personalized preparation/departure reminders using supported web technologies.
21. Support announcements, contact directories, private group discussions and meeting decision records.
22. Provide live event mode for check-in, travel updates, games, expenses, quick contact and emergency information.
23. Enable secure shared photo/video uploads, organized galleries, media consent and downloads.
24. Generate customizable automatic photo stories, collages, video highlights and digital scrapbooks using eligible media.
25. Support event utilities, readiness analytics, post-event feedback, reports and protected archives.
26. Provide a modern liquid glass/glassmorphism-inspired interface with comfortable colors, accessible contrast, responsive layouts and purposeful motion.
27. Protect accounts, private RSVP records, anonymous ballots, contacts, financial information and media through appropriate server-side security and data minimization.
28. Establish a modular Node.js and Tailwind CSS architecture suitable for database integration, PWA features, testing, maintenance and eventual Vercel deployment.

# Part II. Software Requirements Specification

## 1. Scope and constraints

Gatherly supports the complete lifecycle of class outings, reunions, year-end gatherings, overnight trips, camping, team building, road trips, sports events and similar group gatherings. The first deployment can target one group and event, but the data model supports many groups and events. There is no fixed participant count. Authorized registration is sufficient; do not ask whether a registrant is a current/former classmate and do not add boyfriend/girlfriend, sibling, relative or personal plus-one categories. Former classmates are welcome without a consultation poll. Faculty invitation remains a dedicated anonymous consultation.

Confirmed project directions: Node.js, Tailwind CSS, mobile-first website, future database integration, eventual Vercel hosting. Proposed implementation: Next.js/TypeScript, PostgreSQL/Supabase Auth, Storage and Realtime, PWA, Web Push with VAPID, scheduler/queue and separate media rendering worker. The provider, versions, quotas, costs and exact deployment architecture shall be validated before integration. No actual GCash credentials or live payment API are required. All fees, dates, example names and counts are fixtures only. No UI shall present simulated transactions, uploads, votes or push delivery as real.

## 2. Actors and authorization

| Actor | Scope |
|---|---|
| Super Admin / System Owner | App configuration, assign/revoke privileged roles, protected collection account settings, audit and recovery. No individual anonymous preference ballots. |
| Group Admin | Manage authorized group, membership, events and group settings. |
| Event Admin / Organizer | Configure assigned events, full identified RSVP roster including private visibility, authorized reasons, activities, polls, itinerary, assignments and operational reports. |
| Co-Admin | Delegated event permissions only. |
| Treasurer | Collection/expense verification and financial reporting within scope; not automatically granted access to RSVP reasons. |
| Coordinators / Committee | Assigned food, transport, accommodation, games, materials, media or tasks; minimum necessary data only. |
| Participant | Own account, eligible events, own RSVP and privacy, polls, tasks, payment submissions, expenses, group discussion and permitted media. |

Two main portals: `/admin` and `/app` (proposed route names). Admin may switch to participant view; it does not grant additional participant privileges. Registration shall never assign an administrative role based on a client-supplied role field. Every server query, mutation, export, realtime channel and storage access must check authentication and group/event scope. Use separate permissions such as `rsvp.read_private`, `rsvp.read_reason`, `finance.verify`, `poll.manage`, `event.publish`, `roles.manage`. Privilege revocation must take effect on subsequent authorized operations. Administrators cannot override mandatory anonymous voting protections. No admin can see an identified anonymous preference ballot in the application.

## 3. Attendance privacy and dashboard contract (critical)

### 3.1 User experience

Question: “Sasama ka ba sa outing?” Options: Going, Undecided, Pass. No Response is a derived system state, never a selectable option. Required follow-up for Undecided: “Bakit hindi ka pa sure?” Required follow-up for Pass: “Bakit hindi ka makakasama?” Accept nonblank Filipino/English/Taglish free text or quick reasons such as schedule, budget, permission, transport, awaiting confirmation or Personal reason. Do not demand sensitive details. Going has no required reason.

Every submitted RSVP has a visibility setting: `members` (show name and status to authorized members) or `admin_only` (keep attendance private from other members). Proposed privacy-first default: `admin_only`; explain both choices and let the user change them. UI copy: “Keep my attendance private. Admin can still see your response. Your response is included in the overall count.” Do not describe this as fully anonymous. The user can change visibility independently of RSVP even after the voting deadline, unless a specific legal retention restriction applies. This setting changes display only, never headcount, fees, eligibility or reminders. A new status after deadline requires an authorized change/cancellation workflow; log changes without exposing private records to participants.

### 3.2 Visibility matrix

| Data | Own account | Other authorized participants | Authorized Event Admin |
|---|---|---|---|
| Aggregate Going/Undecided/Pass/No Response counts | Yes | Yes | Yes |
| Named RSVP with members visibility | Yes | Yes | Yes |
| Named RSVP with admin_only visibility | Yes | No | Yes |
| Undecided/Pass personal reason | Yes | No | Only with reason permission |
| Individual anonymous preference ballot | Own current submission/receipt only if design supports it | No | No |
| Anonymous preference results | Eligible aggregate only | Eligible aggregate only | Aggregate only |

### 3.3 Counting and queries

Eligible roster = unique authorized active event memberships eligible for RSVP. Registration alone is not Going. Pending/blocked users are excluded. For each eligible member there is at most one current RSVP per event. Compute `going`, `undecided`, `pass` by current status; `no_response = eligible - going - undecided - pass`. All four nonnegative counts sum to eligible roster size. `public_going` is the count/list of Going rows with members visibility; `going` includes both visibility values. The participant dashboard shall display total Going prominently, optional other status counts and a separately labeled list “Members sharing their attendance”. Never label a public list as the complete roster. Empty list copy: “Some attendees may have chosen private attendance.” Do not show per-user No Response or infer it from a named list. The Admin dashboard shall show all four states and searchable complete roster, with a privacy indicator and separately authorized private reasons. Actual check-in count is distinct from Going. Exclude canceled/withdrawn memberships from current counts but preserve audit records.

Participant aggregate endpoint returns counts only; public RSVP list endpoint filters members visibility server-side. Own endpoint returns only current user's RSVP and reason. Admin roster endpoint requires explicit scoped permission. Do not return private data in page hydration, caches, realtime payloads, search, CSV/PDF exports, activity feeds, notifications, logs or client analytics. Refresh aggregate summaries without broadcasting named private changes; avoid per-person timing signals, tiny-segment breakdowns and live anonymous preference results. Small groups and operational interactions can still permit inference; do not promise absolute anonymity. A private RSVP must not automatically publish the person's name in attendee badges, public games lists, public activity status, public payment status, or RSVP-generated feeds. Operational ride requests, food assignments, teams and shared expenses may disclose identity to relevant participants only; explain the possible inference and require explicit participation in those arrangements. Do not automatically change RSVP visibility. Aggregate totals remain visible as requested even where someone could infer a change from outside knowledge.

### 3.4 Privacy vs anonymous ballots

Faculty invitation, faculty nominations, game/date/venue/budget/food/gift preferences and designated sensitive consultations are anonymous preference votes. Separate eligibility/duplicate-prevention records from ballots; do not expose identifiers, linking tokens, timestamps or raw reasons to organizers. Publish aggregate results after closing by default; use minimum group thresholds or combine/redact rare free-text answers. Avoid leaking identities through analytics, audit logs or exports. For anonymous suggestions, ordinary organizers and members see no author; if restricted moderation records exist, disclose their scope and limit access. Named logistical participation is different from anonymous preferences. For editable anonymous polls, choose an architecture that does not expose an identity-to-ballot link to admins; otherwise lock after submission and allow replacement polls. Do not promise anonymity against unrestricted infrastructure operators unless separately verified.

## 4. Functional requirements by module

All module IDs below preserve the prior 41-module scope. Each bullet is a testable requirement group; use these IDs for tasks and acceptance tests. Mandatory security and integrity rules apply across modules.

### MOD-01 — Authentication and onboarding (AUTH)
- AUTH-01: Support email/password registration, account verification, password recovery, login/logout and session expiration. Google sign-in when configured. Enforce unique account identity.
- AUTH-02: First-time onboarding steps: account, personal profile, contact, starting location, transport, optional additional details, notification setup. Required fields must be complete before private event access; save progress.
- AUTH-03: Authorized invitation link/code joins a group/event subject to access settings; deduplicate memberships; expired/invalid invites fail safely. No classmate-type or personal plus-one question.
- AUTH-04: Request notification permission only following explicit user interaction. Allow skip/deny and later setup. Returning users go to appropriate dashboard.

### MOD-02 — Profiles (PRO)
- PRO-01: Required: full name, email, contact number, province, municipality/city, transportation preference. Optional: nickname, photo, cover, barangay, pickup landmark, Messenger, birthday, food preferences/allergies, emergency contact, refund/settlement GCash details. No exact home address or always-on GPS.
- PRO-02: Edit own profile, visibility settings, theme, language, notification settings, event history, tasks, wallet, media and profile completeness. Validate contacts; access to emergency and dietary data is restricted to necessary roles.
- PRO-03: Provide data access/deletion request, with protected financial records retained or de-identified according to applicable retention rules.

### MOD-03 — Groups (GRP)
- GRP-01: Create/join multiple groups via authorized links/codes; manage memberships, permissions, directories, group announcements, general suggestions and archives. Isolate all groups.
- GRP-02: Group membership and event membership are distinct; group membership does not imply event Going. Admin manages access, not arbitrary member identity or private preferences.

### MOD-04 — Events (EVT)
- EVT-01: Admin can draft, edit, duplicate, publish, postpone, cancel, complete and archive events. Fields: title, cover, description, start/end date/time, venue, meeting point, registration/RSVP/payment deadlines, optional capacity, rules, budget and enabled modules.
- EVT-02: Reusable templates: outing, year-end, beach, overnight, camping, road trip, team building, reunion, sports, hangout, custom. Drafts not visible to participants until published.
- EVT-03: Lifecycle Draft → Consultation → Planning → Preparation → Ready → Ongoing → Settlement → Completed → Archived; alternate Postponed/Cancelled. Validate dates; use event timezone Asia/Manila by default. Cancellation stops obsolete reminders and opens financial review, not silent debt removal.

### MOD-05 — Attendance (RSVP)
- RSVP-01: Implement section 3 in full, including reasons, user visibility, dynamic counts, admin roster and separate own/public/admin endpoints.
- RSVP-02: One current status per event/user; no response derived; allow changes before deadline; log authorized corrections; privacy-only changes remain independent.
- RSVP-03: Going schedules relevant reminders, Undecided schedules follow-up, Pass cancels obsolete attendance reminders. No new finalized charge merely from Undecided/Pass.
- RSVP-04: Actual attendance logs: not departed, on the way, late, arrived, checked in, checked out, absent; QR optional, not continuous location tracking.

### MOD-06 — Suggestions and feedback (SUG)
- SUG-01: Overall group and event-specific boards; anonymous or named submissions, categories, text, optional attachments, comments, upvotes, reactions, filters and search.
- SUG-02: Admin response/status: Submitted, Under Review, Approved/Declined, Implemented. Convert approved ideas into draft polls, activities, tasks or itinerary. Support private concerns, report/moderate abuse and disclose anonymity limitations.

### MOD-07 — Anonymous voting (POLL)
- POLL-01: Support single/multi-choice, yes/no/undecided, rating, ranking, date, budget and text; eligibility, choice limits, required conditions, deadline and aggregated results. One eligible response per poll.
- POLL-02: Apply section 3.4 to mandatory anonymous preferences; no admin switch to named mode for them. Identified participation polls are for logistics. Reasons for Undecided and No/Pass in applicable three-way consultations are required; redact anonymous text before aggregation.
- POLL-03: Prevent ballot leaks and silent changes after voting; new substantive question/option version requires new poll. Remind eligible nonrespondents without exposing choices.

### MOD-08 — Faculty invitations (FAC)
- FAC-01: Anonymous question “Gusto mo bang mag-invite tayo ng faculty members sa outing?” Yes/Undecided/No; require reasons for Undecided/No; anonymous nominations after decision to invite.
- FAC-02: Admin consolidates duplicate faculty suggestions, reviews aggregates, records final decision and assigns invitation coordinator. Track suggested, approved, sent, awaiting response, accepted, declined. Invitees can register and RSVP. Configure agreed faculty cost coverage (self, group, sponsor, partial exemption).
- FAC-03: No former-classmate consultation/classification, no personal plus-one feature.

### MOD-09 — Optional activities (ACT)
- ACT-01: Admin creates activities with description, image, time, coordinator, capacity, deadline, requirements, participation and estimated cost. Examples: overnight, videoke, drinks, camping, games, gifts, bonfire, swimming and custom.
- ACT-02: Join/Undecided/Pass; require reasons for Undecided/Pass; separate participant lists and private reasons. Own participation visible to user/admin; other access operationally scoped.
- ACT-03: Joining updates estimated budget and checklist; preference votes alone do not create financial obligations. Final charges require agreed scope and authorized publication.

### MOD-10 — Transport (TRN)
- TRN-01: Default origin from profile; per-event departure/pickup/return override. Modes motor, car, van, commute, makikisakay, other. Ask “Willing ka bang magpasakay?” for car/van and “Nagpapaangkas ka ba?” for motor.
- TRN-02: Offering rides voluntary, Yes/Maybe/No; no reason required to decline. Specify actual safe available seats, pickup and departure, free ride/shared fuel/to discuss. Motorcycle normally one eligible passenger; require helmet/safety confirmation.
- TRN-03: Publish ride offers only to eligible members; passenger requests, driver approval/decline, waitlist, cancel, outbound/return separately. Transactional seat reservation prevents oversubscription and duplicate accepted rides per leg; notify both sides. Relevant participants see necessary contact/ride data. Admin sees missing transport and general-origin travel buddy suggestions.

### MOD-11 — Food groups (FOOD)
- FOOD-01: Admin and permitted members create/join groups; capacity, leader, menu, quantities, servings and meal categories breakfast, AM snack, lunch, PM snack, dinner, midnight snack, next-day breakfast.
- FOOD-02: Assign purchase/cook/prepare/deliver to one or many; confirm responsibilities; status Needed/Assigned/Accepted/Preparing/Ready/Delivered. Generate consolidated grocery list; flag possible duplicates; show shortages and relevant allergies with restricted access.
- FOOD-03: Expenses may be sponsored, personal, group split or event fund; link purchase to a single expense; update personal checklist and admin preparation progress.

### MOD-12 — Equipment and inventory (EQP)
- EQP-01: Admin defines requirements and quantities; members voluntarily offer tents, speakers, cords, coolers, cookware, mats, camera, first aid, power banks and custom items. Record owner, offered quantity, condition and availability.
- EQP-02: Track shortage, assignment, borrowing, delivery, return and cancellation; add to volunteer checklist. Convert shortage to purchase/rental requirement; link expense once.

### MOD-13 — Tasks and checklist (TSK)
- TSK-01: Tasks with title, instructions, priority, deadline, assignees, attachments, statuses Unassigned/Assigned/Accepted/In Progress/Completed, reassignment request. Completion confirmation where required.
- TSK-02: Auto-generate deduplicated checklist from joined activities, food, equipment, games, transport and assignments. Private custom items and notes remain private; admin sees operational readiness and assigned items only. Completion % = completed applicable items / applicable items; show N/A if none.
- TSK-03: Packing suggestions: money, clothes, towel, toiletries, charger, personal medicines, swimming attire, blanket, pillow, flashlight, assigned items. Reminders follow task deadlines.

### MOD-14 — Overnight and accommodation (OVN)
- OVN-01: Separate RSVP with reasons; day tour vs overnight; rooms/tents, safe capacity, occupants, sleeping preference, overnight meals/checklist, next-day itinerary and return trip.
- OVN-02: Transactional capacity validation; only confirmed applicable participants share agreed overnight costs; cancel/reassign without erasing obligations.

### MOD-15 — Videoke (VID)
- VID-01: Rental participation poll and estimated share; supplier/contact, rental amount/duration, reservation, delivery/pickup, coordinator, collaborative song queue; link agreed costs to finance.

### MOD-16 — Drinks (DRK)
- DRK-01: Separate optional participation with reasons and fund; beverage preferences, quantities, ice/cups/snacks, purchasing assignments, receipts. Non-alcoholic options; alcohol-related participation limited to eligible adults. Nonparticipants not charged automatically.

### MOD-17 — Games and team building (GAME)
- GAME-01: Built-in/custom game library, instructions, reference links, duration, min/max players, materials, scoring, prizes, safety. Examples: Amazing Race, Pinoy Henyo, Human Bingo, Minute to Win It, Charades, Treasure Hunt, relays, Pickleball.
- GAME-02: Anonymous game voting with configurable selection limit; Admin finalizes games and links to itinerary; create committee and materials tasks. Random/balanced/manual team generator, colors, fair random picker/raffle, timers, scoreboards, round-robin/elimination brackets, winners, awards and optional certificates.
- GAME-03: Only authorized scorekeepers modify official scores; history; prizes and fun awards optional, non-humiliating.

### MOD-18 — Games and prize fund (PRZ)
- PRZ-01: Separate anonymous contribution affordability consultation; approved fund from confirmed contributors, material/prize/contingency allocations, sponsors, purchase assignments, receipt links, prize inventory/distribution/winners, remaining fund and report.
- PRZ-02: Example 25 × PHP 50 = PHP 1,250; materials 400, prizes 700, remaining 150. Fixtures only; no default event charge.

### MOD-19 — Splitwise expense sharing (EXP)
- EXP-01: Authorized members add expense description, category, date, amount, one/multiple payers and amounts, selected participants, equal/exact/percentage split, receipt and event/fund source.
- EXP-02: Store integer centavos or equivalent exact decimals; payer sums and shares equal total; percentage sum 100%; deterministically allocate remainder centavos; reject zero/invalid participant set. Payer may be outside split set. Notify affected users; dispute/edit/correction history.
- EXP-03: Calculate net balances = paid on behalf minus allocated share, track direct settlements (pending/confirmed), debt simplification only for eligible personal balances within same event/currency, no cross-event or official-fund netting. Require confirmation and record changes; preserve original expenses.

### MOD-20 — GCash collection (PAY)
- PAY-01: Official event contributions go to designated organizer GCash **09162763226** (protected configuration, not public bundle). Show copy number and verified recipient instruction; QR only after authorized upload. Payment occurs outside Gatherly.
- PAY-02: Support full, partial, combined, on-behalf payments; submit actual amount, payer, beneficiaries, reference, date, receipt and category allocations. Sum allocations must equal amount or explicitly record unallocated excess for review. No MPIN, password, OTP, automated money transfer or personal GCash transaction scraping.
- PAY-03: Access only authorized event members; only elevated owner can change collection account, with confirmation, audit and participant notice; never silently redirect payment.

### MOD-21 — Payment verification (VER)
- VER-01: Pending until organizer/authorized treasurer checks actual received transaction; approve/reject with reason, notify payer/beneficiary. Receipt is evidence, not proof of actual receipt alone.
- VER-02: Unique normalized reference within relevant provider/account scope; flag duplicates; one verified credit per transaction, atomic allocation/ledger update, idempotent approval. Reject invalid amount/reference/allocation; corrections via audited reversal/adjustment, not silent delete. Show Unpaid/Pending/Partial/Verified/Rejected/Reversed/Refunded as appropriate (payment record status separate from obligation status).

### MOD-22 — Financial management (FIN)
- FIN-01: Proposed/approved budgets and categories entrance, food, overnight, videoke, drinks, games/prizes, gas, rooms, equipment, gifts, contingency/custom. Separate official event ledger and personal shared debts. Track sponsorships, advances, reimbursements, expenses, refunds and remaining cash.
- FIN-02: Expected collections = sum of finalized obligations; verified collections = verified allocated contribution payments net of reversals; outstanding per obligation = finalized amount + approved adjustments - net verified applied payments (handle overpayment separately). Remaining cash = opening balance + verified actual cash inflows - actual fund outflows including paid refunds/reimbursements; advances not fund cash outflow until reimbursed. Avoid double counting linked purchase/expense. Estimates not cash; optional activities charge only agreed members. Zero confirmed participants displays unavailable estimate.
- FIN-03: Wallet: category breakdown, payment history, due dates, pending verification, personal expenses, refunds, pocket money estimates (not collected). Aggregate financial transparency to event members; personal records to owner/authorized finance staff. Private RSVP cannot leak via public named payment lists. Cancellation/refund policy shown before commitment; record approval, actual refund reference and adjustments. Surplus distribution/carryover requires documented approval.

### MOD-23 — Itinerary (ITN)
- ITN-01: Multi-day timeline with start/end, date, venue, description, coordinator, participant scope, linked activity/poll/budget/materials, status; validate time conflicts and chronology, allow parallel activities intentionally. Draft/preview/publish/version history, alternative Plan B, calendar export.
- ITN-02: Authorized published changes notify affected users and recalculate applicable reminders; display current/up next during live event. Participant may propose changes via suggestions, not silently edit official schedule.

### MOD-24 — Notifications and reminders (NOT)
- NOT-01: In-app inbox/unread counts, Web Push on supported devices, PWA manifest/service worker/HTTPS, VAPID and device subscriptions. Ask after explicit tap during onboarding; skip/deny works. iOS/iPadOS compatible Home Screen installation guidance; permissions per device. Allow test notification, unsubscribe, revoked subscription cleanup and fallback in-app reminders.
- NOT-02: Going schedules future reminders by event ID, user, schedule version: 7/3/1 days prior, preparation/wake-up, departure, before assembly and assembly; defaults configurable. Undecided follow-up, no-response RSVP reminder, payment due, task, equipment, food, game materials, ride/pickup, poll, announcement, verification and event updates. Pass/cancel removes obsolete attendance reminders but retains legitimate financial/task notices where necessary. Event reschedule atomically supersedes outdated jobs.
- NOT-03: Departure = assembly time - travel estimate - buffer; wake-up = departure - prep duration; target arrival = assembly - buffer. Example 08:00 assembly, 60 min travel, 15 min buffer, 45 min prep: depart 06:45, wake 06:00, arrival 07:45. Use timezone-aware instants, cross-midnight handling, manual travel estimate fallback; don't claim real travel ETA without routing integration.
- NOT-04: Server-side durable scheduling, dedupe keys, retry/backoff, invalid subscription handling, queue status and delivery attempt records. Do not use client setTimeout for reminders when browser closed. Quiet hours/category settings and explicit opt-in for early wake-up reminders; generic lock-screen payload for sensitive data. Notification tap deep-links after authorization; no claim of read unless acknowledged inside app.
- NOT-05: Web push is best effort, not a guaranteed alarm. Native Clock alarms cannot be silently created by ordinary web app; provide calendar (.ics/add to calendar) and manual native alarm guidance. Network, OS, browser, battery and Do Not Disturb may delay/suppress popups. No guarantee sound/vibration or delivery time. Scheduling provider/plan must support desired cadence.

### MOD-25 — Communication and contacts (COM)
- COM-01: Private group/event feed, announcements, pinned posts, comments/replies/reactions/mentions, attachments, reporting/moderation. Acknowledgment for official messages; contact directory with permission-limited number/Messenger and call/text links.
- COM-02: Meeting agenda, attendance, notes, decision log, action items, convert to tasks; no private RSVP status in feed.

### MOD-26 — Live event (LIVE)
- LIVE-01: Event-day simplified dashboard: current/next itinerary, QR/manual check-in/out, travel status, games, expense capture, camera uploads, contacts and emergency info. Restrict public arrival details if RSVP hidden; Admin sees operational records.

### MOD-27 — Gallery (MED)
- MED-01: Mobile camera/gallery photos/videos, bulk upload, progress, retry, file validation/limits, thumbnails/compression, chronological/activity albums, contributor, favorites, reactions, comments/tags, permitted downloads. Dedup exact files within authorized scope. Private object storage, signed URLs, remove unnecessary EXIF location metadata on shared derivatives.
- MED-02: Consent for private sharing vs public export; allow removal requests and moderation; enforce eligibility on server and render jobs. Explain that already downloaded copies cannot be recalled.

### MOD-28 — Memories Studio (STD)
- STD-01: Template-based auto arrangement from consent-eligible media, chronological sorting, duplicate filtering, preview, reordering, crop, captions/title/date, transitions, duration, permitted music, colors, watermark. Personal and official group recaps; themes minimalist/cinematic/polaroid/scrapbook/travel diary/film/nostalgic/seasonal.
- STD-02: JPG/PNG collages, 9:16 Stories/Reels MP4, 1:1, 4:5, 16:9 recap, PDF scrapbook; background rendering job states queued/processing/completed/failed/cancelled, progress, retries and authorized downloads. Consent rechecked before render/export. Dedicated worker if hosting constraints require. Initial automated templates, not unverified AI highlight claims; advanced AI optional future.

### MOD-29 — Reports and analytics (RPT)
- RPT-01: Attendance, aggregate polls, contributions, collections, expense/refund/reimbursement, food, transport, equipment, games, tasks, readiness and final report PDF/spreadsheet exports. Totals reconcile; filter by event and permission. Private RSVP names only in authorized admin export; anonymous preference ballots never identifiable in exports.

### MOD-30 — Administration and security (ADM)
- ADM-01: Command center, dynamic statistics, approval queues, search/filter, preparation progress, participant drilldown, role permissions, audits, export and recovery. Separate admin and participant UI. Sensitive operations confirmed and audited, no anonymous ballot identity.

### MOD-31 — Utilities (UTL)
- UTL-01: Countdown, readiness tracker, date availability, venue comparison (photos/fees/amenities/contact), reservation deposits/status, weather (external provider when configured), backup itinerary/venue, supplier directory, safety/emergency contacts, buddy system, cleanup, lost & found, collaborative playlist, personal notes, group calendar, global search, shared documents, favorites, waitlist, voluntary sponsorship, announcement builder, gift exchange (unisex gifts, random distribution, optional participation, no mandatory Monito Monita), help and feedback.
- UTL-02: Low-data mode and offline cached itinerary/essentials; no private data cached without safeguards; clear on logout, stale indicator. Offline drafts may queue for later submission; never display unconfirmed votes/payments as successful. Weather/route failures show fallback, not fabricated data.

### MOD-32 — Archive (ARC)
- ARC-01: Post-event feedback anonymous or named, final settlement, refund/reimbursement, report and archive. Restore with permission; protected financial history immutable except audited correction. Shared memories, guestbook, photo booth frames, photo challenges, memory capsule, annual recap/throwback and digital yearbook optional. Respect consent and retention.

### MOD-33 — Admin portal (AP)
- AP-01: Admin home: eligible/registered, Going/Undecided/Pass/no response, actual arrivals, activity counts, verified/pending collections, unpaid obligations, food readiness, ride gaps, materials and task progress. Provide drilldown by permission, pending action center and quick create event/poll/itinerary/activity/contribution/task/announcement. No hardcoded sample values in production.
- AP-02: Responsive admin desktop sidebar and mobile management navigation, scoped event switcher, participant preview, draft/publish tools, search/filter/export, bulk actions with confirmation and result summaries.

### MOD-34 — Admin participant management (PM)
- PM-01: Search/filter name, status, visibility, activity, transport, payments and operational readiness. Admin roster includes names even admin_only; reason permission separate. Target reminders to Going, Undecided, no response, unpaid, groups or selected users. No access to private custom checklist items or anonymous preference choices.
- PM-02: Manage membership access, authorized corrections with reason/audit, export scoped roster; no impersonating votes. Private attendance changes not exposed via participant-facing audit/activity logs.

### MOD-35 — Dynamic event configuration (DEC)
- DEC-01: Admin enables/disables supported modules, creates custom activity fields, questionnaires, requirements, participant scopes, coordinators, capacities, deadlines, links polls/itinerary/contributions and saves templates. Persist validated configuration in database; supported configurations do not need redeployment. New unsupported functionality requires development.
- DEC-02: Draft/preview/publish, validate dependencies, archive disabled modules without losing records or removing financial obligations. Prevent broken required fields/links and orphaned charges.

### MOD-36 — Poll and form builder (PB)
- PB-01: Admin creates/reorders sections/questions/options, single/multiple, date, budget/numeric, rating/ranking, short/long text, required fields, conditional questions (e.g. if Undecided, require reason), target audience, deadlines, selection limit, privacy mode, result release. Validate dependency loops and answer types.
- PB-02: Draft/scheduled/open/closed/finalized/archived, preview as participant, duplicate, publication/reminders, aggregate results, version/replacement for substantive changes after responses. Mandatory anonymous categories locked. Identified RSVP privacy is member-controlled, not overridden by admin. Convert outcomes to draft activities/tasks/itinerary/contributions, not automatic charges.

### MOD-37 — Admin itinerary builder (IB)
- IB-01: Create/edit/delete draft entries, reorder by drag/drop and keyboard accessible controls, assign coordinator/scope, dates/start/end/locations, linked poll/requirements/budget, overlap checks, alternative plan, preview/publish/version/revision history. Publish notifies affected users, rebuilds scheduled reminders. Admin can manage live status.

### MOD-38 — Admin contribution builder (CB)
- CB-01: Create proposed fixed-per-member, shared-total, custom, voluntary contribution with purpose, eligible scope, amount/cost, refundable terms, due date and allocation preview. Show dynamic eligible count and centavo rounding. Finalize only after agreement/authorized publication; snapshot debtor list/amounts. Subsequent change needs explicit adjustment, audit and notice. No automatic changes due to registration or vote.
- CB-02: Official payment settings protected; collection account changes owner-only with audit and verification notice; receipt approval remains manual.

### MOD-39 — Admin assignments (AM)
- AM-01: Create committees, assign coordinator and members, custom task instructions, deadline, priority, attachments, one/many/groups, acceptance and reassignment. Integrate tasks into participant checklists and reminder jobs. Track history and status; admin monitors operational items only.

### MOD-40 — Admin notifications (AN)
- AN-01: Compose title/message, recipient scope (all, Going, Undecided, no response, unpaid, activity, group/committee or selected), preview, send now/schedule/recurring, cancel pending, acknowledgment, deep link, delivery attempt/failure summary. Respect user preferences, privacy and rate limits; do not leak private RSVP on lock screen or anonymous ballot choice via targeting.

### MOD-41 — Access control (AC)
- AC-01: Owner provisions/revokes admin roles; server-side role and event checks for all actions, separate privileged reason and finance permissions, audit admin changes with actor/action/record/time and safe metadata. No anonymous ballot linkage or secrets in logs.
- AC-02: Sensitive/destructive operations require confirmation, recovery where appropriate, secure storage, deny cross-group access and unauthorized edits. Admin cannot change another user's RSVP visibility to public or alter anonymous votes. Administrative correction of RSVP status requires scoped permission, reason, notification, and preserves visibility; no impersonation.

## 5. Interface and design specification

### 5.1 Art direction — liquid glass, calm and readable

Premium, youthful, warm, nature-inspired; not a conventional school admin panel. Layered soft mesh gradients, frosted translucent cards, restrained specular edge highlights, soft depth, gentle motion and generous whitespace. Use actual CSS `backdrop-filter` where supported, with a readable opaque fallback. Do not imitate a specific operating system's branding. Avoid neon, extreme blur, heavy shadows, noisy gradients, every nested card being transparent, text over uncontrolled photos, or glass effects that hide form fields. Admin data tables and financial values use mostly opaque high-contrast surfaces.

Proposed design tokens (subject to visual refinement):

| Token | Light | Dark |
|---|---|---|
| Background | #F3F7F5 | #101F20 |
| Surface fallback | #FFFFFF | #1C3031 |
| Primary text | #173532 | #EAF5F1 |
| Secondary text | #506763 | #AEC7C0 |
| Primary action | #246B60 | #78CCB2 |
| On primary | #FFFFFF | #102C27 |
| Sage accent | #B6D8C9 | #426D63 |
| Soft aqua | #D8ECEF | #284D52 |
| Warm accent | #F2D4AC | #B98B5F |
| Success | #23765F | #86D7B9 |
| Warning | #875A15 | #F3CB86 |
| Error | #A03D50 | #FFB3BC |
| Focus ring | #246B60 | #A0E9D2 |

Glass surfaces: light rgba(255,255,255,.72–.88); dark rgba(28,48,49,.80–.94); border light rgba(255,255,255,.75), dark rgba(174,199,192,.18); blur 12–20px on a limited number of layers; soft shadow e.g. 0 8px 32px rgba(23,53,50,.08). Use stronger opaque surfaces for modals, inputs, charts, dense data. Verify actual contrast against composited background, not token values alone. CSS variables and Tailwind theme tokens, no scattered hardcoded colors. Reduced transparency fallback and optional user setting; avoid GPU-heavy animated full-screen blur. Respect reduced motion and high contrast. Suggested fonts Plus Jakarta Sans for headings, Inter for body; Lucide icons; 8px spacing scale, 16–24px card radii, 12–16px form controls, pill chips; minimum 44px touch target; 16px base body text. Motion 150–250ms ease-out, no mandatory animations, no flashing; state feedback accessible.

### 5.2 Participant navigation

Mobile bottom tabs: Home, Explore, Wallet, Memories, Profile. Desktop responsive sidebar. Home top: greeting, event switcher, notifications, next event cover with legible overlay, countdown, Going total, optional Undecided/Pass/No Response totals, link to sharing-attendance list, own RSVP with privacy choice, next actions, personal wallet and readiness, upcoming itinerary, announcements. Show separate registered/eligible/Going/actual check-in labels. No private RSVP identities in participant dashboard. Explore groups modules by Planning, Travel, Food & Equipment, Games, Activities, Contacts and Safety. Wallet: balance, obligations, pay, receipt status, shared expenses, settlements, budget. Memories: gallery/studio. Profile: contacts, origin, transport, settings, privacy, notification setup and history. Live Mode changes Home priority.

### 5.3 Admin navigation

Desktop sidebar groups: Overview (command center, events, participants), Planning (poll/forms, suggestions, itinerary, activities, tasks), Operations (food, transport, overnight/equipment, games/prizes), Finance (budget, contributions, verification, expenses, refunds/reports), Communication (announcements, notification jobs, media), Administration (roles, audit, settings, archives). Mobile: compact top bar/event switcher, drawer or grouped navigation, sticky action buttons and responsive list cards; tables can scroll within own region only. Participant detail drawer shows RSVP state, visibility indicator, private reason if authorized, activities, operational readiness, transport, finances if authorized. Poll results UI has no individual ballot tab. Admin builder: draft/preview/publish, unsaved-change warning, validation, version history and confirmation for consequential changes.

### 5.4 UI states and accessibility

320px–1440px+ responsive layouts (test 320/360/390/768/1024/1440); no page horizontal overflow. Keyboard navigation, visible focus, semantic headings/forms, aria labels, screen-reader status announcements, text + icon status not color alone, WCAG 2.2 AA target (normal text 4.5:1, large 3:1, meaningful nontext 3:1). Loading skeleton, empty state, error retry, disabled/pending buttons, success only after confirmed server result. Avoid layout shifts; mobile sheet/dialog focus trap and return; support safe-area insets, reduced motion and opaque fallback. English/Taglish labels, UTF-8 free text. Visual design is proposed, not a generated or implemented UI.

## 6. Data and service contracts

Suggested PostgreSQL entities (names illustrative, not migrations): profiles, groups, group_memberships, event_memberships, roles/permissions, events/event_modules, rsvp_responses, attendance_logs, polls/poll_options/poll_eligibility/anonymous_ballots, suggestions/comments/reactions, faculty_nominations/invitations, activities/activity_participants, vehicles/ride_offers/ride_requests/ride_assignments, food_groups/food_group_members/food_items/food_assignments, accommodation/occupants, equipment/volunteers/inventory, tasks/assignments/personal_checklist, games/teams/scores/materials/prizes, budgets/contributions/obligations/expenses/expense_payers/expense_splits/payments/payment_allocations/settlements/refunds/reimbursements/fund_ledger, itinerary_items/versions, announcements/posts, media_albums/media_assets/consent/story_templates/compilation_jobs/exports, notifications/push_subscriptions/scheduled_reminders, audit_logs/archives.

Core RSVP schema: `event_id`, `user_id`, `status` enum going|undecided|pass, `visibility` enum members|admin_only, `reason` nullable text, created/updated timestamps, version; unique(event_id,user_id), scoped membership FK; check nonblank reason for undecided/pass. No Response derived, not stored. Separate administrative audit with restricted access. Default private visibility. Do not include raw RSVP data in publicly readable DB views. Aggregate service only returns allowed counts; named public service only returns explicitly public rows. Admin service returns scoped private data with separate reason permission. Keep anonymous ballot storage separated from RSVP and normal audit. Require unique membership, valid role scope and row-level authorization. Use exact monetary values, immutable financial records and atomic operations. Media storage is private; short-lived authorized download URLs; no public receipt buckets.

Illustrative service/API contract (route names can be refined):

| Operation | Access and response |
|---|---|
| GET /events/:id/attendance/summary | Authorized event member; eligible, going, undecided, pass, noResponse, actual check-in aggregate as permitted |
| GET /events/:id/attendance/shared | Authorized member; public RSVP names/status only, no reasons |
| GET /events/:id/attendance/me | Own RSVP only |
| PUT /events/:id/attendance/me | Own status/visibility/reason; enforce deadline, validation; refresh counts/reminders transactionally or reliable outbox |
| PATCH /events/:id/attendance/me/visibility | Own visibility only, no deadline block |
| GET /admin/events/:id/attendance | Scoped admin; full eligible roster, private status, reasons only with permission |
| POST /admin/events/:id/polls | Scoped admin; validated draft, locked mandatory anonymity |
| POST /polls/:id/vote | Eligible user; one ballot, no identified preference response in admin logs |
| GET /polls/:id/results | Allowed aggregates only, release policy |
| POST /admin/events/:id/itinerary/publish | Scoped admin; revision, changes and reminder jobs |
| POST /events/:id/payments | Member submits pending payment, no cash transfer |
| POST /admin/payments/:id/verify | Finance permission; idempotent atomic ledger update |
| POST /rides/:id/accept | Driver/authorized coordinator as applicable; atomic seat limit |
| POST /notifications/subscribe | Authenticated own device; validated subscription |
| POST /studio/jobs | Authorized consent-filtered rendering job |

Return consistent validation/authorization/conflict responses; 401 unauthenticated, 403 unauthorized, 409 conflict, 422 validation where suitable. Do not expose privileged fields in error text. Use server-side validation, data access layer and typed contracts. Realtime participant channels receive safe aggregate invalidation only; never raw private-row change streams. Server enforces authorization on every refresh and mutation.

## 7. Non-functional requirements

- Security: HTTPS, secure authentication/session handling, server RBAC and group isolation, safe input/query validation, file checks, rate limits, secrets environment-only, audit and least privilege, dependency review, backup/recovery and production monitoring. Owner-only payout account settings; no GCash MPIN/OTP. Restrict private reasons, payment receipts, emergency/allergy records and media. No sensitive data in browser logs, caches or push previews.
- Privacy: minimize data, explain RSVP visibility vs anonymous voting, permission-based contact and media consent, retention/deletion controls, protected exports, no global location tracking, anonymous preference identity separation; test indirect exposure. No guarantee against inference in small groups.
- Performance: proposed LCP target <=2.5s at 75th percentile on representative mobile conditions; lazy media, thumbnails, pagination, efficient aggregates, no excessive blur; render jobs asynchronous. Actual performance to be measured. Proposed 99.5% monthly uptime depends on infrastructure, not a promise.
- Accessibility: WCAG 2.2 AA target, keyboard/touch/screen reader, reduced motion, contrast across glass backgrounds and light/dark mode, text resizing and responsive design.
- Reliability: idempotent payment approval and notification jobs, atomic ride capacity and financial operations, outbox/retry, consistent status transitions, backups and restore test. Do not silently lose drafts or show fake success.
- Compatibility: supported modern Android/iOS/desktop browsers with feature detection; Web Push requires permission/support, PWA on compatible iOS Home Screen; graceful fallbacks for push, blur, media and offline.
- Maintainability: Node.js, Tailwind CSS, TypeScript recommended, modular services/components, centralized tokens/validation, tests, migration scripts, documented environment setup. No hardcoded member arrays/fees/events outside clearly marked dev fixtures; no production seed containing personal data beyond protected configuration.
- Scalability: dynamic roster; paginate, index event/group/status queries, queue media and reminders; actual quotas depend on chosen plan. No fixed class size, optional event/activity capacities only.

## 8. Business rules and cross-module automations

1. Registration adds eligible membership only when authorized; does not imply Going. Count all Going regardless of visibility. Admin knows private RSVP; other members see only opt-in names and aggregate counts. RSVP reasons never public.
2. Undecided/Pass reasons mandatory on main and optional activity polls; faculty No/Undecided anonymous reasons; declining to offer ride is voluntary without reason. Private RSVP visibility can change independently. Anonymous preference identity never exposed to admin UI/export.
3. Faculty consultation only, no former-classmate poll or personal plus-one category. No fixed 31/32 participant logic.
4. Going schedules reminders, Undecided follow-up, Pass cancels obsolete attendance reminders. Changes to published assembly time update future jobs and notify impacted users. No guaranteed native alarm or automatic Clock permission bypass.
5. Join activity updates estimated cost and applicable checklist; confirmed task/food/equipment adds operational checklist. Admin finalizes contributions with agreed membership snapshot; no new charge from preference vote or private visibility change. Cancel/change RSVP does not erase prior commitments; approved adjustments/refunds only.
6. Driver approval reserves a safe seat atomically; cancel releases seat and notifies. Tent/room capacity validated. Volunteer is not charged without agreement.
7. Approved game links itinerary/materials; purchased item links one expense; prize fund distinct. Verified GCash payment updates obligation + official ledger atomically; pending does not count. Separate personal expense settlements from official fund.
8. Publish itinerary/poll/activity/contribution only after validation; draft not visible to participants. Poll changes after response require new version. Module disable preserves data and obligations. Admin cannot expose private RSVP or preference identity by changing settings.
9. Upload media to correct event; consent applies to preview/render/download; no unauthorized sharing. Event completion opens settlement, feedback and recap; archive preserves authorized records.
10. Send targeted notifications only to authorized recipients; avoid revealing private RSVP via lock screen or public feed. Private RSVP does not prevent necessary admin coordination; other identities disclosed only for explicit logistical interactions.

## 9. Acceptance and regression test matrix

| ID | Scenario | Expected result |
|---|---|---|
| T01 | Register 1, 31, 47 or more users | Dynamic eligible counts, no hardcoded roster |
| T02 | New authorized member has no RSVP | No Response, not Going |
| T03 | Undecided or Pass blank/whitespace reason | Client and server reject |
| T04 | Filipino/Taglish or Personal reason | Accepted and protected |
| T05 | Going with members visibility | Count +1, named public RSVP visible |
| T06 | Going with admin_only visibility | Count +1, no name/status in participant list, admin sees full row |
| T07 | Switch members to admin_only | Count unchanged; name removed from lists, cache/realtime/export/feed |
| T08 | Switch Going to Undecided with reason | Counts update once; obsolete attendance reminders cancelled, follow-up scheduled |
| T09 | Private Pass/Undecided | Admin with reason permission sees reason; no participant sees it |
| T10 | Other user queries own/admin endpoints or raw DB | Denied or own/aggregate scope only |
| T11 | Admin without reason permission | Named roster allowed if scoped; reason omitted |
| T12 | Sum statuses vs roster | Going + Undecided + Pass + No Response = eligible; no negative/duplicate |
| T13 | Simultaneous RSVP updates/retries | Unique current row and correct aggregates |
| T14 | Private RSVP user joins ride/food | Only necessary operational identity visible to relevant users; RSVP still private |
| T15 | Anonymous faculty vote, reason required for No/Undecided | Vote counted, no voter identity or linked reason in admin/export |
| T16 | Duplicate anonymous vote/unauthorized poll | Rejected; no linkage exposed |
| T17 | Admin tries changing mandatory anonymity | Denied |
| T18 | Admin creates poll/form with conditions | Preview/publish; valid eligible answers; conditional required reason enforced |
| T19 | Admin changes answered options | New version/replacement required, existing results retained |
| T20 | Admin adds activity/module | Published configuration available without redeploy; draft hidden |
| T21 | Admin disables activity with obligations | Records retained; no silent debt removal |
| T22 | Admin creates multi-day itinerary, then changes assembly | Published revision visible; future reminders rebuilt |
| T23 | Decline pasakay/angkas | No reason required |
| T24 | Concurrent accept for last seat | Only one succeeds; no oversubscription |
| T25 | Join food group, accept task, volunteer tent | Group/stock/checklist update correctly |
| T26 | Assign more room occupants than capacity | Reject |
| T27 | Game vote and finalize | Anonymous result; selected game added to itinerary, material tasks possible |
| T28 | Materials purchase with linked expense | One ledger/expense recognition |
| T29 | Split PHP 100 among 3, payer outside split | Exact centavo totals and correct balances |
| T30 | Multiple payers, exact/percentage mismatch | Invalid totals rejected |
| T31 | Pass optional activity | No new unapproved charge |
| T32 | Publish finalized contribution then roster changes | No silent recalculation; adjustment required |
| T33 | Pending GCash receipt | No verified collection credit |
| T34 | Verify same transaction twice/concurrent | Exactly one credit and ledger entry |
| T35 | Duplicate reference/rejection | Flag/deny appropriately with reason |
| T36 | Partial/combined/on-behalf payment | Exact allocation, correct remaining balances |
| T37 | Refund/reimbursement/reversal | Correct audited ledger and report totals |
| T38 | Participant tries verify payment or change GCash | Denied |
| T39 | Notification permission denied | App works; in-app/calendar fallback |
| T40 | Going with supported subscription | Future jobs created once; due push attempt recorded |
| T41 | Change event time/cancel/Pass | Obsolete jobs canceled or superseded; no duplicates |
| T42 | Wake-up cross midnight and quiet hours | Correct timezone/date and opt-in behavior |
| T43 | Invalid push subscription or retry | Safe retry/cleanup; no fake delivered/read claim |
| T44 | Unauthorized group/API/storage/export access | Denied |
| T45 | Admin role revoked | Subsequent admin operations denied |
| T46 | Upload valid/invalid media or duplicate | Correct progress, reject invalid, scope-aware dedupe |
| T47 | Media excluded from public recap | Not used in render/export |
| T48 | Render fails | Clear failure, retry; no false success |
| T49 | 320/390/768/1440 widths and light/dark | No overflow, readable contrast, accessible navigation |
| T50 | Blur unsupported/reduced motion | Opaque fallback and restrained/no animation |
| T51 | Finance report | Reconciles ledger, no unauthorized receipts or private RSVP names |
| T52 | Archive/restore event | Authorized historical access; preserved financial records |
| T53 | Private RSVP metadata via search/feed/notifications/realtime | No direct named disclosure to other participants |
| T54 | Permission changed to private while public list open | List invalidated/refreshed, no subsequent server disclosure; previously seen info cannot be erased |
| T55 | Faculty decision without old-classmate question | Faculty flow only; former classmates register normally |
| T56 | User selects native alarm option | Clear manual/calendar guidance; no false claim Clock alarm created |

## 10. Development sequence and instructions for Codex

1. Establish requirements baseline, route map, design tokens, reusable accessible components and mobile/admin layouts. Scaffold Node.js/Tailwind; optional Next.js/TypeScript. If database is deferred, use explicitly labeled mock repository adapters and dev-only fixtures; do not pretend auth, payment, push or persistence is real.
2. Implement actual auth, memberships, scoped RBAC, database migrations and RSVP core before enabling real usage. Add visibility and anonymous ballot architecture from the beginning, not as a UI-only patch. Unit/integration tests for count and privacy contracts.
3. Implement event, admin configuration, polls/forms, faculty, suggestions and itinerary; test versioning and publish behavior.
4. Implement contributions, exact expenses, manual GCash payment submission/verification, ledger, adjustments, reports and tests; then transport, food, tasks, equipment, overnight/videoke/drinks.
5. Games, prizes, material purchasing, team and live event tooling; then contact/feed, admin targeted announcements and notification jobs/PWA. Test on actual supported devices; external scheduler must support required cadence.
6. Gallery and consent, template-based stories and video worker; supplementary utilities, offline mode, feedback/archive, performance and accessibility; production deployment only after integration and privacy checks.

Implementation conventions: no hardcoded participant count, hardcoded production role credentials, or public phone/GCash config. No placeholder buttons presented as functional. Keep typed schemas, form validation on client and server, module configuration persisted, loading/error/empty states, auditable changes, migrations, tests and README/.env.example with placeholder values only. Run build/lint/typecheck/tests before declaring a phase done; report any failing checks, incomplete modules and real dependencies. Do not create or deploy a live database or external service until the owner authorizes that phase. Prioritize the confirmed requirements over visual decoration. Do not cut scope silently; maintain status of each module and acceptance test.

## 11. Open design decisions and limitations

The owner has confirmed the system concept, two portals, private attendance option visible to Admin, aggregate attendance dashboard, anonymous preference polls, Undecided/Pass reasons, dynamic membership and admin configuration, GCash number, Node.js/Tailwind, liquid glass direction and eventual Vercel deployment. The privacy-first default, colors, route names, provider stack, reminder defaults, performance targets, and implementation phases are proposed choices. Exact database schema, anonymous ballot protocol, hosting costs/quotas, scheduler cadence, media storage limits, legal retention rules, actual event details, fees and deployment credentials require implementation review. Push delivery is best effort, not a native Clock alarm. GCash manual verification only initially. Video rendering may need a separate service. Existing named information cannot be retroactively removed from another user's memory or downloaded copy. This is documentation only: no code, account, transaction, notification, database or deployment has been created.

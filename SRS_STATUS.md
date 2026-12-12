# Gatherly SRS implementation status

The running local build uses the hosted Supabase project. SQL migrations 001 to 016 were applied.
The signed-in admin Venue options screen was checked in the browser. The hosted poll has one
draft for this outing and no test venues or votes were created.

| SRS modules | Status |
| --- | --- |
| MOD-01, MOD-02 | Email auth and initial profile implemented. Rich profile, reset UI and OAuth pending. |
| MOD-03, MOD-04 | Single outing with approved membership and a final venue. Multiple groups/events and lifecycle pending. |
| MOD-05 | Current RSVP, attendance totals, required reasons and private RSVP boundaries implemented. Deadlines, revision history and attendance export pending. |
| MOD-06, MOD-08 | Anonymous/named suggestions, board filters, admin status and reply, and anonymous faculty invite poll with a final decision and coordinator implemented. Attachments, reactions, moderation and the nomination/invite lifecycle pending. |
| MOD-07 | One anonymous single-choice venue poll implemented. Faculty Yes/Undecided/No and reason validation also implemented. Other poll types, deadlines and versioning pending. |
| MOD-09 | Optional activities, estimate, capacity, deadlines and private participation implemented. Photos and checklist links pending. |
| MOD-10 | Outbound and return rides, offers, requests, waitlist, seat approval, booking limits, cancellations and scoped contact details implemented. Per-event profile overrides, notifications and admin transport overview pending. |
| MOD-11 | Meal groups, menu, capacity, joining, grocery assignments and progress implemented. Allergy access, procurement reconciliation, and checklist links pending. |
| MOD-12 | Equipment quantities, voluntary offers, assignment, delivery, returns and shortage counts implemented. Procurement and expense linking pending. |
| MOD-13 | Task priority, deadline, reassignment and completion confirmation, personal packing and checklist items from activities, food, gear and rides implemented. Multi-assignment, attachments and reminders pending. |
| MOD-14 | Overnight activity RSVP integration, room/tent booking and capacity, cancellation and scoped occupants implemented. Sleeping preferences and accommodation cost rules pending. |
| MOD-15 | Videoke rental details, supplier, reservation, delivery and participant song queue implemented. Agreed expense linking pending. |
| MOD-16 | Non-alcoholic preferences, supplies, buyer assignments and purchase status linked to optional activities. Adult eligibility, alcoholic choices and financial/receipt links pending. |
| MOD-17 | Custom game library, anonymous multi-choice poll, finalization with itinerary link, scoreboard and score history. Elimination brackets, round-robin standings and score advancement implemented. Templates, automatic team generation and roles beyond admin pending. |
| MOD-18 | Category planning limits, item purchase and award records. Affordability poll, sponsorships and reconciliation to official contributions pending. |
| MOD-19 | Shared expenses, multiple payer input, equal/exact/percentage shares, scoped receipt access and net balances implemented. Direct settlement records with recipient confirmation and per-expense outstanding balances implemented. Disputes, adjustments and cross-expense netting pending. |
| MOD-20, MOD-21 | Protected GCash instructions, multiple allocations, partial and on-behalf payments, receipt review, duplicate reference detection, verification/rejection/reversal audit implemented. Recipient changes and notifications pending. |
| MOD-22, MOD-38 | Contribution publishing, personal wallet and expected/verified/outstanding totals implemented. Refund approval, cancellation and payout records implemented. Official cash reconciliation now includes opening balances, verified collections, refunds, recorded sponsorships, fund expenses and reimbursements, with audited reversals and CSV. Linked receipt matching, budget controls, refundable obligations, and richer contribution configuration remain pending. |
| MOD-23, MOD-37 | Admin can add and remove itinerary items. Multi-day management, versioning and calendar export pending. |
| MOD-24, MOD-25 | In-app announcements with pin and read status, personal schedule/task/ride/payment reminders, itinerary calendar download. Opt-in Web Push, durable queue with retries, notices and date-based Going reminders implemented on the running Node host. Dedicated always-on scheduler, reminder preferences, direct messages and meeting tools pending. |
| MOD-26 | Manual live check-in/out, admin roster and counts, recent/upcoming itinerary, and quick operational links. QR and richer event-day coordination pending. |
| MOD-27 | Private Supabase photo Storage, album filters, consent, deduplication, resizing and EXIF removal, download and hide. Bulk upload, videos, reactions, comments and storage retention pending. |
| MOD-28 | Portrait photo-to-MP4 recap with opt-in per photo, consent recheck at download, and local background render. Source videos, editing, audio, permanent worker storage and additional output formats pending. |
| MOD-29 | Admin aggregate attendance, financial and operations reports with CSV. PDF, detailed filters and full cash reconciliation pending. |
| MOD-30, MOD-33, MOD-34, MOD-41 | Admin and participant access for one outing, approval and blocking implemented. Granular permissions, audit history and scoped multi-event administration pending. |
| MOD-31 | Venue option cards, location, details, photo, entrance and cottage rates implemented. Reservation and other utilities pending. |
| MOD-32, MOD-35, MOD-36, MOD-39 to MOD-40 | Event archive snapshots (`MOD-32`), dynamic module configuration & draft/publish/lifecycle (`MOD-35`), multi-question conditional poll & form builder (`MOD-36`), committees & batch task assignments (`MOD-39`), and audience-previewed targeted notifications with private inbox acknowledgment (`MOD-40`) are implemented in `admin-event.mjs`, `forms-builder.mjs`, `public/forms-client.js`, wired into `app.mjs` and navigation, with SQL migrations `017` and `018` ready to apply in Supabase. |

## Venue options

In Admin, add at least two options and open voting. Opening the poll freezes the option set.
An approved member can submit one ballot. Admin closes voting to release aggregate results,
with totals withheld below three ballots. The admin can save the selected location in the
separate Venue form. Photo uploads accept JPG, PNG or WebP up to 1 MB.

The database separates participation receipts and ballots. Gatherly exposes no receipt-to-choice
link or live option totals to participants or organizers. Hosting operators retain infrastructure access.

## Verification

The hosted venue migration was exercised inside a rolled-back transaction. Verified PNG
storage/readback, one accepted vote, duplicate rejection, rejection after closure,
suppression below three votes, and publication of aggregate totals at three ballots.
Node tests separately exercised multipart uploads, false and oversized images, and
voting UI states. A live browser upload using a user's file and a real participant
ballot were not submitted to the outing. Production deployment and external services remain pending.


Migrations 006 and 007 were applied. Rolled-back Supabase tests verified fee assignment,
receipt retrieval, combined allocation validation, duplicate-reference rejection,
pending balance, partial verified credit, idempotent approval, audited reversal,
and persistence of shared expense centavos. No actual money transfer or live payment was made.


Migrations 008 and 009 were applied. Hosted tests used a rolled-back transaction to verify
recipient-only settlement confirmation, remaining-balance caps, refund approval and payout,
ride seat limits and contact privacy, and food group capacity and assignment transitions.
Refund records track cash returned separately from the original contribution allocation.
No actual payouts or transfers were made.


Migrations 010 and 011 were applied. A hosted rollback test verified admin equipment approval,
task completion confirmation, separation of private packing notes, capacity and eligibility
for room bookings, opt-out release, and permissions to mark videoke songs sung.


Migrations 012 and 013 were applied. Hosted rollback checks covered eligible drinks,
duplicate game ballots, unpublished totals, prize budget limits and awards,
announcements and read acknowledgments, photo object metadata and hide permissions,
and report totals. Local tests cover photo processing and timezone-aware calendar export.
The hosted test used a temporary Storage catalog row; it did not upload user media.


Migrations 014 to 016 were applied. Hosted rollback checks verified check-in eligibility and privacy,
bracket advancement and score immutability, cash totals and reversal, and push subscription validation,
queue claiming and duplicate lease handling. The PNG-to-H.264 MP4 render was executed locally.
No browser subscription was enrolled and no real push was sent during verification.

# Event deletion with historical reporting — stage 1

An archived EVENT can be hard-deleted by ADMIN or an active OWNER/MANAGER of the canonical active business (same membership policy as event content updates). MODERATOR remains unable to hard-delete archived events. No global BUSINESS_OWNER role bypass.

The deletion transaction locks Activity, verifies the status and permissions, checks history dependencies, creates DeletedEventPublication (minimal id, title, canonical business, created/deleted timestamps), removes search/media links, deactivates story projections, and deletes Activity. Raw UserEvent is not removed. Analytics lists/detail use the history identity; deleted events do not appear in the editable publications list. Dashboard metric totals include the historical identity.

Events with booking/slot history (all statuses), plan items, saved ideas, Boost/promotion history, direct threads, journal links, imported records, reoffers, or feedback remain in the archive and return 409 with reasons. This is deliberate fail-closed behavior, not a promise that those relationships can already be detached safely. No media file is deleted.

Stage 2: separate user plan / booking / promotion history from live catalog identity, retain booking and payment audit trails, then allow hard deletion after completion/financial reconciliation; design the completed tab using the final schedule semantics. Do not equate archive status with completed occurrence. No PROD mutation or data cleanup in this stage. Migration is additive; deploy before enabling new code; no destructive migration/rollback.

Verification: unit lifecycle and actual PostgreSQL fixture tests for ownership, active business, draft/published/archived state, physical deletion, raw and reported analytics preservation, historical relationships and rollback.

## Stage 1 extension — duplicate prevention and SEO

- Derived completed cabinet view: finite published schedules with all non-withdrawn sessions before today's Minsk calendar date. No automatic status mutation; uncertain, ongoing and same-day schedules stay active. Exact end-time handling is deferred to the schedule work.
- Wizard title check (debounced, abortable, canonical active business membership) returns only its own matches including archive/drafts. Server publication and approval check same title + location + organizer + category + overlapping exact session under a business row lock; ambiguous or new-date occurrences are not hard-blocked. No auto-merge.
- Archive snapshots are captured only from PUBLISHED, not from pending/unreviewed content. A read-only SEO page remains when ARCHIVED or restored to DRAFT/PENDING/NEEDS_REVISION. No booking or purchase CTA; disabled businesses excluded. Definitely completed finite published schedules use a read-only historical view at their existing URL, with current alternatives. Sitemap includes indexable snapshots. Legacy archives without proof are not automatically exposed.
- Manual hard delete reserves canonical path and prior slugs; old paths answer standard 404 (no automatic irrelevant redirects). Generated and manually changed slugs respect reserved addresses. Explicit confirmation warns of SEO loss. True 410, verified replacement redirects, and GSC traffic review are follow-up items, not implemented here.
- Cross-tenant/import-wide duplicate audit, safe merge and preservation of removed past session rows must be coordinated with the schedule/analytics branches. No historical content/data was automatically deleted.

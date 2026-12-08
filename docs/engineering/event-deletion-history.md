# Event deletion with historical reporting — stage 1

An archived EVENT can be hard-deleted by ADMIN or an active OWNER/MANAGER of the canonical active business (same membership policy as event content updates). MODERATOR remains unable to hard-delete archived events. No global BUSINESS_OWNER role bypass.

The deletion transaction locks Activity, verifies the status and permissions, checks history dependencies, creates DeletedEventPublication (minimal id, title, canonical business, created/deleted timestamps), removes search/media links, deactivates story projections, and deletes Activity. Raw UserEvent is not removed. Analytics lists/detail use the history identity; deleted events do not appear in the editable publications list. Dashboard metric totals include the historical identity.

Events with booking/slot history (all statuses), plan items, saved ideas, Boost/promotion history, direct threads, journal links, imported records, reoffers, or feedback remain in the archive and return 409 with reasons. This is deliberate fail-closed behavior, not a promise that those relationships can already be detached safely. No media file is deleted.

Stage 2: separate user plan / booking / promotion history from live catalog identity, retain booking and payment audit trails, then allow hard deletion after completion/financial reconciliation; design the completed tab using the final schedule semantics. Do not equate archive status with completed occurrence. No PROD mutation or data cleanup in this stage. Migration is additive; deploy before enabling new code; no destructive migration/rollback.

Verification: unit lifecycle and actual PostgreSQL fixture tests for ownership, active business, draft/published/archived state, physical deletion, raw and reported analytics preservation, historical relationships and rollback.

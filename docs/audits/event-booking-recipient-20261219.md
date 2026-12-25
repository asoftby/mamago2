# Event booking recipient — 2026-12-19

Base: `35b6a59355e1b63a0ce2d29d56a36643a42fdca7` (origin/dev).

## Incident and decision

Read-only DEV query plus public event page: the reported event is PUBLISHED,
with native USE_PUBLICATION_SLOTS mode, 22 upcoming sessions and one BookingRequest.
That request belongs to exactly the Activity.businessId. The author has a
different cabinet and no active membership with the actual booking recipient;
the linked Place.ownerBusinessId matches Activity.businessId. The event is
within the default 30-item list for the recipient. This is not a missing booking
or failed schedule sync; the other cabinet is correctly excluded.
The owner confirmed on 2026-12-19: preserve the recipient (venue business)
and show it explicitly in the wizard, without giving mamaGo access to foreign bookings.

## Existing architecture

- EVENT: Activity.businessId identifies the recipient; ActivitySession and
  scheduleJson describe available occurrences. The publication wizard derives
  booking columns. Public and manual BookingRequest writes share the transactional
  booking service and reuse the same event/session IDs.
- OFFER/class: OfferBooking, OfferClassGroup and OfferSession describe schedules
  and capacity. reserveSlot creates the BookingRequest and any resource allocation
  atomically. No duplicated Activity or event session is required.
- PARTY: PartyOrder/PartyOrderItem and provider OFFER are specific to quote and
  confirmation lifecycle; BookingRequest(kind=PARTY) integrates with the same
  business inbox. Do not convert these to standard event requests.
- Inbox: getBusinessInbox and bookingBucket project each kind and existing
  businessId without granting access to the author of another business's content.

## Verification

A disposable localhost PostgreSQL integration test verifies a foreign editor's
event is selectable and manually bookable by the actual recipient only and visible
in that recipient's inbox, not in the author's. Existing event concurrency,
capacity, replay, date/session and public booking tests remain in the suite.
The class schedule integration suite also passed 18 tests. Party DB suite needs
the repository's dedicated localhost:5434/mamago_birthday_it environment; its
guard stopped the isolated nonmatching database invocation. No party runtime
verification is claimed. No flags, deployments, DEV data writes or PROD changes.

## Follow-up candidates, separate from this incident

Manual calendar options currently parse scheduleJson without the explicit bookingMode
used by the public/write paths; legacy scheduled entries may diverge. Also review
recipient reconciliation when a Place is changed or resolved at submission, including
existing BookingRequests and ACL: do not automatically move previously created
requests. These are separate acceptance contracts, not reasons to widen access in
the reported case.

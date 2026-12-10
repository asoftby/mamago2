# Release Fast Path — #1480, phase 1

The generator `prepare-prod-release.py` stages the existing strict manifest format. It
does not publish, authorize or deploy releases. It neither trusts a mutable tag nor
changes the backup policy. The trusted upstream pipeline must verify CI/review,
DEV health, OCI identity, current PROD SHA, successful migration inventory (including
no failed/unfinished migrations), and rollback evidence before supplying metadata.
The executor independently checks current PROD state, registry and attestation.

Input metadata fields: dev_tag, source_sha, image_digest, previous_prod_sha,
target_inventory_sha256, applied_inventory_sha256, rollback_evidence (source_sha,
image_digest, previous_prod_sha, both inventory digests, compatible, data_steps).
Inventories contain one exact migration name per line; the canonical digest is SHA-256
of the sorted names with LF after each name (empty applied inventory hashes empty bytes).
A new staging directory under a private owner-controlled parent is required. Files are
validated in a temporary sibling and atomically renamed to the final name only on success.
The generator's explicit RC flags/prices are the current release policy floor, not a
deduction from the loader schema; update/review them when the product release policy changes.
The generator is not a review or a trust root. A local file asserting compatibility
is not sufficient evidence for PROD.

Next phases: derive inputs from verified CI/DEV/PROD evidence, add constrained
publisher, automate fresh backup proof and promotion in parallel, measure actual
latency. Keep final owner-only confirmation in Telegram and all existing strict
preflight checks until replacement controls have been independently tested.

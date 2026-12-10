# Release Fast Path — #1480, phase 1

The generator `prepare-prod-release.py` stages the existing strict manifest format. It
does not publish, authorize or deploy releases. It neither trusts a mutable tag nor
changes the backup policy. The trusted upstream pipeline must verify CI/review,
DEV health, OCI identity, current PROD SHA, successful migration inventory (including
no failed/unfinished migrations), and rollback evidence before supplying metadata.
The executor independently checks current PROD state, registry and attestation.

Input metadata fields: dev_tag, source_sha, image_digest, previous_prod_sha,
rollback_evidence (source_sha, image_digest, previous_prod_sha, compatible, data_steps).
Inventories contain one exact migration name per line. A new staging directory is
required; no existing release file is overwritten. A failed stage is never published.
The generator is not a review or a trust root. A local file asserting compatibility
is not sufficient evidence for PROD.

Next phases: derive inputs from verified CI/DEV/PROD evidence, add constrained
publisher, automate fresh backup proof and promotion in parallel, measure actual
latency. Keep final owner-only confirmation in Telegram and all existing strict
preflight checks until replacement controls have been independently tested.

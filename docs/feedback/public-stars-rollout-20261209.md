# Public stars rollout (2026-12-09)

- Personal Experience/FeedbackReaction sentiment stays private (-1/0/+1). Journal reactions are unchanged. Public stars are integer 1–5 with optional text, verified account phone and explicit publication consent. No legacy emoji conversion or backfill.
- EVENT, PLACE, OFFER share FeedbackReview and the `public-review` occurrence key (one public review per authenticated author and target). A place review from its detail page or a plan visit is the same public review. Old PlaceReview rows retain their existing moderation and public history; Google is never included in the native mean. Legacy place reviews lack a reliable author ID, so their pre-existing name-based duplicate guard is retained.
- Review approval/rejection/withdrawal uses status and version CAS; status, exact count/sum trigger and in-app author notice commit together. Published averages are displayed only at five native ratings. Listing readers batch-load the summary for visible IDs; a review-free detail page uses a single summary lookup. No rating recomputations from Google text samples.
- The migration is additive. It does not publish or convert historical comments. In a rollback to the previous image new public reviews stay in the DB but the previous UI does not render them. The old writer can still create private reaction/review rows without public consent; the summary trigger ignores them.
- Confirm visit identities by real database activityId, placeId or offerId; slug-only legacy visits are not automatically attributed to an ambiguous place. Visit confirmation is self-reported, not proof of purchase. Travel is not enabled by this change.

## Production diagnosis (read-only)

Run only after connecting via the approved VPN and verifying the production database identity. Do not select private review text or perform UPDATEs to recover older comments.

```sql
BEGIN READ ONLY;
SELECT "entityType", count(*) AS visits,
  count(*) FILTER (WHERE "feedbackSentiment" IS NOT NULL) AS reactions,
  count(*) FILTER (WHERE "feedbackComment" IS NOT NULL AND btrim("feedbackComment") <> '') AS personal_comments
FROM "Experience" GROUP BY "entityType";
SELECT source, status, count(*) FROM "PlaceReview" GROUP BY source, status;
SELECT r."targetType", f.status, count(*) FROM "FeedbackReview" f
JOIN "FeedbackReaction" r ON r.id = f."reactionId" GROUP BY r."targetType", f.status;
ROLLBACK;
```

Also verify `FEEDBACK_V1_WRITE_ENABLED` in the running application's environment (report only that flag, not the environment contents). The old admin page read PlaceReview only; with the old flag off, visit feedback was written only to Experience. A historical personal comment can be explicitly copied by its author into a new star review from visit history. Do not reclassify it as public without this new submission.

## Release gate

Apply all migrations on disposable PostgreSQL first. Run the new public-feedback integration and existing experience regression suite; require normal push gate and green GitHub CI, pin the approved DEV image digest, rehearse on DEV, then promote the same digest and use the normal production backup/preflight flow. Do not bypass VPN or manual release controls.

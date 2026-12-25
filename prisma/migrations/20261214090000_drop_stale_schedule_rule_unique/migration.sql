-- 20261027150000_offer_class_groups meant to drop this unique index, but named
-- it without PostgreSQL's 63-character truncation, so DROP IF EXISTS did nothing
-- and two class groups with the same day, time and period could not be saved.
DROP INDEX IF EXISTS "OfferScheduleRule_offerBookingId_weekday_startMinutes_endMi_key";

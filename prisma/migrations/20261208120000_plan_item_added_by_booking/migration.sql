-- Marks plan items created by a booking request (not saved by the user).
-- Additive and rollback-safe: older code ignores the column; the constant
-- default needs no table rewrite on PostgreSQL 11+.
-- AlterTable
ALTER TABLE "PlanItem" ADD COLUMN "addedByBooking" BOOLEAN NOT NULL DEFAULT false;

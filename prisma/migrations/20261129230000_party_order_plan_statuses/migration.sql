-- Birthday builder TO-BE wave 3.1 (owner decision D-UX3): additive enum values only.
-- Existing statuses and rows are unchanged.
-- AGREED: the parent confirmed the final plan and every requested service is confirmed.
-- CHANGE_PENDING: reserved for change requests after AGREED (wave 4), not produced yet.
-- COMPLETED: the party date has passed for an agreed/confirmed order.
ALTER TYPE "PartyOrderStatus" ADD VALUE IF NOT EXISTS 'AGREED';
ALTER TYPE "PartyOrderStatus" ADD VALUE IF NOT EXISTS 'CHANGE_PENDING';
ALTER TYPE "PartyOrderStatus" ADD VALUE IF NOT EXISTS 'COMPLETED';

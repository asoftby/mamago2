-- Server-generated package add-ons; separate from independent PartyOrderItem rows.
ALTER TABLE "PartyOrder" ADD COLUMN "packageAddonSnapshot" JSONB;

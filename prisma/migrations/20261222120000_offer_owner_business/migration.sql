-- Online-only classes may have no Place, so the owning business is stored on the Offer itself.
-- Additive: existing offers keep NULL and are still owned through their Place.
ALTER TABLE "Offer" ADD COLUMN "ownerBusinessId" TEXT;

CREATE INDEX "Offer_ownerBusinessId_idx" ON "Offer"("ownerBusinessId");

ALTER TABLE "Offer" ADD CONSTRAINT "Offer_ownerBusinessId_fkey" FOREIGN KEY ("ownerBusinessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;

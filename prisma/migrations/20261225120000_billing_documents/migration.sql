-- Seller and offer versions, invoices and service acts. New tables only, no data changes.

-- CreateEnum
CREATE TYPE "BillingInvoiceStatus" AS ENUM ('ISSUED', 'PAID', 'CANCELLED');

-- CreateTable
CREATE TABLE "BillingSellerVersion" (
    "id" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingSellerVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingOfferVersion" (
    "id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "publishedById" TEXT,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingOfferVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingInvoice" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,
    "businessId" TEXT,
    "requestKey" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "planCode" TEXT NOT NULL,
    "interval" "PlanInterval" NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'BYN',
    "seller" JSONB NOT NULL,
    "buyer" JSONB NOT NULL,
    "offerVersionId" TEXT NOT NULL,
    "acceptedById" TEXT,
    "acceptedAt" TIMESTAMP(3) NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "status" "BillingInvoiceStatus" NOT NULL DEFAULT 'ISSUED',
    "transactionId" TEXT,
    "paidAt" TIMESTAMP(3),
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingAct" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "issuedById" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BillingAct_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BillingSellerVersion_createdAt_idx" ON "BillingSellerVersion"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BillingOfferVersion_number_key" ON "BillingOfferVersion"("number");

-- CreateIndex
CREATE UNIQUE INDEX "BillingInvoice_requestKey_key" ON "BillingInvoice"("requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "BillingInvoice_transactionId_key" ON "BillingInvoice"("transactionId");

-- CreateIndex
CREATE INDEX "BillingInvoice_businessId_issuedAt_idx" ON "BillingInvoice"("businessId", "issuedAt");

-- CreateIndex
CREATE INDEX "BillingInvoice_status_issuedAt_idx" ON "BillingInvoice"("status", "issuedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BillingInvoice_year_sequence_key" ON "BillingInvoice"("year", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "BillingAct_invoiceId_key" ON "BillingAct"("invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "BillingAct_year_sequence_key" ON "BillingAct"("year", "sequence");

-- AddForeignKey
ALTER TABLE "BillingInvoice" ADD CONSTRAINT "BillingInvoice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingInvoice" ADD CONSTRAINT "BillingInvoice_offerVersionId_fkey" FOREIGN KEY ("offerVersionId") REFERENCES "BillingOfferVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingAct" ADD CONSTRAINT "BillingAct_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "BillingInvoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Documents cannot be written with a wrong amount, status or period.
ALTER TABLE "BillingInvoice" ADD CONSTRAINT "BillingInvoice_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "BillingInvoice" ADD CONSTRAINT "BillingInvoice_paid_complete" CHECK (
  ("status" = 'PAID') = ("transactionId" IS NOT NULL AND "paidAt" IS NOT NULL AND "periodStart" IS NOT NULL AND "periodEnd" IS NOT NULL)
);

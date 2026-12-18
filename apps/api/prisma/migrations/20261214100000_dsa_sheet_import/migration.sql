-- Additive: DSA sheet import (extra links, section and order from the sheet)
ALTER TABLE "DsaProblem" ADD COLUMN "links" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "DsaProblem" ADD COLUMN "sheetSection" TEXT;
ALTER TABLE "DsaProblem" ADD COLUMN "sheetOrder" INTEGER;
ALTER TABLE "DsaProblem" ADD COLUMN "importedAt" TIMESTAMP(3);
CREATE INDEX "DsaProblem_ownerId_sheetOrder_idx" ON "DsaProblem"("ownerId", "sheetOrder");

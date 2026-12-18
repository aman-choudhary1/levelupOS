-- AlterTable
ALTER TABLE "Mistake" ADD COLUMN     "lastReviewedAt" TIMESTAMP(3),
ADD COLUMN     "nextReviewDate" DATE,
ADD COLUMN     "reviewCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "reviewIndex" INTEGER NOT NULL DEFAULT 0;


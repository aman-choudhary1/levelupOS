-- CreateEnum
CREATE TYPE "MasteryState" AS ENUM ('NOT_STARTED', 'LEARNING', 'PRACTICE_PENDING', 'REVISION_REQUIRED', 'MASTERED');

-- AlterEnum
ALTER TYPE "TestType" ADD VALUE 'CUMULATIVE';

-- AlterTable
ALTER TABLE "PlanDay" ADD COLUMN     "checkpoint" INTEGER,
ADD COLUMN     "customized" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "objective" TEXT,
ADD COLUMN     "phase" TEXT;

-- AlterTable
ALTER TABLE "PlanDayTopic" ADD COLUMN     "carriedFromDay" INTEGER,
ADD COLUMN     "role" TEXT NOT NULL DEFAULT 'core';

-- AlterTable
ALTER TABLE "Topic" ADD COLUMN     "depth" TEXT,
ADD COLUMN     "difficulty" "Difficulty",
ADD COLUMN     "mastery" "MasteryState" NOT NULL DEFAULT 'NOT_STARTED',
ADD COLUMN     "masteryAccuracy" DOUBLE PRECISION,
ADD COLUMN     "masteryAnswered" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "masteryUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "officiallyVerified" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "autoKind" TEXT,
ADD COLUMN     "autoPlanDate" DATE;

-- CreateTable
CREATE TABLE "DayPlan" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "plannedMinutes" INTEGER NOT NULL,
    "blocks" JSONB NOT NULL,
    "replans" INTEGER NOT NULL DEFAULT 0,
    "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "shutdownAt" TIMESTAMP(3),

    CONSTRAINT "DayPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Distraction" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "sessionId" UUID,
    "kind" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Distraction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DayPlan_ownerId_date_key" ON "DayPlan"("ownerId", "date");

-- CreateIndex
CREATE INDEX "Distraction_ownerId_createdAt_idx" ON "Distraction"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "Task_ownerId_autoPlanDate_idx" ON "Task"("ownerId", "autoPlanDate");

-- AddForeignKey
ALTER TABLE "DayPlan" ADD CONSTRAINT "DayPlan_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Distraction" ADD CONSTRAINT "Distraction_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Distraction" ADD CONSTRAINT "Distraction_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "StudySession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

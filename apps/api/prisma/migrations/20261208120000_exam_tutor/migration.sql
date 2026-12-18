CREATE TABLE "ExamTutorSession" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "planDayId" UUID NOT NULL,
    "mode" TEXT NOT NULL,
    "unitIds" TEXT[] NOT NULL,
    "report" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "importedAt" TIMESTAMP(3),
    CONSTRAINT "ExamTutorSession_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ExamTutorSession_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExamTutorSession_planDayId_fkey" FOREIGN KEY ("planDayId") REFERENCES "PlanDay"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ExamTutorSession_ownerId_importedAt_idx" ON "ExamTutorSession"("ownerId", "importedAt");

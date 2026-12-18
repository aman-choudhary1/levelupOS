-- CreateTable
CREATE TABLE "EnglishQuestion" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "seedKey" TEXT,
    "category" TEXT NOT NULL DEFAULT 'custom',
    "framework" TEXT NOT NULL DEFAULT 'PREP',
    "question" TEXT NOT NULL,
    "tips" TEXT,
    "answer" TEXT,
    "ready" BOOLEAN NOT NULL DEFAULT false,
    "favorite" BOOLEAN NOT NULL DEFAULT false,
    "customized" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EnglishQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SpeakingAttempt" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "questionId" UUID,
    "mode" TEXT NOT NULL DEFAULT 'practice',
    "mockId" TEXT,
    "durationSeconds" INTEGER NOT NULL,
    "transcript" TEXT NOT NULL DEFAULT '',
    "words" INTEGER NOT NULL DEFAULT 0,
    "wpm" INTEGER NOT NULL DEFAULT 0,
    "fillerCount" INTEGER NOT NULL DEFAULT 0,
    "fillersPerMinute" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "hedgeCount" INTEGER NOT NULL DEFAULT 0,
    "metrics" JSONB NOT NULL DEFAULT '{}',
    "rating" JSONB,
    "score" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SpeakingAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EnglishPhrase" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "seedKey" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'phrase',
    "text" TEXT NOT NULL,
    "meaning" TEXT,
    "example" TEXT,
    "intervalIndex" INTEGER NOT NULL DEFAULT 0,
    "dueDate" DATE NOT NULL,
    "reviewCount" INTEGER NOT NULL DEFAULT 0,
    "lastReviewedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EnglishPhrase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EnglishQuestion_ownerId_category_idx" ON "EnglishQuestion"("ownerId", "category");

-- CreateIndex
CREATE UNIQUE INDEX "EnglishQuestion_ownerId_seedKey_key" ON "EnglishQuestion"("ownerId", "seedKey");

-- CreateIndex
CREATE INDEX "SpeakingAttempt_ownerId_createdAt_idx" ON "SpeakingAttempt"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "SpeakingAttempt_questionId_idx" ON "SpeakingAttempt"("questionId");

-- CreateIndex
CREATE INDEX "EnglishPhrase_ownerId_dueDate_idx" ON "EnglishPhrase"("ownerId", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "EnglishPhrase_ownerId_seedKey_key" ON "EnglishPhrase"("ownerId", "seedKey");

-- AddForeignKey
ALTER TABLE "EnglishQuestion" ADD CONSTRAINT "EnglishQuestion_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpeakingAttempt" ADD CONSTRAINT "SpeakingAttempt_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpeakingAttempt" ADD CONSTRAINT "SpeakingAttempt_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "EnglishQuestion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnglishPhrase" ADD CONSTRAINT "EnglishPhrase_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


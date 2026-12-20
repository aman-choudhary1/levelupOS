-- CreateTable
CREATE TABLE "TelegramReminder" (
    "ownerId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelegramReminder_pkey" PRIMARY KEY ("ownerId","key")
);

-- AddForeignKey
ALTER TABLE "TelegramReminder" ADD CONSTRAINT "TelegramReminder_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN "receiptDocumentId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Timesheet_userId_weekStartDate_key" ON "Timesheet"("userId", "weekStartDate");


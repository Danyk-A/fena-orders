-- AlterTable
ALTER TABLE "refunds" ADD COLUMN     "lastEnqueuedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "refunds_status_lastEnqueuedAt_idx" ON "refunds"("status", "lastEnqueuedAt");

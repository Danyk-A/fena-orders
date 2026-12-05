-- AlterEnum
ALTER TYPE "PaymentStatus" ADD VALUE 'cancelled';

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "idempotencyFingerprint" TEXT;

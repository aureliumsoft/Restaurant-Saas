-- AlterTable RestaurantSubscription: refund request tracking
ALTER TABLE "RestaurantSubscription" ADD COLUMN IF NOT EXISTS "refundRequestedAt" TIMESTAMP(3);

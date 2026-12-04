-- AlterTable RestaurantSubscription: cancel + yearly refund tracking
ALTER TABLE "RestaurantSubscription" ADD COLUMN IF NOT EXISTS "billingInterval" TEXT;
ALTER TABLE "RestaurantSubscription" ADD COLUMN IF NOT EXISTS "cancelRequestedAt" TIMESTAMP(3);
ALTER TABLE "RestaurantSubscription" ADD COLUMN IF NOT EXISTS "refundedAt" TIMESTAMP(3);
ALTER TABLE "RestaurantSubscription" ADD COLUMN IF NOT EXISTS "refundAmount" DOUBLE PRECISION;
ALTER TABLE "RestaurantSubscription" ADD COLUMN IF NOT EXISTS "refundCurrency" TEXT;

-- AlterTable SubscriptionPayment: PayPal txn id for refunds
ALTER TABLE "SubscriptionPayment" ADD COLUMN IF NOT EXISTS "paypalTransactionId" TEXT;

CREATE INDEX IF NOT EXISTS "SubscriptionPayment_paypalTransactionId_idx" ON "SubscriptionPayment"("paypalTransactionId");

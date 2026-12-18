-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN "paypalPaymentsEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Restaurant" ADD COLUMN "stripePaymentsEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Restaurant" ADD COLUMN "walletPaymentsEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Restaurant" ADD COLUMN "bizumPaymentsEnabled" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Restaurant"
SET "paypalPaymentsEnabled" = true
WHERE "customerPaymentProvider" = 'PAYPAL';

UPDATE "Restaurant"
SET "stripePaymentsEnabled" = true
WHERE "customerPaymentProvider" = 'STRIPE';

UPDATE "Restaurant"
SET "walletPaymentsEnabled" = true
WHERE "customerPaymentProvider" = 'WALLETS';

-- CreateTable
CREATE TABLE "RestaurantBizumCredentials" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "merchantCode" TEXT NOT NULL,
    "terminal" TEXT NOT NULL,
    "secretKeyEnc" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'test',
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "lastVerifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RestaurantBizumCredentials_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RestaurantBizumCredentials_restaurantId_key" ON "RestaurantBizumCredentials"("restaurantId");

-- AddForeignKey
ALTER TABLE "RestaurantBizumCredentials" ADD CONSTRAINT "RestaurantBizumCredentials_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

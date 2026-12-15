-- Delivery trips, riders, and owner payouts.

ALTER TABLE "Restaurant"
ADD COLUMN "codEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "riderPayPerKm" DOUBLE PRECISION NOT NULL DEFAULT 0;

CREATE TYPE "DeliveryStatus" AS ENUM (
  'QUEUED',
  'READY',
  'ASSIGNED',
  'PICKED_UP',
  'DELIVERED',
  'FAILED',
  'CANCELED'
);

CREATE TABLE "Rider" (
  "id" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "legalName" TEXT NOT NULL,
  "idNumber" TEXT NOT NULL DEFAULT '',
  "phone" TEXT NOT NULL DEFAULT '',
  "onShift" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Rider_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Delivery" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "branchId" TEXT,
  "riderId" TEXT,
  "status" "DeliveryStatus" NOT NULL DEFAULT 'QUEUED',
  "distanceKm" DOUBLE PRECISION,
  "payPerKm" DOUBLE PRECISION,
  "payAmount" DOUBLE PRECISION,
  "amountSettled" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "cashDue" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "cashCollected" DOUBLE PRECISION,
  "customerName" TEXT NOT NULL DEFAULT '',
  "customerPhone" TEXT NOT NULL DEFAULT '',
  "addressLine" TEXT NOT NULL DEFAULT '',
  "customerLat" DOUBLE PRECISION,
  "customerLng" DOUBLE PRECISION,
  "assignedAt" TIMESTAMP(3),
  "pickedUpAt" TIMESTAMP(3),
  "closedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Delivery_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DeliveryEvent" (
  "id" TEXT NOT NULL,
  "deliveryId" TEXT NOT NULL,
  "status" "DeliveryStatus" NOT NULL,
  "actorUserId" TEXT,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DeliveryEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RiderPayment" (
  "id" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "riderId" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL,
  "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RiderPayment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Rider_employeeId_key" ON "Rider"("employeeId");
CREATE INDEX "Rider_restaurantId_isActive_idx" ON "Rider"("restaurantId", "isActive");
CREATE INDEX "Rider_restaurantId_onShift_idx" ON "Rider"("restaurantId", "onShift");

CREATE UNIQUE INDEX "Delivery_orderId_key" ON "Delivery"("orderId");
CREATE INDEX "Delivery_restaurantId_status_idx" ON "Delivery"("restaurantId", "status");
CREATE INDEX "Delivery_restaurantId_riderId_idx" ON "Delivery"("restaurantId", "riderId");
CREATE INDEX "Delivery_branchId_status_idx" ON "Delivery"("branchId", "status");

CREATE INDEX "DeliveryEvent_deliveryId_createdAt_idx" ON "DeliveryEvent"("deliveryId", "createdAt");

CREATE INDEX "RiderPayment_riderId_paidAt_idx" ON "RiderPayment"("riderId", "paidAt");
CREATE INDEX "RiderPayment_restaurantId_paidAt_idx" ON "RiderPayment"("restaurantId", "paidAt");

ALTER TABLE "Rider"
ADD CONSTRAINT "Rider_restaurantId_fkey"
FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Rider"
ADD CONSTRAINT "Rider_employeeId_fkey"
FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Delivery"
ADD CONSTRAINT "Delivery_orderId_fkey"
FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Delivery"
ADD CONSTRAINT "Delivery_restaurantId_fkey"
FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Delivery"
ADD CONSTRAINT "Delivery_branchId_fkey"
FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Delivery"
ADD CONSTRAINT "Delivery_riderId_fkey"
FOREIGN KEY ("riderId") REFERENCES "Rider"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DeliveryEvent"
ADD CONSTRAINT "DeliveryEvent_deliveryId_fkey"
FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RiderPayment"
ADD CONSTRAINT "RiderPayment_restaurantId_fkey"
FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RiderPayment"
ADD CONSTRAINT "RiderPayment_riderId_fkey"
FOREIGN KEY ("riderId") REFERENCES "Rider"("id") ON DELETE CASCADE ON UPDATE CASCADE;

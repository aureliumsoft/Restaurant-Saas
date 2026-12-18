-- CreateEnum
CREATE TYPE "TableServiceRequestType" AS ENUM ('SERVICE', 'BILL');

-- CreateEnum
CREATE TYPE "TableServiceRequestStatus" AS ENUM ('OPEN', 'ACKED', 'CLOSED');

-- AlterTable
ALTER TABLE "CustomPlanRequest" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "servedAt" TIMESTAMP(3),
ALTER COLUMN "shortOrderId" SET DEFAULT upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 6));

-- CreateTable
CREATE TABLE "TableServiceRequest" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "branchId" TEXT,
    "diningTableId" TEXT NOT NULL,
    "type" "TableServiceRequestType" NOT NULL,
    "status" "TableServiceRequestStatus" NOT NULL DEFAULT 'OPEN',
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "resolvedByUserId" TEXT,

    CONSTRAINT "TableServiceRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TableServiceRequest_restaurantId_status_idx" ON "TableServiceRequest"("restaurantId", "status");

-- CreateIndex
CREATE INDEX "TableServiceRequest_diningTableId_status_idx" ON "TableServiceRequest"("diningTableId", "status");

-- CreateIndex
CREATE INDEX "TableServiceRequest_restaurantId_branchId_status_idx" ON "TableServiceRequest"("restaurantId", "branchId", "status");

-- AddForeignKey
ALTER TABLE "TableServiceRequest" ADD CONSTRAINT "TableServiceRequest_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TableServiceRequest" ADD CONSTRAINT "TableServiceRequest_diningTableId_fkey" FOREIGN KEY ("diningTableId") REFERENCES "DiningTable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

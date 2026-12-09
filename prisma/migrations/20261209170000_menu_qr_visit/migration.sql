-- CreateTable
CREATE TABLE "MenuQrVisit" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "branchId" TEXT,
    "visitorId" TEXT NOT NULL,
    "visitDay" TEXT NOT NULL,
    "visitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userAgent" TEXT,

    CONSTRAINT "MenuQrVisit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MenuQrVisit_restaurantId_visitedAt_idx" ON "MenuQrVisit"("restaurantId", "visitedAt");

-- CreateIndex
CREATE INDEX "MenuQrVisit_restaurantId_visitDay_idx" ON "MenuQrVisit"("restaurantId", "visitDay");

-- CreateIndex
CREATE UNIQUE INDEX "MenuQrVisit_restaurantId_visitorId_visitDay_key" ON "MenuQrVisit"("restaurantId", "visitorId", "visitDay");

-- AddForeignKey
ALTER TABLE "MenuQrVisit" ADD CONSTRAINT "MenuQrVisit_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

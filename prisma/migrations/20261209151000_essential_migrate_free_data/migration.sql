-- Existing Free (registration-fee) restaurants → Essential.
UPDATE "RestaurantSubscription"
SET "plan" = 'ESSENTIAL'
WHERE "plan" = 'FREE';

-- Catalog registration-fee row FREE → ESSENTIAL.
UPDATE "SubscriptionCatalog"
SET
  "id" = 'subcat_essential',
  "plan" = 'ESSENTIAL',
  "name" = 'Essential &&&& Esencial',
  "priceLabel" = '€0/mo &&&& 0 €/mes',
  "description" = '€0/mo after a one-time registration fee — core catalog and POS with tight limits, no monthly subscription. &&&& 0 €/mes tras una cuota de registro única — catálogo básico y TPV con límites estrictos, sin cuota mensual.'
WHERE "plan" = 'FREE';

-- New no-fee Free catalog.
INSERT INTO "SubscriptionCatalog" (
  "id",
  "plan",
  "name",
  "price",
  "yearlyPrice",
  "priceLabel",
  "description",
  "features",
  "monthlyDiscountEnabled",
  "monthlyDiscountPercent",
  "yearlyDiscountEnabled",
  "yearlyDiscountPercent",
  "createdAt",
  "updatedAt"
)
SELECT
  'subcat_free',
  'FREE',
  'Free &&&& Gratis',
  0,
  0,
  '€0/mo &&&& 0 €/mes',
  'Free starter — dashboard, menu catalog, and settings with product/category limits. No registration fee. &&&& Plan inicial gratis — panel, catálogo de menú y ajustes con límites de productos/categorías. Sin cuota de registro.',
  ARRAY[
    'No registration fee &&&& Sin cuota de registro',
    'Dashboard &&&& Panel',
    'Up to 15 categories / 30 products &&&& Hasta 15 categorías / 30 productos',
    'View menu &&&& Ver menú',
    'Settings &&&& Ajustes',
    'POS, KDS, website & more require upgrade &&&& TPV, KDS, web y más requieren mejora'
  ],
  false,
  0,
  false,
  0,
  NOW(),
  NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM "SubscriptionCatalog" WHERE "plan" = 'FREE'
);

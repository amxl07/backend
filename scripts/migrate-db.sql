-- Fix 1: Add proper relations for Cluster-Page
-- This ensures both sides of the relations are properly defined
-- First, ensure clusterId column exists
ALTER TABLE "Page" ADD COLUMN IF NOT EXISTS "clusterId" TEXT;

-- Add foreign key constraint with proper relation name
ALTER TABLE "Page" ADD CONSTRAINT "Page_clusterId_fkey"
    FOREIGN KEY ("clusterId") REFERENCES "Cluster"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Ensure pillarId column exists in Cluster
ALTER TABLE "Cluster" ADD COLUMN IF NOT EXISTS "pillarId" TEXT;

-- Add foreign key constraint with proper relation name
ALTER TABLE "Cluster" ADD CONSTRAINT "Cluster_pillarId_fkey"
    FOREIGN KEY ("pillarId") REFERENCES "Page"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Fix 2: Location table - make state and city non-null with defaults
UPDATE "Location" SET "state" = '' WHERE "state" IS NULL;
UPDATE "Location" SET "city" = '' WHERE "city" IS NULL;
ALTER TABLE "Location" ALTER COLUMN "state" SET NOT NULL;
ALTER TABLE "Location" ALTER COLUMN "state" SET DEFAULT '';
ALTER TABLE "Location" ALTER COLUMN "city" SET NOT NULL;
ALTER TABLE "Location" ALTER COLUMN "city" SET DEFAULT '';

-- Ensure unique constraint exists
CREATE UNIQUE INDEX IF NOT EXISTS "Location_country_state_city_key" ON "Location"("country", "state", "city");

-- Fix 3: Page slug unique constraint - ensure it's compound with productId
-- First drop existing unique constraint if it exists
ALTER TABLE "Page" DROP CONSTRAINT IF EXISTS "Page_slug_key";
-- Add new compound unique constraint
ALTER TABLE "Page" ADD CONSTRAINT "Page_productId_slug_key" UNIQUE ("productId", "slug");

-- Add indexes for performance
CREATE INDEX IF NOT EXISTS "Page_productId_pageType_idx" ON "Page"("productId", "pageType");
CREATE INDEX IF NOT EXISTS "Page_productId_clusterId_idx" ON "Page"("productId", "clusterId");

-- Fix 4: Market model - ensure it exists
CREATE TABLE IF NOT EXISTS "Market" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "launchedAt" TIMESTAMP(3),
    "priority" INTEGER NOT NULL DEFAULT 0,
    "maxLocations" INTEGER NOT NULL DEFAULT 50,
    "population" INTEGER,
    "businessDensity" DOUBLE PRECISION,
    "competitorCount" INTEGER,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Market_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Market_productId_country_key" ON "Market"("productId", "country");
CREATE INDEX IF NOT EXISTS "Market_productId_enabled_idx" ON "Market"("productId", "enabled");
ALTER TABLE "Market" ADD CONSTRAINT "Market_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

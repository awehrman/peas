-- Teachable measure units: seeded from the parser UNIT_TABLE, editable on /teach/units.

CREATE TYPE "UnitDimension" AS ENUM ('MASS', 'VOLUME', 'COUNT', 'PACKAGE', 'LENGTH');

CREATE TYPE "MeasureUnitStatus" AS ENUM ('ACTIVE', 'DEPRECATED');

CREATE TABLE "MeasureUnit" (
    "id" TEXT NOT NULL,
    "dimension" "UnitDimension" NOT NULL,
    "display" TEXT,
    "aliases" TEXT[],
    "caseSensitiveAliases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "abbreviations" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "builtin" BOOLEAN NOT NULL DEFAULT false,
    "status" "MeasureUnitStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MeasureUnit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MeasureUnit_status_dimension_idx" ON "MeasureUnit"("status", "dimension");

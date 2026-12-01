ALTER TABLE "orders" ADD COLUMN "enhancement" JSONB;

CREATE TABLE "image_enhancement_presets" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "settings" JSONB NOT NULL,
  "is_system" BOOLEAN NOT NULL DEFAULT false,
  "created_by_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "image_enhancement_presets_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "image_enhancement_presets_is_system_idx" ON "image_enhancement_presets"("is_system");

-- DropIndex
DROP INDEX "image_enhancement_presets_is_system_idx";

-- AlterTable
ALTER TABLE "image_enhancement_presets" ALTER COLUMN "updated_at" DROP DEFAULT;

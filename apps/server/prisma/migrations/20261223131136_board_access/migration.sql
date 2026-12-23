-- CreateEnum
CREATE TYPE "BoardAccess" AS ENUM ('PRIVATE', 'LINK', 'PUBLIC');

-- AlterTable
ALTER TABLE "boards" ADD COLUMN     "access" "BoardAccess" NOT NULL DEFAULT 'PRIVATE';

-- CreateIndex
CREATE INDEX "boards_access_deleted_at_updated_at_id_idx" ON "boards"("access", "deleted_at", "updated_at" DESC, "id");

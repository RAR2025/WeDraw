BEGIN;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "BoardRole" AS ENUM ('OWNER', 'EDITOR', 'VIEWER');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "firebase_uid" VARCHAR(128) NOT NULL,
    "email" VARCHAR(320),
    "display_name" VARCHAR(160),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "boards" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "generation" INTEGER NOT NULL DEFAULT 1,
    "head_seq" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "boards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "board_members" (
    "board_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "BoardRole" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "board_members_pkey" PRIMARY KEY ("board_id","user_id")
);

-- CreateTable
CREATE TABLE "board_updates" (
    "board_id" UUID NOT NULL,
    "generation" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "actor_id" UUID NOT NULL,
    "update" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "board_updates_pkey" PRIMARY KEY ("board_id","generation","seq")
);

-- CreateTable
CREATE TABLE "board_snapshots" (
    "board_id" UUID NOT NULL,
    "generation" INTEGER NOT NULL,
    "through_seq" INTEGER NOT NULL,
    "state" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "board_snapshots_pkey" PRIMARY KEY ("board_id","generation")
);

-- CreateTable
CREATE TABLE "board_versions" (
    "id" UUID NOT NULL,
    "board_id" UUID NOT NULL,
    "source_generation" INTEGER NOT NULL,
    "source_seq" INTEGER NOT NULL,
    "state" BYTEA NOT NULL,
    "label" VARCHAR(160),
    "creator_id" UUID NOT NULL,
    "restored_from_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "board_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" UUID NOT NULL,
    "board_id" UUID NOT NULL,
    "token_digest" BYTEA NOT NULL,
    "role" "BoardRole" NOT NULL,
    "issuer_id" UUID NOT NULL,
    "redeemed_by_id" UUID,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "redeemed_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comments" (
    "id" UUID NOT NULL,
    "board_id" UUID NOT NULL,
    "parent_id" UUID,
    "author_id" UUID NOT NULL,
    "element_id" UUID,
    "anchor_x" DOUBLE PRECISION,
    "anchor_y" DOUBLE PRECISION,
    "body" VARCHAR(4000) NOT NULL,
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "comments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_firebase_uid_key" ON "users"("firebase_uid");

-- CreateIndex
CREATE INDEX "boards_owner_id_deleted_at_updated_at_id_idx" ON "boards"("owner_id", "deleted_at", "updated_at" DESC, "id");

-- CreateIndex
CREATE INDEX "board_members_user_id_board_id_idx" ON "board_members"("user_id", "board_id");

-- CreateIndex
CREATE INDEX "board_updates_actor_id_idx" ON "board_updates"("actor_id");

-- CreateIndex
CREATE INDEX "board_versions_board_id_created_at_id_idx" ON "board_versions"("board_id", "created_at" DESC, "id");

-- CreateIndex
CREATE INDEX "board_versions_board_id_restored_from_id_idx" ON "board_versions"("board_id", "restored_from_id");

-- CreateIndex
CREATE INDEX "board_versions_creator_id_idx" ON "board_versions"("creator_id");

-- CreateIndex
CREATE UNIQUE INDEX "board_versions_board_id_id_key" ON "board_versions"("board_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_token_digest_key" ON "invitations"("token_digest");

-- CreateIndex
CREATE INDEX "invitations_board_id_expires_at_idx" ON "invitations"("board_id", "expires_at");

-- CreateIndex
CREATE INDEX "invitations_issuer_id_idx" ON "invitations"("issuer_id");

-- CreateIndex
CREATE INDEX "invitations_redeemed_by_id_idx" ON "invitations"("redeemed_by_id");

-- CreateIndex
CREATE INDEX "comments_board_id_parent_id_created_at_id_idx" ON "comments"("board_id", "parent_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "comments_author_id_idx" ON "comments"("author_id");

-- CreateIndex
CREATE UNIQUE INDEX "comments_board_id_id_key" ON "comments"("board_id", "id");

-- AddForeignKey
ALTER TABLE "boards" ADD CONSTRAINT "boards_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_members" ADD CONSTRAINT "board_members_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_members" ADD CONSTRAINT "board_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_updates" ADD CONSTRAINT "board_updates_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_updates" ADD CONSTRAINT "board_updates_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_snapshots" ADD CONSTRAINT "board_snapshots_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_versions" ADD CONSTRAINT "board_versions_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_versions" ADD CONSTRAINT "board_versions_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_versions" ADD CONSTRAINT "board_versions_board_id_restored_from_id_fkey" FOREIGN KEY ("board_id", "restored_from_id") REFERENCES "board_versions"("board_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_issuer_id_fkey" FOREIGN KEY ("issuer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_redeemed_by_id_fkey" FOREIGN KEY ("redeemed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_board_id_parent_id_fkey" FOREIGN KEY ("board_id", "parent_id") REFERENCES "comments"("board_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Enforce domain constraints Prisma cannot express in its schema.
ALTER TABLE "boards" ADD CONSTRAINT "boards_generation_head_check"
  CHECK ("generation" >= 1 AND "head_seq" >= 0 AND length(btrim("title")) > 0);
ALTER TABLE "board_members" ADD CONSTRAINT "board_members_role_check"
  CHECK ("role" IN ('EDITOR', 'VIEWER'));
ALTER TABLE "board_updates" ADD CONSTRAINT "board_updates_position_check"
  CHECK ("generation" >= 1 AND "seq" > 0 AND octet_length("update") > 0);
ALTER TABLE "board_snapshots" ADD CONSTRAINT "board_snapshots_position_check"
  CHECK ("generation" >= 1 AND "through_seq" >= 0 AND octet_length("state") > 0);
ALTER TABLE "board_versions" ADD CONSTRAINT "board_versions_position_check"
  CHECK ("source_generation" >= 1 AND "source_seq" >= 0 AND octet_length("state") > 0
    AND "restored_from_id" IS DISTINCT FROM "id");
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_lifecycle_check"
  CHECK ("role" IN ('EDITOR', 'VIEWER') AND octet_length("token_digest") > 0
    AND "expires_at" > "created_at"
    AND (("redeemed_at" IS NULL) = ("redeemed_by_id" IS NULL))
    AND ("redeemed_at" IS NULL OR ("redeemed_at" >= "created_at" AND "redeemed_at" < "expires_at"))
    AND ("revoked_at" IS NULL OR "revoked_at" >= "created_at"));
ALTER TABLE "comments" ADD CONSTRAINT "comments_content_check"
  CHECK (length(btrim("body")) > 0 AND "parent_id" IS DISTINCT FROM "id"
    AND (("anchor_x" IS NULL) = ("anchor_y" IS NULL))
    AND ("element_id" IS NULL OR "anchor_x" IS NOT NULL));

COMMIT;

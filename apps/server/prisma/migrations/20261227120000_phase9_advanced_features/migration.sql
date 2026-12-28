BEGIN;

CREATE TYPE "BoardVersionKind" AS ENUM ('MANUAL', 'AUTOMATIC', 'RESTORE', 'BACKUP');

ALTER TABLE "boards"
  ADD COLUMN "thumbnail" BYTEA,
  ADD COLUMN "thumbnail_updated_at" TIMESTAMPTZ(3);

ALTER TABLE "board_versions"
  ADD COLUMN "kind" "BoardVersionKind" NOT NULL DEFAULT 'MANUAL';

UPDATE "board_versions"
SET "kind" = 'RESTORE'
WHERE "restored_from_id" IS NOT NULL;

ALTER TABLE "boards" ADD CONSTRAINT "boards_thumbnail_check"
  CHECK (
    ("thumbnail_updated_at" IS NULL) = ("thumbnail" IS NULL)
    AND ("thumbnail" IS NULL OR (octet_length("thumbnail") > 0 AND octet_length("thumbnail") <= 262144))
  );

COMMIT;

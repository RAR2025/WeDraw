CREATE TABLE "board_update_receipts" (
    "board_id" UUID NOT NULL REFERENCES "boards"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "generation" INTEGER NOT NULL CHECK ("generation" >= 0),
    "actor_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "update_id" UUID NOT NULL,
    "sequence" INTEGER NOT NULL CHECK ("sequence" > 0),
    "digest" BYTEA NOT NULL CHECK (octet_length("digest") = 32),
    CONSTRAINT "board_update_receipts_pkey" PRIMARY KEY ("board_id", "generation", "actor_id", "update_id")
);

CREATE INDEX "board_update_receipts_actor_id_idx" ON "board_update_receipts"("actor_id");
CREATE INDEX "board_updates_created_at_board_id_idx" ON "board_updates"("created_at", "board_id");

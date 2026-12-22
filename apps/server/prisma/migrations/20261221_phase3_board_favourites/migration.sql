BEGIN;

-- CreateTable
CREATE TABLE "board_favourites" (
    "board_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "board_favourites_pkey" PRIMARY KEY ("board_id","user_id")
);

-- CreateIndex
CREATE INDEX "board_favourites_user_id_created_at_board_id_idx" ON "board_favourites"("user_id", "created_at" DESC, "board_id");

-- AddForeignKey
ALTER TABLE "board_favourites" ADD CONSTRAINT "board_favourites_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_favourites" ADD CONSTRAINT "board_favourites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;

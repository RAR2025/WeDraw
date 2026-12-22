-- Track the intended recipient of an invitation email without changing
-- the bearer-token acceptance path. The digest remains the credential.
ALTER TABLE "invitations" ADD COLUMN "email" VARCHAR(320);

CREATE INDEX "invitations_board_id_email_idx" ON "invitations"("board_id", "email");

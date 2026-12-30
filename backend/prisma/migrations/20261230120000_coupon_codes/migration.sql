-- Each offer gets a code customers can type. The admin can rename it.
ALTER TABLE "Offer" ADD COLUMN "code" TEXT;

UPDATE "Offer" SET "code" = CASE "id"
    WHEN 'pick2' THEN 'BELLEDUO'
    WHEN 'pick3' THEN 'BELLETRIO'
    WHEN 'pick4' THEN 'BELLEEDIT'
    ELSE upper("id")
END;

ALTER TABLE "Offer" ALTER COLUMN "code" SET NOT NULL;

CREATE UNIQUE INDEX "Offer_code_key" ON "Offer"("code");

-- "Your order was delivered" email.
ALTER TYPE "OrderEmailKind" ADD VALUE 'ORDER_DELIVERED';

-- What a combo offer took off an order, and which offer it was.
ALTER TABLE "Order" ADD COLUMN "discount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Order" ADD COLUMN "offerName" TEXT;

CREATE TABLE "Offer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "minItems" INTEGER NOT NULL,
    "minCategories" INTEGER NOT NULL DEFAULT 1,
    "discount" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Offer_pkey" PRIMARY KEY ("id")
);

-- The owner's three offers. They start switched off: the admin's Offers page
-- turns them on.
INSERT INTO "Offer" ("id", "name", "minItems", "minCategories", "discount") VALUES
    ('pick2', 'Pick any 2', 2, 1, 50),
    ('pick3', 'Pick any 3', 3, 1, 100),
    ('pick4', 'One from each of 4 categories', 4, 4, 200);

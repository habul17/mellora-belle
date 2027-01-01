-- The New Year coupons go on. The admin's Offers page turns them off again.
UPDATE "Offer" SET "isActive" = true WHERE "id" IN ('pick2', 'pick3', 'pick4');

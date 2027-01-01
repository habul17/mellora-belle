-- Midnight Bloom opens with its brightest photo, which shows the whole front.
-- Only the order changes, and only if that photo is still one of its photos.
UPDATE "Product"
SET "images" = array_prepend(photo, array_remove("images", photo))
FROM (VALUES ('https://res.cloudinary.com/ozdnlp8w/image/upload/v1787977479/IMG_6654.jpg')) AS best(photo)
WHERE "slug" = 'midnight-bloom-designer-kurthi' AND photo = ANY("images");

-- Add a distinct order-level discount component without guessing legacy splits.
-- Existing rows stay NULL: discountTotal may combine line and order discounts,
-- and the migration must not infer a historical breakdown.
ALTER TABLE `Order`
  ADD COLUMN `orderDiscount` DECIMAL(14,2) NULL;

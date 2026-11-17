-- Listing lifecycle, part 1: new statuses. Kept separate because a new enum value can't be used in
-- the transaction that adds it.
--   pending  - a buyer has committed; still shown in browse with a badge
--   expired  - 30 days without a renewal; hidden from browse until the seller renews
alter type public.listing_status add value if not exists 'pending' after 'active';
alter type public.listing_status add value if not exists 'expired' after 'sold';

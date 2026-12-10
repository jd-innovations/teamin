# Wallet partner shop

Partner codes in the Wallet get a next step: the code to type at checkout (with Copy) and a "Shop at <partner>" button.
The button goes through jointeamin.com/go/<id>, which counts the tap and sends the person to the partner's affiliate
link, so TeamIn earns a commission on what they buy. Codes from organizers keep the plain card.

## Data

- `promo_codes` gains three optional fields, all edited only by admins through the existing admin policies:
  - `shop_url`: https only, at most 2000 characters.
  - `checkout_code`: 2–40 letters, digits, dashes or underscores.
  - `commission_note`: at most 300 characters.

  The check constraints match `lib/promoShop.ts`.
- **Shop taps** are counted in `promo_shop_taps` (code and time only, never who tapped). Admins read them through
  `admin_promo_code_stats.shop_tap_count`. Only `promo_shop_target_service` writes them, and it counts at most 300 a
  minute per code so a script can't inflate the numbers without limit.
- **Member reads:** members get their Wallet from `my_wallet()`. It's SECURITY DEFINER, reads only the caller's own
  redemptions, and returns only fields a member may see: the checkout code and `shop_id` (the code's id when it has a
  link), never the link or the note.
- **The Wallet list bug:** before this change the app read the `wallet_entries` view. That view runs with the member's
  rights, and only admins can read `promo_codes`, so a member's list came back empty after redeeming; admins saw theirs,
  so nobody noticed. The view stays for admin use; the app no longer reads it.

## The `/go/` link

- `vercel.json` rewrites `jointeamin.com/go/<uuid>` to the `go` edge function, which is deployed with verify_jwt off.
- **The id is the code's random UUID, not the code text.** Code text would let anyone test guesses at codes, since valid
  ones redirect.
- **Not an open redirect:** the target is always the admin-saved `shop_url`. Nothing in the request chooses it. The
  function checks again that it's a plain https URL with no user info. Only codes that are active, started, not expired
  and have a link redirect.
- **Anything else** (a bad id, an ended code, no link) gets the same "This offer isn't available" page with status 404,
  so the page reveals nothing about which codes exist.
- **Not counted as taps:** HEAD requests from link previews.
- **Response headers:** redirects send `Cache-Control: no-store`, so each tap is counted, and
  `Referrer-Policy: no-referrer`.
- **Sub-ID:** nothing is added to the link automatically, because each network names its sub-ID parameter differently
  (clickref, subId1, sid). Admins put the code in the link themselves, as the hint on the form explains.
- **Opens in the browser:** the app opens the link with `Linking.openURL` (Safari on iOS, a new tab on the web), not a
  browser inside the app, so the affiliate cookie lands where people actually shop. `/go/` is not in the universal-link
  paths, so iOS doesn't route it back into TeamIn.

## Members and rules

- **Disclosure:** the card says "TeamIn may earn a commission when you buy" (FTC). The Privacy Policy has a line under
  Service providers.
- **Expired codes:** they show no checkout code and no Shop button.
- **No cashback or money balance** (PRD): TeamIn keeps the commission, and members get the partner's discount.
- **Reports:** sales and commission come from the network's own reports. Importing them automatically, with the network
  sending each sale to TeamIn, is a later step.

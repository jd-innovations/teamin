# Admin dashboard phase 4: messages

Written 2026-11-28. Plan: `docs/admin-dashboard-plan.md`. Security walk: rafter-secure-design (API, data,
ingestion, threats).

## Broadcasts

| Decision | Choice | Why |
| --- | --- | --- |
| Who | Admins only (`is_admin()`, two-step session). | Reaching every member is an admin power. |
| Kinds | `announcement` (service news: outages, policy, features) and `promotion` (offers, partners). | The law and Apple treat them differently. |
| Channels | Push, email, or both. | |
| Audience | Everyone, iPhone users, web-only users, one group, signed in within N days, inactive for N days, joined in the last N days. Banned people never. "Active" uses the last sign-in until Insights adds activity tracking. | |
| Consent | Push honors push off; email honors email off. Promotions also need the "Offers and news" opt-in (`user_settings.marketing_opt_in`, default off): Apple 4.5.4 for push, good practice for email. | |
| Content limits | Title 1–65 characters, text 1–1000, optional link that must be an in-app path (`/...`, no other sites). Emails escape all text. | Nobody can use TeamIn's sender name to send people to another site. |
| Promotional email | One-click unsubscribe link plus the `List-Unsubscribe` and `List-Unsubscribe-Post` headers, and the mailing address from `app_settings.mailing_address`. Promotions can't be sent while the address is empty. | US CAN-SPAM; Gmail and Yahoo bulk-sender rules. |
| Flow | draft → queued (Send now, or scheduled time reached; a per-minute cron job queues due ones) → sending (claimed by the notify function with a conditional update, so it only runs once) → sent, or cancelled (Stop, checked between batches), or failed. | No double sends; you can stop a send. |
| Preview | Audience count before sending; a test send to yourself on the chosen channels, marked "Test". | |

## Unsubscribe

- Public edge function `unsubscribe` (no sign-in, since it opens from an email). The token is `<user id>.<HMAC-SHA256>`
  with the notify secret (Vault), compared in constant time.
- GET (the link) and POST (the one-click header) both switch `marketing_opt_in` off. Unknown or bad tokens get the same
  "You're unsubscribed" page, so the link can't be used to find out who has an account.
- Only affects promotions; account and safety messages still arrive.

## In-app banners

`app_banners`: message (1–160 characters), optional in-app link, start and end time, on/off. Members read only banners
that are on and current; admins create and edit them. The app shows the newest one on Home; dismissing it hides that
banner on that device.

## Notification log

`notification_log`: every push and email the notify function sends (event, channel, person, ok or failed, short error,
broadcast id). Push results come from Expo's ticket response. Admins only. Kept 90 days (pruned by the same cron job).
The Privacy Policy says so.

## Threat notes

- Spoofing: broadcasts are created and queued only through admin RPCs; the notify function trusts only its shared
  secret and re-reads every broadcast from the database.
- Tampering: the unsubscribe token is an HMAC over the user id; it can only ever opt that person out.
- Information disclosure: unsubscribe answers the same for every token; the log and mailing address are admin-only.
- Denial of service: one claim per broadcast; batches of 100; a stop switch.
- Elevation: moderators can't create, queue or read broadcasts or the log.

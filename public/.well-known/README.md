Apple App Site Association for Universal Links (Phase 7).

- Replace TEAMID with the Apple Developer Team ID before deploying the web build.
- The file must be served at https://<domain>/.well-known/apple-app-site-association
  with content-type application/json and no redirect. Expo web export copies
  `public/` to the site root, so any static host works.
- `ios.associatedDomains` in app.json lists both candidate domains; drop the one
  not chosen (joinnapp.com vs joinn.app) before the App Store build.

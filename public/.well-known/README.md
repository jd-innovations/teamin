Apple App Site Association for Universal Links (Phase 7).

- appID is `<Team ID>.<bundle id>`: `ZSH27U747N.com.jdinnovations.teamjoined`.
- Served at https://jointeamin.com/.well-known/apple-app-site-association with content-type
  application/json and no redirect (vercel.json sets the header and skips the SPA rewrite). Expo web
  export copies `public/` to the site root.
- `ios.associatedDomains` in app.json is `applinks:jointeamin.com`. www redirects to the apex, and Apple
  does not follow redirects for this file, so www is not listed. Takes effect in the next native build.

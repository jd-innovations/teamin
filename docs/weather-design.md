# Weather (Apple WeatherKit)

TeamIn is commercial, so the free Open-Meteo API (non-commercial terms) is replaced by Apple
WeatherKit. WeatherKit's commercial use is included with the Apple Developer Program, up to 500,000
calls a month.

## Flow

The app (iOS and web) calls the Supabase edge function `weather`
(`supabase/functions/weather/index.ts`) with `{ lat, lon, tz }`, sending the user's Supabase JWT.

The function then:

1. Rounds the coordinates to 2 decimals (~1 km).
2. Answers from `public.weather_cache` if the cached copy is less than 15 minutes old.
3. Otherwise:
   - signs an ES256 developer token with the WeatherKit key
   - calls `weatherkit.apple.com/api/v1/weather/en/{lat}/{lon}` with `currentWeather`, `forecastHourly`
     (10 days) and `forecastDaily`
   - normalizes the response (`normalize.ts`)
   - caches it
4. Returns `{ report, attribution }`.

`lib/weather.ts` keeps a 10-minute in-memory cache per rounded place, so every card on a screen
shares one request. It derives:

- `fetchForecast`: the event hour plus that day's high and low (`forecastAt`)
- `fetchCurrentConditions`: right now (`currentFrom`)
- the full report for `components/WeatherSheet`

## Decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Where the Apple key lives | Supabase function secrets (`WEATHERKIT_TEAM_ID`, `WEATHERKIT_SERVICE_ID`, `WEATHERKIT_KEY_ID`, `WEATHERKIT_PRIVATE_KEY`) | A key shipped in the app could be extracted and used to drain the quota. |
| Who can call | Signed-in users (`verify_jwt` plus `auth.getUser`) | Keeps the quota for members. |
| Quota abuse | 60 uncached fetches per user per hour (`weather_fetches`), plus the shared 15-minute cache | One account can't walk coordinates and burn the month. |
| Location privacy | Coordinates rounded to ~1 km before caching or calling Apple. The cache has no user ids, and the fetch log has no coordinates. | Neither table is a record of where anyone was. |
| SSRF and injection | The URL is built from validated numbers and a time zone checked by regex and `Intl`, on a fixed host | Nothing the client sends can change where the function connects. |
| Errors | Generic codes (`bad_request`, `rate_limited`, `not_configured`, `upstream`). Apple's status code is logged, never returned. | |
| Retention | The function deletes cache and log rows older than a day | |
| Attribution | `components/WeatherAttribution`: Apple Weather mark (from Apple's attribution endpoint, light or dark) plus a "Legal" link | Apple requires it wherever WeatherKit data shows. It appears on the Home card, the event forecast, the weather sheet, and once at the foot of the Schedule list. |

## Apple setup (one time)

1. **Services ID:** Certificates, Identifiers & Profiles → Identifiers → + → Services IDs. Register
   one, for example `com.jdinnovations.teamjoined.weather`. Its identifier is `WEATHERKIT_SERVICE_ID`.
2. **Key:** Keys → + → enable WeatherKit → register, then download the `.p8` file. It can only be
   downloaded once. The key's ID is `WEATHERKIT_KEY_ID`, and the file contents are
   `WEATHERKIT_PRIVATE_KEY`.
3. **Team ID:** shown on the Membership page. This is `WEATHERKIT_TEAM_ID`.
4. **Secrets:** add all four in Supabase → Edge Functions → Secrets.

Until the secrets are set, the function answers `503 not_configured` and the app hides weather.

## Related: OpenStreetMap on web

The web map iframe and the Nominatim address lookup (`lib/places.ts`) use OpenStreetMap. Its
licence (ODbL) allows commercial use with credit. `components/Location.tsx` shows "Map data ©
OpenStreetMap contributors" linking to the copyright page.

The free servers are donated, and we stay within their usage policies: at most one Nominatim
search per second, searches only on a button press (never as-you-type), the browser's Referer
identifies the site, and light tile use. If traffic grows past that, move to a paid provider that
serves OSM data.

The Home card's city name comes from Apple's geocoder on iOS (`lib/geocode.ios.ts`, via
expo-location, free) and Nominatim reverse lookup on web (`lib/geocode.ts`, city level,
coordinates rounded to ~1 km, credited under the card). BigDataCloud is no longer used.

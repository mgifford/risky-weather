# Privacy, location and stored data

Last updated 2026-12-21.

Risky Weather is a static browser app. It has no account system, server,
analytics, advertising or remote logging. Everything below happens in the
browser.

## Location choices

The app resolves a location in this order:

1. valid coordinates in a shared URL (a city label is only a label and is not
   re-geocoded);
2. a remembered selection in this browser;
3. an explicit user action: city search result, "Use my device location", or
   "Approximate from my IP address";
4. a clearly labelled Ottawa example when there is no saved or shared choice.

No page load calls the IP lookup or asks the browser for device location.
The approximate-IP button and the device-location button are separate. The
IP result is explicitly labelled approximate and can be wrong with a VPN.
A denied or timed-out device request is not replaced by an IP lookup.

Share links round latitude and longitude to two decimals (about 1 km) and
include the chosen city label, region, country, country code, timezone and
selection id when available. A shared link is a selected city, not a device
location identifier. Users choose when to copy or share it.

## External recipients

- **Open-Meteo**: selected coordinates are sent for forecast, current,
  historical and verification requests. City search sends typed text. Reverse
  geocoding after a device-location request sends the coordinates.
- **Environment Canada**: a coordinate-based alert feed URL is requested for
  Canadian locations. This is an area feed, not a precise device identifier.
- **ipwho.is**: contacted only by the explicit approximate-location action.
  The returned IP address is not displayed, logged or stored; only the
  approximate city coordinates, region, country and timezone are kept.
- **allorigins.win** and **api.codetabs.com**: used only if the optional
  climate news or Climate Action Tracker block is selected. They receive the
  public feed URL. RSS and CAT content remains external and is linked.
- The optional Bluesky sharing buttons open a Bluesky compose URL only when
  clicked. The dormant `bluesky-likes.js` file is not loaded by the page.

No IP addresses or precise coordinates are put in the URL, console logs or
error messages. Diagnostics use general failure descriptions.

## Browser storage

The app stores these keys in local storage: `user_loc_v6` (the normalized
location selection), `history_v7` (normalized forecast snapshots),
`verifications_v7` (verification results), `migration_v7`, `forecast_cache_v1` (last successful forecast/current response
per location, with its retrieval time), the old data keys retained as legacy
(`history_v6`, `scoreboard_v6`, `last_scored_date_v6`), `app_language`,
`preferred-theme`, `app_units`, `climate_projection_cache_v1`, `provenance_migration_v1`, the three provenance quarantine keys (`history_provenance_quarantine_v1`, `verifications_provenance_quarantine_v1`, `forecast_cache_provenance_quarantine_v1`), and optional RSS/CAT caches under the `riskyWeather:`
prefix. No analytics identifiers are stored.

Retention: at most 31 collection dates per location and no more than 180 days
relative to that location's newest saved date. Legacy v6 records are retained
but marked unverified and never scored. A failed or blocked local storage
write falls back to an in-memory store for the current visit, with a visible
notice that the session will not be remembered.

`forecast_cache_v1` keeps at most five location entries. Each entry is only
shown after a failed refresh, with its retrieval timestamp and a visible "may
be stale" label. A stale cached forecast is not re-saved into history or
treated as a new forecast. Clearing forecast history removes it.

## Controls

- **Forget saved location** removes only the remembered location and location
  URL parameters; forecast history stays. An explicitly labelled example is
  shown until another place is chosen.
- **Clear forecast history** removes only forecast/verification data. The
  location and preferences stay.
- **Reset saved data** confirms first, removes app-owned keys and location URL
  parameters, and reloads. Theme, language and unit preferences survive. Other apps
  on the shared github.io origin are not touched.

These controls use only app-owned keys. Previews and cache inspector show the
stored data and approximate sizes. No third-party cache or storage is cleared.

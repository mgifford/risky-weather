# Provider contract and request budget

This is the maintained inventory for external requests. It replaces the
pre-Phase-1 API optimization notes, which are retained as historical analysis
only. Checked 2026-12-21 against the code and provider documentation.

## Services used by the current app

| Service | Endpoint and purpose | Essential? | Trigger | Failure shown as |
|---|---|---|---|---|
| Open-Meteo Forecast API | `https://api.open-meteo.com/v1/forecast` for current conditions and the two-model daily forecast (temperature max/min, precipitation amount, snowfall, maximum hourly precipitation probability, wind, weather code). No key. | Yes for the forecast | Page load for the selected location. If a requested GEM Regional column has a missing field, at most one GEM Global fallback request follows, whichever column it occupies. | A visible forecast error row plus official links. Current-conditions failure leaves the forecast usable. |
| Open-Meteo Historical Weather API | `https://archive-api.open-meteo.com/v1/archive` for verification observations (temperature max/min, precipitation, rain, snowfall) and optional normals and warming stripes. No forecast-only probability field is requested. | Verification is a core Phase 0 feature; normals and stripes are optional | Verification after a local day ends; normals after the forecast is shown; stripes only when that optional block is selected. | Missing/late data stays pending. Normals fail quietly without blocking the forecast. Rate-limit 429 is explicit for stripes and does not become dry weather. |
| Open-Meteo Geocoding | `https://geocoding-api.open-meteo.com/v1/search` for manual city search and for a legacy city-only share URL. | Optional | When the user types a city (debounced), or a city-only shared URL is opened. | No result or an error message in the search area; the current view stays usable. |
| Open-Meteo reverse geocoding (via `getCityName`) | Names coordinates after a user grants device location. | Optional | Only after the user presses the explicit device-location action and the browser grants it. | Falls back to the label "Your location". |
| Environment Canada alerts | `https://weather.gc.ca/rss/alerts/<lat>_<lon>_e.xml` (French host `meteo.gc.ca`, `_f.xml`). | Optional | Canadian locations, after the main request starts. | Explicit loading, active, none, stale, unavailable or unsupported state with an official link. |
| ipwho.is | `https://ipwho.is/` approximate city lookup. | Optional | Only after the user presses "Approximate from my IP address". Never on page load. | The button action reports an error and suggests city search. No IP address is stored or displayed. |
| RSS climate-news feeds via public proxies | Feed URLs (for example The Guardian, BBC, Washington Post) fetched through allorigins.win or codetabs.com. | Optional | Only when the climate-news block is selected by the random block or `?blocks=rss`. | A news feed error, isolated to that block. |
| Climate Action Tracker | `climateactiontracker.org` country pages via the same kind of public proxy. | Optional | Only when the CAT block is selected. | "Rating not available" inside that block. |
| Open-Meteo Climate API | `https://climate-api.open-meteo.com/v1/climate` for an explicit two-period climate summary on `projections.html`. | Optional and experimental | Only after the user picks a location and presses "Show climate projection" on the separate page. The normal weather page never calls it. | A visible error on the projections page; the weather comparison is unaffected. |

Verification archive requests explicitly set `models=era5`, so the reference
dataset is named rather than an unpinned default. ERA5 is ECMWF-derived and
`ecmwf_ifs025` is a forecast option in both default pairs. A comparison may
therefore share an origin; it is not independent validation and may favour
ECMWF. See the shared-origin limitation in
[VERIFICATION_METHODOLOGY.md](../VERIFICATION_METHODOLOGY.md). Optional
historical normals and warming stripes still use the provider's default archive
mix.

WeatherNext is **not integrated**. The Phase 3A capability and provenance review is in
[WEATHERNEXT_FEASIBILITY.md](WEATHERNEXT_FEASIBILITY.md); it records the
separate Open-Meteo ensemble endpoint, costs and unknowns before any adapter.

## Model registry and selection

`modules/model_registry.js` is the single metadata source for the four model
IDs the app can request: `gem_regional`, `gem_global`, `ecmwf_ifs025` and
`gfs_seamless`. Each record carries its provider description, type, coverage
note, documented horizon/update cadence, probability source, unit semantics,
colour variable and fallback policy.

The default pair is `gem_regional` + `ecmwf_ifs025` for country code `CA`, and
`ecmwf_ifs025` + `gfs_seamless` for other or missing country metadata. Model
selection no longer uses a coordinate rectangle; the old Canadian rectangle is
retained only for Canada-specific alert/almanac links when country metadata is
absent. Labels, colour tokens and the GEM Global fallback merge are driven by
the registry. The app still asks for the same eight daily variables and does
not add WeatherNext or ensemble members to the default request.

### Forecast response key and provenance contract

Open-Meteo returns suffixed keys (`temperature_2m_max_gem_regional`) when a
multi-model request is made. A single-model response, as used for the GEM
Global fallback, uses the unsuffixed key (`temperature_2m_max`). The adapter
accepts the unsuffixed form only for a single requested model, rejects an
ambiguous response containing both forms, validates unique ISO dates, array
lengths, response timezone and canonical units for every non-null series, and
turns invalid non-finite values into null with an `unknown` provenance reason.

`data.provenance` schema 1 is keyed as
`byModel[requestedModelId][localDate][normalizedMetric]`. Entries carry
requested and actual source model ids (or null for missing/provider-derived
probability), provider, kind, reason, collection time, `issuedAt: null`, units
and semantics. `issuedAt` is never fabricated. Native deterministic values are
`native`; same-family fills are `fallback` and record `fallbackModelId`; safe
use of the already fetched comparator records `sharedWith`; the hourly
probability is `provider-derived`, not a deterministic model identity.

The old date-only `byDate` map was ambiguous because it could be applied to
both requested models. New records copy only their own model/date/field
entry. A v2 record with the old string provenance is copied raw to
`history_provenance_quarantine_v1`, marked legacy/quarantined and excluded
from scoring; its derived verification results are moved to
`verifications_provenance_quarantine_v1`. Old cache entries without schema-1
by-model provenance are quarantined instead of reused. The migration is
idempotent and the cache inspector / verification detail summarize the
visible source transition.

The accessible model selector offers two allowlisted choices. GEM Regional is
disabled with an explanation unless the selected location has Canadian country
metadata; duplicate selections are disabled. A validated custom pair is stored
in the URL as `models_v=1&models=<modelA>,<modelB>` and is preserved in share
links. Old URLs without model parameters use the country default. Invalid or
unavailable pairs are ignored with a visible explanation and the default pair
is used. Changing the pair requests only the selected two models and never
requests ensemble members. The forecast cache records the model pair and is
not shown for a different pair.

`projections.html` is the only climate-projection page. Its explicit button
calls the Open-Meteo Climate API for two periods with up to three user-selected
HighResMIP models (first three provider-listed models selected by default). No
forecast, alert, history, scoring or default weather load calls it. The Phase 4A source/method review and 4B contract are in
[CLIMATE_PROJECTION_FEASIBILITY.md](CLIMATE_PROJECTION_FEASIBILITY.md). They
record the missing scenario/warming-level metadata and the weighted request
cost. The UI shows source limits and no warming-level labels. A live measurement
of one 30-year, one-field window was 549.4 weighted calls for all seven models
(517,313 bytes), close to the 600/minute limit; three models cost 235.46
(303,050 bytes), so both windows use about 471. The page exposes no scenario or
warming-level option. A 30-day, version-bounded local summary cache keyed by
dataset, models, rounded location, windows and metric is cleared by reset;
repeat clicks and reloads reuse it instead of refetching.

Dormant or removed: `api.weather.gc.ca` helpers are still exported but not
called by the app; `bluesky-likes.js` is not loaded; the GDACS integration was
removed earlier; the old province alert feed is known to return 404 and is not
used.

## Request order and limits

1. The selected location is resolved and the current-conditions request starts.
2. One two-model forecast request is made. A documented, conditional GEM
   Global fallback request may follow only when the regional series has a
   missing/unknown field.
3. Optional alerts run without awaiting them.
4. Only after the forecast is displayed does the optional climate block load,
   then historical normals. Local history and the local climate-event YAML do
   not block the primary request.
5. Verification is limited to completed local days and grouped by location and
   explicit date range (31 dates per request).

On `projections.html`, a user-selected location plus the explicit load button starts two climate-period requests. This is separate from the weather-page request budget described above.

There is no automatic retry loop for forecast, archive or geocoding errors.
The two RSS proxies are a bounded fallback path and then a local cache may be
used. Provider 429s and failures become the explicit states above, not zeros
or invented data. A request that is superseded by a new location is aborted
and its late result is ignored by a request token.

In-memory caches are bounded: historical warming stripes (24-hour TTL), today's
normals (6-hour TTL, at most 24 entries), and response caches are keyed by
rounded coordinates where relevant. `app_units` keeps the display-unit preference. `forecast_cache_v1` keeps the last
successful forecast/current response per location (at most five locations) for
a failed-refresh stale display with its retrieval time. Verification results
and forecast records are kept in browser storage under the v7 schema. No
per-request cache busting is used.

## Measured fixture budget

The mocked London shared-link page with `?blocks=education` makes **3**
external provider requests: current conditions, the forecast, and historical
normals. The browser test records and asserts this count
(`tests/browser.test.js`). A Canadian location may add the optional alert feed
and, only if its GEM Regional column is missing a field, one GEM Global fallback request. Optional blocks can add their
own request. These are fixture counts, not a measurement of payload bytes or
real-world timings.

The request budget to keep in view is: at most 3 primary provider requests plus
one optional alert request; optional block requests are on demand; one
historical-normals request at most per location/month-day per six hours in a
session. Do not add new analytics or remote metrics.

## Attribution and licensing notes

- Open-Meteo: show attribution and a link in the app; its free endpoint usage
  and data licences are governed by the provider's published terms. Review
  https://open-meteo.com/en/terms before commercial or higher-volume use.
- Environment Canada: alert data is linked to the official page; the app is
  not an official alert service.
- ipwho.is: only an explicit, optional approximate lookup; see its own terms.
- RSS and Climate Action Tracker content remains the property of those
  publishers; the app links to original items and labels the source. The CORS
  proxies see the requested feed URLs, which are disclosed in the privacy note.
- The repo currently has no LICENSE file. A licence decision is pending the
  maintainer; do not treat this document as a licence grant.

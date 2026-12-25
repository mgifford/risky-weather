# Risky Weather

Risky Weather is a static, browser-only educational app that compares weather
forecast models alongside climate context. It is not an official forecast,
warning service, or safety-critical decision tool. Model output is uncertain,
and agreement between models does not prove accuracy.

## Run locally

Serve the repository root over HTTP (not `file://`) so relative URLs and
fetches behave as they do on GitHub Pages:

```bash
python3 -m http.server 4173
# open http://127.0.0.1:4173/ or http://127.0.0.1:4173/risky-weather/ in a preview that mirrors that path
```

There is no build step, server application, account or API key.

## What it shows

- Current conditions and a seven-day, two-model forecast comparison using
  GEM Regional, ECMWF IFS and GFS as selected by location. GEM Global (same
  model at coarser resolution) is a labelled fallback for missing GEM Regional
  fields.
- A persisted measurement-unit preference (Automatic, Metric or US customary)
  with display-only conversions; canonical data and scoring stay in SI units.
  See [docs/UNITS.md](docs/UNITS.md).
- A persisted System / Light / Dark theme preference, implemented in the theme
  controls and documented in [design-tokens.md](design-tokens.md) with measured
  contrast pairs, focus tokens and preferred-contrast/reduced-motion support.
- Model spread in °C or °F and percentage points, labelled as spread rather than a
  confidence or probability.
- Maximum hourly precipitation probability from Open-Meteo, explained as the
  probability of more than 0.1 mm in the preceding hour, not as a whole-day
  chance. It is displayed but not scored.
- One optional climate-context block per visit: education lesson, warming
  stripes, carbon-budget illustration, cumulative emissions illustration,
  warming illustration, climate news, or Climate Action Tracker. Optional
  blocks fail without blocking the forecast. After the forecast, an explicit
  chooser links to every module with its stable `?blocks=` URL while keeping
  the current location, model, unit and language parameters. Selecting a module
  after load switches only that block and updates the URL without reloading or
  refetching the forecast. Current conditions and the forecast cards now come
  before verification and the units/model controls; those controls are grouped
  in a labelled Forecast settings section after the seven-day forecast, while
  the city search remains at the top. A skip link moves keyboard focus directly
  to the forecast.
- Environment Canada alert states with an official link, or a clear
  unavailable/unsupported state.
- A verification panel with per-metric, per-lead-time mean absolute errors on
  common valid days. It does not declare an overall winner. Forecast history
  and verification stay in this browser. A failed forecast refresh may show
  the last saved response for that location with its retrieval time and a
  visible stale label; it is never treated as current.

## Location, privacy and storage

Location precedence is: validated shared-link coordinates, remembered
selection, an explicit user action, then a clearly labelled Ottawa example.
No page load asks for device location or calls an IP lookup. The two explicit
actions ("Use my device location", "Approximate from my IP address") are
separate and labelled. Manual city search works without either.

Share links use two-decimal coordinates (about 1 km), the city label and
available region/country/timezone metadata. Selected location, forecast
snapshots and verification results stay in local storage. The app retains at
most 31 collection dates per location and 180 days relative to that
location's newest saved date. Forgetting a location, clearing forecast
history and resetting saved data are distinct controls; reset keeps theme and
language preferences.

Read [docs/PRIVACY_AND_DATA.md](./docs/PRIVACY_AND_DATA.md) for recipients,
storage keys, retention and controls, and
[docs/PROVIDER_CONTRACT.md](./docs/PROVIDER_CONTRACT.md) for endpoints,
failure modes and request budgets.

## Scientific limits

The verification contract is in
[VERIFICATION_METHODOLOGY.md](./VERIFICATION_METHODOLOGY.md). In short:

- Forecast verification compares daily maximum/minimum temperature and
  precipitation amount with Open-Meteo historical reanalysis, not direct
  station observations. Missing or late data stays pending and is never zero.
- A probability is Brier-scored only for an exactly matching event. The live
  `precipitation_probability_max` field is not such a probability, so it is
  not scored.
- Legacy v6 records are retained but marked unverified; old win totals are
  not carried forward.
- The retained carbon and warming constants are unverified illustrative
  legacy inputs, documented in
  [docs/CLIMATE_ESTIMATES.md](./docs/CLIMATE_ESTIMATES.md).
- WeatherNext remains a research candidate, not an integrated model. See
  [docs/WEATHERNEXT_FEASIBILITY.md](docs/WEATHERNEXT_FEASIBILITY.md) for the
  verified access limits and unknowns. The four existing model IDs, coverage
  and fallback policy live in the `modules/model_registry.js` registry.
- Local climate projections have completed a Phase 4A source/method review, not
  an implementation. See [docs/CLIMATE_PROJECTION_FEASIBILITY.md](docs/CLIMATE_PROJECTION_FEASIBILITY.md): time-period comparisons are the candidate first mode; global warming levels are not supported by the reviewed provider.
  The partial 4B calculation kernel is in `modules/climate_projections.js`;
  no climate UI or live climate request is loaded by the weather page.
  The experimental [local climate projections page](projections.html) compares
  1981–2010 with 2011–2040 for one selected location after an explicit button.
  Users choose up to three of the seven documented models to stay within the
  free API per-minute request cost.
  It is not a weather forecast and does not label global warming levels.

Risky Weather is not fully WCAG 2.2 AA compliant. See
[ACCESSIBILITY.md](./ACCESSIBILITY.md) for the statement and known gaps.

## Tests and checks

Requires Node 22 or later. Install with `npm ci`.

```bash
npm test              # Node unit and mocked verification-flow tests
npm run test:e2e      # Playwright browser tests (mocked providers, root and subpath)
npm run test:all      # every test file
npm run ci:security   # supplemental static scan of the actual app root
npm run ci:docs       # HTML, Markdown, CSpell and relative-link checks
```

Browser tests use Google Chrome when present and otherwise Playwright
Chromium (`npx playwright install chromium`). They start their own local HTTP
server and mock all remote services; they are deterministic and need no live
weather API. See [docs/ACCESSIBILITY_AND_TESTING.md](./docs/ACCESSIBILITY_AND_TESTING.md)
for what automation covers and what still needs manual assistive-technology
and keyboard checks.

Local links and anchors are checked by `npm run ci:docs` with
`scripts/check-relative-links.js`. External documentation links are checked
separately by a weekly/manual `external-links` workflow using pinned
`lycheeverse/lychee-action` v2.9.0 (`e747777…`), read-only token, bounded
timeout/concurrency and retries. It is never a pull-request check. The
reviewed configuration in `lychee.toml` excludes localhost examples, live
weather/climate/IP service endpoints and dated bot-blocked source pages; the
job summary identifies the source file, target and HTTP status. See
[lychee.toml](./lychee.toml) and
[.github/workflows/external-links.yml](./.github/workflows/external-links.yml).

The cold-load and offline warm-cache request/byte/LCP/timing baseline and its regression budgets are in
[docs/PERFORMANCE.md](./docs/PERFORMANCE.md).

## Project layout

- `index.html`, `style.css`: static entrypoint and styles.
- `modules/`: browser-global modules for storage, location validation,
  forecast verification, API calls, UI, alerts, scenarios and optional
  climate blocks. `VERIFICATION_METHODOLOGY.md` and `ARCHITECTURE.md` describe
  the verification/record contract and module map.
- `tests/`: Node built-in tests and Playwright browser tests.
- `docs/`: current contracts plus marked historical notes. See
  [docs/DOCUMENT_STATUS.md](./docs/DOCUMENT_STATUS.md) for which is which.
- `service-worker.js`, `site.webmanifest`, `icons/`: subpath-relative PWA
  pieces. The service worker is network-first and deletes only Risky Weather
  caches. An update installs in the background and waits; the page shows a
  localized "new version is ready" status and reloads only after the user
  chooses "Reload to update". Bump `CACHE_NAME` for each published shell
  release and keep the previous user data. A two-release browser fixture
  covers offline A, prompted update to coherent B, a second tab waiting for its
  own reload, a rejected incomplete install that recovers on retry, then
  offline B.

## GitHub Pages

The app is served from the repository root at
`https://mgifford.github.io/risky-weather/`. Keep URLs relative so the same
files work at a domain root and under that subpath. A local preview must use
HTTP; see the commands above.

## Contributing

Open an issue or pull request with a clear reproduction and test result. Read
[AGENTS.md](./AGENTS.md) for the project rules. The change and rationale
should be in the PR description, including any UI, accessibility or scientific
limitations introduced.

No licence has been chosen yet; see
[docs/LICENSE_DECISION.md](./docs/LICENSE_DECISION.md). The old long-form
README is preserved as [docs/HISTORICAL_README.md](./docs/HISTORICAL_README.md).

## AI disclosure

AI has been used to create and repair this project. The exact model and scope
are recorded in pull requests. Data and API behaviour are attributed to their
providers in the provider contract.

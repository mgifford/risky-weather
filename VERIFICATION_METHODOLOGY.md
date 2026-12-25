# Forecast verification methodology

**Status:** Phase 0, implemented on the working tree.  
**Baseline reviewed:** `41a364dd84ec19515091a9bfe36c0222d1a73ecf` (`41a364d`, 2026-01-06).  
**Review date:** 2026-12-20.

This document records what was wrong at the baseline, the contract the app now
uses, and what the numbers shown to users do **not** mean. It is an educational
method note, not an official forecast standard or a claim of scientific
validation.

## 1. What was wrong at the baseline

These defects were confirmed by reading the baseline source in `modules/app.js`,
`modules/battles.js`, `modules/storage.js`, `modules/calculations.js`,
`modules/api.js` and the battle UI in `modules/ui.js`.

| Defect | Baseline behaviour |
|---|---|
| Probability compared with an amount | `saveForecastForHistory` stored `precipitation_probability_max` (a percentage) in a field named `precip`; `battles.js` subtracted the observed `precipitation_sum` in millimetres from that percentage and called the result a millimetre error. |
| Verification could never reach older days | `runApp` saved today's record immediately before `checkHistory`; `checkHistory` read only the newest record and returned if its `savedDate` was today. |
| Historical request did not contain the fields it scored | `fetchHistoricalDay` requested only `rain_sum`, while `checkHistory` read `temperature_2m_max`/`temperature_2m_min` as well as rainfall. |
| History collisions | `Storage.saveForecastRecord` replaced by `savedDate` alone, so one city's or one model pair's record could overwrite another. `analyzeAllBattles` fetched actuals for `history[0]`'s coordinates and assumed every record belonged there. |
| Zero substituted for unknown | Fallback-to-zero expressions turned missing temperature, probability and observation values into a measured zero. |
| Incomparable combined score | A 60/40 mix added a 0–100 percentage error to `tempError / 10`, then called the smaller number a "winner". The weights were not normalised to comparable units. |
| Scenario data could enter live history | `forecastData` was modified by `Scenario.applyOverrides` and then passed directly to `saveForecastForHistory`; numeric overrides did not even set the simulation badge. |
| `precipitation_probability_max` was described as a day-level chance | Labels and tooltips called it "Chance of precipitation" and gave coarse "out of 10" conversion buckets unrelated to the actual probability. |

For the four Brier examples in §4.1, the old
`Calculations.calculateAccuracy(actuallyRained, forecastedProbability)` returned
20, 80, 80 and 20 (percentage points) for p = .8/.2 with/without the event,
because it compared a 0–100 probability with a 0 or 100 target. The repaired
function returns .04, .64, .64 and .04. The old `battles.js` path instead took
`|precipitation_probability_max − precipitation_sum|` (for example |80 − 2| =
78), mixing a percentage with millimetres; that path no longer exists.

## 2. Sources and variable semantics

Accessed **2026-12-20**:

- [Open-Meteo Weather Forecast API documentation](https://open-meteo.com/en/docs)
  defines the hourly `precipitation_probability` as the probability of
  precipitation with more than **0.1 mm** in the preceding hour, estimated from
  an ensemble of simulations (about 30 at the 0.25° resolution described in
  the documentation). The daily fields are aggregations named
  `precipitation_probability_max`, `_mean` and `_min`.
- Therefore the app uses the value it requests, `precipitation_probability_max`,
  as **the maximum hourly precipitation probability during that local day**.
  It is not a day-level probability of "precipitation at any point" and it is
  not an event probability we can match to an archive
  `precipitation_sum > threshold` observation. It is displayed but not scored.
- [Open-Meteo Historical Weather API documentation](https://open-meteo.com/en/docs/historical-weather-api)
  describes reanalysis data (ERA5/ERA5-Land/ECMWF IFS) built from observations
  and models. The observations used here are **reanalysis estimates, not
  direct station observations**. Some datasets lag by days. An absent or
  all-null archive row therefore means *pending or unavailable*, not dry
  weather and not zero error.
**Shared-origin limitation.** Verification archive requests now explicitly set
`models=era5`, so the reference is a named dataset rather than an unpinned
provider default. Open-Meteo describes ERA5 as reanalysis built with ECMWF
products; the `ecmwf_ifs025` forecast is in both default model pairs. An ECMWF
forecast may therefore be compared with ECMWF-derived reference data, while
GEM and GFS are not. This may favour ECMWF in “closer” counts; the project has
not measured whether or by how much. These comparisons are not a neutral
ranking or independent validation. A future check against independent station
observations is needed to estimate the effect. Optional historical normals and
warming stripes still use the provider's default archive mix, not this pinned
verification reference.

- Values requested: daily maximum/minimum temperature (°C),
  precipitation amount (`precipitation_sum`, mm), rain amount (`rain_sum`, mm),
  snowfall (`snowfall_sum`, cm), and (forecast only) maximum hourly
  precipitation probability (%). Requests explicitly set Celsius, millimetres
  and km/h where the API supports those parameters.

The provider's definitions can change. If the fields or wording change, update
this document and the labels before changing the scoring.

### Model / unit limits

- Open-Meteo does not return an exact model run time in the response used here.
  A record stores `collectedAt` (retrieval time) plus a `source` note saying the
  model-run time is unknown. It does not invent an issuance time.
- A record has a timezone from the forecast response
  (`data.timezone`), and completion is checked against that timezone, not the
  browser's or UTC date.
- GEM Regional may be blended with GEM Global when the requested regional
  series has no value for a local date and field. The fallback is recorded per
  requested model, date and field as source model `gem_global`, kind `fallback`.
  It applies whichever column the regional model occupies. GEM Global is the
  same GEM model at coarser resolution, not independent evidence. If GEM Global
  is unavailable the app keeps the shorter regional series rather than copying
  the comparison model into the GEM slot. Using GEM Global as the comparator
  reuses its validated values and marks the source as shared.
- Forecast and observation grids differ; a reanalysis value is not a truth
  measurement at a point. Errors are comparisons with that estimate only.

## 3. The verification contract (v2 records)

`modules/verification.js` is pure; it has no DOM, network or storage access.
`Verification.buildForecastRecord` builds a schema-version-2 record from the
forecast response before any display formatting.

```text
schemaVersion: 2
id: <location key>|<collectedAt ISO>
savedDate: local calendar date at collection (YYYY-MM-DD)
collectedAt: ISO timestamp (retrieval time)
location: { key, lat, lon, city, country, timezone }
timezone: IANA name from the forecast response (falls back to UTC)
provenanceSchemaVersion: 1 when normalized by-model provenance was supplied
source: { provider, url, retrievedAt, modelRunTime: null, note }
probabilitySemantics: { field, unit, aggregation, event: null, scored: false, reason }
forecasts.modelA: { id, name, days: [...] }
forecasts.modelB: { id, name, days: [...] }
simulation: false
legacy: false
```

Each day contains numeric fields captured before display transforms:
`tempMax` (°C), `tempMin` (°C), `precipProbabilityMax` (%),
`precipAmount` (mm), `snowAmount` (cm), `windSpeedMax`, `windGustsMax`,
`weatherCode`, `leadDays`, and per-field `provenance` objects. `leadDays` is
the whole-day difference between the location-local collection date and the
valid date. Missing values are `null`, never `0`. Days for the two model slots
are aligned by date; a date missing from one model stays absent rather than
being synthesised.

`data.provenance.schemaVersion` is 1 and is keyed by requested model, ISO local
date and normalized metric: `byModel[modelId][date][metric]`. Each entry has
`requestedModelId`, `actualSourceModelId` or `null`, `provider`, `kind`
(`native`, `fallback`, `provider-derived`, `missing` or `unknown`), `reason`,
`collectedAt`, `issuedAt: null`, units and semantic detail. A
`provider-derived` hourly precipitation probability has no deterministic
actual model identity. Fallback entries also carry `fallbackModelId`; a safe
reuse of the comparator carries `sharedWith`. `buildForecastRecord` copies
only the entry for its own model/date/field, so column B never inherits GEM's
provenance. `issuedAt` is not fabricated: the provider response has no model
run time.

Open-Meteo two-model responses use `<field>_<modelId>` keys. A genuinely
single-model response (the fallback request) uses unsuffixed `<field>` keys.
The adapter accepts the unsuffixed form only for a single requested model,
rejects ambiguous both-key responses, validates unique ISO dates, lengths,
timezone and canonical units for every non-null series, and sanitizes
non-finite values to null with an `unknown` reason. It requests the fallback
at most once and only when a requested regional model has a missing/unknown
field. Old ambiguous records and caches are quarantined by the migration described
below; they are never silently relabelled or scored.

`Verification.isVerificationEligible` requires schema v2, a location key and
timezone, both model identifiers, and `simulation !== true` and
`legacy !== true`.

### 3.1 Legacy v6 data

On first v7 read, v6 history is copied into `history_v7` with
`schemaVersion: 0`, `legacy: true` and `verificationEligible: false` plus a
note explaining that its location, probability window or provenance is
ambiguous. The original `history_v6` and `scoreboard_v6` keys are left in
place. The old win totals are **not** read into v7 and no carried-over
scoreboard is displayed; `Storage.getScoreboard()` returns a retired zero
score. Legacy records remain visible to the cache inspector but never enter
scoring. There is no reinterpretation of their old `precip` field as an
amount.

The legacy v6 migration runs once and is idempotent (`migration_v7` records
the note). `clearAll()` (the explicit reset button) removes both new and old
keys. Records are stored with a maximum of 31 collection dates per location.

### 3.1.1 Provenance quarantine

`Storage.migrateProvenanceHistory()` runs once (`provenance_migration_v1`). A
v2 record whose day provenance values are old strings (the date-only map was
copied onto both models) is copied raw into
`history_provenance_quarantine_v1`, then kept in `history_v7` only as a legacy
record with `provenanceQuarantined: true`, `schemaVersion: 0` and no scoring
eligibility. Its derived results are moved from `verifications_v7` into
`verifications_provenance_quarantine_v1`; verification summaries cannot count
them. Old cache entries without schema-1 `byModel` provenance are moved from
`forecast_cache_v1` to `forecast_cache_provenance_quarantine_v1`. The active
store then requires a fresh fetch. The raw copies, unrelated records, units,
preferences and location are untouched. A second call does not duplicate or
relabel anything. The cache inspector shows quarantine counts and the latest
snapshot's fallback, provider-derived and unknown-source counts; the
verification detail lists affected fields and their actual source model.

### 3.2 Idempotency and replacement

- Results are stored in `verifications_v7`, keyed by `recordId|validDate`.
- A reload for the same location on the same local collection date replaces
  that day's snapshot only while it has no verification results. A record that
  already has verification results is never overwritten.
- Saving new forecasts never modifies older days' forecast values.
- Verification walks **all** eligible records and all of their completed dates;
  it never relies on the newest record and never uses the browser's calendar
  date to decide that a day is over.

## 4. How a day is scored

### 4.1 Probability (Brier score), only for an exactly matched event

For a probability `p` in `[0,1]` and a binary outcome `y` (0 or 1):

```
Brier score = (p − y)²
```

| p | y (event occurred?) | (p−y)² |
|---|---|---|
| .8 | yes | .04 |
| .2 | yes | .64 |
| .8 | no | .64 |
| .2 | no | .04 |

`Verification.brierScore` rejects non-finite values, values outside `[0,1]`
and non-boolean outcomes by returning `null` (unscored). A score is valid only
when event threshold, type, time interval and location all match the
observation definition. **The live pipeline does not Brier-score
`precipitation_probability_max`**: no matching whole-day probability is
available from this provider feed. That field is shown with its real meaning
and is marked not scored. The function is ready for Phase 3 ensemble-derived
day-level event probabilities when those exist.

### 4.2 Amounts and temperatures (mean absolute error)

For a valid predicted value and a valid observation in the same unit:

```
absolute error = |predicted − actual|      (original unit: °C or mm)
mean absolute error = mean of absolute errors over the reported common cases
```

Example: a 5 mm amount prediction against a 2 mm observation is a **3 mm**
error, not a percentage. Temperature errors are reported in °C. Snowfall is a
separate measurement in cm. The three (and any probability) are never summed
into one score or "winner".

### 4.3 Common valid cases and exclusions

For each metric the summary takes only days where **both** models have a valid
finite prediction and a valid observation. Those days form the common set for
that metric. Results are shown by lead time, so a model with more short-lead
days is not compared with another model's long-lead days. A missing forecast
or observation is counted as excluded, never as a loss or a zero error.

`Verification.summarize` returns `{count, excluded, mean}`; the UI shows
`Common valid days`, `Excluded days`, and the coverage counts. Zero is a
valid value: 0 mm versus 0 mm is a zero error, while `null` versus 0 is
unscored.

`Verification.evaluateDay` reports per-metric predictions, observed value,
errors, actual source IDs and kinds for both slots, a `comparable` flag and an
exclusion reason. A "smaller absolute error" label exists only when the two
actual source model IDs are known and distinct as well as both errors existing.
The exclusion reasons are `missing-observation`, `missing-prediction`,
`unknown-source` and `shared-source`; fallback actual pairs outside the
requested pair are then excluded at group level as `fallback-source`. A field
can therefore be excluded from the requested pair on its own day while another
field from the same forecast remains comparable. It also stores the
maximum-hourly probability values separately with `scored: false` and its
semantics note.

### 4.4 Archive fetch behaviour

`Battles.verifyEligibleDays` groups unverified completed days by **location and
an explicit date range**, with at most 31 dates per archive request. It calls
`API.fetchActualWeather` once per group. A null, empty, all-null, HTTP-error or
network-failed archive response leaves the day pending (and marks a fetch error
as unavailable); it never writes a verification with zeros. A late archive
response can verify the same pending day on a later visit. This path is
idempotent because already-stored `recordId|validDate` pairs are skipped.

## 5. Summary and UI

`Battles.getSummary` produces summary totals (`verifiedDays`, `totalRecords`,
`legacyRecords`, `pendingCandidates`), the stored per-day results, and
`groups`. There is no pooled `metrics` object and no A/B slot mean.

A group is keyed by location key and the canonical (sorted) requested model
pair. It carries the pair names and ids, location metadata, per-metric
`sampleCount`, `distinctValidDays`, `dateStart`, `dateEnd`, left/right mean
absolute error, `excluded`, `excludedByReason` and numerically sorted
`byLead` buckets. Reverse selector order uses the same group and aligns each
error to the model id rather than to the A/B slot.

Only a comparable result whose actual source pair equals the requested pair
contributes to that group. A GEM Global fallback paired with ECMWF is counted
as `fallback-source` in the requested GEM Regional group, not shown as if it
were GEM Regional; a shared actual source is excluded as `shared-source`.
Unknown provenance is excluded, never credited to the requested label. A
field-level fallback excludes only that metric on that day.

One sample exists per location, canonical requested pair, metric, valid date
and exact numeric lead time. If multiple eligible records produce that key,
the earliest `collectedAt` (then record id) is selected deterministically;
other results are not double-counted. `distinctValidDays` counts unique valid
dates among the selected samples. Leads are numeric and sorted numerically;
unknown leads sort last.

The battle section filters to the current location and requested pair by
default and puts other saved location/model-pair groups behind an explicit
"Other saved location and model-pair comparisons" disclosure. It uses group-
owned labels, shows unit, common n, distinct days, coverage dates, exclusion
reasons and lead breakdowns, and keeps the existing per-day details. The same
no-winner, no-scoreboard, observation-source and probability-semantics rules
remain. On first visit, no comparable groups and legacy/pending states are
explained. Filtering and unit switching do not make network requests.

The previous "yesterday's result" winner banner, `showWinner`/`showDraw` and
`updateScoreboard` paths were removed. The old scoreboard section remains in
the HTML but is hidden and is not populated.

## 6. Simulations, scenarios and debug overrides

`Scenario.parseOverrides` validates URL values before applying anything:

- named scenario must be one of the known allowlist entries;
- numeric overrides must be finite and in range (`t_out` −60..60,
  `rh_out` 0..100, `dp_out` −80..50, `rain_48h` 0..1000,
  `snow_24h` 0..500, `tmin_overnight` −70..50);
- `season` is one of winter/spring/summer/fall; `now` must parse; `eggs`
  only accepts 0/1;
- invalid values are ignored, named in a visible badge, and never applied.

Any scenario or numeric override sets `mode: 'scenario'` and is labelled
"Simulation — not real weather. Not saved or scored." `applyOverrides` returns
a **copy**, sets `simulation: true`, removes provenance, and copies scenario
values to both model slots so the comparison UI still works. `runApp` skips
`savedForecastForHistory` and verification entirely for a simulation;
`Storage.saveForecastRecord` also refuses simulation or non-v2 records.
Simulation dismissals use the scenario mode so they cannot affect live action
state.

## 7. Uncertainty and precipitation explanations (0B)

- The field formerly called "Chance of precipitation" is now labelled
  **maximum hourly precipitation probability** everywhere. A visible
  explanation gives the >0.1 mm/hour event definition and says it is not a
  whole-day probability and is not scored.
- Frequency phrasing is derived from the actual value: a 39% value is described
  as about **39 in 100 comparable forecasts**, if well calibrated — not a
  coarse bucket. It is explicitly about repeated forecasts, not a guarantee.
- Disagreement between two models is reported in °C for temperature and in
  **percentage points** for the difference between two percentages, with the
  model names and the horizon. It is described as model spread, not confidence
  or probability. Missing comparisons say unavailable/not comparable.
- Agreement text says that agreement does not guarantee accuracy; models can
  share inputs, assumptions and errors.
- The GEM Global fallback is shown per affected model column, date and field
  in the seven-day table; it names the actual source model and says it is the
  same model at coarser resolution, not independent evidence. The caption also states that the hourly probability is provider-derived and gives the
  collection time. Cross-model GEM filling was removed.
- Extreme-weather flags are worded as Risky Weather illustrative thresholds
  with the numeric threshold (e.g. "Illustrative wind flag: gusts ≥75 km/h"),
  not official alert classifications. Action cards carry a visible note that
  they are illustrative suggestions, not official safety advice. Official
  authority links remain on the page.

## 8. Alerts, failures and DOM safety (0E, 0D)

Environment Canada's old province feed
(`https://weather.gc.ca/rss/alertsCap_on.xml`) returned **HTTP 404** when
checked on 2026-12-20. `modules/alerts.js` now uses the current
coordinate-specific feed, for example
`https://weather.gc.ca/rss/alerts/45.421_-75.697_e.xml` (French:
`meteo.gc.ca`, `_f.xml`), which returned an Atom feed titled
"Ottawa - Weather Alert - Environment Canada".

The UI has distinct states:

| State | Meaning |
|---|---|
| `loading` | A check is in progress. |
| `active` | The feed lists one or more alerts; titles, text summaries, safe official links and update times are shown. The feed is for an area and may include highways, so the page says to check the linked official alert's affected area. |
| `none` | A successful, current feed contains the explicit "No watches or warnings in effect" entry. |
| `stale` | The feed's latest usable timestamp is more than 24 hours old. It says what the feed last reported and tells the user to check Environment Canada. |
| `unavailable` | Timeout, network error, non-OK HTTP status, empty/unreadable feed, or no usable timestamp. It says the app cannot tell whether alerts are in effect and links to Environment Canada. |
| `unsupported` | Outside the supported country/integration. It does not claim no alerts; it links to the official forecast/warning service already selected for the location. |

Only `none` says no watches or warnings; a failure is never converted into
`none`. Every state names Environment Canada and links to the official source
where available. Alert summary text is stripped to text, inserted with
`textContent`, and links are accepted only when HTTPS and on an Environment
Canada/Canada.ca hostname. The 24-hour staleness threshold is a display
heuristic, not an official update guarantee.

DOM changes in this pass:

- City-search results, historical climate events, RSS items, action cards,
  scenario badges, debug output, cache inspector, current-condition details
  and verification tables were moved to `textContent`/DOM methods or to a
  narrow escaping boundary for static templates.
- URL/storage/feed/API strings never become HTML. External links are limited
  to http(s) (alerts: trusted Environment Canada hosts only) and use
  `rel="noopener noreferrer"`.
- Inline string-built event handlers were removed from action cards and the
  scenario badge (real listeners are attached).
- `service-worker.js` now uses subpath-relative URLs and a network-first cache
  (`risky-weather-v3`) so old scoring JS does not survive a deployment via the
  old cache-first worker. Icon/manifest links are relative.

Browser regression fixtures in `tests/browser.test.js` use inert
markup-like strings (e.g. `<img src=x onerror=...>`) and assert that they
appear as text, create no element and raise no exception.

## 9. Tests and how to run them

Requires Node 18+ (Node 22 was used here). `npm install` installs Playwright
and axe. Browser tests use the installed Google Chrome channel and start
their own local HTTP server; they mock every remote service and need no live
weather API.

```bash
npm test              # unit + mocked verification-flow tests (node:test)
npm run test:e2e      # Playwright: subpath load, reload idempotency, DOM fixtures (alias: test:browser)
npm run test:all      # all of the above
```

Results on 2026-12-24 (Node v22.23.5): `npm test` = 146 tests, 146 pass;
`npm run test:e2e` = 26 tests, 26 pass. Re-run rather than trusting these
numbers after changes.

Unit test groups:

- `tests/verification.test.js` — Brier examples/endpoints/invalid values,
  absolute error and units, zero vs missing, timezone/date-line/DST completion,
  record building/alignment/provenance, legacy marking, extract-by-date.
- `tests/storage.test.js` — v6→v7 legacy marking without carrying wins,
  same-day multi-location storage, snapshot replacement rules, verification
  immutability, simulation refusal, corrupt JSON.
- `tests/verification-flow.test.js` — mocked archive: multi-visit idempotency
  independent of the newest record, city isolation, late/unavailable archive
  pending, missing-model exclusion from common comparisons, date-line and DST.
- `tests/climate_projections.test.js` — fixed-dataset climate period means, threshold counts, seasonal boundaries, leap days, 90% coverage, units, model-field isolation, zero baseline, deltas and model range/median.
- `tests/climate_api.test.js` — climate request validation/URL contract, boundary-month inclusion, mocked fetch success/error/abort and no-fetch-on-invalid behavior.
- `tests/model_registry.test.js` and `tests/geo_model_config.test.js` — country-code model defaults, metadata/fallback/capability records, blend field generation, pair validation and the no-bounding-box selection boundary.
- `tests/i18n.test.js` — en/fr key parity, all static data-i18n keys and blocked-storage language selection.
- `tests/link_checker.test.js` — synthetic local link fixtures for HTML/Markdown targets, anchors, directories, encoded names, wrong case and root-relative paths, plus a project-wide check.
- `tests/weathernext_ensemble.test.js` — synthetic WeatherNext 2 member parsing, base-series exclusion, quantiles, missing/invalid members, duplicate ids, units, native cadence and WeatherNext 3 percentile-only unavailability.
- `tests/verification_groups.test.js` — three independent location/pair groups, reverse-pair alignment, numeric lead buckets, duplicate suppression, shared-source exclusion and field-level fallback exclusion.
- `tests/forecast_provenance.test.js` — independent per-model/date/field provenance, either-column GEM fallback, unsuffixed single-model fallback, shared comparator source, zero, duplicate dates and incompatible units.
- Storage provenance-migration tests — raw old-record quarantine, old verification exclusion and idempotence; old cache quarantine. The browser provenance fixture checks both model orders and source-note placement.
- `tests/api.test.js` — date alignment in GEM blending, no comparison-model fallback, requested archive fields/units, archive error → null.
- `tests/scenario.test.js` — allowlists/ranges/rejection, simulation badge,
  non-mutating application to both model slots, no live-state change.
- `tests/alerts.test.js` — current feed URL, active/no-alert/stale/unavailable
  distinctions, stale content retention, unsafe link rejection, HTTP and
  network failures.
- `tests/climate.test.js` — fixed clock/anchors, no Jan-1 budget reset,
  exhaustion/before-baseline handling, rounding, static summaries,
  accessibility attributes, retired duplicate sources.
- `tests/location.test.js`, `tests/pwa.test.js` and the storage additions — URL precedence/validation, zero coordinates, metadata, rounding, blocked-storage memory fallback, manifest/service-worker contracts and cache state.
- `tests/browser.test.js` — GitHub Pages subpath page load with mocked
  services, 7-day render, explicit probability semantics, empty battle state,
  reload idempotency, inert-text DOM fixtures, alert failure state and climate
  block smoke checks; plus a clock-driven two-visit browser scenario showing
  the older record is verified once and a same-day refresh does not double-count.

## 10. Known limits / not yet done

- The 130 GtCO2, 42.2 GtCO2/year, 1.3411 °C and rate constants retained in the
  climate blocks are **unverified legacy illustrations**. See
  [docs/CLIMATE_ESTIMATES.md](docs/CLIMATE_ESTIMATES.md) for sources,
  assumptions, rounding, and the explicit statement that they are not current
  authoritative figures.
- No live ensemble-based day-level precipitation probability exists yet, so
  probability remains unscored (Phase 3 work).
- No exact model-run issuance time is available from the forecast response;
  `collectedAt` is a retrieval timestamp, not a model-run time.
- "Observations" are Open-Meteo reanalysis estimates, not station
  observations. Verification can therefore assess difference from that
  estimate only.
- The named historical reference is ERA5, which is ECMWF-derived, and
  `ecmwf_ifs025` is present in both default pairs. “Closer” counts may therefore
  favour ECMWF; the size of that effect is unmeasured. There is no independent
  station comparison yet.
- Legacy v6 records are retained but not scored; they are not retroactively
  repaired. Existing win totals are intentionally not shown.
- Sample sizes are small and dependent on visits; the UI shows counts but does
  not claim calibration or model superiority. Lead times are separated, but
  a single record can still include multiple days from one visit.
- The ECCC feed is an area feed and does not provide a polygon match to the
  selected coordinates; the UI says to check the linked official alert. The
  24-hour stale threshold is a display convention.
- Automated checks and the mocked browser pass are not a full WCAG 2.2 AA
  audit. Keyboard-only and screen-reader testing of the new verification and
  alert states was not performed here; the project still describes itself as
  partially conformant, not compliant.

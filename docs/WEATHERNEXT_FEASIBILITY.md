# Phase 3A: model provenance and WeatherNext feasibility

Status: research complete enough to decide the next step. No WeatherNext
adapter or UI has been added. Baseline `main`:
`775c9c064ca11ec75349818b209190f98f84c6a9` (2026-12-21).

## Decision summary

- WeatherNext 2 and WeatherNext 3 are reachable **without a credential** from
  browsers through Open-Meteo's **ensemble endpoint**
  (`https://ensemble-api.open-meteo.com/v1/ensemble`). A request with
  `Origin: https://mgifford.github.io` returned `access-control-allow-origin: *`.
  No proxy or worker is required.
- The endpoint is not the normal forecast endpoint. A WN2 request to
  `/v1/forecast` returned HTTP 200 with all requested daily values `null`.
  The documented ensemble path returned populated arrays.
- WN2 is the useful candidate for a first feasibility experiment: it exposes
  ensemble members, so distribution summaries can be checked against raw
  members. WN3 through the Ensemble Mean API exposes only mean and percentile
  summaries, not individuals.
- This is not sufficient to add WeatherNext to the default two-model
  comparison. WN2 member requests are heavily weighted (see costs), the
  scoring pipeline is a two-model contract, and provider mean/percentile
  summaries cannot be treated as one deterministic forecast. Recommend an
  explicit, optional, clearly labelled experimental view only after a
  provider adapter and a verification design are reviewed.
- No UI claim, calibration claim or “best model” ranking is justified by the
  smoke test. The MetNet-3 research link is a different model family and is
  not equivalent to WeatherNext.

## Sources examined (2026-12-21)

- [`google-deepmind/weathernext` README](https://github.com/google-deepmind/weathernext)
  (retrieved raw `main` on 2026-12-21). Describes WN2 as a global medium-range
  AI ensemble, links Google Cloud, Weather Lab and Open-Meteo data access, and
  states the model is experimental research, not an officially supported
  Google product. Licence section: notebooks/associated code Apache-2.0; all
  other materials CC BY 4.0. Training data may have separate terms.
- [Google WeatherNext 3 model guide](https://developers.google.com/weathernext/guides/models)
  and [weather forecast access quick start](https://developers.google.com/weathernext/guides/access-forecast).
  Google lists cloud and research access surfaces; these were not set up or
  tested because the app must not add cloud projects, credentials or billing.
- [Open-Meteo Google WeatherNext 2 API](https://open-meteo.com/en/docs/google-weathernext-api)
  and [WeatherNext 3 API](https://open-meteo.com/en/docs/google-weathernext3-api).
- [Open-Meteo Ensemble API](https://open-meteo.com/en/docs/ensemble-api).
- [Open-Meteo terms](https://open-meteo.com/en/terms) and
  [pricing](https://open-meteo.com/en/pricing).
- [Open-Meteo GEM](https://open-meteo.com/en/docs/gem-api),
  [GFS/RRFS](https://open-meteo.com/en/docs/gfs-api),
  [ECMWF](https://open-meteo.com/en/docs/ecmwf-api) and general docs.
- Existing code: `modules/api.js`, `modules/verification.js`,
  `modules/battles.js`, `modules/scenario.js`, `modules/ui.js`.


## MetNet-3 is separate

The MetNet-3 link in #10 is not WeatherNext. Google Research's 2023 blog
describes MetNet-3 as an earlier Google Research/DeepMind model for
high-resolution predictions up to 24 hours ahead (precipitation, surface
temperature, wind and dew point) available in Google products. No public
browser API operated for this project was identified in this review, and it
was not smoke-tested. It must not be described as WeatherNext, a language
model, or an interchangeable provider forecast.

## Existing model provenance

The app requests `precipitation_probability_max` as a maximum of hourly values.
The provider pages say these hourly probabilities come from ensembles, not
from each deterministic forecast's own uncertainty:

| App id | Provider description | Type and coverage | Horizon / update cadence (documented) | Probability provenance |
|---|---|---|---|---|
| `gem_regional` | GEM RDPS regional, Canadian Meteorological Centre via Open-Meteo | Deterministic regional, North America/North Pole, 10 km, hourly | 3.5 days, every 6 hours | GEM global ensemble (GEPS) hourly probability; not a day-level probability |
| `gem_global` | GEM Global, same GEM family at coarser resolution | Deterministic global, 0.15°, 3-hourly native interpolated to hourly | 10 days, every 12 hours | GEM global ensemble (GEPS) |
| `ecmwf_ifs025` | ECMWF IFS 0.25° open-data dataset via Open-Meteo | Deterministic IFS at 0.25° resolution | Open-Meteo describes IFS open-data at 9 km; this app requests the 0.25° model, so do not claim the 9 km product | ECMWF IFS ensemble at 0.25° |
| `gfs_seamless` | Open-Meteo “GFS Seamless”: GFS combined with 3 km RRFS over North America and other seamless inputs | Provider-derived deterministic seamless blend, not one raw model everywhere | Components have different horizons and update times | 30-member ensemble (0.25°) hourly probability; not a day-level probability |

These are **provider descriptions**, not independent model-run audits. The
API response does not expose a model-run/version identifier; the app therefore
records retrieval time and labels model-run time unknown. `gfs_seamless` is a
provider combination, not a single model. State it as such if the UI adds a
provenance panel. Local `gfs_seamless` results are not directly comparable to a
pure GFS run without saying so.

The app's GEM regional/global fallback is already recorded per date and
variable. A provider-derived probability field must never be scored as a
Brier probability unless its event, threshold, hour and location exactly match
the observation. That remains true for WeatherNext data.

## WeatherNext candidates

| Candidate | Open-Meteo model id and path | Type / access | Grid and horizon | Updates | Cost observed |
|---|---|---|---|---|---|
| WeatherNext 2 | `google_weathernext2_ensemble`, `/v1/ensemble` | 64-member global AI ensemble; members are accessible. Mean not assumed. | 0.25°; 60 native 6-hour steps, valid +6h to +360h (15 days); API interpolates hourly by default, `temporal_resolution=native` is documented | Upstream runs 00, 06, 12, 18 UTC; Open-Meteo says it currently processes 00 and 12 UTC | `X-RateLimit-Cost: 6.4` for one location, one day of hourly temperature. Docs note the cost weighting. |
| WeatherNext 3 | `google_weathernext3_ensemble_mean`, `/v1/ensemble` | Ensemble mean and percentiles only in this API; no member arrays were returned. | Global hourly to 15 days; temperature/dewpoint 0.05°, other fields 0.1°; initialised every six hours (Open-Meteo description) | Provider-derived summary | `X-RateLimit-Cost: 1.0` for the small test request |

### Live smoke-test evidence

Small read-only requests were made once from this environment on 2026-12-21
at 45.42, -75.70 (Open-Meteo resolved to 45.5, -75.75). No key was sent.

1. WN2, hourly `temperature_2m` for one day, `models=google_weathernext2_ensemble`,
   returned HTTP 200 and 24 values for the unsuffixed series plus `member01`
   through `member63`: 64 series in total. None were null. The response did
   **not** say whether the unsuffixed series is a member or something else.
   Do not label it as “ensemble mean” until the provider defines it.
2. WN2, daily `temperature_2m_max`, `temperature_2m_min`, `precipitation_sum`
   for three days, returned HTTP 200 with 3 values in each of 64 series per
   metric: 189 `*_memberNN` series plus the three unsuffixed series. No null
   cells were observed in that small sample.
3. WN2 with the same model id on `/v1/forecast` returned HTTP 200 but all
   requested daily values were null. The documented `/v1/ensemble` path is the
   correct one.
4. WN3, hourly `temperature_2m`, `temperature_2m_p10`, `temperature_2m_p90`
   and `precipitation`, returned 48 hourly values each and no member arrays.
5. Response sizes were 11,750 bytes (WN2 one-day hourly temperature), 15,834
   bytes (WN2 three-day three-variable daily with members) and 2,258 bytes
   (WN3 two-day four-variable hourly summary). These are fixture observations,
   not a production transfer budget.

Open-Meteo free-tier terms: non-commercial use, CC BY 4.0, fewer than 10,000
calls/day, 5,000/hour and 600/minute. The new-request budget is therefore
material: a single WN2 member request counts as 6.4 calls in the observed
header, so do not attach it to every page load or to the default comparison.
No API key was added and no Google Cloud, Earth Engine, BigQuery or Weather
Lab credential/project was created.

## What is still unknown or blocked

- Exact model run/version and issuance timestamp are not in the responses
  inspected. Retrieval time is available; model-run time would be unknown.
- WN2 daily aggregation of the 6-hourly native series is provider-defined;
  its exact window was not independently verified here.
- The meaning of WN2's unsuffixed series and member numbering needs an
  explicit provider answer before any distribution summary is computed.
- WN3 mean/percentile fields are not 64 raw members. It is not valid to
  invent a probability distribution from them or to compare them to a
  deterministic model as though they were a single forecast.
- No multi-run archived WN2 data beyond the documented short ensemble history
  was verified; calibration/backtesting is not yet possible from this route.
- No browser performance/transfer benchmark or production budget is implied by
  the small smoke test. The free API has no uptime guarantee and is
  non-commercial.
- The site licence is still pending; adding WeatherNext attribution does not
  change that.

## Partial 3R2 implementation: pure member validation and distribution

`modules/weathernext_ensemble.js` now provides the first opt-in WeatherNext 2
data contract, with no network, DOM, storage or scoring code and no page load
integration. It records the provider, attribution, endpoint, expected 64
members, 6-hour native cadence, 360-hour horizon and explicit non-capabilities
(no WeatherNext 3 raw members, no probabilistic confidence interval and no
global warming level claim).

`summarizeTimeSlot(payload, { time })`:

- requires the native hourly response (four 6-hour timestamps for a 24-hour
  sample) and `°C` units, and rejects a mismatched cadence or unit;
- reads only explicit `temperature_2m_memberNN` series;
- reports the unsuffixed `temperature_2m` base series separately and never
  includes it in the distribution, because its identity is not documented;
- reports expected/usable member counts, absent member ids, per-time missing
  or non-finite member values and `complete` separately;
- uses Hyndman-Fan type 7 linear interpolation for p10/median/p90 and reports
  n, min, max, mean, range and method. It never calls the range a confidence
  interval or a probability;
- returns `unavailable` with `no-ensemble-members` for a WeatherNext 3
  mean/percentile-shaped payload instead of inventing members.

A re-check on 2026-12-21 used `temporal_resolution=native` for one public
location and one day. The response contained 4 timestamps (6-hour spacing),
`temperature_2m`, member01 to member63 and `°C` units. The module therefore
reports 63 usable explicit members and a missing member64 for that shape; it
does not silently treat the base series as the 64th member.

`tests/weathernext_ensemble.test.js` uses synthetic labelled fixtures for a
complete 64-member set, the observed 63+base shape, missing/non-finite values,
duplicate member identifiers, wrong units, non-native cadence and WeatherNext 3
percentile-only data.

This is not a complete 3R2 integration: there is no request adapter, UI,
user-triggered fetch, cache, terms/attribution placement or live accessibility
workflow yet. No WeatherNext request occurs on any page load.

## Recommended next step

1. Treat this as a **go for a separate optional experiment**, not a default
   model. First add a provider adapter contract and mocked fixtures that keep
   WN2 members/mean separate from the existing two deterministic models and
   never feed them into the existing Brier/MAE headline without a matched
   event and calibration design.
2. If a UI is pursued, show it as a clearly labelled, user-triggered
   experimental distribution view (range/percentiles with sample count and
   source) rather than a third “winning” model. Keep the existing comparison
   unchanged by default.
3. Do not close #10 on this document alone: it records an access and
   provenance assessment, not an integration. Reassess it only after explicit
   product/scope approval and implementation evidence.

This feasibility pass changes documentation only. It does not add a model,
request, dependency, secret or scoring path.

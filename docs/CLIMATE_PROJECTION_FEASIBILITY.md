# Phase 4A: local climate projection feasibility and method

Status: source and method review only. No projection data, UI, loader or new
request has been added. Baseline `main`:
`b2f175dc9c4cb0bfbaa0e24b73bb844dc07dd88a` (2026-12-21).

## What can and cannot be said

The question in #9, "what would today's weather be like if the global average
was 1.5°C warmer?", cannot be answered as a forecast of one day. Weather is
chaotic at daily scales, while a global warming level describes a long-term
global average. A global mean anomaly is not a local temperature offset: a
world at +1.5°C globally does not mean every place or every day is 1.5°C
warmer. Climate projections describe shifts in distributions and multi-year
averages, not what a particular future date will do.

IPCC AR6 uses a 20-year global average relative to 1850–1900 for assessed
global warming levels and describes 1.5°C, 2°C, 3°C and 4°C as common levels.
The local +1.5°C arithmetic idea ("today but warmer") may be useful only as an
explicitly hypothetical illustration. It must not be called a projection,
attached to a future date, or mixed with forecast records or scores.

For "our future selves in 10 or 20 years", the defensible first product is a
**time-period comparison** over multiple years: compare a clearly named
historical period with a near-future period using the same model and
variable. That is different from a daily forecast, a 10-year average or a
global warming level.

## Source capability reviewed on 2026-12-21

Official Open-Meteo Climate API documentation:
<https://open-meteo.com/en/docs/climate-api>. This describes regional
downscaled climate models from the CMIP6 HighResMIP effort, downscaled to a
10 km grid with statistical bias correction onto ERA5-Land. It offers daily
data from 1950-01-01 to 2050-01-01. The page says the models are "as close to
RCP8.5 as possible within CMIP6", but does not offer a scenario selector or
identify an SSP/RCP category in responses. The page also warns that past and
recent simulated years are model validation, not actual measurements. The
reference to ERA5-Land is a bias-correction reference, not an observation
record supplied by this endpoint.

| Model id | Origin | Native resolution |
|---|---|---|
| `CMCC_CM2_VHR4` | CMCC, Italy | 30 km |
| `FGOALS_f3_H` | Chinese Academy of Sciences | 28 km |
| `HiRAM_SIT_HR` | Academia Sinica, Taiwan | 25 km |
| `MRI_AGCM3_2_S` | Meteorological Research Institute, Japan | 20 km |
| `EC_Earth3P_HR` | EC-Earth consortium | 29 km |
| `MPI_ESM1_2_XR` | Max Planck Institute for Meteorology | 51 km |
| `NICAM16_8S` | JAMSTEC/MIROC, Japan | 31 km |

The provider lists 7 models. It warns that variables and aggregations are not
uniform across them: soil moisture is only in `MRI_AGCM3_2_S` and
`EC_Earth3P_HR`, some humidity/wind fields are daily means only in certain
models, and snowfall/radiation/clouds and humidity availability varies. The
first implementation should therefore start with temperatures and a limited
set of precipitation measures, and compute a per-model availability count
rather than filling missing fields.

### What the response actually contains

Two small read-only requests were made from this environment with an
`Origin` header. They returned HTTP 200 and `access-control-allow-origin: *`,
so the endpoint is usable from a browser without a proxy or key. The free API
is non-commercial, CC BY 4.0, with 10,000 calls/day, 5,000/hour and 600/minute
limits, as stated in the Open-Meteo terms and pricing pages.

- One model (`MPI_ESM1_2_XR`), 2020-01-01 to 2021-12-31, three daily variables
  (`temperature_2m_max`, `temperature_2m_min`, `precipitation_sum`) returned
  731 daily rows with no null cells. Response size was 20,684 bytes and
  `X-RateLimit-Cost` was 15.664287.
- Two models, 2020-01-01 to 2020-01-05, daily `temperature_2m_max`, returned
  `temperature_2m_max_MPI_ESM1_2_XR` and
  `temperature_2m_max_NICAM16_8S`. Provider docs show a much larger complete
  example at 1844.5 weighted calls, so a full 1950–2050 seven-model request is
  not a page-load operation.

Responses include coordinates, timezone, elevation, units and daily arrays.
They do **not** include a model version, run/member identifier, scenario or
SSP label, baseline, bias-correction version, dataset release, or an issuance
time. Retrieval time is available only from the client. The API's help text
documents linear monthly bias correction using coefficients over a 50-year
time series, but the response does not identify the coefficients or period.
Any implementation must keep those unknowns explicit rather than inventing
metadata.

## Feasibility decisions

### Supported candidate: time-period comparison

A first, evidence-bounded mode can compare two complete multi-year windows
within the documented 1950–2050 coverage, using the same model, scenario
implicit in that model run, location, variable and calendar aggregation.
Candidate windows for scientific review are **1981–2010** as the baseline and
**2011–2040** as the near-term period. Both are 30 complete years inside the
available range. 2021–2050 would be truncated because the endpoint ends at
2050-01-01, so it is not an acceptable equal 30-year window. The exact windows
must be approved before implementation.

For each period and model, calculate simple summaries such as annual mean of
daily mean temperature, seasonal means, days with daily maximum above a fixed
threshold, and warm nights above a fixed threshold. A first threshold proposal
is `maximum > 30°C` and `minimum > 20°C`; the comparison operator, local
calendar day and timezone must be stored with the metric. Show units, period,
model count, per-model values and the across-model range/median. Do not call
that range a confidence interval or a probability distribution: this is a
small set of one run per model, not a calibrated multi-run ensemble.

Precipitation begins as absolute change in totals or threshold counts. Do not
show percent change from a near-zero baseline. Temperature change uses a
difference conversion (°F delta × 1.8, no +32) and canonical storage remains
°C/mm. Annual means use the actual local calendar year including leap days, or
otherwise document their removal. Seasons are calendar-based for the location's
hemisphere, and December-February must state whether December belongs to the
labelled year. Missing days are reported and excluded only under a documented
completeness rule; they are never zero. Mean temperature requires at least 90%
coverage in each period. Threshold counts and precipitation totals require
complete coverage of the expected calendar days. A mean-temperature change is
compared only when both periods have the same coverage share; otherwise the UI
shows "Not compared: coverage differs" and no change is averaged. Coverage for
both periods remains visible.

Daily dates are validated before aggregation: each must be a real calendar date
in ISO form, unique, and inside the requested years. December of the previous
year is allowed only as the documented seasonal boundary. Duplicate, malformed,
invalid-calendar or out-of-window dates mark every metric `invalid-dates` with
a specific reason and a null value; they are not silently filtered or counted
twice. Series-length mismatches remain `series-length-mismatch`.

### Not supported from this source

- **Global warming levels.** The API has no global mean temperature field
  matched to local outputs, no 1850–1900 baseline computation and no global
  warming level selector. A local projected warming value cannot be turned
  into "+1.5°C world". Do not label periods 1.5°C, 2°C or 3°C without a
  separate credible matched method. The IPCC AR6 Interactive Atlas and its
  documented GWL method can be linked for context, but no values should be
  copied or inferred without a reviewed extraction path.
- **Additional +1.5°C above a dated baseline.** This is a different question
  from 1.5°C above 1850–1900. It is not supported by this endpoint.
- **SSP or RCP scenario selection.** The endpoint does not expose one. The
  provider description "as close to RCP8.5 as possible" is not permission to
  call the output SSP5-8.5, and one scenario cannot support comparative
  claims about mitigation choices.
- **Probabilities or calibrated likelihood.** A range across model means or
  across years is not a probability that an event occurs. No confidence or
  return-period claim should be derived.
- **Specific future dates, daily weather, crop yield, personal risk or damage.**
  These are out of scope for the first evidence-bounded mode.
- **Treating present-day API weather as a projection baseline.** Reanalysis,
  observations, historical model runs and future model runs are different
  evidence classes and need separate labels and sources.

### Distinguish existing 10-year figures

The existing "recent 10-year average" historical normals are not a standard
30-year climate normal. Keep that label and do not present them as a climate
baseline. The new comparison must use its own source metadata and never mix
existing forecast verification records with climate-period summaries.

## Proposed data contract (not implemented)

A future normalized climate summary needs at least: dataset id and release,
provider and source URL, model id and version if available, model type,
scenario/run labels only when known, downscaling/bias-correction statement,
spatial resolution, timezone, baseline and comparison period or explicit
warming-level method, variable id and unit, aggregation/window and threshold
operator, period values, changes, per-model values, model count, coverage and
missing-day counts, retrieval date, and user-facing limitations. Missing
scenario/run metadata should be represented as unknown, not guessed.

The UI must answer with one concise qualified headline, then show a labelled
graph paired with an equivalent accessible table. Display must work in light,
dark and forced-colour modes, at narrow widths and with reduced motion. A
time-period comparison cannot imply the weather on a specific future day.
States must cover unsupported location/period/metric, insufficient coverage,
partial model availability, provider failure and stale cached summary.

No projection data should load on the default weather page. The client may
request a bounded 30-year or aggregate summary only after an explicit action,
cache a versioned per-location summary, and respect the free API budget. A
full seven-model 1950–2050 daily fetch is reserved for a documented offline
fixture or explicit research process, not routine browsing. CI must use fixed
fixtures and never live API calls.

## Planned tests before any UI claim

- Fixed dataset sums for annual means, deltas, thresholds, model spread, leap
  days, both hemisphere seasons and unequal-length periods.
- Missing days, zero baseline, invalid units, model/variable mismatch and
  insufficient coverage; no zero substitution.
- A GWL-unavailable assertion proving a time period cannot be labelled as a
  warming level and no scenario is invented from the provider description.
- Model count and per-model availability from provider metadata; no silent
  average of missing models.
- No projection request on default weather load; request count, payload size,
  cost header, caching and stale/offline behavior measured before enabling.
- Keyboard-selectable controls, equivalent table, 320 CSS px reflow, both
  languages, measurement preferences, light/dark/forced colours, reduced
  motion and status announcements.

## Review decisions needed

1. Approve or change the proposed 1981–2010 vs 2011–2040 windows and the
   initial temperature metrics/thresholds.
2. Confirm that global warming levels, scenario comparison and calibrated
   likelihood remain unavailable from this source and are represented as
   unavailable with the IPCC Atlas link.
3. Decide whether a separately reviewed matched GWL method is worth pursuing
   before any time-period UI is built.
4. Approve a request/storage budget for explicit projection queries after an
   implementation prototype measures a complete summary, not the small smoke
   sample above.

## Phase 4B calculation kernel (partial implementation)

`modules/climate_projections.js` now contains the pure normalized calculation
kernel. It has no network, DOM, storage or rendering code and is not called by
the weather page. It exports:

- fixed `BASELINE` (1981–2010) and `FUTURE` (2011–2040) windows and
  `expectedDays` with leap-year handling (10957 and 10958 days);
- metric specs for mean daily temperature (`temperature_2m_mean`), hot days
  (`temperature_2m_max > 30°C`), warm nights (`temperature_2m_min > 20°C`) and
  total precipitation (`precipitation_sum`, mm);
- `summarizePeriod` with valid-day and coverage counts, explicit
  `unavailable` / `insufficient-coverage` / `incompatible-unit` statuses,
  annual and seasonal breakdowns and canonical units. Mean temperature uses a
  90% coverage gate; threshold counts and precipitation totals require complete
  expected coverage;
- `comparePeriods`, which subtracts same-model baseline from future values,
  and `summarizeChanges`, which reports model count, median, minimum and
  maximum change. It never labels this range as a confidence interval or
  probability;
- `CAPABILITIES`, which keeps time-period comparison true and warming levels,
  scenario selection and probabilistic likelihood false;
- `seasonForDate`, a hemisphere-aware calendar season helper where December
  belongs to the following season-year. Seasonal summaries include the
  previous December so the first winter is complete; the request adapter
  includes that boundary month by default.

A missing model suffix in a multi-model response is not silently replaced by
another model's unsuffixed series. Invalid/null/non-numeric values are omitted
from the mean but counted against coverage; a short series returns null rather
than a partial value. `daily_units` must match the expected `°C`/`mm` input;
incompatible units return an explicit status. The UI must show coverage,
model count, thresholds, period and units alongside any later result.

`modules/climate_api.js` is the separate opt-in adapter. It validates
coordinates, whole-year bounds, the seven-model allowlist and four daily
fields; rejects unsupported warming-level/scenario modes; fixes timezone, °C
and mm; adds the previous December for a complete first season; uses a 30
second timeout and an external abort signal; and returns the provider's
`x-ratelimit-cost` header when present. It only calls `fetch` when
`projections.html`'s controller invokes `fetchWindow` after an explicit load.
The page controller owns a bounded 30-day summary cache; no climate request is
made on the normal weather page. `tests/climate_projections.test.js`
covers means, threshold counts, sums, leap days, missingness, unit errors,
model-suffix isolation, zero baseline, canonical deltas (2°C = 3.6°F), model
range/median, seasonal boundary coverage, hemisphere seasons, complete-coverage
requirements for counts/sums, equal-coverage requirements for mean changes,
date-format/calendar/uniqueness/window validation and capability flags. `tests/climate_api.test.js` covers URL construction, boundary months,
invalid/unsupported requests, mocked success/error/abort behavior and the
no-fetch-on-validation guarantee.

## Initial 4C page

`projections.html` is the first accessible projection surface. It accepts a
shared location or reads the remembered location, offers an explicit city
search and example location, lets the user choose at most three of the seven
provider-listed models, and only requests climate data after the user presses
"Show climate projection". It shows a qualified median/range headline,
a bar chart with the same values in a linked table, daily coverage for both
periods, the model count, units and the reviewed limitations. The chart is
`aria-hidden` because the table is its equivalent. The page supports French
and English, the app's unit preference, theme, 320px reflow, focus and live
status; no initial forecast request or climate request occurs on load.

The page still shows its known limits: no global warming level or scenario
labelling, no probability claim and no user-editable custom periods. The
measured request budget is in docs/PROVIDER_CONTRACT.md. A 30-day local summary
cache covers repeat clicks and reloads, and reset clears it. Tests cover
explicit loading, both climate requests, the three default model rows,
chart/table equivalence, unit switching, cache reuse, an axe scan and delayed
requests that change metric, location or models mid-flight. The default
weather page only adds a link to this page.

Changing location, metric or a valid model selection invalidates any active
projection request: it cancels the controller, advances the request token,
clears the visible result, restores the load button and removes `aria-busy`.
A superseded baseline cannot continue to its future request, render a result or
write the summary cache. Each load snapshots its location, metric, models and
window context before awaiting; language and unit changes only re-render.

The summary cache now uses calculation `VERSION` 2 and cache schema 2 to
invalidate summaries produced before the coverage and date-validation
corrections. Cache keys identify the calculation version; records with an
older schema are ignored and pruned on the next write. The existing 30-day TTL
and four-entry limit remain.

## Sources

- [Open-Meteo Climate API documentation](https://open-meteo.com/en/docs/climate-api), accessed 2026-12-21.
- [Open-Meteo terms](https://open-meteo.com/en/terms) and [pricing](https://open-meteo.com/en/pricing).
- [IPCC AR6 Synthesis Report, global warming definition](https://www.ipcc.ch/report/ar6/syr/longer-report/)
- [IPCC AR6 WGI Atlas](https://interactive-atlas.ipcc.ch/) and
  [Atlas chapter](https://www.ipcc.ch/report/ar6/wg1/downloads/report/IPCC_AR6_WGI_FGD_Atlas.pdf)
  for the global warming level and regional-information method.
- [IPCC AR6 WGI Summary for Policymakers](https://www.ipcc.ch/report/ar6/wg1/chapter/summary-for-policymakers/)
  for the 1850–1900 and global warming context.
- [Existing climate estimates provenance](CLIMATE_ESTIMATES.md) for the legacy
  illustrative counters and the 10-year normals boundary.

This document resolves the #9 question at the research level: no single-day
"today at +1.5°C" projection; time-period local summaries are a possible
bounded first mode; a matched global-warming-level product is not supported by
this data source. It does not close #15 or #9 by itself.

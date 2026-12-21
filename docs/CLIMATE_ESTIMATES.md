# Climate estimates: provenance, model and limitations

This document records the repair of issue #11, section **0C — Repair carbon
budget and warming estimates**. It covers the carbon budget, cumulative CO2 and
warming displays in `modules/climate_data.js`, `modules/carbon.js`,
`modules/carbon_live.js`, `modules/warming.js`, `modules/emissions.js` and
`live-counter/*`.

> For future projection feasibility and the distinction from these illustrative estimates, see [CLIMATE_PROJECTION_FEASIBILITY.md](CLIMATE_PROJECTION_FEASIBILITY.md).
>
> **Status: illustrative legacy estimates only.** The numbers retained here
> (`130 GtCO2`, `42.2 GtCO2/year`, `1.3411 °C`, `0.00000000634 °C/second`) come
> from old code in this repository. They are **not current, not authoritative
> and not independently verified**. They are not measurements. They are shown
> only as clearly labelled simplified illustrations.

## Reviewed baseline

- Repository: `mgifford/risky-weather`
- Baseline commit reviewed: `41a364dd84ec19515091a9bfe36c0222d1a73ecf`
  (`41a364d`, "Merge pull request #7 …", 2026-01-06)
- Review date: 2026-12-20
- Baseline files inspected: `modules/climate_data.js`, `modules/carbon.js`,
  `modules/carbon_live.js`, `modules/warming.js`, `modules/emissions.js`,
  `live-counter/data.js`, `live-counter/global-counter.js`,
  `live-counter/global-counter.css`, `live-counter/live-counter.py`.
- The reviewed baseline is also recorded in the data record as
  `reviewedBaselineCommit: '41a364d'`.

No git commit, push or other git-state change was made as part of this repair.
Files outside this scope (including `index.html`, `modules/app.js`,
`modules/ui.js`, `modules/i18n.js` and `package.json`) were not edited.

## Defects verified in the baseline

1. **Annual budget refill.** `modules/climate_data.js` (baseline lines 11–13)
   set `REFERENCE_DATE = new Date(Date.UTC(now.getUTCFullYear(), 0, 1))` while
   keeping `REMAINING_BUDGET_GT = 130 // as of Jan 1, 2025`. From the first
   second of every UTC year the full 130 GtCO2 was available again, so
   `getCarbonBudget()` could increase remaining budget at midnight on Jan 1.
2. **Excessive warming precision and a mislabelled extrapolation.**
   `getCurrentWarming()` added `TEMP_RATE = 0.00000000634` per second to
   `BASE_TEMP = 1.3411` from a fixed `DATA_GEN_DATE` of 2025-12-14, while
   `modules/warming.js` rendered `` `+${temp.toFixed(8)}°C` `` under the heading
   "Global Warming Since 1880". That is an instantaneous linear extrapolation
   shown at eight decimal places, not a measured temperature and not a
   scientifically estimated long-term warming level.
3. **Two conflicting carbon countdowns.** `modules/carbon.js` hard-coded
   `TARGET_DATE = new Date('2029-07-22T00:00:00Z')` ("Time to 1.5°C") while
   `modules/carbon_live.js` derived a different countdown from `ClimateData`.
   With the retained baseline inputs the arithmetic exhaustion date is
   2028-01-31T04:15:55.450Z, not July 2029. Neither block said it was an
   illustration, and neither shared a data model.
4. **A third copy of the numbers.** `live-counter/data.js` hard-coded
   `REMAINING_SECONDS`, `BUDGET_RATE_PER_SEC`, `CURRENT_TEMP` and
   `TEMP_RATE_PER_SEC` from a 2025-12-14 generation, and
   `live-counter/live-counter.py` held yet another copy of the inputs.
   `live-counter/global-counter.js` randomly selected one of two counters by a
   date-based seed and extrapolated from its own snapshot timestamp.
5. **Unsupported precision.** Seconds-level countdowns, tonnes updated every
   200 ms, five-decimal warming in the legacy widget and eight decimals in
   `warming.js` suggested far more certainty than the legacy inputs support.
   The inputs themselves are unknown-provenance illustrations.
6. **No usable provenance.** Values were attributed generically to
   "Climate Clock" / "IPCC AR6 / MCC" without a release, source URL, version,
   publication or as-of date, units, baseline definition, scenario/probability,
   uncertainty or assumptions. `modules/carbon.js` and
   `modules/carbon_live.js` also labelled their numbers as current.
7. **Cumulative emissions conflated with current emissions.** The emissions
   block said "Global CO2 Emissions" and counted from the start of the current
   UTC year, without saying it was a simplified cumulative total since a fixed
   date. It looked like a current annual-emissions estimate.
8. **Accessibility / animation.** Ticking numbers had no `aria-hidden`, there
   was no static accessible summary, nothing honoured
   `prefers-reduced-motion`, and the counter intervals were 100–200 ms. There
   was no way to pause the auto-updating display.

## Single source of truth

`modules/climate_data.js` is now the only place that stores climate constants.
It still defines the browser global `const ClimateData = (() => { … })();` and
is loaded by `index.html` before the UI modules. The four display modules only
call its getters; static tests assert they contain none of the legacy numeric
constants.

`ClimateData.DATA_RECORD` is deep-frozen at runtime and versioned:

```
DATA_RECORD
  schema                 "risky-weather.climate-estimates"
  schemaVersion          1
  recordId               "climate-estimates-legacy-illustration"
  recordVersion          "1.0.0"
  status                 "illustrative-legacy-unverified"
  verified               false
  notice                 "Illustrative legacy estimate — not current or authoritative and not independently verified."
  reviewedBaselineCommit "41a364d"
  reviewedAt             "2026-12-20"
  carbonBudget           { … }
  cumulativeEmissions    { … }
  warming                { … }
```

Each sub-record carries the required provenance and context fields:

| Field | Meaning |
| --- | --- |
| `id`, `label`, `kind`, `status`, `verified` | Identity and honest status of the estimate. |
| `sourceTitle`, `sourceUrl` | Legacy repository file at the reviewed commit. |
| `release` | Repository snapshot/commit, explicitly not a scientific release. |
| `publicationDate`, `publicationNote` | Publication date when known, otherwise `"unknown"` plus an explanation. |
| `asOf` | Immutable observation/reference date, ISO-8601 UTC string. |
| `units` | Units of the stored quantities. |
| `baseline` | What the value is relative to (or the stated start date). |
| `scenario` | What kind of illustration this is (not a climate-model scenario). |
| `probability` | Probability if applicable, otherwise `"not applicable"`; unknown where unknown. |
| `uncertainty` | Unknown for all legacy values; no range is supplied. |
| `assumptions` | Frozen list of explicit assumptions. |

Record-specific fields:

- **`carbonBudget`** — `remainingBudgetGtCO2: 130`, `annualEmissionsGtCO2: 42.2`,
  `daysPerYear: 365.25`, `asOf: 2025-01-01T00:00:00.000Z`.
- **`cumulativeEmissions`** — `derivedFrom: "carbonBudget.annualEmissionsGtCO2"`,
  `asOf: 2025-01-01T00:00:00.000Z`, `currentAnnualEmissionsGtCO2PerYear: null`,
  `currentAnnualEmissionsStatus: "unknown"`, plus the explanatory
  `currentAnnualEmissionsNote`. The current annual emissions value is
  deliberately **absent**, not zero.
- **`warming`** — `anchorWarmingC: 1.3411`, `rateCPerSecond: 0.00000000634`,
  `asOf: 2025-12-14T22:40:21.000Z`, `publicationDate` same as `asOf`
  (the legacy `data.js` generation timestamp).

The date strings are immutable record data. Display/current time is never
written into the record. Every calculation accepts an optional `now` argument
(`Date`, timestamp or date string); omitting it uses `new Date()` at call time.

### Public calculation API

All accept the injectable `now` and reject invalid dates with a `TypeError`:

- `getCarbonBudget(now)` — object with `status` (`before-baseline` |
  `active` | `exhausted`), `remainingGtCO2`, `depletedGtCO2`,
  `timeRemainingSeconds`, `projectedExhaustionDate`, `exhausted`,
  `beforeBaseline`, `isIllustrative`, `isAuthoritative`,
  `isPhysicalDeadline: false`, `asOf`, etc.
- `getCumulativeEmissions(now)` — `cumulativeGtCO2` / `cumulativeTonnes`,
  `beforeBaseline`, `isCurrentEmissionsEstimate: false`,
  `currentAnnualEmissionsGtCO2PerYear: null`, `currentAnnualEmissionsStatus`.
- `getWarmingEstimate(now)` — `extrapolatedC`, `roundedC`, `displayC`,
  `beforeAnchor`, `isExtrapolation: true`, `isMeasured: false`,
  `isLongTermEstimate: false`, `asOf`, etc.
- `getCarbonBudgetSummary(now)`, `getWarmingSummary(now)`,
  `getCumulativeEmissionsSummary(now)` — static accessible sentences.
- `getCarbonBudgetDisplay(now)`, `getWarmingDisplay(now)`,
  `getCumulativeEmissionsDisplay(now)` — rounded display headlines.
- Formatting: `formatGtCO2`, `formatWarmingCelsius`, `formatDuration`,
  `formatUtcDateLabel`, `formatIsoDate`.
- Date getters: `getReferenceDate()`, `getReferenceLabel()`,
  `getWarmingAnchorDate()`, `getWarmingAnchorLabel()`.

Two compatibility accessors remain, documented in code as deprecated and
computed from the repaired model: `getCurrentWarming(now)` (returns the rounded
°C number) and `getEmissionsSince2025(now)` (returns cumulative tonnes). The UI
modules do not use them.

## What is sourced, and what is unknown

**Sourced only to this repository's legacy code at commit 41a364d:**

- `live-counter/live-counter.py`: the 130 GtCO2 / 42.2 GtCO2 per year inputs,
  the 1 Jan 2025 reference date, and the comments citing an IPCC AR6
  "67% chance" 400 GtCO2 budget from 2020.
- `live-counter/data.js`: the 1.3411 °C anchor, the
  `0.00000000634 °C/second` rate and the 2025-12-14 22:40:21 UTC generation
  timestamp.

These are the source URLs recorded in `DATA_RECORD`. They are legacy inputs,
not independent scientific citations.

**Unknown / not independently verified (retained only as a labelled legacy
illustration):**

- That the 130 GtCO2 remaining 1.5 °C budget was valid on 1 Jan 2025, or what
  probability, baseline period or non-CO2 assumptions it used. The script only
  mentions a 67% framing for a different (400 GtCO2 from 2020) figure.
- That 42.2 GtCO2/year is a current or historical annual emissions rate.
- That 1.3411 °C was a measured warming level on 2025-12-14, what averaging
  period and pre-industrial baseline were used, or that the warming rate is
  constant.
- Any uncertainty range, statistical basis or release history for these
  numbers.
- The publication date/version of the legacy `live-counter.py` script.
- **Current annual emissions** — represented by `null` / `"unknown"`, not zero.
  No current value is shown.

A context check on 2026-12-20 of **Global Carbon Budget 2025**
(Friedlingstein et al., *Earth System Science Data* 18, 3211–3288, 2026,
<https://essd.copernicus.org/articles/18/3211/2026/>) reported 42.4 ± 3.2
GtCO2 for total anthropogenic CO2 emissions in 2024 and a preliminary 42.2
GtCO2 for 2025; it also reported 170 GtCO2 remaining from the beginning of 2026
for a 50% likelihood of limiting warming to 1.5 °C and human-attributed warming
of 1.36 °C in 2024. Those figures use different definitions and probabilities
from the legacy record. They were **not** adopted into the code: no new
constants were scraped, invented or substituted. The direct IPCC AR6 WGI
Summary for Policymakers page returned HTTP 403 during this review, so the
script's "IPCC AR6 400 GtCO2, 67%" comment was likewise not independently
verified.

## Formula, assumptions and edge cases

Let

- `secondsPerYear = 365.25 × 24 × 60 × 60`
- `asOf = 2025-01-01T00:00:00.000Z` for the carbon budget and cumulative
  emissions
- `anchor = 2025-12-14T22:40:21.000Z` for warming

All date arithmetic is UTC milliseconds from the fixed dates; the current year
is never used. These formulas are a simplified arithmetic illustration, not a
climate model.

### Carbon budget (`getCarbonBudget`)

```
elapsedMs   = now - asOf
before      = elapsedMs < 0
countedMs   = before ? 0 : elapsedMs
elapsedYears = countedMs / (secondsPerYear × 1000)
depletedGtCO2 = 42.2 × elapsedYears
remainingGtCO2 = max(0, 130 - depletedGtCO2)
timeRemainingSeconds = exhausted ? 0 : (remainingGtCO2 / 42.2) × secondsPerYear
projectedExhaustionDate = asOf + (130 / 42.2) years   → 2028-01-31T04:15:55.450Z
```

- **Before the baseline** (`now < asOf`) is explicit: `status:
  "before-baseline"`, `beforeBaseline: true`, depletion is zero, the full
  130 GtCO2 is shown and the summary says no depletion is applied before the
  reference date. There is no backwards extrapolation above 130.
- **Exhausted** (`remaining` reaches zero) is explicit: `status: "exhausted"`,
  `remainingGtCO2: 0`, `timeRemainingSeconds: 0`, `depletedGtCO2` capped at
  130. It stays exhausted for later dates and never flips back to 130 on Jan 1.
- The budget is **not reset annually**. The reference date is a constant
  string; the module does not read the current year.
- The projected exhaustion date is arithmetic. It is **not a physical deadline
  and not a prediction**; the UI says so in the static summary.
- Assumes the unverified legacy 130 GtCO2 as-of budget, a constant net
  42.2 GtCO2/year from the as-of date, a 365.25-day year, and no feedbacks,
  other greenhouse gases or policy change. Uncertainty is unknown.

### Cumulative emissions (`getCumulativeEmissions`)

```
cumulativeGtCO2 = 42.2 × elapsedYearsSince(asOf),  0 before asOf
```

It is **not capped** at the illustrative budget. It is a cumulative total since
1 Jan 2025, explicitly **not an estimate of current annual emissions**.
Current annual emissions are `null`/`"unknown"` because the record contains no
current value.

### Warming (`getWarmingEstimate`)

```
elapsedSeconds = before ? 0 : (now - anchor) / 1000
extrapolatedC  = 1.3411 + 0.00000000634 × elapsedSeconds
roundedC       = round(extrapolatedC, 1)
```

- **Before the anchor** is explicit: `status: "before-anchor"`,
  `beforeAnchor: true`, elapsed seconds are zero and the anchor is shown
  without back-extrapolation.
- The result is always flagged `isExtrapolation: true`, `isMeasured: false`,
  `isLongTermEstimate: false`, `isAuthoritative: false`.
- The UI and summaries call it an **instantaneous linear extrapolation**, not
  a measurement and not a scientifically estimated long-term global warming
  level. It assumes the unverified legacy anchor and a constant linear rate;
  no scenario, lag, feedback or uncertainty range is represented.
- The legacy label "Global Warming Since 1880" is quoted as the legacy label;
  its baseline period and averaging method are not documented and are marked
  unknown.

## Rounding and displayed precision

Raw values are used for calculation; rounding happens only at display:

- **GtCO2:** nearest whole GtCO2 with thousands separators
  (`formatGtCO2`). No decimals, no tonne-level ticking. Example:
  `129.5 → "130 GtCO2"`.
- **Temperature:** one decimal place with a sign (`formatWarmingCelsius`).
  Example: `1.3411 → "+1.3 °C"`. The raw 1.3411 anchor is not printed in the
  accessible summaries; it exists in the data record for audit.
- **Duration:** no seconds, minutes or hours. Under 60 days → whole days; under
  a year → whole months; otherwise one decimal year
  (`formatDuration`). Example: `"about 1.1 years"`.
- **Cumulative emissions:** whole GtCO2 since the stated date, never tonnes at
  the unit level. The headline is static: `"About 83 GtCO2 cumulative since
  Jan 1, 2025 — illustrative"` at 2026-12-20.

Rounding is deliberately coarser than the legacy inputs' apparent precision.
Unrounded numbers are never rendered by the climate blocks.

## Plain-language limitations used in the UI

- Carbon blocks are titled **"Illustrative carbon budget countdown — simplified
  constant-rate estimate"**; they no longer say "Time to 1.5°C".
- Warming is titled **"Illustrative warming extrapolation — simplified
  constant-rate estimate"**.
- Emissions is titled **"Illustrative cumulative CO2 since Jan 1, 2025 —
  simplified constant-rate estimate"**.
- Every static summary begins "Illustrative legacy estimate — not current or
  authoritative and not independently verified", then gives the rounded
  estimate, the date, the method, the legacy source/commit, the as-of date and
  the limitations. Each visible value has that summary next to it.
- No value is described as measured, current, authoritative or certain.
- The old values are never mixed with newer figures from the literature.

## Accessibility

- The auto-updating numeric displays (`#carbon-countdown`,
  `#carbon-live-countdown`, `#warming-counter`, `#emissions-counter`) have
  `aria-hidden="true"`.
- Each block includes a visible **static** paragraph (`.climate-summary`, a
  plain `<p>`) with the rounded estimate plus source, date, method and
  limitations. It is written once at render time and is readable without
  animation.
- Interval-driven updates use no live region. Nothing in these files announces
  every tick to assistive technology.
- Updates are at most once per 60 seconds (previously 100–200 ms). A
  `Pause display updates` / `Resume display updates` button with
  `aria-controls` lets users stop and restart the visible ticking.
- When `prefers-reduced-motion: reduce` matches, the module does not start an
  interval, keeps the initial static text and hides the pause button. Content
  is still complete because the static summary is always rendered.
- If `modules/climate_data.js` did not load, a visible message says estimates
  are unavailable and **no numbers are shown**.
- Source links use `target="_blank"` with `rel="noopener noreferrer"`.
- These are automated/static checks and a minimal fake-DOM smoke test, not a
  manual screen-reader test. No automated accessibility-scanner run or manual
  assistive-technology pass is claimed.

## Block URL compatibility and migration notes

- The `?blocks=` block IDs are unchanged; `modules/app.js` (out of scope here)
  still selects them:
  - `?blocks=carbon` → `modules/carbon.js` → `Carbon.render('carbon-section')`
  - `?blocks=carbon-live` → `modules/carbon_live.js` → `CarbonLive.render('carbon-live-section')`
  - `?blocks=warming` → `modules/warming.js` → `Warming.render('warming-section')`
  - `?blocks=emissions` → `modules/emissions.js` → `Emissions.render('emissions-section')`
- Existing global names and `render(containerId)` signatures are retained.
  `Carbon`, `CarbonLive`, `Warming` and `Emissions` all also return `destroy`.
- `carbon` and `carbon-live` now show the **same** model, wording, rounding and
  source; only their container/element IDs differ. The old static July-2029
  target date is gone. Both calculate the projected arithmetic exhaustion date
  from the same fixed record.
- `live-counter` is retired as a separate data source. `live-counter/data.js`
  now exposes only a read-only compatibility view (`CONFIG_DATA`) of
  `ClimateData.DATA_RECORD` and requires `modules/climate_data.js` to be
  loaded first. `live-counter/global-counter.js` renders two static summaries
  (no intervals, no daily random selection). `live-counter/live-counter.py`
  prints a retirement notice and exits with status 1; it no longer contains or
  prints climate constants. The legacy widget's old HTML is not present in
  this repository and is not wired into the app.
- **README note:** `README.md` (outside this change's file scope) still
  describes `carbon` as a static July-2029 target and `carbon-live` as a
  dynamic 130 Gt budget. Those descriptions are now stale and should be
  updated by the owner of that file.
- No `index.html` script loading, `app.js`, `ui.js`, `i18n.js` or `package.json`
  changes were made. No new dependency or network request was introduced. The
  climate blocks remain English-only as before.

## Tests run

```
node --test tests/climate.test.js
```

Result at 2026-12-20: **22 tests, 22 pass, 0 fail** (Node v22.23.5).

The test file uses only Node built-ins (`node:test`, `node:assert/strict`,
`node:fs`, `node:path`, `node:vm`) and loads the classic browser scripts with
`vm.runInContext` plus an appended `globalThis` export, so the browser globals
are not changed. Coverage includes:

- fixed reference/anchor dates independent of a fake current clock in 2031;
- Jan 1 across 2025–2031 never increasing remaining budget (and Dec 31 → Jan 1
  strictly falling at the constant positive rate);
- before-baseline and exhausted-budget handling (no back-extrapolation, clamp
  to zero, stays exhausted);
- cumulative emissions separate from `currentAnnualEmissions: null`/unknown;
- warming anchor, one-decimal rounding and explicit before-anchor handling;
- invalid-clock rejection for every calculation/summary/display function;
- whole-GtCO2, one-decimal-°C and coarse-duration rounding;
- static summary text containing source, date, method and rounded estimate;
- static source assertions that `aria-hidden="true"` is present, no live
  region is used, `prefers-reduced-motion` is honoured and no legacy constants
  or annual-reset code remain;
- a minimal fake-DOM render smoke test (normal and reduced-motion paths, and
  the missing-ClimateData error path). This is not a real browser test.

Not run: a real-browser/Playwright pass or a screen-reader pass. No such
success is claimed. The repository has no installed browser test dependencies
at the time of this change.

## Remaining uncertainties / follow-up

1. Replace the legacy inputs only after the project records a new, checked
   source with its own release/version, publication and as-of dates, units,
   baseline definition, scenario/probability, uncertainty and assumptions.
   The current record is deliberately versioned (`recordVersion: "1.0.0"`) so
   that replacement can be a deliberate data-review change.
2. Confirm what a "current" or "authoritative" replacement would mean: 1.5 °C
   budgets differ by probability and by whether non-CO2 emissions are assumed
   mitigated; annual emissions definitions differ (fossil vs land-use change)
   and have uncertainty ranges. None of that was invented here.
3. The legacy widget under `live-counter/` has no host page in this repo; only
   its source was repaired, not a rendered page.
4. `README.md` still contains the stale block descriptions noted above.
5. `service-worker.js` (outside this change's file scope) uses a cache-first
   runtime cache named `risky-weather-v2`. A cache-name bump or a hard
   refresh may be needed before returning users receive the repaired
   climate modules.
6. Accessibility verification here is code-level only; manual screen-reader
   and browser testing remains to be done.

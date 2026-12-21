# Display units and measurement preferences

Last updated 2026-12-21. This is a display-only layer; it never changes the
canonical data or scoring from Phase 0.

## Preference

The control in the location area offers:

- **Automatic** (default): US customary for a selected location whose country
  code is `US`, `PR`, `GU`, `VI`, `AS`, `MP` or `UM`; metric for every other
  country or unknown metadata.
- **Metric**: °C, km/h, mm for precipitation amount, cm for snowfall.
- **US customary**: °F, mph, inches for precipitation and snowfall.

The explicit preference is stored in local storage as `app_units`. It survives
reloads, location changes and the app reset (theme, language and unit
preferences are kept). Auto is re-evaluated from the selected location's
country code, never from locale, IP address, geolocation or a geographic
bounding box. A selected US state or territory uses the US customary display
unless the user has chosen an explicit override.

## Conversion rules

| Quantity | Rule | Example |
|---|---|---|
| Absolute temperature | °F = °C × 9/5 + 32 | 0°C = 32°F; −40°C = −40°F; 100°C = 212°F |
| Temperature difference | °F difference = °C difference × 9/5 | Δ5°C = Δ9°F |
| Wind speed | mph = km/h / 1.609344 | 16.09344 km/h = 10 mph |
| Precipitation amount | inches = mm / 25.4 | 25.4 mm = 1 in |
| Snowfall depth | inches = cm / 2.54 | 2.54 cm = 1 in |

Conversion is done on the number, then rounded for display. Missing values
stay `--` or `Not scored`, zero stays zero, and signs/differences retain their
meaning. Percentages and percentage-point differences are not converted.
Scientific thresholds, stored verification values, Brier/MAE scoring and
forecast records remain in canonical °C, km/h, mm and cm.

## Where it applies

Current conditions and feels-like, today's and seven-day values, weather
details (wind, gusts, precipitation, snow), extreme-weather flag copy,
disagreement/temperature-difference explanations, historical normals and
annual/daily anomalies, action descriptions, ECCC almanac averages and the
verification/battle tables all use the display layer.

Climate warming-stripe anomalies use difference conversion when the US
preference is active; the baseline and underlying anomaly values stay in °C.
The quoted Open-Meteo definition of the hourly probability uses the provider's
fixed threshold, more than 0.1 mm/hour, and is not rewritten.

Changing the unit selector calls a re-render from the already-fetched data. It
does not call any API, save a new history snapshot, or change verification
results. The browser test records the external request count and stored
history/verification strings before and after a switch.

## Test commands

```bash
npm test              # includes tests/units.test.js
npm run test:e2e      # browser unit-preference tests
npm run test:all
```

The conversion tests cover −40, 0 and 100°C, temperature differences, missing
and zero values, inch/mm and mph/km/h factors, automatic US country metadata,
explicit overrides, persistence, no refetch and unchanged history/verification
storage.

## Remaining Phase 2 work

This document covers work package 2B only. The design-token migration, theme
and preference controls, accessibility structure/navigation, language coverage
and block discovery work from 2A/2C/2D are tracked in #13 and are not complete
yet.

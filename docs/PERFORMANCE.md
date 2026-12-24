# Performance baseline

Measured 2026-12-24 on the code based on `f772e5d` with the measurement test
added. This establishes a current cold-load baseline; no earlier comparable
measurement exists, so it is not a before/after comparison.

## Conditions

- Node 22.23.5; Playwright driving Chrome 159.0.8154.113, headless, default
  1280x720 viewport.
- Local HTTP server, no TLS, no compression, `Cache-Control: no-store`.
- Provider responses are the repository's deterministic mocked fixtures,
  selected London coordinates, and `blocks=no-optional-block` for the primary
  baseline. Three fresh browser contexts per path; service workers blocked.
- `requestCount` is `PerformanceResourceTiming` navigation plus resource
  entries. `transferBytes` is the sum of `transferSize` (local uncompressed
  bytes including protocol overhead). `forecastReadyMs` is `performance.now()`
  after seven forecast rows exist plus a 100ms settling wait from navigation
  start.
- Optional education is an explicit `blocks=education` load. Optional climate,
  AI, and other scripts are not included in the primary baseline.

## Cold baseline, median of 3 (range)

| Path | Requests | Transfer bytes | JS bytes | CSS bytes | Forecast ready ms |
|---|---:|---:|---:|---:|---:|
| `/risky-weather/` | 26 (26-26) | 682,351 (same) | 501,435 (same) | 24,768 (same) | 328 (204-355) |
| `/` | 26 (26-26) | 682,351 (same) | 501,435 (same) | 24,768 (same) | 220 (219-242) |

An explicit education block adds 2 requests and 19,602 transfer bytes (JS
increases by 6,164 bytes) on either path; it loads one optional script and no
heavy climate API request. The primary baseline loads zero optional block
scripts. Forecast-ready time varies by run and is not a service-level target.

## Regression budget

`tests/browser.test.js` now asserts the measured baseline ceilings:

- primary: at most 26 timed requests, 700,000 transfer bytes, 520,000 JS bytes
  and 26,000 CSS bytes at both root and subpath;
- explicit education: at most 28 requests and 710,000 transfer bytes, with
  exactly one optional script;
- forecast-ready median at most 5,000ms (a broad guard, not a performance
  goal).

Run it with:

```bash
node --test --test-name-pattern='performance baseline' tests/browser.test.js
```

## Limits

- LCP was not available in this headless Chrome run: the entry type is
  supported but no observer entry was emitted, and the performance CDP metrics
  did not expose it. First Contentful Paint was also not consistently present.
  The forecast-ready measurement above is the usable time-to-content evidence;
  no LCP claim is made.
- A warm HTTP-cache number is not claimed. Playwright request interception
  disables HTTP cache reuse, and the service worker is network-first, so its
  page-level timing is not treated as network savings. Warm-cache measurement
  remains open.
- Only cold loads under deterministic local fixtures are covered. Production
  DNS, TLS, CDN compression, throttling and optional heavy-provider requests
  are not part of this baseline.

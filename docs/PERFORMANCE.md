# Performance baseline

Measured 2026-12-24 on the code based on `f772e5d` with the measurement test
added. This establishes current cold-load and offline warm-cache baselines; no
earlier comparable measurement exists, so it is not a before/after comparison.

## Conditions

- Node 22.23.5; Playwright driving Chrome 159.0.8154.113, headless, default
  1280x720 viewport.
- Local HTTP server, no TLS, no compression, `Cache-Control: no-store`.
- Provider responses are the repository's deterministic mocked fixtures,
  selected London coordinates, and `blocks=no-optional-block` for the primary
  baseline. Cold: three fresh browser contexts per path; service workers
  blocked. Warm: one context per path loads with the service worker, waits for
  it to control the page, then three offline reloads. Offline reloads show the
  stale-forecast notice.
- `requestCount` is `PerformanceResourceTiming` navigation plus resource
  entries. `transferBytes` is the sum of `transferSize` (local uncompressed
  bytes including protocol overhead). `forecastReadyMs` is `performance.now()`
  after seven forecast rows exist plus a 100ms settling wait from navigation
  start. LCP is the last entry delivered by a buffered `PerformanceObserver`
  registered after page load (polling up to 3 seconds), since an observer
  installed via `addInitScript` delivered no entries in this Chrome.
- Optional education is an explicit `blocks=education` load. Optional climate,
  AI, and other scripts are not included in the primary baseline.

## Cold baseline, median of 3 (range)

| Path | Requests | Transfer bytes | JS bytes | CSS bytes | Forecast ready ms | LCP ms |
|---|---:|---:|---:|---:|---:|---:|
| `/risky-weather/` | 26 (26-26) | 682,351 (same) | 501,435 (same) | 24,768 (same) | 219 (217-327) | 284 (108-2004) |
| `/` | 26 (26-26) | 682,351 (same) | 501,435 (same) | 24,768 (same) | 216 (208-228) | 84 (80-96) |

An explicit education block adds 2 requests and 19,602 transfer bytes (JS
increases by 6,164 bytes) on either path; it loads one optional script and no
heavy climate API request. The primary baseline loads zero optional block
scripts. Forecast-ready time varies by run and is not a service-level target.

## Offline warm-cache baseline, median of 3 (range)

The warm runs are offline reloads served by the active service worker, using
the saved forecast.

| Path | Timed entries | Document-timing bytes | JS bytes | CSS bytes | Forecast ready ms | LCP ms |
|---|---:|---:|---:|---:|---:|---:|
| `/risky-weather/` | 25 (25-25) | 41,572 (same) | 0 (same) | 0 (same) | 164 (158-355) | 40 (28-544) |
| `/` | 25 (25-25) | 41,572 (same) | 0 (same) | 0 (same) | 152 (145-162) | 24 (24-32) |

The 41,572 figure is the navigation entry for the cached HTML document, not a
network transfer. JS and CSS report zero because the service worker serves
them from cache. These entries are not an actual network-byte measurement.

## Regression budget

`tests/browser.test.js` now asserts the measured baseline ceilings:

- primary: at most 26 timed requests, 700,000 transfer bytes, 520,000 JS bytes
  and 26,000 CSS bytes at both root and subpath;
- explicit education: at most 28 requests and 710,000 transfer bytes, with
  exactly one optional script;
- offline warm cache: at most 25 timed entries and 42,000 document-timing
  bytes, with zero JS/CSS bytes;
- forecast-ready median and LCP median at most 5,000ms (broad guards, not
  performance goals) for cold and offline warm runs; every sample must report
  an LCP entry.

Run it with:

```bash
node --test --test-name-pattern='performance baseline' tests/browser.test.js
```

## Limits

- LCP values vary widely between samples, including a 2,004ms outlier on
  `/risky-weather/`; the medians in the table are baseline evidence and budget
  inputs, not a performance target. The observer must be registered after load
  to receive entries in this Chromium version.
- The warm table covers offline service-worker-cache reloads only. An online
  warm HTTP-cache number is not claimed: Playwright request interception
  disables HTTP cache reuse, and the service worker is network-first.
- Only cold and offline warm loads under deterministic local fixtures are
  covered. Production DNS, TLS, CDN compression, throttling and optional
  heavy-provider requests are not part of this baseline.

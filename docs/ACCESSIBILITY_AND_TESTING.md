# Accessibility and testing

Reviewed 2026-12-23. This is a practical checklist, not a conformance claim.
ACCESSIBILITY.md remains the public position statement.

## Automated checks that exist

```bash
npx playwright install chromium   # once if Google Chrome is not installed
npm test                          # unit + mocked verification-flow tests
npm run test:e2e                  # Playwright tests, mocked remote services
npm run test:all                  # all Node test files
npm run ci:security               # static scan of the app root (supplemental only)
npm run ci:docs                   # html-validate, markdownlint, CSpell, local HTML/Markdown links and anchors
```

The browser tests start a local HTTP server and load the app under a
GitHub-Pages-style `/risky-weather/` subpath. They cover: primary page load,
seven-day rendering, explicit probability wording, empty and verified states,
reload idempotency, a clock-driven two-visit verification, inert markup-like
DOM fixtures, alert states, climate block smoke checks, and a fresh visit with
no automatic IP/device lookup followed by manual city search. The suite also
runs axe against the mocked rendered page in light, dark and forced-colors media
states (WCAG 2.2 A/AA, serious and critical findings), exercises the visible stale-cache label after a failed refresh, and
checks real service-worker registration at the subpath plus an offline reload
with an unrelated cache preserved. The two-release service-worker fixture
loads release A offline, serves release B, triggers an update, asserts the page
stays on A until the localized update notice's Reload button is pressed, then
verifies coherent B HTML/app markers, cache cleanup and offline B. A second
tab keeps its own Reload prompt until chosen. A failed update with a missing
core asset is rejected without a prompt and recovers after the asset returns.
Unit-preference browser tests cover automatic
US-country detection, explicit override persistence, a no-refetch assertion and
unchanged history/verification storage; `tests/units.test.js` covers the
conversion formulas and zero/negative/missing/delta cases. `tests/theme-contrast.test.js`
checks the measured light/dark text, focus-ring, primary-action, border and warning token pairs, and guards against retired low-contrast literals returning. The theme
browser test covers System default, explicit Light persistence, live colour
scheme changes and aria-pressed state. The projections browser test covers
explicit loading (no climate request before the button), three-model table
equivalent, aria-hidden chart, unit switching and an axe scan. Model-selector browser coverage checks
labelled model selects, unavailable and duplicate options, URL/share state,
switch requests, cache/history updates and the default reset. A keyboard browser test opens the cache inspector with Enter, asserts the heading receives focus, keeps Tab inside the native modal, closes with Escape and the close button, restores focus to the opener and reopens successfully.

The main language toggle is now visible and tested. A browser fixture switches English to French in place and checks the document lang, URL lang, visible toggle accessible name, localized unit and location-source labels, localStorage preference, reload persistence, unchanged stored history/verification data, no weather refetch and no missing-translation warnings. `tests/i18n.test.js` checks en/fr key parity and all static data-i18n keys; it also exercises blocked-storage language selection.

A further projection-page language fixture checks the in-place French result translation, URL/lang preference, no climate refetch and sharing of `app_language` with the main weather page. The battle-history summary panel and per-day verification details are now localized (title, intro, counts, table headings, lead detail, method, empty/error states, metric names, provenance, probability reason, observation source and comparison caveat). The seven-day caption, collection time and fallback/unknown source notes are also localized. The cache inspector dialog title/close label, storage descriptions, status and provenance lines and raw JSON headings are now localized; its keyboard regression is extended to assert the French dialog. Forecast-table uncertainty labels, missing-data badges, probability/disagreement tooltips, illustrative-threshold wording, weather-detail nouns and current-condition descriptions/tooltips are now localized too. Other older dynamic strings outside these panels may still need review.

A reset-confirmation browser fixture records the native confirm dialog: cancelling preserves location/history and focus on the reset button; accepting clears app-owned data and URL location parameters while retaining theme and language preferences.

The 2R2 browser fixture exercises the skip link (first Tab, Enter, forecast focus and hash) and the explicit learning-module chooser: eight stable `?blocks=` links, preservation of the current normalized location/language/model query, one current-link state, and a clear unknown-module message with no block loaded.

The same fixture clicks the warming-module link after education has loaded and checks that only the block changes: the forecast request count, page state and history length stay unchanged, the old block is removed, and `aria-current` moves. Timer-based climate blocks are destroyed before replacement.

A separate forecast-first browser fixture checks document order: current conditions, today and the seven-day forecast precede verification and the relocated Forecast settings section; the city search remains before the forecast; the settings heading is labelled, and the moved unit and model selects remain visible.
A 320 CSS-pixel reflow fixture checks that the page has no document-level horizontal overflow after content loads, then applies the WCAG text-spacing override (1.5 line height, 0.12em letter spacing, 0.16em word spacing, 2em paragraph spacing) and checks again. The seven-day table is in a labelled, keyboard-focusable scroll region whose internal overflow stays contained; the model grid allows the low-temperature text to wrap.

Automation catches only a subset of accessibility issues. It does not test:

- keyboard operation and logical focus order through all controls,
- screen-reader reading order or announcement quality for dynamic status,
- full 200%/400% zoom, visual forced-colors review and print output (320px reflow, text spacing and an automated forced-colors axe scan are covered by the fixtures above),
- content clarity and usability of the verification tables.

## Manual checks still needed

1. With keyboard only, operate language, theme, city search and result
   selection, device-location and approximate-location buttons, forget,
   clear-history, reset, cache inspector, share menu and copy link.
2. Confirm visible focus on every interactive control, including the
   combobox listbox options and buttons inside dialogs/panels.
3. Run a screen reader through city search, alert states (including stale and
   unavailable), the verification panel and the reset confirmation.
4. At 200% and 400% zoom and narrow viewport, check that the new location
   controls, privacy details and verification tables reflow without lost
   content. Tables may scroll horizontally by design.
5. Test forced-colors and reduced-motion modes.
6. Test with geolocation denied, IP service blocked, local storage blocked,
   offline and CPU/network throttling.
7. Test a real deployment at the `/risky-weather/` subpath, including
   service-worker registration, offline reload and an update after a new
   deployment.

## Current known gaps

- French translation is broad but not complete for every legacy clause in
  optional climate blocks. Key parity and many dynamic labels are tested; a full
  French content and screen-reader pass is still needed.
- No manual screen-reader or full keyboard pass has been recorded for the new
  verification and alert components.
- The existing `ci:a11y` script loads the live app; deterministic CI axe scans
  cover mocked main-page light, dark and forced-colors states plus the
  projection page. Other dynamic states and the live network path do not have
  equivalent coverage yet.
- A full offline/update service-worker failure matrix is not automated yet:
  broader partial-cache states, 404/MIME mismatch and unsupported/denied
  workers remain open. The local checker covers relative
  HTML/Markdown paths, percent-encoding, exact case, directory indexes and
  same-repository anchors; external documentation links use the separate
  weekly/manual `external-links` workflow and are not allowed to make
  pull-request checks nondeterministic.
- The html-validate configuration disables legacy inline-style and a few
  stylistic rules. It passes the current index.html only; the generated DOM is
  not HTML-validated.

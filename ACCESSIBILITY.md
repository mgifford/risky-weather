# Accessibility Statement for Risky Weather

Risky Weather is an educational weather-comparison tool. We want people with
different access needs to be able to read the forecast, understand uncertainty
and use the comparison. We are improving accessibility, but this is a
self-assessment, not an external audit or a certification.

**Last reviewed: 23 December 2026.**

## Conformance status

Risky Weather is **partially conformant with WCAG 2.2 Level AA**. “Partially
conformant” means that some parts of the content do not fully conform to the
standard. We do not claim full conformance.

See [WCAG 2.2](https://www.w3.org/TR/WCAG22/) and the
[WAI-ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/). Automated
checks and a clean axe run are evidence about specific tested states, not proof
of conformance.

## What has been tested

The current automated and limited behavioral evidence is documented in
[docs/ACCESSIBILITY_AND_TESTING.md](./docs/ACCESSIBILITY_AND_TESTING.md). It
includes:

- semantic structure and labelled native controls, with native modal dialogs
  for the cache inspector and reset confirmation;
- keyboard focus entry, Tab containment, Escape/close and focus return for the
  cache inspector; a first-focus link to the forecast; and a tested skip link;
- visible language controls for English/French preference, translated
  unit/location labels and no-refetch language switching;
- explicit learning-module links and in-place block switching;
- contrast-tested light/dark text, focus, border, warning and primary-action
  tokens, plus retired-literal checks in `tests/theme-contrast.test.js`;
- deterministic axe scans in light, dark and forced-colors media states,
  alongside mocked browser tests for forecast, verification, cache and
  projection states;
- a 320 CSS-pixel reflow fixture, the WCAG text-spacing override and a labelled,
  keyboard-focusable horizontal scroll region for the seven-day table.

## Known limitations and unverified areas

- **No manual screen-reader review has been recorded** with NVDA, JAWS or
  VoiceOver. Semantic HTML and ARIA are present, but announcement quality,
  table reading order and dynamic status messages are not verified by a real
  assistive-technology user.
- A **complete 200% and 400% browser-zoom review and print review have not
  been completed**. The 320px reflow and text-spacing fixtures cover specific
  conditions only.
- **Forced-colors mode** has an automated axe scan and a system-colour theme
  button fix, but no manual review across Windows High Contrast palettes or
  other operating-system combinations.
- French translation is broad but not complete for every legacy clause in
  optional climate blocks. Key parity and many dynamic labels are tested;
  a full French content and screen-reader pass is still needed.
- Remaining hard-coded data/category colours and older decorative shadows
  have not all completed the semantic-token audit. Data colours have labels,
  tables or text alternatives, but their visual contrast has not all been
  manually measured.
- No formal third-party accessibility audit has been commissioned.

## Measures we have taken

- Used native HTML elements for buttons, inputs, tables and modals.
- Kept visible focus indicators, reduced-motion handling and forced-colors
  rules.
- Added automated structural, contrast, keyboard, reflow and localization
  regressions as changes were made.
- Recorded what automated coverage still cannot establish instead of treating
  it as a conformance claim.
- Kept the [feedback channel](#feedback) open for barriers we have missed.

## Feedback

We welcome reports about accessibility barriers in Risky Weather:

- **GitHub Issues**: [https://github.com/mgifford/risky-weather/issues](https://github.com/mgifford/risky-weather/issues)

We try to respond to feedback within 2 business days.

## Compatibility with browsers and assistive technology

Risky Weather targets current versions of Chrome, Firefox, Safari and Edge.
It uses standard HTML controls and WAI-ARIA where needed. Compatibility with
particular screen-reader and browser combinations (VoiceOver, NVDA or JAWS)
has **not been verified by a recorded manual test**.

## Technical specifications

Accessibility of Risky Weather relies on HTML, WAI-ARIA, CSS and JavaScript.

## Assessment approach

This is a **self-evaluation**: code review, automated tests (Node and Playwright),
deterministic axe scans, and targeted keyboard/reflow fixtures. A manual
screen-reader or full keyboard pass has not been completed. Automated tests do
not replace testing with assistive technology.

---

*Created 15 December 2025. Updated 23 December 2026.*

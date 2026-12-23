# Design tokens and theme preferences

Current foundation for Phase 2A, reviewed 2026-12-21. This is a partial
migration, not a claim that every legacy colour has moved to a token yet.

## Source of truth

`style.css` starts with `:root` light tokens and a single
`html[data-theme="dark"], body.dark-theme` override block. The measured,
contrast-tested core roles are:

| Role | Light | Dark | Meaning |
|---|---|---|---|
| `--bg` / `--surface` | `#f4f6f8` | `#0f1724` | page canvas |
| `--card` / `--surface-raised` | `#ffffff` | `#0b1220` | cards and raised surfaces |
| `--text` | `#2d3748` | `#e6eef8` | primary text |
| `--subtext` / `--text-muted` | `#4a5568` | `#cbd5e1` | muted supporting text |
| `--highlight` / `--link` | `#1e3a8a` | `#9bd3ff` | links and primary accent |
| `--accent` / `--danger` | `#c53030` | `#ff4d4d` | warning/alert emphasis |
| `--focus-ring` | `#1e3a8a` | `#9bd3ff` | visible focus outline |
| `--control-bg` | `#ffffff` | `#111c30` | theme controls and form surfaces |
| `--control-text` | `var(--text)` | `var(--text)` | text on a control surface |
| `--control-border` | `#718096` | `#7385a3` | control boundary |

Model identity remains `--gem-color`, `--euro-color` and `--gfs-color`; these
are identifiers, not meanings. Model names and text are always present, so
colour is not the only identifier. Other data-driven encodings (rain
categories, uncertainty badges, alert states) also have visible text or
numbers. The existing dynamic style mappings are retained where a data value
drives a colour.

## Measured contrast

`tests/theme-contrast.test.js` parses the token blocks and checks:

- text, muted text, links and danger colour on both page and card surfaces
  are at least 4.5:1 in both themes;
- the focus ring is at least 3:1 against page and card surfaces;
- control text is at least 4.5:1 on its control background and the control
  border is at least 3:1 against the page.

The light text pair is 11.07:1 on the page and 11.99:1 on a card. The dark
text pair is 15.36:1 and 16.00:1. Run `npm test` to re-check all pairs.

## Theme preference

The theme group has three buttons: Light, Dark and System. System is the
default when no explicit choice is saved. It follows
`prefers-color-scheme` and responds to live changes. A Light or Dark choice
overrides the system setting and is stored in local storage as
`preferred-theme`. The resolved theme sets `data-theme="dark"` and the
`dark-theme` class when dark, otherwise removes them, and sets CSS
`color-scheme` for native controls. The choice persists across reloads and
resets.

## Preference media queries

- `prefers-contrast: more` strengthens the core tokens and adds thicker
  boundaries to cards and controls. It is a user preference, not a claim that
  every component has passed a separate high-contrast audit.
- `prefers-reduced-motion: reduce` shortens transitions and animations.
  Existing climate counters already pause or use static summaries when that
  preference is set.
- `forced-colors: active` restores system `Highlight` and `CanvasText` for
  focus and boundaries; data visualizations keep accessible text alternatives.
- `color-scheme` is set in both token blocks.

## Usage rules

1. Use semantic role tokens for new colour or focus work. Named component
   aliases may derive from them.
2. Derive dark values only in the single dark token block. Do not add a new
   repeat of the token values.
3. Never use colour alone to carry a meaning: include a label, number, icon
   with an accessible name, pattern or table value.
4. Focus indicators need 3:1 contrast and must remain visible in both themes.
5. Keep data-driven visual encodings mapped through documented classes or
   styles; they are allowed where they carry real data.

## Residual action and dark-text audit (2026-12-23)

The first residual audit added three action tokens in both theme blocks:

| Role | Light | Dark | Use |
|---|---|---|---|
| `--action-bg` | `#1e3a8a` | `#075f8f` | filled primary actions and share button |
| `--action-bg-hover` | `#1e40af` | `#0a6a9e` | their hover background |
| `--action-text` | `#ffffff` | `#ffffff` | text on those backgrounds |

White text measures 10.36:1 on the light action background and 6.90:1 on
the dark one; hover measures 8.72:1 and 5.89:1. Filled action buttons
previously used `--highlight` with white text, only 1.60:1 in dark mode.
Hover now changes the background token rather than applying opacity, and
the history-share focus outline uses `--focus-ring` instead of a translucent
highlight mix.

Near-threshold dark-mode text literals were replaced with the measured
`--text`, `--subtext`, `--highlight` and `--accent` tokens (for example
`#6680ae` on cards is now `--subtext`, 12.61:1). A regression asserts the
retired literals do not return. Intentional data colours, such as CAT rating
categories, model identity colours and chart/stripe colours, remain outside
this text-token migration because they carry labels or accessible tables.

This is a partial audit. Inline-style colour literals, warning/action accent
colours and decorative borders/shadows still need a component-by-component
review, and the full 320px/zoom, text-spacing, forced-color and contrast
preference matrix still requires manual evidence. Do not treat these tests as
a complete colour-conformance claim.

A follow-up added the missing `--border-color` alias (derived from the tested
`--control-border`) to both theme blocks. The control border measures 3.71:1
against the light page, 4.02:1 against the light card, 4.80:1 against the dark
page and 5.00:1 against the dark card. Shared borders in the location badge,
connection indicator, share menu, forecast headings, RSS rows, almanac and
history now use that token, so dark mode no longer falls back to the light
`#e0e0e0`. Optional-block error detail now uses `--danger` instead of the
light-only `#cc6666` (3.71:1 on white, below AA).

The warning role is now tokenised too: `--warning` is `#7a3f00` in light mode
(7.64:1 on the page, 8.27:1 on a card) and `#ffcc80` in dark mode (12.15:1
on the page, 12.66:1 on a card). It replaces `#FF9800` on action-important
markers, scenario mode and data-freshness accents. The previous orange was
2.16:1 as text on white. Text over the 15% scenario tint remains above AA
(about 6.03:1 light and 8.64:1 dark). Decorative gold (`#FFD700`) and
intentional data/category colours remain outside this text token migration.

The dark/forced-colors axe pass found the selected theme button retained its
dark author colours in forced-colors mode. The pressed state now uses the
system `Highlight` and `HighlightText` colours so it remains distinguishable
without relying on the theme palette. The deterministic axe fixture now runs
in light, dark and forced-colors media states; this does not replace manual
forced-colors visual review.

## Remaining 2A work

This slice adds the core tokens, theme preference, focus token, media
queries and contrast tests. It does not finish the full audit of hardcoded
colours, inline styles, duplicated dark-mode selectors or `!important`
overrides across every optional block. Those are still listed for Phase 2A in
#13 and must not be treated as complete.

References: [WCAG 2.2](https://www.w3.org/TR/WCAG22/),
[WAI-ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/),
[WCAG contrast minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).

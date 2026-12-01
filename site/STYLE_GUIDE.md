# Site style guide

Version 0.1.0. Applies to every page under `site/`, including `site/evidence/` and `site/reach/`.

## Principles

- Light theme only. No dark mode.
- Plain, short, scientific copy. Say what a thing is and what to do with it. No promotion, no "validated", no clinical
  advice. No em dashes.
- Every page works at 375, 768 and 1440 px wide with no sideways scrolling.
- Every link, button and form control is at least 44 by 44 px and has a visible label or an `aria-label`.
- Relative links only between pages (the site is served under a subpath). External links use full `https://` URLs.
- No build step: plain HTML, CSS and ES modules. Data comes from `data/menopause-cdes.json`, written by
  `scripts/build.py`.

## Colors

Defined once in `styles.css` on `:root`. Section pages may add their own data colors but use these for text, lines
and links.

| Token | Value | Use |
| --- | --- | --- |
| `--ink` | `#1a1d23` | Body text, headings |
| `--muted` | `#5b6270` | Secondary text, labels, captions |
| `--line` | `#d9dde3` | Borders, dividers, table rules |
| `--surface` | `#ffffff` | Page background |
| `--tint` | `#f4f6f9` | Cards, code, table headers |
| `--link` | `#1757ac` | Links, primary buttons, focus ring |
| `--link-ink` | `#ffffff` | Text on primary buttons |
| `--core` | `#1757ac` | Core tier tag |
| `--supplemental` | `#0f6b5c` | Supplemental tier tag |
| `--exploratory` | `#7a4b00` | Exploratory tier tag |
| `--warn` | `#fff4d6` | Notes that change how a result is read |

Text on `--surface` and `--tint` meets WCAG AA contrast (4.5:1) for every token above used as text.

## Type

- Family: Inter (Google Fonts, weights 400, 500, 600, 700), then `system-ui, -apple-system, "Segoe UI", Roboto,
  sans-serif`.
- Body: 16 px, line height 1.6, measure at most 72 characters.
- H1: `clamp(30px, 5vw, 44px)`, weight 700, letter spacing -0.025em.
- H2: `clamp(22px, 3vw, 28px)`, weight 600. H3: 18 px, weight 600.
- Small and captions: 14 px, `--muted`.
- Numbers in tables use `font-variant-numeric: tabular-nums`.

## Spacing and shape

- 8 px grid: 8, 16, 24, 32, 48, 64.
- Page gutter 16 px; content width at most 80rem.
- Cards: 1 px `--line` border, 12 px radius, 16 to 24 px padding, `--tint` or `--surface` fill.
- Primary buttons: pill shape (999 px radius), `--link` fill, `--link-ink` text, min height 44 px.
- Secondary buttons: pill shape, 1 px `--line` border, `--surface` fill.
- Focus: 3 px `--link` outline with 2 px offset on every focusable element.

## Components

### Site header

Same on every page. Brand link plus seven links: Home, Browse, Calculator, Evidence, Reach, Downloads, About. The
current page's link carries `aria-current="page"`. At narrow widths the links wrap onto a second row; there is no
menu button.

Pages in `site/` use paths like `browse.html`; pages one folder down (`site/evidence/`, `site/reach/`) prefix `../`.

```html
<header class="site-header">
  <div class="site-header-inner">
    <a class="site-brand" href="../index.html">Open Menopause Data Elements</a>
    <nav class="site-nav" aria-label="Site">
      <a href="../index.html">Home</a>
      <a href="../browse.html">Browse</a>
      <a href="../calculator.html">Calculator</a>
      <a href="../evidence/" aria-current="page">Evidence</a>
      <a href="../reach/">Reach</a>
      <a href="../downloads.html">Downloads</a>
      <a href="../about.html">About</a>
    </nav>
  </div>
</header>
```

### Site footer

License line, version (filled from the JSON bundle into `[data-version]`), link to About and the repository.

### Tier tag

`<span class="tag tag-core">Core</span>`, `tag-supplemental`, `tag-exploratory`. Text plus color, never color alone.

### Element card (browse list)

Label as a link to `element.html?id=<id>`, the id in `--muted`, tier tag, domain, and the question on one or two lines.

### Element view

Sections in this order: question and answers, how to collect (how often, branching), codes, source and license,
RFI topics, rodent twin, crosswalk, references. Codes show system, code and name, and where and when each was checked.

### Filters

Native `<select>` and `<input type="search">` with visible `<label>`s. Results count announced in an
`aria-live="polite"` region.

### Notes

`.note` box with `--warn` fill for anything that changes how a result is read, for example "Cannot be determined from
bleeding". The site states once, on About and the calculator, that it is not for clinical use.

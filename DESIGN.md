---
name: citeward-scriptorium-folio
format: stitch-design-md
version: "2.0"
colors:
  canvas: "#FAF8F4"
  surface: "#FFFFFF"
  sunken: "#F1EFE8"
  ink: "#0C0D0F"
  inkSecondary: "#363940"
  inkMuted: "#565A64"
  inkSubtle: "#666A73"
  hairline: "#E2DED4"
  hairlineStrong: "#CFC9BC"
  primary: "#1939B7"
  primaryHover: "#112888"
  primaryWash: "#EDF1FF"
  corpusTeal: "#027A94"
  corpusTealInk: "#045B70"
  stylometryMagenta: "#A80C60"
  stylometryMagentaInk: "#87084C"
  attestGold: "#9E6E00"
  attestGoldInk: "#735000"
  success: "#116B3F"
  warning: "#8F5608"
  error: "#B3261E"
typography:
  display: "Instrument Serif, Georgia, serif"
  sans: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
  mono: "JetBrains Mono, ui-monospace, SFMono-Regular, monospace"
rounded:
  xs: "2px"
  sm: "4px"
  md: "6px"
  lg: "10px"
spacing:
  base: "4px"
  containerMax: "1280px"
  sectionPadding: "64px"
components:
  editorial-nav:
    backgroundColor: "{colors.surface}"
    borderBottom: "1px solid {colors.hairlineStrong}"
    activeIndicator: "2px solid {colors.primary}"
  specimen-card:
    backgroundColor: "{colors.surface}"
    border: "1px solid {colors.hairlineStrong}"
    borderRadius: "{rounded.lg}"
  architecture-ledger-row:
    backgroundColor: "transparent"
    borderTop: "1px solid {colors.hairline}"
  studio-split-player:
    leftReaderBg: "{colors.canvas}"
    rightPanelBg: "{colors.surface}"
---

# Citeward — Scriptorium Folio Design System (`DESIGN.md`)

**One canvas, one voltage:** Warm archival rag paper (`#FAF8F4`) anchors every scholarly workspace and ledger surface, while deep Cobalt Blueprint Ink (`#1939B7`) acts as the sole chromatic voltage reserved strictly for primary actions, active navigation underlines, and keyboard focus rings.

## 1. Visual Theme & Atmosphere

Citeward uses a disciplined Swiss-editorial scholarly aesthetic built for dense academic verification rather than marketing noise. Surfaces step lightly across warm parchment tiers (`#FAF8F4` base canvas, `#FFFFFF` elevated specimen cards, and `#F1EFE8` inset telemetry strips), divided by 1px stone hairlines (`#E2DED4`) instead of heavy shadows or decorative blurs.

Where conventional AI interfaces rely on indigo-violet gradients and floating confetti dots behind copy, Citeward restricts data visualization chromas to three calibrated forensic channels sampled directly from the Folio Prism mark:
- **Academic Corpus Teal (`#027A94`)** for publication/web overlap gauges and channel bars.
- **Stylometric Magenta (`#A80C60`)** for sentence uniformity and burstiness flags.
- **Attestation Ochre (`#9E6E00`)** for excluded quotations and prior-art cryptographic receipts.

## 2. Color Palette & Scarcity Rules

- **Canvas & Surfaces:** Archival rag paper (`#FAF8F4`), pure sheet card (`#FFFFFF`), inset ledger band (`#F1EFE8`), mapped 1:1 in dark mode to deep slate (`#0C0E12`), raised obsidian (`#12161F`), and recessed channel (`#080A0E`).
- **Ink Hierarchy:** Primary editorial ink (`#0C0D0F`), body copy ink (`#363940`), muted telemetry ink (`#565A64`), and subtle rule caption ink (`#666A73`), every pair verified at `>= 4.5:1` WCAG AA contrast in both light and dark themes.
- **Primary Signal Scarcity Rule:** `{colors.primary}` (`#1939B7`, hover `#112888`) appears strictly on primary buttons, active editorial tab underlines, interactive links, and focus outlines. Never use it as a full-section hero gradient or decorative background wash.

## 3. Typography Hierarchy

| Role | Font Stack | Weight | Scale / Line-Height | Usage Rule |
|---|---|---|---|---|
| Display | `Instrument Serif` | 400 | `clamp(2.5rem, 5.4vw, 4.75rem)` / `0.98` | Hero titles; italicized emphasis in Corpus Teal (`#045B70`) |
| Section H1 | `Instrument Serif` | 400 | `clamp(2rem, 3.8vw, 3.25rem)` / `1.04` | Page headers across Benchmark, Matrix, Verify, and Deck |
| Section H2 | `Instrument Serif` | 400 | `clamp(1.5rem, 2.6vw, 2.25rem)` / `1.10` | Sub-section editorial headers |
| CJK / RTL Override | `Inter` + System CJK/Arabic | 600 | `1.34` line-height, `0` tracking | Prevents serif/italic distortion in `zh`, `ja`, `ar` locales |
| Body / UI | `Inter` | 400–600 | `14px–16px` / `1.60` | Navigation links, tables, form controls, paragraphs |
| Telemetry Mono | `JetBrains Mono` | 500–700 | `10px–13px` / `tabular-nums` | Similarity %, SHA-256 digests, ISSN badges, latency figures |

## 4. Component Stylings

- **Editorial Navigation (`editorial-nav`):** Top `2px` three-channel triad hairline above a `60px` header bar with crisp inline links separated into Core Workspace and Audit Tools by a `1px` vertical divider. Active routes show a sharp `2px` underline (`#1939B7`) rather than heavy background pills. Includes an accessible native-label language switcher popover and Light/Dark toggle.
- **Asymmetric Landing Hero & Specimen Card (`specimen-card`):** Uncluttered `7/5` asymmetric split keeping left editorial typography on pure `#FAF8F4` paper (zero backdrop noise) paired with a live interactive execution specimen on `#FFFFFF`.
- **Architecture Ledger (`architecture-ledger-row`):** Asymmetric `5/7` two-zone layout replacing symmetric 3-column icon cards with a sticky overview column on the left and hairline-divided numbered specification rows (`01`–`04`) on the right.
- **Turnitin Split Player (`studio-split-player`):** Preserves the authentic `8/4` reader-and-inspector layout with inline active match context banner, `<1%` per-source precision, quick filter presets, and Layer tabs.

## 5. Explicit Anti-Slop Don't List

1. Do not place animated canvas particles or confetti dots behind body headings or paragraphs.
2. Do not use indigo-to-purple gradients on buttons, cards, or hero backgrounds.
3. Do not repeat identical shadowed 3-column feature grids on marketing sections.
4. Do not use `transition: all` / `transition-all` anywhere in stylesheets or JSX.
5. Do not leave hardcoded English strings when an interactive locale selector is present.

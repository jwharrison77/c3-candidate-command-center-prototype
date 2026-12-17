# Colour contrast (WCAG 2.2 AA)

Measured from the hex tokens in `src/app/globals.css` by `npm run contrast` (this file is generated).
Text needs **4.5:1** (all badge, chip and muted text here is small, so the normal-text threshold applies);
UI component boundaries and focus indicators need **3:1**.

Every status indicator also carries an icon and a text label, so meaning never depends on colour alone (WCAG 1.4.1).
Automated axe checks (`tests/e2e/a11y.spec.ts`) re-verify rendered contrast on every page in both themes.

## Light theme

| Pair | Foreground | Background | Ratio | Needs | Result | Used for |
| --- | --- | --- | --- | --- | --- | --- |
| Body text | `#14233d` (foreground) | `#f3f5f8` (background) | 14.38:1 | 4.5:1 | Pass | Page text |
| Text on surface | `#14233d` (foreground) | `#e8ecf2` (surface) | 13.24:1 | 4.5:1 | Pass | Board column headings |
| Card text | `#14233d` (card-foreground) | `#ffffff` (card) | 15.70:1 | 4.5:1 | Pass | Card text |
| Muted text on page | `#4a5770` (muted-foreground) | `#f3f5f8` (background) | 6.66:1 | 4.5:1 | Pass | Metadata, hints, timestamps |
| Muted text on card | `#4a5770` (muted-foreground) | `#ffffff` (card) | 7.27:1 | 4.5:1 | Pass | Card metadata (source, rounds, dates) |
| Muted text on surface | `#4a5770` (muted-foreground) | `#e8ecf2` (surface) | 6.13:1 | 4.5:1 | Pass | Column counts, sidebar text |
| Muted text on muted | `#4a5770` (muted-foreground) | `#e8ecf2` (muted) | 6.13:1 | 4.5:1 | Pass | Text on hovered/selected rows |
| Badge: Your move | `#6e420a` (me-fg) | `#fbefd9` (me-bg) | 7.54:1 | 4.5:1 | Pass | Next Move = me |
| Badge: Waiting on them | `#1b4785` (them-fg) | `#e2ecfa` (them-bg) | 7.70:1 | 4.5:1 | Pass | Next Move = them |
| Badge: No action needed | `#454c59` (none-fg) | `#ebedf0` (none-bg) | 7.36:1 | 4.5:1 | Pass | Next Move = none (closed cards) |
| Badge: N days quiet / Overdue | `#8a2530` (stale-fg) | `#fbe5e7` (stale-bg) | 7.31:1 | 4.5:1 | Pass | Freshness, overdue |
| Badge: On hold | `#364462` (hold-fg) | `#e5e9f0` (hold-bg) | 7.98:1 | 4.5:1 | Pass | On hold flag |
| Badge: celebration | `#0b5a50` (win-fg) | `#dcf2ee` (win-bg) | 6.93:1 | 4.5:1 | Pass | Interviewing/Offer celebration |
| Chip: stage / event type | `#364462` (chip-fg) | `#eef1f5` (chip-bg) | 8.58:1 | 4.5:1 | Pass | Stage and event chips |
| Chip: interview format; notices | `#14233d` (notice-fg) | `#e6effb` (notice-bg) | 13.54:1 | 4.5:1 | Pass | Format chips, demo banner, backup reminder |
| Primary button | `#ffffff` (primary-foreground) | `#d0273e` (primary) | 5.20:1 | 4.5:1 | Pass | Primary actions, status toast |
| Error text | `#b0202f` (destructive) | `#f3f5f8` (background) | 6.22:1 | 4.5:1 | Pass | Form errors |
| Brand ³ | `#c4233a` (brand) | `#ffffff` (card) | 5.76:1 | 4.5:1 | Pass | Wordmark superscript (mobile header) |
| Insight Blue link | `#2563b8` (insight) | `#ffffff` (card) | 5.91:1 | 4.5:1 | Pass | Links and accents in cards |
| Insight Blue on signals | `#2563b8` (insight) | `#eaf1fb` (signals-bg) | 5.20:1 | 4.5:1 | Pass | Signals panel label |
| Text on signals panel | `#14233d` (foreground) | `#eaf1fb` (signals-bg) | 13.81:1 | 4.5:1 | Pass | Signals panel heading |
| Muted on signals panel | `#4a5770` (muted-foreground) | `#eaf1fb` (signals-bg) | 6.40:1 | 4.5:1 | Pass | Signals panel footnote |
| Positive trend | `#0b7a6c` (up) | `#ffffff` (card) | 5.23:1 | 4.5:1 | Pass | Metric tile: favourable change |
| Attention trend | `#a5501a` (warn) | `#ffffff` (card) | 5.58:1 | 4.5:1 | Pass | Metric tile: needs attention |
| Rail text | `#ffffff` (rail-fg) | `#14233d` (rail) | 15.70:1 | 4.5:1 | Pass | Navigation rail, hero band |
| Rail muted text | `#b8c3d6` (rail-muted) | `#14233d` (rail) | 8.83:1 | 4.5:1 | Pass | Rail tagline, inactive nav, hero date |
| Rail active item | `#ffffff` (rail-fg) | `#24395e` (rail-active) | 11.53:1 | 4.5:1 | Pass | Current page in the rail |
| Rail accent | `#8fb6ee` (rail-accent) | `#14233d` (rail) | 7.55:1 | 4.5:1 | Pass | Rail current-page marker, hero accent |
| Focus ring in rail | `#8fb6ee` (rail-accent) | `#14233d` (rail) | 7.55:1 | 3:1 | Pass | Focus outline on the Midnight rail and hero |
| Primary button on rail | `#ffffff` (primary-foreground) | `#d0273e` (primary) | 5.20:1 | 4.5:1 | Pass | Red button in the hero band |
| Form control border | `#6e7a90` (input) | `#f3f5f8` (background) | 3.96:1 | 3:1 | Pass | Inputs, selects, switch track (WCAG 1.4.11) |
| Focus ring | `#2a6ac2` (ring) | `#f3f5f8` (background) | 4.88:1 | 3:1 | Pass | Focus outline (WCAG 1.4.11 / 2.4.7) |
| Focus ring on card | `#2a6ac2` (ring) | `#ffffff` (card) | 5.33:1 | 3:1 | Pass | Focus outline inside cards |
| Chart: accent mark | `#2563b8` (chart-accent) | `#ffffff` (card) | 5.91:1 | 3:1 | Pass | Bars, lines and the current point in metric charts |
| Chart: good fill | `#0b7a6c` (chart-good) | `#ffffff` (card) | 5.23:1 | 3:1 | Pass | On track, done (always with an icon and label) |
| Chart: risk fill | `#c4253a` (chart-risk) | `#ffffff` (card) | 5.72:1 | 3:1 | Pass | Past target start, overdue (always with an icon and label) |
| Chart: neutral fill | `#66728a` (chart-neutral) | `#ffffff` (card) | 4.84:1 | 3:1 | Pass | On hold, due later (always with an icon and label) |
| Chart: label on good | `#ffffff` (chart-on-fill) | `#0b7a6c` (chart-good) | 5.23:1 | 4.5:1 | Pass | Share printed inside a segment |
| Chart: label on risk | `#ffffff` (chart-on-fill) | `#c4253a` (chart-risk) | 5.72:1 | 4.5:1 | Pass | Share printed inside a segment |
| Chart: label on neutral | `#ffffff` (chart-on-fill) | `#66728a` (chart-neutral) | 4.84:1 | 4.5:1 | Pass | Share printed inside a segment |
| Chart: label on warn | `#0b1424` (chart-on-warn) | `#f2a93b` (chart-warn) | 9.22:1 | 4.5:1 | Pass | Share printed inside a segment |

## Dark theme

| Pair | Foreground | Background | Ratio | Needs | Result | Used for |
| --- | --- | --- | --- | --- | --- | --- |
| Body text | `#f3f5f8` (foreground) | `#0c1422` (background) | 16.88:1 | 4.5:1 | Pass | Page text |
| Text on surface | `#f3f5f8` (foreground) | `#111c2f` (surface) | 15.62:1 | 4.5:1 | Pass | Board column headings |
| Card text | `#f3f5f8` (card-foreground) | `#15213a` (card) | 14.67:1 | 4.5:1 | Pass | Card text |
| Muted text on page | `#a9b5c9` (muted-foreground) | `#0c1422` (background) | 8.90:1 | 4.5:1 | Pass | Metadata, hints, timestamps |
| Muted text on card | `#a9b5c9` (muted-foreground) | `#15213a` (card) | 7.74:1 | 4.5:1 | Pass | Card metadata (source, rounds, dates) |
| Muted text on surface | `#a9b5c9` (muted-foreground) | `#111c2f` (surface) | 8.24:1 | 4.5:1 | Pass | Column counts, sidebar text |
| Muted text on muted | `#a9b5c9` (muted-foreground) | `#1f2d48` (muted) | 6.64:1 | 4.5:1 | Pass | Text on hovered/selected rows |
| Badge: Your move | `#f5cf8c` (me-fg) | `#3b2a0c` (me-bg) | 9.32:1 | 4.5:1 | Pass | Next Move = me |
| Badge: Waiting on them | `#b9d3f5` (them-fg) | `#13294b` (them-bg) | 9.47:1 | 4.5:1 | Pass | Next Move = them |
| Badge: No action needed | `#c9ced6` (none-fg) | `#2a2f38` (none-bg) | 8.50:1 | 4.5:1 | Pass | Next Move = none (closed cards) |
| Badge: N days quiet / Overdue | `#f5bdc2` (stale-fg) | `#3f161b` (stale-bg) | 9.64:1 | 4.5:1 | Pass | Freshness, overdue |
| Badge: On hold | `#cad2df` (hold-fg) | `#232f45` (hold-bg) | 8.82:1 | 4.5:1 | Pass | On hold flag |
| Badge: celebration | `#a3e5da` (win-fg) | `#0b3330` (win-bg) | 9.66:1 | 4.5:1 | Pass | Interviewing/Offer celebration |
| Chip: stage / event type | `#cbd3e1` (chip-fg) | `#22304a` (chip-bg) | 8.77:1 | 4.5:1 | Pass | Stage and event chips |
| Chip: interview format; notices | `#cfdff6` (notice-fg) | `#172a4c` (notice-bg) | 10.56:1 | 4.5:1 | Pass | Format chips, demo banner, backup reminder |
| Primary button | `#ffffff` (primary-foreground) | `#d0273e` (primary) | 5.20:1 | 4.5:1 | Pass | Primary actions, status toast |
| Error text | `#f2858f` (destructive) | `#0c1422` (background) | 7.49:1 | 4.5:1 | Pass | Form errors |
| Brand ³ | `#f28a97` (brand) | `#15213a` (card) | 6.76:1 | 4.5:1 | Pass | Wordmark superscript (mobile header) |
| Insight Blue link | `#8fb6ee` (insight) | `#15213a` (card) | 7.70:1 | 4.5:1 | Pass | Links and accents in cards |
| Insight Blue on signals | `#8fb6ee` (insight) | `#142a4a` (signals-bg) | 6.91:1 | 4.5:1 | Pass | Signals panel label |
| Text on signals panel | `#f3f5f8` (foreground) | `#142a4a` (signals-bg) | 13.17:1 | 4.5:1 | Pass | Signals panel heading |
| Muted on signals panel | `#a9b5c9` (muted-foreground) | `#142a4a` (signals-bg) | 6.95:1 | 4.5:1 | Pass | Signals panel footnote |
| Positive trend | `#5fd1bf` (up) | `#15213a` (card) | 8.67:1 | 4.5:1 | Pass | Metric tile: favourable change |
| Attention trend | `#f2b06b` (warn) | `#15213a` (card) | 8.54:1 | 4.5:1 | Pass | Metric tile: needs attention |
| Rail text | `#ffffff` (rail-fg) | `#14233d` (rail) | 15.70:1 | 4.5:1 | Pass | Navigation rail, hero band |
| Rail muted text | `#b8c3d6` (rail-muted) | `#14233d` (rail) | 8.83:1 | 4.5:1 | Pass | Rail tagline, inactive nav, hero date |
| Rail active item | `#ffffff` (rail-fg) | `#24395e` (rail-active) | 11.53:1 | 4.5:1 | Pass | Current page in the rail |
| Rail accent | `#8fb6ee` (rail-accent) | `#14233d` (rail) | 7.55:1 | 4.5:1 | Pass | Rail current-page marker, hero accent |
| Focus ring in rail | `#8fb6ee` (rail-accent) | `#14233d` (rail) | 7.55:1 | 3:1 | Pass | Focus outline on the Midnight rail and hero |
| Primary button on rail | `#ffffff` (primary-foreground) | `#d0273e` (primary) | 5.20:1 | 4.5:1 | Pass | Red button in the hero band |
| Form control border | `#74839d` (input) | `#0c1422` (background) | 4.81:1 | 3:1 | Pass | Inputs, selects, switch track (WCAG 1.4.11) |
| Focus ring | `#6fa3ec` (ring) | `#0c1422` (background) | 7.14:1 | 3:1 | Pass | Focus outline (WCAG 1.4.11 / 2.4.7) |
| Focus ring on card | `#6fa3ec` (ring) | `#15213a` (card) | 6.20:1 | 3:1 | Pass | Focus outline inside cards |
| Chart: accent mark | `#8fb6ee` (chart-accent) | `#15213a` (card) | 7.70:1 | 3:1 | Pass | Bars, lines and the current point in metric charts |
| Chart: good fill | `#3fbfa9` (chart-good) | `#15213a` (card) | 7.05:1 | 3:1 | Pass | On track, done (always with an icon and label) |
| Chart: risk fill | `#f06b78` (chart-risk) | `#15213a` (card) | 5.40:1 | 3:1 | Pass | Past target start, overdue (always with an icon and label) |
| Chart: neutral fill | `#8d9bb3` (chart-neutral) | `#15213a` (card) | 5.70:1 | 3:1 | Pass | On hold, due later (always with an icon and label) |
| Chart: label on good | `#0b1424` (chart-on-fill) | `#3fbfa9` (chart-good) | 8.10:1 | 4.5:1 | Pass | Share printed inside a segment |
| Chart: label on risk | `#0b1424` (chart-on-fill) | `#f06b78` (chart-risk) | 6.21:1 | 4.5:1 | Pass | Share printed inside a segment |
| Chart: label on neutral | `#0b1424` (chart-on-fill) | `#8d9bb3` (chart-neutral) | 6.56:1 | 4.5:1 | Pass | Share printed inside a segment |
| Chart: label on warn | `#0b1424` (chart-on-warn) | `#f5b84f` (chart-warn) | 10.40:1 | 4.5:1 | Pass | Share printed inside a segment |

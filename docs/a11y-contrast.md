# Colour contrast (WCAG 2.2 AA)

Measured from the hex tokens in `src/app/globals.css` by `npm run contrast` (this file is generated).
Text needs **4.5:1** (all badge, chip and muted text here is small, so the normal-text threshold applies);
UI component boundaries and focus indicators need **3:1**.

Every status indicator also carries an icon and a text label, so meaning never depends on colour alone (WCAG 1.4.1).
Automated axe checks (`tests/e2e/a11y.spec.ts`) re-verify rendered contrast on every page in both themes.

## Light theme

| Pair | Foreground | Background | Ratio | Needs | Result | Used for |
| --- | --- | --- | --- | --- | --- | --- |
| Body text | `#18181b` (foreground) | `#ffffff` (background) | 17.72:1 | 4.5:1 | Pass | Page text |
| Card text | `#18181b` (card-foreground) | `#ffffff` (card) | 17.72:1 | 4.5:1 | Pass | Card text |
| Muted text on page | `#52525b` (muted-foreground) | `#ffffff` (background) | 7.73:1 | 4.5:1 | Pass | Metadata, hints, timestamps |
| Muted text on card | `#52525b` (muted-foreground) | `#ffffff` (card) | 7.73:1 | 4.5:1 | Pass | Card metadata (source, rounds, dates) |
| Muted text on surface | `#52525b` (muted-foreground) | `#f4f4f5` (surface) | 7.03:1 | 4.5:1 | Pass | Column counts, sidebar text |
| Muted text on muted | `#52525b` (muted-foreground) | `#f4f4f5` (muted) | 7.03:1 | 4.5:1 | Pass | Text on hovered/selected rows |
| Badge: Your move | `#78350f` (me-fg) | `#fef3c7` (me-bg) | 8.15:1 | 4.5:1 | Pass | Ball in court = me |
| Badge: Waiting on them | `#0c4a6e` (them-fg) | `#e0f2fe` (them-bg) | 8.24:1 | 4.5:1 | Pass | Ball in court = them |
| Badge: N days quiet / Overdue | `#881337` (stale-fg) | `#ffe4e6` (stale-bg) | 7.97:1 | 4.5:1 | Pass | Freshness, overdue |
| Badge: On hold | `#4c1d95` (hold-fg) | `#ede9fe` (hold-bg) | 9.23:1 | 4.5:1 | Pass | On hold flag |
| Badge: celebration | `#14532d` (win-fg) | `#dcfce7` (win-bg) | 8.30:1 | 4.5:1 | Pass | Interviewing/Offer celebration |
| Chip: stage / event type | `#3f3f46` (chip-fg) | `#f4f4f5` (chip-bg) | 9.50:1 | 4.5:1 | Pass | Stage and event chips |
| Chip: interview format; notices | `#312e81` (notice-fg) | `#eef2ff` (notice-bg) | 10.22:1 | 4.5:1 | Pass | Format chips, demo banner, backup reminder |
| Primary button | `#ffffff` (primary-foreground) | `#18181b` (primary) | 17.72:1 | 4.5:1 | Pass | Primary actions, status toast |
| Error text | `#b91c1c` (destructive) | `#ffffff` (background) | 6.47:1 | 4.5:1 | Pass | Form errors |
| Brand ³ | `#4338ca` (brand) | `#ffffff` (background) | 7.90:1 | 4.5:1 | Pass | Wordmark superscript |
| Form control border | `#71717a` (input) | `#ffffff` (background) | 4.83:1 | 3:1 | Pass | Inputs, selects, switch track (WCAG 1.4.11) |
| Focus ring | `#2563eb` (ring) | `#ffffff` (background) | 5.17:1 | 3:1 | Pass | Focus outline (WCAG 1.4.11 / 2.4.7) |
| Focus ring on card | `#2563eb` (ring) | `#ffffff` (card) | 5.17:1 | 3:1 | Pass | Focus outline inside cards |

## Dark theme

| Pair | Foreground | Background | Ratio | Needs | Result | Used for |
| --- | --- | --- | --- | --- | --- | --- |
| Body text | `#fafafa` (foreground) | `#09090b` (background) | 19.06:1 | 4.5:1 | Pass | Page text |
| Card text | `#fafafa` (card-foreground) | `#18181b` (card) | 16.97:1 | 4.5:1 | Pass | Card text |
| Muted text on page | `#a1a1aa` (muted-foreground) | `#09090b` (background) | 7.76:1 | 4.5:1 | Pass | Metadata, hints, timestamps |
| Muted text on card | `#a1a1aa` (muted-foreground) | `#18181b` (card) | 6.91:1 | 4.5:1 | Pass | Card metadata (source, rounds, dates) |
| Muted text on surface | `#a1a1aa` (muted-foreground) | `#131316` (surface) | 7.24:1 | 4.5:1 | Pass | Column counts, sidebar text |
| Muted text on muted | `#a1a1aa` (muted-foreground) | `#27272a` (muted) | 5.81:1 | 4.5:1 | Pass | Text on hovered/selected rows |
| Badge: Your move | `#fde68a` (me-fg) | `#451a03` (me-bg) | 12.03:1 | 4.5:1 | Pass | Ball in court = me |
| Badge: Waiting on them | `#bae6fd` (them-fg) | `#082f49` (them-bg) | 10.46:1 | 4.5:1 | Pass | Ball in court = them |
| Badge: N days quiet / Overdue | `#fecdd3` (stale-fg) | `#4c0519` (stale-bg) | 11.08:1 | 4.5:1 | Pass | Freshness, overdue |
| Badge: On hold | `#ddd6fe` (hold-fg) | `#2e1065` (hold-bg) | 10.97:1 | 4.5:1 | Pass | On hold flag |
| Badge: celebration | `#bbf7d0` (win-fg) | `#052e16` (win-bg) | 12.30:1 | 4.5:1 | Pass | Interviewing/Offer celebration |
| Chip: stage / event type | `#d4d4d8` (chip-fg) | `#27272a` (chip-bg) | 10.08:1 | 4.5:1 | Pass | Stage and event chips |
| Chip: interview format; notices | `#c7d2fe` (notice-fg) | `#1e1b4b` (notice-bg) | 10.72:1 | 4.5:1 | Pass | Format chips, demo banner, backup reminder |
| Primary button | `#18181b` (primary-foreground) | `#fafafa` (primary) | 16.97:1 | 4.5:1 | Pass | Primary actions, status toast |
| Error text | `#f87171` (destructive) | `#09090b` (background) | 7.19:1 | 4.5:1 | Pass | Form errors |
| Brand ³ | `#a5b4fc` (brand) | `#09090b` (background) | 9.98:1 | 4.5:1 | Pass | Wordmark superscript |
| Form control border | `#8b8b94` (input) | `#09090b` (background) | 5.89:1 | 3:1 | Pass | Inputs, selects, switch track (WCAG 1.4.11) |
| Focus ring | `#60a5fa` (ring) | `#09090b` (background) | 7.83:1 | 3:1 | Pass | Focus outline (WCAG 1.4.11 / 2.4.7) |
| Focus ring on card | `#60a5fa` (ring) | `#18181b` (card) | 6.97:1 | 3:1 | Pass | Focus outline inside cards |

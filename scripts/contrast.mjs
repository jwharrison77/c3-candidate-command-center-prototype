// Measures WCAG contrast for the colour tokens in src/app/globals.css and
// writes docs/a11y-contrast.md. Run: npm run contrast
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const css = readFileSync("src/app/globals.css", "utf8");
function block(selector) {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
}
const themes = { Light: block(":root"), Dark: block(".dark") };

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

// [label, foreground token, background token, required ratio, use]
const pairs = [
  ["Body text", "foreground", "background", 4.5, "Page text"],
  ["Text on surface", "foreground", "surface", 4.5, "Board column headings"],
  ["Card text", "card-foreground", "card", 4.5, "Card text"],
  ["Muted text on page", "muted-foreground", "background", 4.5, "Metadata, hints, timestamps"],
  ["Muted text on card", "muted-foreground", "card", 4.5, "Card metadata (source, rounds, dates)"],
  ["Muted text on surface", "muted-foreground", "surface", 4.5, "Column counts, sidebar text"],
  ["Muted text on muted", "muted-foreground", "muted", 4.5, "Text on hovered/selected rows"],
  ["Badge: Your move", "me-fg", "me-bg", 4.5, "Next Move = me"],
  ["Badge: Waiting on them", "them-fg", "them-bg", 4.5, "Next Move = them"],
  ["Badge: No action needed", "none-fg", "none-bg", 4.5, "Next Move = none (closed cards)"],
  ["Badge: N days quiet / Overdue", "stale-fg", "stale-bg", 4.5, "Freshness, overdue"],
  ["Badge: On hold", "hold-fg", "hold-bg", 4.5, "On hold flag"],
  ["Badge: celebration", "win-fg", "win-bg", 4.5, "Interviewing/Offer celebration"],
  ["Chip: stage / event type", "chip-fg", "chip-bg", 4.5, "Stage and event chips"],
  ["Chip: interview format; notices", "notice-fg", "notice-bg", 4.5, "Format chips, demo banner, backup reminder"],
  ["Primary button", "primary-foreground", "primary", 4.5, "Primary actions, status toast"],
  ["Error text", "destructive", "background", 4.5, "Form errors"],
  ["Brand ³", "brand", "card", 4.5, "Wordmark superscript (mobile header)"],
  ["Insight Blue link", "insight", "card", 4.5, "Links and accents in cards"],
  ["Insight Blue on signals", "insight", "signals-bg", 4.5, "Signals panel label"],
  ["Text on signals panel", "foreground", "signals-bg", 4.5, "Signals panel heading"],
  ["Muted on signals panel", "muted-foreground", "signals-bg", 4.5, "Signals panel footnote"],
  ["Positive trend", "up", "card", 4.5, "Metric tile: favourable change"],
  ["Attention trend", "warn", "card", 4.5, "Metric tile: needs attention"],
  ["Rail text", "rail-fg", "rail", 4.5, "Navigation rail, hero band"],
  ["Rail muted text", "rail-muted", "rail", 4.5, "Rail tagline, inactive nav, hero date"],
  ["Rail active item", "rail-fg", "rail-active", 4.5, "Current page in the rail"],
  ["Rail accent", "rail-accent", "rail", 4.5, "Rail current-page marker, hero accent"],
  ["Focus ring in rail", "rail-accent", "rail", 3, "Focus outline on the Midnight rail and hero"],
  ["Primary button on rail", "primary-foreground", "primary", 4.5, "Red button in the hero band"],
  ["Form control border", "input", "background", 3, "Inputs, selects, switch track (WCAG 1.4.11)"],
  ["Focus ring", "ring", "background", 3, "Focus outline (WCAG 1.4.11 / 2.4.7)"],
  ["Focus ring on card", "ring", "card", 3, "Focus outline inside cards"],
  ["Chart: accent mark", "chart-accent", "card", 3, "Bars, lines and the current point in metric charts"],
  ["Chart: good fill", "chart-good", "card", 3, "On track, done (always with an icon and label)"],
  ["Chart: risk fill", "chart-risk", "card", 3, "Past target start, overdue (always with an icon and label)"],
  ["Chart: neutral fill", "chart-neutral", "card", 3, "On hold, due later (always with an icon and label)"],
  ["Chart: label on good", "chart-on-fill", "chart-good", 4.5, "Share printed inside a segment"],
  ["Chart: label on risk", "chart-on-fill", "chart-risk", 4.5, "Share printed inside a segment"],
  ["Chart: label on neutral", "chart-on-fill", "chart-neutral", 4.5, "Share printed inside a segment"],
  ["Chart: label on warn", "chart-on-warn", "chart-warn", 4.5, "Share printed inside a segment"],
];

let fails = 0;
let md = `# Colour contrast (WCAG 2.2 AA)

Measured from the hex tokens in \`src/app/globals.css\` by \`npm run contrast\` (this file is generated).
Text needs **4.5:1** (all badge, chip and muted text here is small, so the normal-text threshold applies);
UI component boundaries and focus indicators need **3:1**.

Every status indicator also carries an icon and a text label, so meaning never depends on colour alone (WCAG 1.4.1).
Automated axe checks (\`tests/e2e/a11y.spec.ts\`) re-verify rendered contrast on every page in both themes.
`;
for (const [theme, t] of Object.entries(themes)) {
  md += `\n## ${theme} theme\n\n| Pair | Foreground | Background | Ratio | Needs | Result | Used for |\n| --- | --- | --- | --- | --- | --- | --- |\n`;
  for (const [label, fg, bg, need, use] of pairs) {
    const r = ratio(t[fg], t[bg]);
    const ok = r >= need;
    if (!ok) fails++;
    md += `| ${label} | \`${t[fg]}\` (${fg}) | \`${t[bg]}\` (${bg}) | ${r.toFixed(2)}:1 | ${need}:1 | ${ok ? "Pass" : "**FAIL**"} | ${use} |\n`;
  }
}
mkdirSync("docs", { recursive: true });
writeFileSync("docs/a11y-contrast.md", md);
console.log(fails ? `${fails} pair(s) fail AA` : "All pairs meet WCAG 2.2 AA");
process.exit(fails ? 1 : 0);

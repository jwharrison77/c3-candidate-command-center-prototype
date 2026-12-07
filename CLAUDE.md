@AGENTS.md

# C³ project rules

Static Next.js export for GitHub Pages. Data lives in the browser through the repository layer in `src/lib/store/`; components never touch storage directly. No server code, no external API calls, no real personal data (seed data is fictional). The one exception is Ask C3: with the person's own Anthropic key (kept in localStorage, never in the backup), it calls the Anthropic API from the browser through `src/lib/ai/client.ts` only. Demo mode and tests never make that call.

## UX and UI standards

These come from the team knowledge base in `../agile-team/knowledge/` (design system, voice and tone, house style). That folder is the source of truth; this section is the summary that applies to this app.

### Visual design

- **Palette:** ADP-inspired, defined as tokens in `src/app/globals.css`: Midnight `#14233D` rail and hero, red `#D0273E` primary actions, Insight Blue for links and focus, and Teal / Amber / Coral for positive / attention / risk. C³ is not affiliated with ADP. Never use ADP names, logos or assets in the product beyond the affiliation note.
- **Type:** Inter. Body text is 16px with 1.5 line height. 14px (`text-sm`) is the smallest size, for metadata only; never use `text-xs` for content. Tabular numbers (`tabular`) for metrics.
- **Spacing and shape:** 4px grid. 8px radius on cards and inputs (`rounded-lg`), fully rounded pills. Give sections room: at least 24px between page sections and 16px inside cards.
- **Targets:** every interactive element is at least 44 × 44 px. The shared `Button` sizes and form controls already meet this, so don't override them smaller.

### Interaction

- Visible focus ring on every interactive element, including on the Midnight rail and hero, where the outline uses `rail-accent`.
- Anything draggable also has a single-pointer alternative (WCAG 2.5.7): board cards have the ⋯ Move To menu, and sortable lists have a row menu. Reuse `SortableList` for any reorderable list instead of ↑/↓ buttons.
- Destructive actions get stronger treatment and consequence text; don't confirm low-risk actions.
- Empty states say what this is, why it's empty, and what to do next.
- Respect `prefers-reduced-motion`.
- Status is never shown by colour alone: pair it with an icon and a text label.

### Copy

- **Title Case** for buttons, menu items, tabs, form labels and status badges ("New Opportunity", "Move to Top", "Waiting on Them"). Short prepositions and articles stay lowercase unless they're first or last. Headings and sentences stay in sentence case.
- No trailing period on labels or short tooltips.
- Toasts and confirmations are short and past tense ("Saved", "Interview removed").
- Errors say what failed and what to do next.
- **No en or em dashes** anywhere in the UI or in docs. Use colons, commas, parentheses or "to" for ranges ("$150k to $190k").
- Plain English, no jargon, and no promises about future features.

### Accessibility floor

WCAG 2.2 AA: 4.5:1 text contrast and 3:1 for UI components; reflow at 320px and 400% zoom; full keyboard access with no traps; semantic HTML first; state changes announced through the live region. After changing colour tokens, run `npm run contrast`, which regenerates `docs/a11y-contrast.md`.

## Before opening a PR

`npm run lint && npm run typecheck && npm test && npm run e2e`. The e2e suite includes axe scans in both themes, layout checks at 320px and 200% zoom, and reduced motion. Regenerate screenshots with `npm run screenshots` when the UI changes visibly.

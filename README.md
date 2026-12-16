# C³: Candidate Command Center

*Your job search, cubed.*

C³ is a candidate-side job search dashboard: pipeline board, Today view, interviews, resume versions, pay comparison, reports, offer and onboarding help, a quick-add command bar, and Ask C3, an optional assistant that uses your own Anthropic API key. Phase 0 is a static site with no server and no accounts.

> **Your data lives only in your browser.** Phase 0 saves everything to this browser's `localStorage` on this device. Nothing is sent anywhere unless you add your own Anthropic API key for Ask C3; then each question sends only the fields its answer needs to Anthropic (see Ask C3 below). Clearing site data, switching browsers, or using a private window means starting empty. Use **Settings → Backup → Export JSON** regularly, and keep the file somewhere safe. Today shows a reminder if you haven't exported in 7 days.

## Using it

- **Today**: metric tiles (active opportunities, interviews this week, response rate, what's waiting on you), **C³ Signals** (the three things most worth your attention, worked out by simple rules from your own data, with no AI), onboarding tasks due soon, the **Pipeline Audit** (it works without an AI key), any reports you've pinned, then interviews this week, "Your move", what's gone quiet, and recent activity.
- **Pipeline**: drag cards between stages, or use **Move to** on any card. With the keyboard, focus a card's drag handle, press Space, use the arrow keys, then press Space again.
- **Quick add**: press `N` or `Ctrl/⌘ K` to add an opportunity, log an event, schedule an interview, or jump to any opportunity. Press `?` for the full list of shortcuts. Single-key shortcuts (`N`, `/`, `?`, `Shift+H`) can be turned off in **Settings → General**.
- **Ask C3**: open it from the header, the command bar or the `/` key, and ask about your pipeline in plain words. Answers cite the records they came from. Anything that would change your data shows up first on an approval card with the before and after. Nothing changes until you press **Apply**, you can **Edit** or **Cancel** first, and **Undo** stays available for 10 seconds after. It needs your own Anthropic API key, added in **Settings → AI** (where you can also pick the model). The key stays in this browser and is never part of a backup. **Settings → AI activity** lists every AI request made from this browser: what you asked, the steps taken, and what you decided.
- **Reports**: six built-in reports (pipeline by stage group, response rate by source and by resume version, average days in each Active stage, interviews per week and offers and outcomes) plus a builder that needs no AI. Every number is worked out in code, and the builder gives the same results as asking Ask C3 for a report. Reports can be pinned to Today.
- **Offers**: before you move an opportunity to Offer Accepted, Closed or Rejected, a pre-check lists anything worth a second look. Offers also get **What Changed?** (a before and after table of the latest comp change, with a plain-language summary from Ask C3), a pay fairness check that uses the **Offer targets** in Settings, and a benefits explainer for pasted benefits text that only repeats numbers found in that text. The pre-check, the table and the fairness check are worked out in code; the summary and the explainer need Ask C3.
- **Onboarding**: moving an opportunity to Offer Accepted asks for a start date and work state, then builds a checklist on the opportunity's **Onboarding** tab, with a progress bar, a countdown and **Mark Signed**. C³ only tracks whether each step is done: notes that look like a Social Security or bank number are turned away.
- **Interview debriefs**: after an interview, a short debrief form uses Ask C3 to draft a thank-you note for each person you met, ready to copy, and proposes a first follow-up on the approval card.
- **Hide comp**: the header toggle or `Shift+H` replaces every compensation value with "Hidden", which helps when screen sharing.
- **Collapsible sidebar**: on desktop, **Collapse Sidebar** at the bottom of the navigation rail shrinks it to icons, which gives the Pipeline board more room. The choice is remembered.
- **Demo mode**: open `?demo=1` or use the switch in Settings to explore fictional data. Demo mode never writes to storage, and Ask C3 and the other AI features use built-in sample answers there, with no key and no network calls.
- **Hiring Team demo**: [/team/](https://jwharrison77.github.io/c3-candidate-command-center-prototype/team/), or **Hiring Team (Demo)** in the sidebar (on phones, Settings). A preview of C³ for an internal HR or recruiting team: a hiring dashboard (what needs attention, metrics by month, quarter and year, hiring needs, trends and a compliance calendar), requisitions with their own candidate pipelines (hiring someone starts their onboarding), onboarding checklists that differ for employees and contractors and follow each work state's rules (with the official source for each), and a view per role (HR Admin, Recruiter, Hiring Manager and IT). It uses a fictional company, keeps changes for the current tab only, and never touches your job search data. See the [product brief](docs/hiring-team-brief.md). Code lives in `src/lib/team/`, `src/components/team/` and the `team-*` views.

## Local development

Requires Node 22+.

```bash
npm install
npm run dev          # http://localhost:3000
npm run build        # static export to out/
npm test             # unit tests (vitest)
npm run e2e          # build, then Playwright end-to-end + axe accessibility tests
npm run lint
npm run typecheck
npm run contrast     # re-measure colour tokens, regenerate docs/a11y-contrast.md
npm run screenshots  # regenerate docs/screenshots/ after visible UI changes
```

The first Playwright run needs a browser: `npx playwright install chromium`.

To preview the GitHub Pages build locally with its sub-path:

```bash
NEXT_PUBLIC_BASE_PATH=/c3-candidate-command-center-prototype npm run build
node scripts/serve-out.mjs 4321 /c3-candidate-command-center-prototype
# open http://localhost:4321/c3-candidate-command-center-prototype/
```

## Deploying to GitHub Pages

1. In the repository, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Push to `main`. The workflow in `.github/workflows/deploy.yml` lints, runs unit tests, builds with `NEXT_PUBLIC_BASE_PATH=/c3-candidate-command-center-prototype`, and deploys `out/`.
3. The site is served at `https://jwharrison77.github.io/c3-candidate-command-center-prototype/`.

Pull requests run the full test suite, including Playwright and axe, from `.github/workflows/ci.yml`.

## How it's built

- Next.js 16 (App Router) with `output: 'export'`, TypeScript strict, Tailwind CSS v4, shadcn/ui on Radix, dnd-kit, cmdk, zod, date-fns, Recharts, and the Anthropic SDK for Ask C3.
- `src/lib/schema.ts`: data model and zod schemas. Everything is one versioned document (`schemaVersion: 2`), validated on load and on import. Version 2 added onboarding tasks and a saved history of each opportunity's comp. Version 1 backups still load: they're brought up to version 2 in memory with nothing dropped, and saved as version 2 at the next change.
- `src/lib/store/`: the repository layer. Components never touch storage directly. `storage.ts` is the only module that uses Web Storage, so Phase 1 can replace it with Supabase.
- `src/lib/merge.ts`: merge import. **Settings → Import JSON → Add to My Data** adds records from a backup or a lighter "additions" file (`kind: "c3-additions"`: short refs instead of ids, events and interviews nested under their opportunity). Matching opportunities (same company and role), contacts (same email, or name and company) and resume versions (same name) are reused, so repeating an import adds nothing twice. Existing details are kept; only blank fields are filled in. **Replace All Data** restores a full backup.
- `src/lib/ai-prompt.ts`: **Settings → Add with AI → Copy AI Prompt** copies a prompt for the AI assistant you already use. It includes your stage ids and the company and role of each tracked opportunity, and asks for an additions file. C³ sends nothing: the prompt only goes where you paste it. A unit test imports the prompt's own example, so the prompt and the format can't drift apart.
- `src/lib/pay.ts`: **Compare Pay** (the Pay page). It turns a salary, hourly rate or contract total into a comparable yearly value before income tax, counting days off and which are paid, overtime (exempt or not), bonus, retirement match, employer-paid benefits, health coverage you'd buy yourself, and the extra self-employment tax of 1099 or C2C work. Each opportunity is compared with your current pay. "If the details turn out different" shows the same pay as W-2 with or without benefits and as 1099, and "Pay needed to match" solves for the rate that equals your current pay. Every default is shown as an assumption. Market ranges and state income tax aren't built in: **Ask AI About This Offer** copies a prompt with the numbers for the AI assistant you use (`src/lib/pay-prompt.ts`).
- `src/lib/ai/`: Ask C3. `client.ts` is the only module that calls a model, straight from the browser with your own key (GitHub Pages can't hold a secret). `minimize.ts` builds what the model sees field by field: never contact emails, the key or the raw backup, and no comp when Hide Comp is on. `tools/` holds the read tools, the write tools that go through the approval card, and `build_report`. `demo-fixtures.ts` answers in demo mode and in tests, so neither makes a network call.
- `src/lib/reports/builtin.ts`: the six built-in reports, computed in code and drawn with the same view as reports from Ask C3.
- `src/lib/precheck.ts`, `src/lib/offers.ts` and `src/lib/onboarding/`: the pre-check warnings, offer comparisons, and the onboarding checklist with each state's withholding form and tax notes. `onboarding/sensitive.ts` is the guard that keeps Social Security and bank numbers out.
- If stored data fails validation, C³ shows a recovery screen, offers a download of the raw value, and never overwrites it.
- Accessibility targets WCAG 2.2 AA. See `docs/a11y-contrast.md` and `tests/e2e/`.

## Design

The visual design is a reimagined enterprise HCM look inspired by ADP's Workforce Now and Lyric: a Midnight navigation rail, a strong red for primary actions, Insight Blue for interaction and focus, and Teal / Amber / Coral for positive, attention and risk states, set in Inter with tabular numbers for metrics. C³ is a personal project and is **not affiliated with or endorsed by ADP**. No ADP logos or assets are used; the only mention of ADP in the app is the affiliation note in the navigation rail.

## Privacy

Don't commit real job search data. `*.local.json` and `/data/private/` are git-ignored for exported backups. All demo companies and people are fictional.

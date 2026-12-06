# C³: Candidate Command Center

*Your job search, cubed.*

C³ is a candidate-side job search dashboard: pipeline board, Today view, interviews, resume versions, and a quick-add command bar. Phase 0 is a static site with no server and no accounts.

> **Your data lives only in your browser.** Phase 0 saves everything to this browser's `localStorage` on this device. Nothing is sent anywhere. Clearing site data, switching browsers, or using a private window means starting empty. Use **Settings → Backup → Export JSON** regularly, and keep the file somewhere safe. Today shows a reminder if you haven't exported in 7 days.

## Using it

- **Today**: metric tiles (active opportunities, interviews this week, response rate, what's waiting on you), **C³ Signals** (the three things most worth your attention, worked out by simple rules from your own data, with no AI), then interviews this week, "Your move", what's gone quiet, and recent activity.
- **Pipeline**: drag cards between stages, or use **Move to** on any card. With the keyboard, focus a card's drag handle, press Space, use the arrow keys, then press Space again.
- **Quick add**: press `N` or `Ctrl/⌘ K` to add an opportunity, log an event, schedule an interview, or jump to any opportunity.
- **Hide comp**: the header toggle or `Shift+H` replaces every compensation value with "Hidden", which helps when screen sharing.
- **Collapsible sidebar**: on desktop, **Collapse Sidebar** at the bottom of the navigation rail shrinks it to icons, which gives the Pipeline board more room. The choice is remembered.
- **Demo mode**: open `?demo=1` or use the switch in Settings to explore fictional data. Demo mode never writes to storage.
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

- Next.js 16 (App Router) with `output: 'export'`, TypeScript strict, Tailwind CSS v4, shadcn/ui on Radix, dnd-kit, cmdk, zod, date-fns.
- `src/lib/schema.ts`: data model and zod schemas. Everything is one versioned document (`schemaVersion: 1`), validated on load and on import.
- `src/lib/store/`: the repository layer. Components never touch storage directly. `storage.ts` is the only module that uses Web Storage, so Phase 1 can replace it with Supabase.
- `src/lib/merge.ts`: merge import. **Settings → Import JSON → Add to My Data** adds records from a backup or a lighter "additions" file (`kind: "c3-additions"`: short refs instead of ids, events and interviews nested under their opportunity). Matching opportunities (same company and role), contacts (same email, or name and company) and resume versions (same name) are reused, so repeating an import adds nothing twice. Existing details are kept; only blank fields are filled in. **Replace All Data** restores a full backup.
- `src/lib/ai-prompt.ts`: **Settings → Add with AI → Copy AI Prompt** copies a prompt for the AI assistant you already use. It includes your stage ids and the company and role of each tracked opportunity, and asks for an additions file. C³ sends nothing: the prompt only goes where you paste it. A unit test imports the prompt's own example, so the prompt and the format can't drift apart.
- `src/lib/pay.ts`: **Compare Pay** (the Pay page). It turns a salary, hourly rate or contract total into a comparable yearly value before income tax, counting days off and which are paid, overtime (exempt or not), bonus, retirement match, employer-paid benefits, health coverage you'd buy yourself, and the extra self-employment tax of 1099 or C2C work. Each opportunity is compared with your current pay. "If the details turn out different" shows the same pay as W-2 with or without benefits and as 1099, and "Pay needed to match" solves for the rate that equals your current pay. Every default is shown as an assumption. Market ranges and state income tax aren't built in: **Ask AI About This Offer** copies a prompt with the numbers for the AI assistant you use (`src/lib/pay-prompt.ts`).
- If stored data fails validation, C³ shows a recovery screen, offers a download of the raw value, and never overwrites it.
- Accessibility targets WCAG 2.2 AA. See `docs/a11y-contrast.md` and `tests/e2e/`.

## Design

The visual design is a reimagined enterprise HCM look inspired by ADP's Workforce Now and Lyric: a Midnight navigation rail, a strong red for primary actions, Insight Blue for interaction and focus, and Teal / Amber / Coral for positive, attention and risk states, set in Inter with tabular numbers for metrics. C³ is a personal project and is **not affiliated with or endorsed by ADP**. No ADP logos or assets are used; the only mention of ADP in the app is the affiliation note in the navigation rail.

## Privacy

Don't commit real job search data. `*.local.json` and `/data/private/` are git-ignored for exported backups. All demo companies and people are fictional.

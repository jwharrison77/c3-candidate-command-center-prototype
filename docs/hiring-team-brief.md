# Product brief: C³ Hiring Team

A one-page brief for the Hiring Team workspace, a prototype of C³ for an internal HR or recruiting team. Try it at [/team/](https://jwharrison77.github.io/c3-candidate-command-center-prototype/team/) (fictional data).

## Problem

At a mid-size employer, the people who hire and onboard track their work across an applicant tracking system, an HR system, payroll, spreadsheets and email. Three things slip as a result:

1. **Compliance deadlines.** Form I-9 has to be verified within 3 business days of a new employee's start. A missed deadline is a finding in an audit, and the risk grows with every hire.
2. **New hire experience.** Equipment, accounts and first-week plans depend on four teams (HR, the manager, IT and finance), and nobody sees the whole checklist.
3. **Hiring needs.** Leaders ask "which roles are at risk of missing their start date?" and the answer takes a spreadsheet.

## Who it's for

| Person | Needs to know |
| --- | --- |
| HR or recruiting admin (primary) | What's overdue or due this week, and which of those carry a legal deadline |
| Recruiter | Which requisitions are at risk, and where each pipeline stands |
| Hiring manager | Their new hire's checklist, and the check-ins they own |
| HR leader | Trends: hires, time to fill and offer acceptance, by month, quarter and year |

## What the prototype does

- **Needs attention:** one list, most urgent first, combining onboarding tasks and team compliance dates. Overdue items with a legal deadline are marked Compliance.
- **Metrics by period:** hires and average days to fill for this month, 3 months or 12 months, each compared with the period before. Also open positions, offer acceptance, people starting in 14 days, and overdue items.
- **Hiring needs:** open requisitions ranked by risk. "At risk" means the target start is within 3 weeks with no offer out. "Past target start" means it's already late.
- **Requisitions with their own pipelines:** each requisition has an Applied, Screening, Interviewing and Offer board. Cards show time in stage and are marked Stalled after 10 days without movement. A Move To menu changes the stage without dragging. Moving someone to Hired asks for a start date, creates their onboarding checklist, fills an opening, and marks the requisition filled at headcount. The dashboard funnel and At Risk ratings are counted from these candidates.
- **Onboarding:** a checklist per new hire, from signed offer to the 90-day review, with deadlines calculated from the start date. **Employees and contractors get different checklists**:
  - Employees: Form I-9 (Section 1 by day 1, Section 2 within 3 business days), Form W-4, state forms, benefits, and the state new-hire report.
  - Contractors: a worker classification review, Form W-9 for 1099-NEC reporting, a contract and insurance, and access with an end date. No I-9 or W-4.
- **Rules per state:** each requisition and hire has a work state (for remote roles, where the person works), and the checklist follows that state's rules: the state withholding form (or none, in Texas), the new-hire report window (14 days in Massachusetts, 20 in the others), contractor reporting, and required harassment prevention training in California, Illinois and New York. Every state task shows the official source and the date it was checked. The demo covers six states.
- **A view per role:** switch between HR Admin, Recruiter, Hiring Manager and IT to see what each person would see. Recruiters get their own requisitions and a list of stalled candidates. Hiring managers see their requisitions read only and their new hires' checklists, and can check off only the tasks they own. IT sees equipment and access tasks for every new hire. Pages a role doesn't use are left out of its navigation.
- **Compliance calendar:** team-wide dates like the quarterly I-9 self-audit, W-2 and 1099-NEC deadlines, and the EEO-1 report.

## How we'd measure success

| Goal | Metric | Target for a pilot |
| --- | --- | --- |
| Fewer compliance misses | I-9s verified within 3 business days | 100% |
| Faster time to productive | New hires with equipment and accounts ready on day 1 | 95% |
| Better planning | Requisitions flagged at risk at least 3 weeks before the target start | 90% |
| Adoption | Admins who open the dashboard on 4 or more days a week | 80% |

## Prioritization

Built first, because it carries the most risk or the most daily use:

1. The attention list, so nothing legal slips (highest risk if missed).
2. Onboarding checklists split by worker type (the most cross-team handoffs).
3. Metrics and hiring needs (weekly and monthly planning).

Deliberately left out of the prototype, with reasons:

- **Sign-in, enforced permissions and audit logs.** The prototype previews role-based views, but anyone can switch roles, and the limits are applied in the browser only. Production needs sign-in, permissions checked on the server, and a log of who changed what. The prototype keeps fictional data in one browser tab.
- **Integrations with the ATS, HR system and payroll.** In production, requisitions, hires and pipeline counts would sync from those systems instead of being entered twice.
- **Full applicant tracking.** The pipelines track stage and time in stage only: no resumes, interview feedback or scorecards. In production those would stay in the ATS, and the pipeline would sync from it.

## Risks and how the design handles them

- **Legal accuracy.** Federal I-9 timing is stable, but state rules vary and change. The prototype shows the source and checked date on every state rule, and flags due dates that are its own suggestion because the state sets no fixed deadline. A production version would cover every state, with rules maintained by the vendor, reviewed by counsel, and rechecked on a schedule.
- **Sensitive data.** New hire records hold personal and immigration information. Production would need role-based access, encryption and retention rules. The prototype uses only invented people.
- **Accessibility.** Every status pairs an icon with words, every target is at least 44 pixels, charts have a table view, and the pages are tested with axe in light and dark themes and at 320 pixels wide.

## Next steps

1. Monthly and yearly reports for HR leaders, exportable for audits.

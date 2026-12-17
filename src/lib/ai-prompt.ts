import { addDays, format } from "date-fns";
import { localInputToIsoWithOffset, toDateInputValue } from "@/lib/derive";
import { ADDITIONS_KIND, ADDITIONS_VERSION, type Additions } from "@/lib/merge";
import {
  BALL_IN_COURT,
  CLOSED_REASONS,
  CONTACT_TYPES,
  EMPLOYMENT_TYPES,
  OVERTIME_RULES,
  EVENT_TYPES,
  INTERVIEW_FORMATS,
  RATE_TYPES,
  ROUND_STATUSES,
  SOURCES,
  STAGE_IDS,
  WORK_MODES,
  type C3Document,
} from "@/lib/schema";

/**
 * Builds a prompt the person pastes into the AI assistant they already use,
 * together with emails, messages or documents. The assistant replies with an
 * additions file (see merge.ts) that Settings → Import adds to their data.
 * C3 itself never sends anything anywhere.
 *
 * The prompt includes the person's stage ids and the company and role of each
 * tracked opportunity, so the assistant can match existing records exactly.
 */

const list = (values: readonly string[]) => values.join(", ");

function offsetLabel(now: Date): string {
  const min = -now.getTimezoneOffset();
  const sign = min >= 0 ? "+" : "-";
  const abs = Math.abs(min);
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}

/** A small, fictional, valid example that uses the person's own stage ids. */
export function buildExample(doc: C3Document, now: Date): Additions {
  const stages = doc.workspace.stageConfig.stages;
  const has = (id: string) => stages.some((s) => s.id === id);
  const stageId = has(STAGE_IDS.interviewing)
    ? STAGE_IDS.interviewing
    : (stages.find((s) => s.group === "active")?.id ?? stages[0].id);
  const day = (offset: number) => toDateInputValue(addDays(now, offset));
  const at = (offset: number, hm: string) => localInputToIsoWithOffset(`${day(offset)}T${hm}`);
  return {
    schemaVersion: ADDITIONS_VERSION,
    kind: ADDITIONS_KIND,
    contacts: [
      {
        ref: "c1",
        name: "Riley Example",
        title: "Technical Recruiter",
        company: "Example Staffing",
        type: "recruiter",
        email: "riley@example.com",
      },
    ],
    resumeVersions: [{ ref: "r1", name: "PM: Example Co", focus: "Platform and integrations", createdDate: day(-2) }],
    opportunities: [
      {
        company: "Example Co",
        roleTitle: "Senior Product Manager",
        stageId,
        source: "LinkedIn",
        location: "Atlanta, GA",
        workMode: "Hybrid",
        ballInCourt: "me",
        nextAction: "Prepare for the hiring manager interview",
        nextActionDue: day(2),
        onHold: false,
        comp: { rateType: "hourly", baseMin: 70, baseMax: 75, source: "Recruiter email", employmentType: "w2", benefitsOffered: false },
        notes: "12 month contract through Example Staffing.",
        contactRefs: ["c1"],
        resumeRef: "r1",
        interviewRounds: [
          { name: "Screening", status: "done" },
          { name: "Hiring Manager", status: "upcoming" },
        ],
        events: [
          { type: "outreach", channel: "LinkedIn", date: at(-2, "09:15"), summary: "Riley reached out about the role" },
          { type: "screen", channel: "Phone", date: at(-1, "14:00"), summary: "Recruiter screen with Riley" },
        ],
        interviews: [
          {
            round: "Hiring Manager",
            start: at(3, "10:00"),
            durationMinutes: 60,
            format: "Zoom",
            interviewers: ["Hiring manager (name not given yet)"],
          },
        ],
      },
    ],
  };
}

export function buildAiPrompt(doc: C3Document, now: Date = new Date()): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const stages = doc.workspace.stageConfig.stages
    .map((s) => `- ${s.id}: ${s.name} (${s.group}${s.hidden ? ", hidden" : ""})`)
    .join("\n");
  const tracked = doc.opportunities.length
    ? doc.opportunities.map((o) => `- company: "${o.company}", roleTitle: "${o.roleTitle}"`).join("\n")
    : "- None yet";

  return `You're helping me add job search records to C3, my job search tracker. Read everything I paste after this prompt (emails, LinkedIn messages, calendar invites, notes or documents) and turn it into one JSON object in the format below. Reply with only the JSON in a single code block.

Today is ${format(now, "EEEE, MMMM d, yyyy")}. My time zone is ${zone} (UTC offset ${offsetLabel(now)} today). Use it for any time that has no zone.

## Rules
1. Only include facts that appear in what I paste. Don't guess. Leave out any field you don't know.
2. Record each opportunity once. If it's one I already track (listed below), use exactly the same company and roleTitle, including any text in parentheses, so C3 adds the new activity to it instead of creating a duplicate.
3. Put each message, call or update in "events", oldest first, with a one sentence summary. Use the time it happened as the date.
4. Put past and scheduled interviews in "interviews" with the full date, time and UTC offset. "round" must match one of the opportunity's interviewRounds names.
5. ballInCourt is the Next Move: "me" (Your Move) when I need to act next, "them" (Waiting on Them) when I'm waiting, and "none" (No Action Needed) when nothing is pending, usually because it's rejected or closed.
6. Never include passwords, ID numbers, dates of birth, home addresses or similar sensitive details.
7. Dates use ISO 8601: "2026-12-04" for a day, "2026-12-04T14:30:00-05:00" for a moment.
8. Use short refs ("c1", "r1") to link opportunities to contacts and resume versions. Don't invent ids.
9. If the text mentions a separate lead worth tracking (a company or person to look into), you may add it as its own opportunity in a prospecting stage.

## My stages (use the id as stageId)
${stages}

## Opportunities I already track
${tracked}

## Allowed values
- source: ${list(SOURCES)}
- workMode: ${list(WORK_MODES)}
- ballInCourt (Next Move): ${list(BALL_IN_COURT)}
- closedReason (only when stageId is "${STAGE_IDS.closed}"): ${list(CLOSED_REASONS)}
- event type: ${list(EVENT_TYPES)}
- interview format: ${list(INTERVIEW_FORMATS)} (use Zoom for any video call)
- contact type: ${list(CONTACT_TYPES)}
- comp rateType: ${list(RATE_TYPES)}. baseMin and baseMax are plain numbers: yearly pay for salary, per hour for hourly. Other comp fields (bonus, equity, benefitsNotes, pto, postedRange, source) are short text.
- comp pay details, only when stated: employmentType (${list(EMPLOYMENT_TYPES)}), exempt (true when there's no overtime pay), overtimeRule (${list(OVERTIME_RULES)}: weekly is over 40 hours a week, daily-8 adds over 8 hours a day, california adds double time over 12 a day, california-4x10 is a California 10 hour day schedule, daily-12 adds over 12 hours a day), benefitsOffered (true or false), and plain numbers hoursPerWeek, daysPerWeek (whole number of workdays), paidHolidays, paidTimeOffDays, benefitsValue (what the employer pays toward benefits per year), retirementMatchPercent, bonusTargetPercent, contractMonths (length of a contract).
- round status: ${list(ROUND_STATUSES)}

## Format
Required: schemaVersion, kind, and for each opportunity company, roleTitle and stageId. Everything else is optional. Other optional opportunity fields: atsName, jobUrl, onHoldResumeDate. Optional contact fields: linkedinUrl, and links (an object with any of github, portfolio, other). Optional interview fields: prepNotes, outcome. Use no fields beyond these.

Example (fictional):
\`\`\`json
${JSON.stringify(buildExample(doc, now), null, 2)}
\`\`\`

Now read what I paste next and reply with the JSON.`;
}

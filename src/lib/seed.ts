import { addDays, addMinutes, nextMonday, setHours, setMinutes, startOfDay } from "date-fns";
import { generateChecklist } from "@/lib/onboarding/checklist";
import { localInputToIsoWithOffset, toDateInputValue, toDateTimeInputValue } from "@/lib/derive";
import {
  DEFAULT_ROUND_NAMES,
  DEFAULT_STAGES,
  SCHEMA_VERSION,
  STAGE_IDS,
  type C3Document,
  type C3Event,
  type CompPackage,
  type Contact,
  type EventType,
  type Interview,
  type InterviewRound,
  type Opportunity,
  type ResumeVersion,
} from "@/lib/schema";

/**
 * Fictional demo dataset. Every company and person here is invented. Dates are
 * computed relative to `now` so the demo always has upcoming interviews and
 * fresh activity. Ids are deterministic so "Reset demo" restores it exactly.
 */

let counter = 0;
function sid(): string {
  counter += 1;
  return `00000000-0000-4000-8000-${counter.toString(16).padStart(12, "0")}`;
}

export function buildSeed(now: Date = new Date()): C3Document {
  counter = 0;
  const iso = (d: Date) => d.toISOString();
  const daysAgo = (n: number, hour = 10) => setMinutes(setHours(addDays(now, -n), hour), 0);
  const dateOnly = (offsetDays: number) => toDateInputValue(addDays(now, offsetDays));
  const createdAt = iso(addDays(now, -40));

  const rounds = (doneCount: number, names: string[] = DEFAULT_ROUND_NAMES): InterviewRound[] =>
    names.map((name, i) => ({
      id: sid(),
      name,
      status: i < doneCount ? "done" : "upcoming",
    }));

  const workspace: C3Document["workspace"] = {
    id: sid(),
    createdAt,
    updatedAt: createdAt,
    type: "candidate",
    name: "Demo job search",
    stageConfig: { stages: DEFAULT_STAGES.map((s) => ({ ...s })) },
    // Hide comp is on by default in demo mode.
    settings: {
      hideComp: true,
      staleAfterDays: 5,
      defaultRounds: [...DEFAULT_ROUND_NAMES],
      pay: {
        current: { rateType: "salary", amount: 168000, label: "Current role", employmentType: "w2", paidHolidays: 10, paidTimeOffDays: 15, benefitsValue: 9500, retirementMatchPercent: 4 },
        daysOffPerYear: 22,
        healthCoverageCost: 7800,
        homeLocation: "Denver, CO",
        targetBase: 200000,
        walkAwayBase: 180000,
      },
    },
  };

  const resume = (name: string, focus: string, createdDaysAgo: number): ResumeVersion => ({
    id: sid(),
    createdAt,
    updatedAt: createdAt,
    name,
    focus,
    createdDate: dateOnly(-createdDaysAgo),
  });
  const rPlatform = resume("PM: Platform and Data", "B2B platforms, APIs, data products", 45);
  const rGrowth = resume("PM: Consumer Growth", "Activation, retention, experimentation", 38);
  const rLeader = resume("Product Leadership", "Director-level scope, team building", 20);
  const resumeVersions = [rPlatform, rGrowth, rLeader];

  const contact = (c: Omit<Contact, "id" | "createdAt" | "updatedAt">): Contact => ({
    id: sid(),
    createdAt,
    updatedAt: createdAt,
    ...c,
  });
  const dana = contact({ name: "Dana Whitlock", title: "Senior Technical Recruiter", company: "Quillfeather Health", type: "recruiter", email: "dana.whitlock@example.com" });
  const marcus = contact({ name: "Marcus Oyelaran", title: "VP Product", company: "Halcyon Grove Media", type: "hiring_manager", email: "marcus@example.com" });
  const sofia = contact({ name: "Sofia Brennick", title: "Talent Partner", company: "Vantafield Security", type: "recruiter", email: "sofia.b@example.com" });
  const theo = contact({ name: "Theo Calloway", title: "Staff Engineer", company: "Saltmeadow Bio", type: "referrer" });
  const imani = contact({ name: "Imani Rusk", title: "Director of Operations Product", company: "Ironleaf Logistics", type: "interviewer" });
  const jonah = contact({ name: "Jonah Pell", title: "Recruiting Lead", company: "Tidewater Robotics", type: "recruiter", email: "jonah.pell@example.com" });
  const contacts = [dana, marcus, sofia, theo, imani, jonah];

  const opportunities: Opportunity[] = [];
  const events: C3Event[] = [];
  const interviews: Interview[] = [];

  const opp = (
    o: Pick<Opportunity, "company" | "roleTitle" | "stageId" | "source" | "ballInCourt"> &
      Partial<Opportunity> & { updatedDaysAgo?: number },
  ): Opportunity => {
    const { updatedDaysAgo = 1, ...rest } = o;
    const record: Opportunity = {
      id: sid(),
      createdAt,
      updatedAt: iso(daysAgo(updatedDaysAgo)),
      onHold: false,
      contactIds: [],
      interviewRounds: rounds(0),
      ...rest,
    };
    opportunities.push(record);
    return record;
  };

  const ev = (o: Opportunity, type: EventType, ago: number, summary: string, channel = "Email") => {
    events.push({
      id: sid(),
      createdAt: iso(daysAgo(ago)),
      updatedAt: iso(daysAgo(ago)),
      opportunityId: o.id,
      type,
      channel,
      date: iso(daysAgo(ago, 9 + (ago % 7))),
      summary,
    });
  };

  const at = (dayOffset: number, hour: number, minute = 0) =>
    localInputToIsoWithOffset(
      toDateTimeInputValue(setMinutes(setHours(addDays(startOfDay(now), dayOffset), hour), minute)),
    );

  const interview = (
    o: Opportunity,
    start: string,
    roundIndex: number,
    format: Interview["format"],
    interviewers: string[],
    prepNotes?: string,
    outcome?: string,
  ) => {
    interviews.push({
      id: sid(),
      createdAt,
      updatedAt: createdAt,
      opportunityId: o.id,
      roundId: o.interviewRounds[roundIndex]?.id,
      start,
      durationMinutes: 45,
      format,
      interviewers,
      prepNotes,
      outcome,
    });
  };

  const comp = (c: CompPackage) => c;

  // --- Prospecting ----------------------------------------------------------
  const bramble = opp({ company: "Bramblecrest Labs", roleTitle: "Senior Product Manager, Developer Tools", stageId: STAGE_IDS.watching, source: "LinkedIn", ballInCourt: "me", location: "Denver, CO", workMode: "Hybrid", notes: "Waiting for the role to be re-posted after their reorg.", updatedDaysAgo: 2 });
  ev(bramble, "note", 2, "Saved posting; team page mentions a new platform group.", "LinkedIn");

  const saltmeadow = opp({ company: "Saltmeadow Bio", roleTitle: "Product Lead, Data Platform", stageId: STAGE_IDS.toApply, source: "Referral", ballInCourt: "me", nextAction: "Ask Theo for a warm intro", nextActionDue: dateOnly(0), contactIds: [theo.id], resumeVersionId: rPlatform.id, workMode: "Remote", comp: comp({ rateType: "salary", postedRange: "$158k to $176k", source: "Job posting" }) });
  ev(saltmeadow, "note", 1, "Theo offered to refer me once I tailor the resume.", "Text");

  // --- Active ---------------------------------------------------------------
  const copperpine = opp({ company: "Copperpine Software", roleTitle: "Group Product Manager", stageId: STAGE_IDS.contacted, source: "LinkedIn", ballInCourt: "them", updatedDaysAgo: 8, workMode: "Remote" });
  ev(copperpine, "outreach", 8, "Messaged the hiring manager about the GPM opening.", "LinkedIn");

  const pebblewise = opp({ company: "Pebblewise Education", roleTitle: "Senior Product Manager, Learning", stageId: STAGE_IDS.applied, source: "ATS", atsName: "Greenhouse", ballInCourt: "them", resumeVersionId: rGrowth.id, location: "Austin, TX", workMode: "Hybrid", updatedDaysAgo: 3 });
  ev(pebblewise, "applied", 3, "Applied through the careers site.", "ATS");

  const driftglass = opp({ company: "Driftglass Cloud", roleTitle: "Principal Product Manager", stageId: STAGE_IDS.applied, source: "ATS", atsName: "Lever", ballInCourt: "them", resumeVersionId: rPlatform.id, workMode: "Remote", updatedDaysAgo: 12, comp: comp({ rateType: "salary", baseMin: 212000, baseMax: 238000, source: "Job posting" }) });
  ev(driftglass, "applied", 12, "Applied with the platform resume.", "ATS");

  const fernhollow = opp({ company: "Fernhollow Retail", roleTitle: "Senior PM, Checkout", stageId: STAGE_IDS.applied, source: "Direct", ballInCourt: "them", onHold: true, onHoldResumeDate: dateOnly(14), resumeVersionId: rGrowth.id, notes: "Recruiter said hiring is paused until after the holidays.", updatedDaysAgo: 4 });
  ev(fernhollow, "applied", 10, "Applied directly via the careers page.", "Website");
  ev(fernhollow, "email", 4, "Recruiter: req is on hold until January.", "Email");

  const tidewater = opp({ company: "Tidewater Robotics", roleTitle: "Product Manager, Robotics Platform", stageId: STAGE_IDS.screening, source: "Email", ballInCourt: "me", nextAction: "Send portfolio link before the screen", nextActionDue: dateOnly(-1), contactIds: [jonah.id], resumeVersionId: rPlatform.id, location: "Pittsburgh, PA", workMode: "Onsite" });
  ev(tidewater, "outreach", 4, "Jonah reached out about the platform PM role.", "Email");
  ev(tidewater, "email", 2, "Jonah asked for a portfolio link ahead of the screen.", "Email");
  interview(tidewater, at(6, 13, 30), 0, "Phone", ["Jonah Pell"], "Have two robotics-adjacent stories ready.");

  const marigold = opp({ company: "Marigold Fintech", roleTitle: "Senior PM, Payments", stageId: STAGE_IDS.screening, source: "Referral", ballInCourt: "them", resumeVersionId: rPlatform.id, workMode: "Hybrid", location: "Chicago, IL", updatedDaysAgo: 6, comp: comp({ rateType: "salary", baseMin: 174000, baseMax: 174000, bonus: "10% target", source: "Recruiter", employmentType: "w2", bonusTargetPercent: 10, retirementMatchPercent: 4, benefitsValue: 9000 }) });
  ev(marigold, "screen", 6, "Recruiter screen went well; waiting on next steps.", "Phone");
  ev(marigold, "comp_mentioned", 6, "Recruiter shared base for the level.", "Phone");

  const quillfeather = opp({ company: "Quillfeather Health", roleTitle: "Lead PM, Patient Experience", stageId: STAGE_IDS.interviewing, source: "LinkedIn", ballInCourt: "them", contactIds: [dana.id], resumeVersionId: rGrowth.id, interviewRounds: rounds(1), workMode: "Remote", comp: comp({ rateType: "salary", baseMin: 163000, baseMax: 181000, postedRange: "$150k to $190k", equity: "RSUs, details at offer", benefitsNotes: "HSA match, 401k 4%", pto: "Flexible", source: "Recruiter" }) });
  ev(quillfeather, "applied", 14, "Applied on LinkedIn.", "LinkedIn");
  ev(quillfeather, "screen", 9, "Screen with Dana: strong match on patient-facing work.", "Phone");
  ev(quillfeather, "interview", 5, "Round 1 complete.", "Zoom");
  ev(quillfeather, "email", 2, "Dana confirmed the hiring manager round.", "Email");
  interview(quillfeather, at(-5, 11), 0, "Zoom", ["Dana Whitlock"], undefined, "Advanced to the hiring manager round.");
  {
    const soon = addMinutes(now, 150);
    const rounded = setMinutes(soon, Math.ceil(soon.getMinutes() / 15) * 15);
    interview(quillfeather, localInputToIsoWithOffset(toDateTimeInputValue(rounded)), 1, "Zoom", ["Avery Lindqvist", "Dana Whitlock"], "Walk through the intake redesign case study. Ask about the roadmap for caregivers.");
  }

  const ironleaf = opp({ company: "Ironleaf Logistics", roleTitle: "Senior PM, Fleet Operations", stageId: STAGE_IDS.interviewing, source: "ATS", atsName: "Workday", ballInCourt: "me", nextAction: "Send thank-you note to Imani", nextActionDue: dateOnly(0), contactIds: [imani.id], resumeVersionId: rPlatform.id, interviewRounds: rounds(1), location: "Columbus, OH", workMode: "Hybrid", comp: comp({ rateType: "salary", postedRange: "$145k to $170k", source: "Job posting" }) });
  ev(ironleaf, "applied", 16, "Applied through Workday.", "ATS");
  ev(ironleaf, "interview", 1, "Panel with Imani and two engineers.", "Onsite");
  interview(ironleaf, at(2, 14), 2, "Onsite", ["Imani Rusk", "Ravi Okonkwo"], "Bring the routing metrics one-pager.");

  const halcyon = opp({ company: "Halcyon Grove Media", roleTitle: "Director of Product", stageId: STAGE_IDS.interviewing, source: "Referral", ballInCourt: "them", contactIds: [marcus.id], resumeVersionId: rLeader.id, interviewRounds: rounds(2), workMode: "Remote", comp: comp({ rateType: "salary", baseMin: 196000, baseMax: 224000, bonus: "15% target", equity: "0.05% over 4 years", source: "Recruiter" }) });
  ev(halcyon, "outreach", 18, "Marcus reached out after a mutual intro.", "Email");
  ev(halcyon, "interview", 3, "Hiring manager round with Marcus.", "Zoom");
  interview(halcyon, at(-3, 15), 1, "Zoom", ["Marcus Oyelaran"], undefined, "Positive; moved to final.");
  interview(halcyon, at(1, 10), 2, "Zoom", ["Marcus Oyelaran", "Lena Fairbanks", "Omar Castellano"], "Final panel: vision presentation, 20 minutes plus Q&A.");

  const stonebridge = opp({ company: "Stonebridge Climate", roleTitle: "Senior PM, Carbon Data", stageId: STAGE_IDS.interviewing, source: "LinkedIn", ballInCourt: "them", resumeVersionId: rPlatform.id, interviewRounds: rounds(1), workMode: "Remote" });
  ev(stonebridge, "screen", 7, "Recruiter screen, moved to take-home.", "Phone");
  ev(stonebridge, "feedback", 2, "Take-home received well.", "Email");
  interview(stonebridge, at(4, 11, 30), 1, "Recorded", ["Async video review"], "Record a 10 minute walkthrough of the take-home.");

  const vantafield = opp({ company: "Vantafield Security", roleTitle: "Principal Product Manager", stageId: STAGE_IDS.offer, source: "Email", ballInCourt: "me", nextAction: "Review the offer and draft a counter", nextActionDue: dateOnly(2), contactIds: [sofia.id], resumeVersionId: rLeader.id, interviewRounds: rounds(3), workMode: "Hybrid", location: "Seattle, WA", comp: comp({ rateType: "salary", baseMin: 188000, baseMax: 188000, bonus: "12% target", equity: "0.08% over 4 years", benefitsNotes: "Full medical, $2k learning budget", pto: "Twenty days per year", source: "Offer letter", employmentType: "w2", exempt: true, bonusTargetPercent: 12, paidHolidays: 10, paidTimeOffDays: 20, benefitsValue: 11000, postedRange: "$190k to $230k" }) });
  // The first written offer, before the recruiter improved it: "What changed?" compares against this.
  vantafield.compHistory = [
    { id: sid(), at: iso(daysAgo(1, 15)), previous: { ...vantafield.comp!, baseMin: 180000, baseMax: 180000, bonus: "10% target", bonusTargetPercent: 10, paidTimeOffDays: 15, pto: "Fifteen days per year" } },
  ];
  vantafield.benchmarks = [{ id: sid(), label: "Principal PM, Seattle", min: 185000, max: 215000, source: "Salary survey shared by a mentor", date: dateOnly(-30) }];
  ev(vantafield, "outreach", 30, "Sofia reached out about the principal role.", "Email");
  ev(vantafield, "interview", 10, "Final round onsite.", "Onsite");
  ev(vantafield, "offer", 1, "Verbal offer from Sofia; written offer to follow.", "Phone");

  // --- Placed ---------------------------------------------------------------
  const northwind = opp({ company: "Northwind Outfitters", roleTitle: "Senior Product Manager, Commerce", stageId: STAGE_IDS.offerAccepted, source: "Referral", ballInCourt: "me", resumeVersionId: rGrowth.id, interviewRounds: rounds(3), workMode: "Hybrid", location: "Atlanta, GA", updatedDaysAgo: 6, comp: comp({ rateType: "salary", baseMin: 152000, baseMax: 152000, bonus: "8% target", pto: "Eighteen days per year", postedRange: "$145k to $170k", source: "Offer letter", employmentType: "w2" }) });
  ev(northwind, "offer", 8, "Written offer received.", "Email");
  ev(northwind, "note", 6, "Accepted the offer.", "Email");

  const lumen = opp({ company: "Lumen & Lark", roleTitle: "Product Strategy Contractor", stageId: STAGE_IDS.contractEnded, source: "Direct", ballInCourt: "them", updatedDaysAgo: 20, comp: comp({ rateType: "hourly", baseMin: 96, baseMax: 112, source: "Contract", employmentType: "1099" }) });
  ev(lumen, "note", 20, "Contract wrapped; good reference available.", "Email");

  const orchard = opp({ company: "Orchard Line Systems", roleTitle: "Fractional Product Lead", stageId: STAGE_IDS.onboarding, source: "Referral", ballInCourt: "them", updatedDaysAgo: 5, comp: comp({ rateType: "contract", baseMin: 18500, source: "Statement of work", contractMonths: 3, employmentType: "c2c", hoursPerWeek: 20 }) });
  ev(orchard, "offer", 9, "Signed a 3-month fractional engagement.", "Email");

  // --- Closed ---------------------------------------------------------------
  const kestrel = opp({ company: "Kestrel Bay Foods", roleTitle: "Senior PM, E-commerce", stageId: STAGE_IDS.rejected, source: "ATS", atsName: "Ashby", ballInCourt: "them", resumeVersionId: rGrowth.id, updatedDaysAgo: 9 });
  ev(kestrel, "applied", 21, "Applied via the job board.", "ATS");
  ev(kestrel, "rejection", 9, "Automated rejection email.", "Email");

  const brightmoor = opp({ company: "Brightmoor Studios", roleTitle: "PM, Games Platform", stageId: STAGE_IDS.closed, closedReason: "Ghosted", source: "LinkedIn", ballInCourt: "them", resumeVersionId: rGrowth.id, updatedDaysAgo: 25 });
  ev(brightmoor, "applied", 35, "Applied on LinkedIn.", "LinkedIn");
  ev(brightmoor, "screen", 28, "Screen with the recruiter, then silence.", "Phone");

  const juniper = opp({ company: "Juniper Ridge Energy", roleTitle: "Senior PM, Grid Software", stageId: STAGE_IDS.closed, closedReason: "Withdrew", source: "Email", ballInCourt: "them", updatedDaysAgo: 15 });
  ev(juniper, "outreach", 22, "Recruiter outreach.", "Email");
  ev(juniper, "note", 15, "Withdrew: role requires relocation.", "Email");

  const doc: C3Document = { schemaVersion: SCHEMA_VERSION, workspace, opportunities, events, interviews, contacts, resumeVersions, onboardingTasks: [] };

  // Northwind's checklist, made when the offer was accepted 6 days ago, with some progress.
  const accepted = daysAgo(6);
  const startDate = toDateInputValue(nextMonday(addDays(now, 6)));
  const { tasks, info } = generateChecklist(doc, northwind, { startDate, workState: "GA", portalUrl: "https://example.com/onboarding" }, accepted);
  northwind.onboarding = { ...info, generatedAt: iso(accepted) };
  const signedOn = toDateInputValue(daysAgo(5));
  doc.onboardingTasks = tasks.map((t) => {
    const done = t.key === "offer" || t.key === "nda";
    return { ...t, id: sid(), createdAt: iso(accepted), updatedAt: iso(accepted), status: done ? "Done" : t.key === "background" ? "In progress" : "Not started", signedDate: done ? signedOn : undefined };
  });
  return doc;
}

import { addDays, fromDateString } from "@/lib/team/onboarding";
import type { Hire, TeamDoc } from "@/lib/team/schema";

/**
 * The welcome email for a new hire, drafted from their record. The person
 * reviews and edits it, then copies it or opens it in their own email app:
 * the demo has no server, so it never sends email itself.
 *
 * It asks for nothing sensitive by email. Tax, bank and identity details are
 * collected in the HR system, and the I-9 wording leaves the choice of
 * documents to the employee, as the law requires.
 */

export const I9_DOCUMENTS_URL = "https://www.uscis.gov/i-9-central/form-i-9-acceptable-documents";

export interface WelcomeEmail {
  to: string;
  subject: string;
  body: string;
}

const longDay = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
const formatLongDay = (s: string) => longDay.format(fromDateString(s));

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());

const firstName = (name: string) => name.trim().split(/\s+/)[0];
const companyName = (doc: TeamDoc) => doc.company.replace(/\s*\(fictional\)\s*$/i, "");

function where(location: string | undefined, manager: string): string {
  if (!location) return `We'll confirm where to go before your first day. Ask for ${manager} when you arrive.`;
  if (/^remote/i.test(location)) return "Remote. Your laptop arrives before your first day, and we'll send a video link for your first morning.";
  return `${location.replace(/^(onsite|hybrid),\s*/i, "")}${/^hybrid/i.test(location) ? " (hybrid)" : ""}. Check in at reception and ask for ${manager}.`;
}

export function buildWelcomeEmail(hire: Hire, doc: TeamDoc): WelcomeEmail {
  const req = hire.requisitionId ? doc.requisitions.find((r) => r.id === hire.requisitionId) : undefined;
  const company = companyName(doc);
  const first = firstName(hire.name);
  const managerFirst = firstName(hire.manager);
  const employee = hire.workerType === "employee";
  const training = hire.tasks.find((t) => t.key === "training");

  const lines = [
    `Hi ${first},`,
    "",
    `Welcome to ${company}! We're glad you're joining ${hire.department} as ${hire.role}. Here's what you need for your first day.`,
    "",
    `First day: ${formatLongDay(hire.startDate)}, at 9:00 am`,
    `Where: ${where(req?.location, hire.manager)}`,
    `Your manager: ${hire.manager}`,
    "",
  ];

  if (employee) {
    lines.push(
      "Before or on your first day",
      "- Complete Section 1 of Form I-9 by your first day. We'll send you a secure link.",
      `- Bring original documents that show who you are and that you can work in the US. You choose which documents to bring from the list of acceptable documents: ${I9_DOCUMENTS_URL}`,
      "- Have your bank details ready to set up direct deposit in our secure HR system.",
      "",
      "Your first week",
      `- Meet ${managerFirst} and your onboarding buddy on day 1.`,
      `- Complete security and conduct training by ${formatLongDay(training?.dueDate ?? addDays(hire.startDate, 5))}.`,
      "",
    );
  } else {
    lines.push("On your first day", `- Kickoff with ${managerFirst} to confirm deliverables and the invoicing schedule.`, "");
  }

  lines.push(
    "Please don't email your Social Security number, bank details or photos of your documents. We'll collect those securely in the HR system.",
    "",
    "If you have questions before you start, reply to this email.",
    "",
    "See you soon,",
    hire.manager,
    `${hire.department}, ${company}`,
  );

  return {
    to: hire.email ?? "",
    subject: `Welcome to ${company}, ${first}: your first day on ${formatLongDay(hire.startDate)}`,
    body: lines.join("\n"),
  };
}

/** The subject and message as one block of text, for pasting into any email app. */
export const emailAsText = (e: WelcomeEmail) => `Subject: ${e.subject}\n\n${e.body}`;

/**
 * A mailto: link that opens the person's own email app with everything
 * filled in. Line breaks become CRLF, as the mailto standard asks.
 */
export function mailtoHref(e: WelcomeEmail): string {
  const enc = (s: string) => encodeURIComponent(s.replace(/\r?\n/g, "\r\n"));
  const to = isEmail(e.to) ? encodeURIComponent(e.to.trim()).replace(/%40/g, "@") : "";
  return `mailto:${to}?subject=${enc(e.subject)}&body=${enc(e.body)}`;
}

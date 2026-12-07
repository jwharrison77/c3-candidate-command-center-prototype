import { staff, type Person } from "@/lib/team/people";
import { scopeDoc, type Viewer } from "@/lib/team/roles";
import type { Note, NoteSubject, TeamDoc } from "@/lib/team/schema";

/**
 * Notes on candidates and new hires, with @mentions of people on staff.
 * Mentions are worked out from the text, so typing "@Sam Reyes" works as
 * well as picking a name from the list.
 *
 * In this demo nothing notifies anyone: mentions show in "Mentions for you"
 * when you view as that person. A real product would notify them and keep
 * an audit log of who shared what with whom.
 */

/** Everyone mentioned in a note, in the order they first appear. */
export function parseMentions(body: string, people: Person[]): string[] {
  // Longest names first, so "@Ava Lind" can't steal a mention meant for a longer name.
  const names = [...people.map((p) => p.name)].sort((a, b) => b.length - a.length);
  const found: { name: string; at: number }[] = [];
  for (const name of names) {
    const at = body.indexOf(`@${name}`);
    if (at >= 0 && !found.some((f) => at >= f.at && at < f.at + f.name.length + 1)) found.push({ name, at });
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.name);
}

/** Split a note into plain text and mentions, for display. */
export function noteParts(note: Pick<Note, "body" | "mentions">): { text: string; mention?: string }[] {
  const parts: { text: string; mention?: string }[] = [];
  let rest = note.body;
  while (rest) {
    const next = note.mentions
      .map((name) => ({ name, at: rest.indexOf(`@${name}`) }))
      .filter((m) => m.at >= 0)
      .sort((a, b) => a.at - b.at)[0];
    if (!next) {
      parts.push({ text: rest });
      break;
    }
    if (next.at) parts.push({ text: rest.slice(0, next.at) });
    parts.push({ text: `@${next.name}`, mention: next.name });
    rest = rest.slice(next.at + next.name.length + 1);
  }
  return parts;
}

export function notesFor(doc: TeamDoc, subject: NoteSubject): Note[] {
  return doc.notes.filter((n) => n.subject.kind === subject.kind && n.subject.id === subject.id);
}

/** Notes that mention someone, newest first. */
export function mentionsOf(doc: TeamDoc, name: string): Note[] {
  return doc.notes.filter((n) => n.mentions.includes(name)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * The view a person would have, from their department: recruiters and
 * hiring managers see their own records, HR sees everything and IT sees
 * new hires. Finance has no role in this demo, so it sees nothing here.
 */
export function viewerFor(doc: TeamDoc, name: string): Viewer | null {
  const p = staff(doc).find((x) => x.name === name);
  if (!p) return null;
  switch (p.department) {
    case "manager":
      return { role: "hiring-manager", person: name };
    case "recruiting":
      return { role: "recruiter", person: name };
    case "hr":
      return { role: "hr-admin" };
    case "it":
      return { role: "it" };
    default:
      return null;
  }
}

/** Whether someone could open this record in their own role. */
export function canPersonSee(doc: TeamDoc, name: string, subject: NoteSubject): boolean {
  const v = viewerFor(doc, name);
  if (!v) return false;
  const scoped = scopeDoc(doc, v);
  return subject.kind === "candidate" ? scoped.candidates.some((c) => c.id === subject.id) : scoped.hires.some((h) => h.id === subject.id);
}

/** People mentioned who couldn't open the record, so the writer can be warned first. */
export const cantSee = (doc: TeamDoc, names: string[], subject: NoteSubject) => names.filter((n) => !canPersonSee(doc, n, subject));

/** The name of what a note is about, and where to open it. */
export function subjectInfo(doc: TeamDoc, subject: NoteSubject): { name: string; context: string; href: string } | null {
  if (subject.kind === "candidate") {
    const c = doc.candidates.find((x) => x.id === subject.id);
    const r = c && doc.requisitions.find((x) => x.id === c.requisitionId);
    return c && r ? { name: c.name, context: `Candidate for ${r.title}`, href: `/team/requisition/?id=${r.id}` } : null;
  }
  const h = doc.hires.find((x) => x.id === subject.id);
  return h ? { name: h.name, context: `New hire, ${h.role}`, href: `/team/onboarding/#hire-${h.id}` } : null;
}

export function createNote(doc: TeamDoc, input: { subject: NoteSubject; author: string; body: string; share?: boolean }, id: string, at: string): Note {
  const body = input.body.trim();
  return { id, subject: input.subject, author: input.author, body, mentions: parseMentions(body, staff(doc)), ...(input.share ? { share: true } : {}), createdAt: at };
}

import {
  DEFAULT_ROUND_NAMES,
  DEFAULT_STAGES,
  NEXT_MOVE_MIGRATION,
  SCHEMA_VERSION,
  closeOutNextMove,
  predatesNextMoveNone,
  STAGE_IDS,
  parseDocumentJson,
  validateDocument,
  type BallInCourt,
  type C3Document,
  type C3Event,
  type ClosedReason,
  type CompPackage,
  type Contact,
  type Interview,
  type InterviewRound,
  type OnboardingTask,
  type Opportunity,
  type ResumeVersion,
  type Stage,
  type WorkspaceSettings,
} from "@/lib/schema";
import { defaultNextMoveForStage, nextMoveAfterMove } from "@/lib/derive";
import { planMerge, type ImportInput, type MatchResolutions, type MergePlan, type MergeSummary } from "@/lib/merge";
import { createMemoryDocumentStore, type DocumentStore } from "./storage";
import { generateChecklist, type NewTask, type StartDetails } from "@/lib/onboarding/checklist";
import { assertNotSensitive } from "@/lib/onboarding/sensitive";
import { compChanged } from "@/lib/offers";

/**
 * The repository is the single read/write path for C³ data. It keeps the
 * validated document in memory, applies mutations immutably, and persists
 * through a DocumentStore (localStorage now, Supabase in Phase 1).
 */

export type LoadState =
  | { status: "ready"; doc: C3Document }
  | { status: "corrupt"; raw: string; error: string };

/** One-time migrations applied in memory on load, recorded by the store at the next save. */
const LOAD_MIGRATIONS: { name: string; run: (doc: C3Document) => C3Document }[] = [
  { name: NEXT_MOVE_MIGRATION, run: closeOutNextMove },
];

export function newId(): string {
  return crypto.randomUUID();
}

function nowIso(): string {
  return new Date().toISOString();
}

export function createRounds(names: string[]): InterviewRound[] {
  return names.map((name) => ({ id: newId(), name, status: "upcoming" as const }));
}

export function createEmptyDocument(now: string = nowIso()): C3Document {
  return {
    schemaVersion: SCHEMA_VERSION,
    workspace: {
      id: newId(),
      createdAt: now,
      updatedAt: now,
      type: "candidate",
      name: "My job search",
      stageConfig: { stages: DEFAULT_STAGES.map((s) => ({ ...s })) },
      settings: { hideComp: false, staleAfterDays: 5, defaultRounds: [...DEFAULT_ROUND_NAMES] },
    },
    opportunities: [],
    events: [],
    interviews: [],
    contacts: [],
    resumeVersions: [],
    onboardingTasks: [],
  };
}

// ---------------------------------------------------------------------------
// Input shapes
// ---------------------------------------------------------------------------

type Timestamps = "id" | "createdAt" | "updatedAt";

export type NewOpportunityInput = Pick<Opportunity, "company" | "roleTitle"> &
  Partial<Omit<Opportunity, Timestamps | "company" | "roleTitle">>;

export type OpportunityPatch = Partial<Omit<Opportunity, Timestamps>>;

export type NewEventInput = Omit<C3Event, Timestamps> & {
  /** If set, the opportunity's Next Move is updated alongside the event. */
  setBallInCourt?: BallInCourt;
};

export type NewInterviewInput = Omit<Interview, Timestamps>;
export type OnboardingTaskPatch = Partial<Omit<OnboardingTask, Timestamps | "opportunityId">>;
export type NewContactInput = Omit<Contact, Timestamps>;
export type NewResumeInput = Omit<ResumeVersion, Timestamps>;

export interface MoveResult {
  opportunity: Opportunity;
  from: Stage | undefined;
  to: Stage;
  /** Set when the move changed Next Move automatically, for the announcement. */
  nextMoveSetTo?: BallInCourt;
}


type Listener = () => void;

export class Repository {
  private state: LoadState;
  private listeners = new Set<Listener>();
  /** Migrations applied in memory and not yet saved. */
  private pendingMigrations: string[] = [];

  constructor(private readonly store: DocumentStore) {
    this.state = this.loadAndMigrate();
  }

  /**
   * Read and validate stored data. Never writes the document: corrupt data
   * stays untouched, and one-time migrations run in memory until the next
   * save, which records them so they never run again on that data.
   */
  static load(store: DocumentStore): LoadState {
    const raw = store.readRaw();
    if (raw === null) return { status: "ready", doc: createEmptyDocument() };
    const parsed = parseDocumentJson(raw);
    if (parsed.ok) return { status: "ready", doc: parsed.doc };
    return { status: "corrupt", raw, error: parsed.error };
  }

  private loadAndMigrate(): LoadState {
    const state = Repository.load(this.store);
    this.pendingMigrations = [];
    if (state.status !== "ready") return state;
    let doc = state.doc;
    for (const m of LOAD_MIGRATIONS) {
      if (this.store.hasMigration(m.name)) continue;
      const next = m.run(doc);
      // Nothing to change: record it now, so later hand edits are never migrated.
      if (next === doc) this.store.markMigration(m.name);
      else this.pendingMigrations.push(m.name);
      doc = next;
    }
    return { status: "ready", doc };
  }

  get storeKind() {
    return this.store.kind;
  }

  // -- subscription (shaped for useSyncExternalStore) ------------------------

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): LoadState => this.state;

  /** Re-read from the store, e.g. after another tab saved. */
  reload(): void {
    this.state = this.loadAndMigrate();
    this.emit();
  }

  private emit() {
    for (const l of this.listeners) l();
  }

  private get doc(): C3Document {
    if (this.state.status !== "ready") {
      throw new Error("Stored data couldn't be read, so changes are paused until it's recovered.");
    }
    return this.state.doc;
  }

  private commit(next: C3Document) {
    this.store.writeRaw(JSON.stringify(next));
    for (const name of this.pendingMigrations) this.store.markMigration(name);
    this.pendingMigrations = [];
    this.state = { status: "ready", doc: next };
    this.emit();
  }

  private patchOpportunity(id: string, fn: (o: Opportunity) => Opportunity): Opportunity {
    const doc = this.doc;
    const current = doc.opportunities.find((o) => o.id === id);
    if (!current) throw new Error("That opportunity no longer exists.");
    const updated = { ...fn(current), updatedAt: nowIso() };
    this.commit({
      ...doc,
      opportunities: doc.opportunities.map((o) => (o.id === id ? updated : o)),
    });
    return updated;
  }

  // -- whole document ---------------------------------------------------------

  exportJson(): string {
    return JSON.stringify(this.doc, null, 2);
  }

  /**
   * Run several changes as one save: all of them, or none. The changes run
   * against a staging copy; the result is validated and committed once. If any
   * step throws, nothing is written. Returns the document before and after,
   * so the caller can offer Undo.
   */
  batch(fn: (staging: Repository) => void): { before: C3Document; after: C3Document } {
    const before = this.doc;
    // The staging copy is already-loaded data, so load migrations don't run on it again.
    const stagingStore = createMemoryDocumentStore(JSON.stringify(before));
    for (const m of LOAD_MIGRATIONS) stagingStore.markMigration(m.name);
    const staging = new Repository(stagingStore);
    fn(staging);
    const result = staging.getState();
    if (result.status !== "ready") throw new Error("Those changes couldn't be applied. Nothing was changed.");
    const checked = validateDocument(result.doc);
    if (!checked.ok) throw new Error(`Those changes couldn't be applied: ${checked.error} Nothing was changed.`);
    this.commit(checked.doc);
    return { before, after: checked.doc };
  }

  /** Replace everything (undo, demo reset or "start fresh"). Caller has validated `doc`. */
  replaceDocument(doc: C3Document): void {
    this.commit(doc);
  }

  /**
   * Restore a backup file. A backup saved before Next Move had No Action
   * Needed gets its closed cards set to it, as stored data does on load.
   */
  restoreBackup(doc: C3Document): void {
    this.commit(predatesNextMoveNone(doc) ? closeOutNextMove(doc) : doc);
  }

  /** Preview a merge import against the current data without saving anything. */
  previewMerge(input: ImportInput, resolutions?: MatchResolutions): MergePlan {
    return planMerge(this.doc, input, { resolutions });
  }

  /**
   * Add imported records to the current data. Re-plans against the latest
   * document, so changes made since the preview (e.g. in another tab) are kept.
   * `resolutions` carries the person's choice for each possible duplicate.
   */
  mergeImport(input: ImportInput, resolutions?: MatchResolutions): MergeSummary {
    const plan = planMerge(this.doc, input, { resolutions });
    if (!plan.ok) throw new Error(plan.error);
    this.commit(plan.doc);
    return plan.summary;
  }

  // -- workspace --------------------------------------------------------------

  updateSettings(patch: Partial<WorkspaceSettings>): void {
    const doc = this.doc;
    this.commit({
      ...doc,
      workspace: {
        ...doc.workspace,
        updatedAt: nowIso(),
        settings: { ...doc.workspace.settings, ...patch },
      },
    });
  }

  updateStages(stages: Stage[]): void {
    const doc = this.doc;
    const ids = new Set(stages.map((s) => s.id));
    if (doc.opportunities.some((o) => !ids.has(o.stageId))) {
      throw new Error("A stage that still has opportunities can't be removed.");
    }
    this.commit({
      ...doc,
      workspace: { ...doc.workspace, updatedAt: nowIso(), stageConfig: { stages } },
    });
  }

  // -- opportunities ----------------------------------------------------------

  createOpportunity(input: NewOpportunityInput): Opportunity {
    const doc = this.doc;
    const now = nowIso();
    const stageId = input.stageId ?? STAGE_IDS.applied;
    const opp: Opportunity = {
      source: "Other",
      onHold: false,
      contactIds: [],
      interviewRounds: createRounds(doc.workspace.settings.defaultRounds),
      ...input,
      stageId,
      // Closed cards start with No Action Needed; otherwise keep the old default.
      ballInCourt: input.ballInCourt ?? (defaultNextMoveForStage(doc, stageId) === "none" ? "none" : "them"),
      id: newId(),
      createdAt: now,
      updatedAt: now,
    };
    this.commit({ ...doc, opportunities: [...doc.opportunities, opp] });
    return opp;
  }

  updateOpportunity(id: string, patch: OpportunityPatch): Opportunity {
    assertNotSensitive(patch.notes);
    return this.patchOpportunity(id, (o) => ({ ...o, ...patch }));
  }

  moveOpportunity(id: string, stageId: string, closedReason?: ClosedReason): MoveResult {
    const stages = this.doc.workspace.stageConfig.stages;
    const to = stages.find((s) => s.id === stageId);
    if (!to) throw new Error("That stage doesn't exist.");
    const before = this.doc.opportunities.find((o) => o.id === id);
    const from = stages.find((s) => s.id === before?.stageId);
    if (stageId === STAGE_IDS.closed && !closedReason) {
      throw new Error("Choose a reason before closing this opportunity.");
    }
    const opportunity = this.patchOpportunity(id, (o) => ({
      ...o,
      stageId,
      closedReason: stageId === STAGE_IDS.closed ? closedReason : undefined,
      ballInCourt: nextMoveAfterMove(o.ballInCourt, from, to),
    }));
    const nextMoveSetTo = before && opportunity.ballInCourt !== before.ballInCourt ? opportunity.ballInCourt : undefined;
    return { opportunity, from, to, nextMoveSetTo };
  }

  setOnHold(id: string, onHold: boolean, resumeDate?: string): Opportunity {
    return this.patchOpportunity(id, (o) => ({
      ...o,
      onHold,
      onHoldResumeDate: onHold ? resumeDate : undefined,
    }));
  }

  /** Saves comp. A save that changes any comp field keeps the previous version, for "What changed?". */
  setComp(id: string, comp: CompPackage | undefined): Opportunity {
    return this.patchOpportunity(id, (o) =>
      compChanged(o.comp, comp)
        ? { ...o, comp, compHistory: [...(o.compHistory ?? []), { id: newId(), at: nowIso(), previous: o.comp ?? null }] }
        : { ...o, comp },
    );
  }

  setRounds(id: string, rounds: InterviewRound[]): Opportunity {
    return this.patchOpportunity(id, (o) => ({ ...o, interviewRounds: rounds }));
  }

  deleteOpportunity(id: string): void {
    const doc = this.doc;
    this.commit({
      ...doc,
      opportunities: doc.opportunities.filter((o) => o.id !== id),
      events: doc.events.filter((e) => e.opportunityId !== id),
      interviews: doc.interviews.filter((i) => i.opportunityId !== id),
      onboardingTasks: doc.onboardingTasks.filter((t) => t.opportunityId !== id),
    });
  }

  // -- onboarding -------------------------------------------------------------

  /**
   * Accept an offer in one save: move to Offer Accepted, record the start
   * details, and generate the checklist from what the opportunity already has.
   */
  acceptOffer(id: string, details: StartDetails, now: Date = new Date()): { opportunity: Opportunity; tasks: OnboardingTask[]; carriedOver: string[] } {
    const doc = this.doc;
    const opp = doc.opportunities.find((o) => o.id === id);
    if (!opp) throw new Error("That opportunity no longer exists.");
    if (!doc.workspace.stageConfig.stages.some((s) => s.id === STAGE_IDS.offerAccepted)) throw new Error("The Offer Accepted stage is missing. Restore it in Settings.");
    assertNotSensitive(details.portalUrl);
    const { tasks: fresh, info } = generateChecklist(doc, opp, details, now);
    const stamp = now.toISOString();
    const tasks = fresh.map((t) => ({ ...t, id: newId(), createdAt: stamp, updatedAt: stamp }));
    // Setting up onboarding later (from Onboarding or Converted) keeps the stage; otherwise this is the move to Offer Accepted.
    const placed = doc.workspace.stageConfig.stages.find((s) => s.id === opp.stageId)?.group === "placed";
    const stageId = placed ? opp.stageId : STAGE_IDS.offerAccepted;
    const opportunity: Opportunity = { ...opp, stageId, closedReason: placed ? opp.closedReason : undefined, onboarding: info, updatedAt: stamp };
    this.commit({
      ...doc,
      opportunities: doc.opportunities.map((o) => (o.id === id ? opportunity : o)),
      onboardingTasks: [...doc.onboardingTasks, ...tasks],
    });
    return { opportunity, tasks, carriedOver: info.carriedOver };
  }

  addOnboardingTask(input: NewTask): OnboardingTask {
    const doc = this.doc;
    if (!doc.opportunities.some((o) => o.id === input.opportunityId)) throw new Error("That opportunity no longer exists.");
    assertNotSensitive(input.notes, input.portalUrl);
    const now = nowIso();
    const task: OnboardingTask = { ...input, id: newId(), createdAt: now, updatedAt: now };
    this.commit({ ...doc, onboardingTasks: [...doc.onboardingTasks, task] });
    return task;
  }

  updateOnboardingTask(id: string, patch: OnboardingTaskPatch): OnboardingTask {
    const doc = this.doc;
    const current = doc.onboardingTasks.find((t) => t.id === id);
    if (!current) throw new Error("That task no longer exists.");
    assertNotSensitive(patch.notes, patch.portalUrl);
    const updated = { ...current, ...patch, id, updatedAt: nowIso() };
    this.commit({ ...doc, onboardingTasks: doc.onboardingTasks.map((t) => (t.id === id ? updated : t)) });
    return updated;
  }

  /** Record an agreement as signed (and done) on `date`, YYYY-MM-DD. */
  markSigned(id: string, date: string): OnboardingTask {
    return this.updateOnboardingTask(id, { signedDate: date, status: "Done" });
  }

  deleteOnboardingTask(id: string): void {
    const doc = this.doc;
    this.commit({ ...doc, onboardingTasks: doc.onboardingTasks.filter((t) => t.id !== id) });
  }

  // -- events -----------------------------------------------------------------

  addEvent(input: NewEventInput): C3Event {
    const doc = this.doc;
    const { setBallInCourt, ...fields } = input;
    const now = nowIso();
    const event: C3Event = { ...fields, id: newId(), createdAt: now, updatedAt: now };
    const opportunities = doc.opportunities.map((o) =>
      o.id === input.opportunityId
        ? { ...o, ballInCourt: setBallInCourt ?? o.ballInCourt, updatedAt: now }
        : o,
    );
    this.commit({ ...doc, opportunities, events: [...doc.events, event] });
    return event;
  }

  deleteEvent(id: string): void {
    const doc = this.doc;
    this.commit({ ...doc, events: doc.events.filter((e) => e.id !== id) });
  }

  // -- interviews -------------------------------------------------------------

  scheduleInterview(input: NewInterviewInput): Interview {
    const doc = this.doc;
    const now = nowIso();
    const interview: Interview = { ...input, id: newId(), createdAt: now, updatedAt: now };
    this.commit({ ...doc, interviews: [...doc.interviews, interview] });
    return interview;
  }

  updateInterview(id: string, patch: Partial<NewInterviewInput>): void {
    assertNotSensitive(patch.debrief?.notes, patch.prepNotes);
    const doc = this.doc;
    this.commit({
      ...doc,
      interviews: doc.interviews.map((i) =>
        i.id === id ? { ...i, ...patch, updatedAt: nowIso() } : i,
      ),
    });
  }

  deleteInterview(id: string): void {
    const doc = this.doc;
    this.commit({ ...doc, interviews: doc.interviews.filter((i) => i.id !== id) });
  }

  // -- contacts ---------------------------------------------------------------

  /** Create a contact and, optionally, link it to an opportunity in one save. */
  createContact(input: NewContactInput, linkToOpportunityId?: string): Contact {
    const doc = this.doc;
    const now = nowIso();
    const contact: Contact = { ...input, id: newId(), createdAt: now, updatedAt: now };
    const opportunities = linkToOpportunityId
      ? doc.opportunities.map((o) =>
          o.id === linkToOpportunityId
            ? { ...o, contactIds: [...o.contactIds, contact.id], updatedAt: now }
            : o,
        )
      : doc.opportunities;
    this.commit({ ...doc, contacts: [...doc.contacts, contact], opportunities });
    return contact;
  }

  updateContact(id: string, patch: Partial<Omit<Contact, Timestamps>>): void {
    const doc = this.doc;
    this.commit({ ...doc, contacts: doc.contacts.map((c) => (c.id === id ? { ...c, ...patch, id, updatedAt: nowIso() } : c)) });
  }

  linkContact(opportunityId: string, contactId: string): void {
    this.patchOpportunity(opportunityId, (o) =>
      o.contactIds.includes(contactId) ? o : { ...o, contactIds: [...o.contactIds, contactId] },
    );
  }

  unlinkContact(opportunityId: string, contactId: string): void {
    this.patchOpportunity(opportunityId, (o) => ({
      ...o,
      contactIds: o.contactIds.filter((c) => c !== contactId),
    }));
  }

  // -- resume versions --------------------------------------------------------

  createResume(input: NewResumeInput): ResumeVersion {
    const doc = this.doc;
    const now = nowIso();
    const resume: ResumeVersion = { ...input, id: newId(), createdAt: now, updatedAt: now };
    this.commit({ ...doc, resumeVersions: [...doc.resumeVersions, resume] });
    return resume;
  }

  updateResume(id: string, patch: Partial<NewResumeInput>): void {
    const doc = this.doc;
    this.commit({
      ...doc,
      resumeVersions: doc.resumeVersions.map((r) =>
        r.id === id ? { ...r, ...patch, updatedAt: nowIso() } : r,
      ),
    });
  }

  /** Deleting a resume unlinks it from any opportunity that used it. */
  deleteResume(id: string): void {
    const doc = this.doc;
    const now = nowIso();
    this.commit({
      ...doc,
      resumeVersions: doc.resumeVersions.filter((r) => r.id !== id),
      opportunities: doc.opportunities.map((o) =>
        o.resumeVersionId === id ? { ...o, resumeVersionId: undefined, updatedAt: now } : o,
      ),
    });
  }
}

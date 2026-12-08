"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, NativeSelect, TextInput } from "@/components/c3/field";
import { SeverityBadge } from "@/components/c3/audit-card";
import { findStage } from "@/lib/derive";
import { sensitiveError } from "@/lib/onboarding/sensitive";
import { US_STATES, isStateCode, stateFromLocation, type StateCode } from "@/lib/onboarding/states";
import type { PrecheckWarning } from "@/lib/precheck";
import type { C3Document, Opportunity } from "@/lib/schema";
import type { StartDetails } from "@/lib/onboarding/checklist";

/**
 * The pre-check before a big move. "Go Back" is focused first, so the move
 * only happens when the person chooses to continue.
 */
export function PrecheckDialog({
  doc,
  opportunity,
  targetStageId,
  warnings,
  returnTo,
  onContinue,
  onCancel,
}: {
  doc: C3Document;
  opportunity: Opportunity | null;
  targetStageId: string;
  warnings: PrecheckWarning[];
  returnTo: React.RefObject<HTMLElement | null>;
  onContinue: () => void;
  onCancel: () => void;
}) {
  const stageName = findStage(doc, targetStageId)?.name ?? "the new stage";
  const goBack = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={!!opportunity} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent
        className="sm:max-w-lg"
        data-precheck
        onOpenAutoFocus={(e) => {
          // Go Back is the safe choice, so it gets focus, not the close button.
          e.preventDefault();
          goBack.current?.focus();
        }}
        onCloseAutoFocus={(e) => restoreFocus(e, returnTo)}
      >
        <DialogHeader>
          <DialogTitle>
            Before you move {opportunity?.company} to {stageName}
          </DialogTitle>
          <DialogDescription>
            C3 found {warnings.length} {warnings.length === 1 ? "thing" : "things"} to check first. Nothing has moved yet.
          </DialogDescription>
        </DialogHeader>
        <ul className="grid gap-3" aria-label="Warnings">
          {warnings.map((w) => (
            <li key={w.id} className="grid gap-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={w.severity} />
                <span className="sr-only">severity: </span>
                <span className="font-medium">{w.title}</span>
              </div>
              <p className="text-sm">{w.why}</p>
              <Link
                href={w.fix.href}
                onClick={onCancel}
                className="inline-flex min-h-11 w-fit items-center font-medium text-insight underline underline-offset-4"
              >
                {w.fix.label}
              </Link>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button ref={goBack} type="button" size="lg" onClick={onCancel}>
            <ArrowLeft aria-hidden="true" />
            Go Back
          </Button>
          <Button type="button" size="lg" variant="outline" onClick={onContinue}>
            Continue Anyway
            <ArrowRight aria-hidden="true" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Send focus back to where the move started, unless the next step's dialog is
 * already open (pre-check, then start details): that dialog keeps focus.
 */
export function restoreFocus(e: Event, returnTo: React.RefObject<HTMLElement | null>) {
  e.preventDefault();
  if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return;
  if (returnTo.current?.isConnected) returnTo.current.focus();
}

/** Start date and work state for the onboarding checklist, asked once when an offer is accepted. */
export function StartDetailsDialog({
  opportunity,
  returnTo,
  onConfirm,
  onCancel,
  confirmLabel = "Accept Offer and Create Checklist",
}: {
  opportunity: Opportunity | null;
  returnTo: React.RefObject<HTMLElement | null>;
  onConfirm: (details: StartDetails) => void;
  onCancel: () => void;
  confirmLabel?: string;
}) {
  return (
    <Dialog open={!!opportunity} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-md" onCloseAutoFocus={(e) => restoreFocus(e, returnTo)}>
        {opportunity ? (
          <StartForm key={opportunity.id} opportunity={opportunity} onConfirm={onConfirm} onCancel={onCancel} confirmLabel={confirmLabel} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function StartForm({
  opportunity,
  onConfirm,
  onCancel,
  confirmLabel,
}: {
  opportunity: Opportunity;
  onConfirm: (d: StartDetails) => void;
  onCancel: () => void;
  confirmLabel: string;
}) {
  const guessed = stateFromLocation(opportunity.location);
  const [startDate, setStartDate] = useState(opportunity.onboarding?.startDate.slice(0, 10) ?? "");
  const [workState, setWorkState] = useState<string>(opportunity.onboarding?.workState ?? guessed ?? "");
  const [portalUrl, setPortalUrl] = useState(opportunity.onboarding?.portalUrl ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) next.startDate = "Enter your start date.";
    if (!isStateCode(workState)) next.workState = "Choose the state you'll work in.";
    const url = portalUrl.trim();
    if (url && !/^https?:\/\//i.test(url)) next.portalUrl = "Enter a web address that starts with https://.";
    const sensitive = sensitiveError(url);
    if (sensitive) next.portalUrl = sensitive;
    setErrors(next);
    if (Object.keys(next).length) {
      document.querySelector<HTMLElement>(`[data-start-field="${Object.keys(next)[0]}"]`)?.focus();
      return;
    }
    onConfirm({ startDate, workState: workState as StateCode, portalUrl: url || undefined });
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <ClipboardCheck aria-hidden="true" className="size-5 text-insight" />
          Set up onboarding for {opportunity.company}
        </DialogTitle>
        <DialogDescription>C3 builds your checklist from these and fills in the role, contacts and comp you already have.</DialogDescription>
      </DialogHeader>
      <Field label="Start Date" required error={errors.startDate}>
        {(p) => <TextInput {...p} autoFocus type="date" data-start-field="startDate" value={startDate} onChange={(e) => setStartDate(e.target.value)} />}
      </Field>
      <Field
        label="Work State"
        required
        hint={guessed && workState === guessed ? `Filled in from the location, ${opportunity.location}` : "Where you'll be working, for state tax forms"}
        error={errors.workState}
      >
        {(p) => (
          <NativeSelect {...p} data-start-field="workState" value={workState} onChange={(e) => setWorkState(e.target.value)}>
            <option value="">Choose a State</option>
            {(Object.entries(US_STATES) as [StateCode, string][]).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field label="Onboarding Portal Link" hint="Optional. Where the employer's forms live." error={errors.portalUrl}>
        {(p) => <TextInput {...p} type="url" data-start-field="portalUrl" value={portalUrl} onChange={(e) => setPortalUrl(e.target.value)} />}
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" size="lg" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="lg">
          {confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

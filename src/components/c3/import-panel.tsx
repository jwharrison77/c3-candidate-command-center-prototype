"use client";

import { useId, useRef, useState } from "react";
import { Upload } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { parseDocumentJson, type C3Document } from "@/lib/schema";
import { useC3 } from "@/lib/store/context";

/** Validate a backup with zod, show counts, confirm, then replace stored data. */
export function ImportPanel() {
  const { repo, announce, isDemo } = useC3();
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ doc: C3Document; name: string } | null>(null);

  const onFile = async (file: File | undefined) => {
    setError(null);
    if (!file) return;
    const text = await file.text();
    const parsed = parseDocumentJson(text);
    if (!parsed.ok) {
      setError(`${parsed.error} Your current data hasn't changed.`);
      announce("Import failed. Your current data hasn't changed.");
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setPending({ doc: parsed.doc, name: file.name });
  };

  const counts = pending
    ? [
        ["Opportunities", pending.doc.opportunities.length],
        ["Events", pending.doc.events.length],
        ["Interviews", pending.doc.interviews.length],
        ["Contacts", pending.doc.contacts.length],
        ["Resume versions", pending.doc.resumeVersions.length],
      ]
    : [];

  return (
    <div className="grid min-w-0 gap-2">
      <label htmlFor={inputId} className="text-sm font-medium">
        Backup File (.json)
      </label>
      <input
        ref={fileRef}
        id={inputId}
        type="file"
        accept="application/json,.json"
        aria-describedby={error ? errorId : undefined}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onFile(e.target.files?.[0])}
        className="w-full min-w-0 max-w-full text-sm file:mr-3 file:min-h-9 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:text-sm file:font-medium file:text-foreground"
      />
      {error ? (
        <p id={errorId} role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}

      <AlertDialog
        open={!!pending}
        onOpenChange={(open) => {
          if (!open) {
            setPending(null);
            if (fileRef.current) fileRef.current.value = "";
          }
        }}
      >
        <AlertDialogContent
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            fileRef.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Replace your data with this backup?</AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.name} contains the items below. Importing replaces everything currently in C3
              {isDemo ? " for this demo session" : " in this browser"}. Export first if you want to keep a copy.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
            {counts.map(([label, n]) => (
              <div key={label} className="contents">
                <dt>{label}</dt>
                <dd className="text-right font-medium tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!pending || !repo) return;
                try {
                  repo.replaceDocument(pending.doc);
                  announce(`Imported ${pending.doc.opportunities.length} opportunities.`);
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Import failed. Your current data hasn't changed.");
                }
                setPending(null);
                if (fileRef.current) fileRef.current.value = "";
              }}
            >
              <Upload aria-hidden="true" />
              Replace Data
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

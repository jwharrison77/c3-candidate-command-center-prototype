"use client";

import { AlertTriangle, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadText, rawRecoveryFilename } from "@/lib/backup";
import { ImportPanel } from "@/components/c3/import-panel";

/**
 * Shown when stored data fails validation. Nothing is overwritten automatically;
 * the person can download the raw value, restore a backup, or try demo mode.
 */
export function RecoveryScreen({ raw, error }: { raw: string; error: string }) {
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <div className="grid gap-2">
        <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight">
          <AlertTriangle aria-hidden="true" className="size-6" />
          Your saved data couldn&apos;t be read
        </h1>
        <p>
          C3 found data in this browser but it doesn&apos;t match the expected format, so it has been left exactly as
          it is. Nothing has been changed or deleted.
        </p>
        <p className="text-sm text-muted-foreground">Details: {error}</p>
      </div>

      <section aria-labelledby="recover-download" className="grid gap-2 rounded-lg border p-4">
        <h2 id="recover-download" className="text-lg font-semibold">
          1. Download what&apos;s stored
        </h2>
        <p className="text-sm">Keep a copy of the raw stored value before trying anything else.</p>
        <div>
          <Button size="lg" onClick={() => downloadText(rawRecoveryFilename(), raw)}>
            <Download aria-hidden="true" />
            Download raw data (JSON)
          </Button>
        </div>
      </section>

      <section aria-labelledby="recover-import" className="grid gap-2 rounded-lg border p-4">
        <h2 id="recover-import" className="text-lg font-semibold">
          2. Restore from a backup
        </h2>
        <p className="text-sm">
          Import a C3 backup file. You&apos;ll see a summary and confirm before it replaces the unreadable data.
        </p>
        <ImportPanel />
      </section>
    </div>
  );
}

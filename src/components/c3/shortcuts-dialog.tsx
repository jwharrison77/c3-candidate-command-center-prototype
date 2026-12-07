"use client";

import Link from "next/link";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAi } from "@/lib/ai/context";

const SHORTCUTS: { keys: string; action: string; single: boolean }[] = [
  { keys: "N", action: "Quick add or search", single: true },
  { keys: "Ctrl K or ⌘ K", action: "Quick add or search", single: false },
  { keys: "/", action: "Open Ask C3", single: true },
  { keys: "Shift H", action: "Hide or show comp", single: true },
  { keys: "?", action: "Show these shortcuts", single: true },
  { keys: "Escape", action: "Close a panel or dialog", single: false },
  { keys: "Enter", action: "Send a question in Ask C3 (Shift Enter adds a line)", single: false },
];

/** Keyboard shortcuts help. Single-key shortcuts can be turned off in Settings (WCAG 2.1.4). */
export function ShortcutsDialog() {
  const { shortcutsOpen, setShortcutsOpen, singleKeyShortcuts } = useAi();
  return (
    <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <DialogDescription>
          Single-key shortcuts don&apos;t fire while you&apos;re typing in a field.{" "}
          {singleKeyShortcuts ? "You can turn them off in Settings." : "Single-key shortcuts are off. Turn them on in Settings."}
        </DialogDescription>
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Keyboard shortcuts</caption>
          <thead>
            <tr className="text-muted-foreground">
              <th scope="col" className="py-1.5 pr-3 font-medium">
                Keys
              </th>
              <th scope="col" className="py-1.5 font-medium">
                Action
              </th>
            </tr>
          </thead>
          <tbody>
            {SHORTCUTS.map((s) => (
              <tr key={s.keys} className="border-t">
                <th scope="row" className="py-2 pr-3 font-medium whitespace-nowrap">
                  <kbd className="rounded border px-1.5 font-mono">{s.keys}</kbd>
                </th>
                <td className="py-2">
                  {s.action}
                  {s.single && !singleKeyShortcuts ? <span className="text-muted-foreground"> (off)</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-sm">
          <Link href="/settings/#general" onClick={() => setShortcutsOpen(false)} className="inline-flex min-h-11 items-center font-medium text-insight underline underline-offset-2">
            Shortcut Settings
          </Link>
        </p>
      </DialogContent>
    </Dialog>
  );
}

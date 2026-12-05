"use client";

import { format } from "date-fns";

/** Trigger a browser download of text content. No network involved. */
export function downloadText(filename: string, text: string, type = "application/json") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function backupFilename(now = new Date()): string {
  return `c3-backup-${format(now, "yyyy-MM-dd")}.json`;
}

export function rawRecoveryFilename(now = new Date()): string {
  return `c3-raw-stored-data-${format(now, "yyyy-MM-dd-HHmm")}.json`;
}

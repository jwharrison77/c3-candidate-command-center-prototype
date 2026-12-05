"use client";

import { useDoc } from "@/lib/store/context";

/**
 * Renders a compensation value, or the literal text "Hidden" when Hide comp is
 * on. The real value is not rendered at all in that case (not blurred or masked),
 * so it is absent from the DOM. Screen readers hear "Compensation hidden".
 */
export function CompValue({ children, className }: { children: React.ReactNode; className?: string }) {
  const doc = useDoc();
  if (doc?.workspace.settings.hideComp) return <CompHidden className={className} />;
  return <span className={className}>{children}</span>;
}

export function CompHidden({ className }: { className?: string }) {
  return (
    <span className={className} data-comp-hidden="">
      <span aria-hidden="true">Hidden</span>
      <span className="sr-only">Compensation hidden</span>
    </span>
  );
}

export function useHideComp(): boolean {
  return useDoc()?.workspace.settings.hideComp ?? false;
}

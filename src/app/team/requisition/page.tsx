import { Suspense } from "react";
import type { Metadata } from "next";
import { RoleGate } from "@/components/team/role-bar";
import { TeamRequisitionView } from "@/components/views/team-requisition-view";

export const metadata: Metadata = { title: "Requisition" };

// The id comes from ?id=… and is read in the browser, so the view sits in a
// Suspense boundary (required for useSearchParams in a static export).
export default function Page() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading requisition…</p>}>
      <RoleGate area="requisitions">
        <TeamRequisitionView />
      </RoleGate>
    </Suspense>
  );
}

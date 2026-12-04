import { Suspense } from "react";
import type { Metadata } from "next";
import { OpportunityView } from "@/components/views/opportunity-view";

export const metadata: Metadata = { title: "Opportunity" };

// The id comes from ?id=… and is read in the browser, so the view sits in a
// Suspense boundary (required for useSearchParams in a static export).
export default function Page() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading opportunity…</p>}>
      <OpportunityView />
    </Suspense>
  );
}

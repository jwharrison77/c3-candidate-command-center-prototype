"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { OpportunityDetail } from "@/components/c3/opportunity-detail";
import { useDoc } from "@/lib/store/context";

/**
 * /opportunity/?id=<uuid>. Static export can't pre-render routes for ids that
 * only exist in the browser, so the id is read client-side from the query.
 */
export function OpportunityView() {
  const doc = useDoc();
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id");
  if (!doc) return null;
  const opp = id ? doc.opportunities.find((o) => o.id === id) : undefined;

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4">
      <Link href="/pipeline/" className="inline-flex w-fit items-center gap-1 text-sm underline-offset-2 hover:underline">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to Pipeline
      </Link>
      {opp ? (
        <OpportunityDetail opportunity={opp} onDeleted={() => router.push("/pipeline/")} />
      ) : (
        <div className="grid gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">Opportunity not found</h1>
          <p className="text-sm">
            {id
              ? "There's no opportunity with that link in this browser. It may have been deleted, or it was saved in another browser or in demo mode."
              : "This link is missing an opportunity id."}
          </p>
          <p className="text-sm">
            <Link href="/pipeline/" className="font-medium underline underline-offset-2">
              Go to Your Pipeline
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}

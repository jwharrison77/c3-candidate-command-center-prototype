"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { OpportunityDetail } from "@/components/c3/opportunity-detail";
import { backTarget, opportunityIdFrom, pageLabel, readNavHistory, subscribeNavHistory } from "@/lib/nav-history";
import type { C3Document } from "@/lib/schema";
import { useDoc } from "@/lib/store/context";

const serverHistory = () => ({ current: null, previous: null });

/**
 * Where Back goes: the page the person came from in this tab, named for that
 * page ("Back to Pay", "Back to Marigold Fintech"). With no earlier page, such
 * as a fresh tab or a bookmark, it goes to the Pipeline.
 */
function useBackLink(doc: C3Document | null, id: string | null): { href: string; label: string } {
  const history = useSyncExternalStore(subscribeNavHistory, readNavHistory, serverHistory);
  const target = backTarget(history, `/opportunity/${id ? `?id=${id}` : ""}`);
  const fallback = { href: "/pipeline/", label: "Back to Pipeline" };
  if (!target) return fallback;
  const oppId = opportunityIdFrom(target);
  if (oppId) {
    const other = doc?.opportunities.find((o) => o.id === oppId);
    return other ? { href: target, label: `Back to ${other.company}` } : fallback;
  }
  const page = pageLabel(target);
  return page ? { href: target, label: `Back to ${page}` } : fallback;
}

/**
 * /opportunity/?id=<uuid>. Static export can't pre-render routes for ids that
 * only exist in the browser, so the id is read client-side from the query.
 */
export function OpportunityView() {
  const doc = useDoc();
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id");
  const back = useBackLink(doc, id);
  if (!doc) return null;
  const opp = id ? doc.opportunities.find((o) => o.id === id) : undefined;

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4">
      <Link href={back.href} className="inline-flex min-h-11 w-fit items-center gap-1 text-sm underline-offset-2 hover:underline">
        <ArrowLeft aria-hidden="true" className="size-4" />
        {back.label}
      </Link>
      {opp ? (
        <OpportunityDetail key={`${opp.id}-${params.get("tab") ?? ""}`} opportunity={opp} initialTab={params.get("tab") === "onboarding" ? "onboarding" : undefined} onDeleted={() => router.push(back.href)} />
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

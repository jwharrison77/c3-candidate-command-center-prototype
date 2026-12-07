"use client";

import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * "How it's calculated" for a metric whose number isn't self-explanatory.
 * A small info button opens the explanation, so the cards stay compact. It
 * works with a pointer, a keyboard and a screen reader, and Escape closes it.
 */
export function MetricHelp({ metric, children }: { metric: string; children: ReactNode }) {
  // "Hires, Last 3 Months" becomes "Hires": the period buttons already name the period.
  const name = metric.replace(/,.*$/, "");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="-my-2 -mr-2 shrink-0 text-muted-foreground" aria-label={`How ${name} is calculated`}>
          <Info aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={`How ${name} is calculated`} className="w-80 max-w-[calc(100vw-2rem)] gap-2 p-4 text-base">
        <p className="font-semibold">How it&apos;s calculated</p>
        <div className="grid gap-2">{children}</div>
      </PopoverContent>
    </Popover>
  );
}

/** The explanations, shared by the card and graph views so they always agree. */
export const HELP = {
  hires: (
    <p>
      Everyone hired in the selected period. The arrow compares it with the same length of time just before, so This Month is compared with last month and
      Last 3 Months with the 3 months before that.
    </p>
  ),
  fill: (
    <>
      <p>Days from opening a requisition to the accepted offer, averaged across everyone hired in the period.</p>
      <p>Months with more hires count for more. Fewer days is better.</p>
    </>
  ),
  openPositions: (
    <>
      <p>Headcount still to fill (headcount minus people hired) on requisitions that are open.</p>
      <p>Requisitions on hold aren&apos;t counted here. Open Positions by Health shows them, so its total can be higher.</p>
    </>
  ),
  offers: (
    <>
      <p>Offers accepted divided by offers answered (accepted plus declined), on every requisition in this view.</p>
      <p>Offers still waiting for an answer aren&apos;t counted either way.</p>
    </>
  ),
  overdue: (
    <>
      <p>Onboarding tasks past their due date and not done, plus team compliance dates that have passed.</p>
      <p>&ldquo;With a legal deadline&rdquo; counts the ones marked Compliance, like the I-9 or a state new-hire report.</p>
    </>
  ),
  overdueTasks: <p>Tasks in this view that are past their due date and not done. A shared task counts until every step is done.</p>,
  inPipeline: (
    <p>
      Active candidates on your open requisitions: everyone in Applied, Screening, Interviewing or Offer. Hired, not selected and withdrawn candidates
      aren&apos;t counted.
    </p>
  ),
  health: (
    <>
      <p>Each requisition&apos;s open positions (headcount minus people hired) count toward its status. Filled requisitions are left out.</p>
      <ul className="grid list-disc gap-1 pl-5">
        <li>
          <span className="font-medium">Past Target Start:</span> the target start date has passed.
        </li>
        <li>
          <span className="font-medium">At Risk:</span> the target start is within 3 weeks and no offer is out.
        </li>
        <li>
          <span className="font-medium">On Track:</span> more than 3 weeks to go, or an offer is out.
        </li>
        <li>
          <span className="font-medium">On Hold:</span> the requisition is paused.
        </li>
      </ul>
    </>
  ),
  pipeline: (
    <>
      <p>Candidates in each stage today, on open requisitions.</p>
      <p>
        The percentage compares a stage with the one before it: 13 in Screening and 24 in Applied is 54%. It&apos;s a snapshot of today, not a tracked
        conversion rate.
      </p>
    </>
  ),
  tasks: (
    <ul className="grid list-disc gap-1 pl-5">
      <li>
        <span className="font-medium">Overdue:</span> past its due date and not done.
      </li>
      <li>
        <span className="font-medium">Due This Week:</span> due today or in the next 7 days.
      </li>
      <li>
        <span className="font-medium">Due Later:</span> more than 7 days away.
      </li>
      <li>
        <span className="font-medium">Done:</span> checked off. A shared task is done once every step is.
      </li>
    </ul>
  ),
};

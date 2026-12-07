"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { EyeOff, UserCog } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, NativeSelect } from "@/components/c3/field";
import { useC3 } from "@/lib/store/context";
import { canSee, needsPerson, peopleFor, ROLE_LABELS, ROLE_SUMMARIES, ROLES, type Area, type Role } from "@/lib/team/roles";
import { useTeam } from "@/lib/team/store";

/**
 * Chooses which role the demo is viewed as. In a real product, sign-in would
 * decide this and the server would enforce it.
 */
export function RoleBar() {
  const { fullDoc, viewer, setViewer } = useTeam();
  const { announce } = useC3();
  if (!fullDoc) return null;
  const people = needsPerson(viewer.role) ? peopleFor(fullDoc, viewer.role) : [];

  const choose = (role: Role, person?: string) => {
    const next = needsPerson(role) ? { role, person: person ?? peopleFor(fullDoc, role)[0] } : { role };
    setViewer(next);
    announce(`Viewing as ${ROLE_LABELS[role]}${next.person ? `: ${next.person}` : ""}`);
  };

  return (
    <section aria-labelledby="role-bar-h" className="grid gap-3 rounded-lg border bg-card p-4">
      <div className="flex items-start gap-2">
        <UserCog aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted-foreground" />
        <div className="grid gap-0.5">
          <p id="role-bar-h" className="font-semibold">
            Viewing as {ROLE_LABELS[viewer.role]}
            {viewer.person ? `: ${viewer.person}` : ""}
          </p>
          <p className="text-sm text-muted-foreground">
            {ROLE_SUMMARIES[viewer.role]} Switch roles to compare views. In a real product, sign-in decides your role.
          </p>
        </div>
      </div>
      <div className="field-grid grid gap-x-4 gap-y-3 sm:grid-cols-2">
        <Field label="Role">
          {(p) => (
            <NativeSelect {...p} value={viewer.role} onChange={(e) => choose(e.target.value as Role)}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        {needsPerson(viewer.role) ? (
          <Field label={ROLE_LABELS[viewer.role]}>
            {(p) => (
              <NativeSelect {...p} value={viewer.person} onChange={(e) => choose(viewer.role, e.target.value)}>
                {people.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </NativeSelect>
            )}
          </Field>
        ) : null}
      </div>
    </section>
  );
}

const AREA_LABELS: Record<Area, string> = {
  requisitions: "Requisitions",
  onboarding: "Onboarding",
  compliance: "The compliance calendar",
  trends: "Trends",
  "state-rules": "State rules",
  people: "People",
};

/** Shows the page only to roles that can open it; others get a plain explanation and a way on. */
export function RoleGate({ area, children }: { area: Area; children: ReactNode }) {
  const { doc, viewer } = useTeam();
  if (!doc || canSee(viewer, area)) return <>{children}</>;
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-3 rounded-lg border border-dashed bg-card p-5">
      <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
        <EyeOff aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        Not part of the {ROLE_LABELS[viewer.role]} view
      </h1>
      <p>
        {AREA_LABELS[area]} {area === "requisitions" || area === "state-rules" || area === "people" ? "aren't" : "isn't"} something the {ROLE_LABELS[viewer.role]} role works on. Go to the dashboard, or
        switch to HR Admin above to see everything.
      </p>
      <Button asChild size="lg" className="w-fit">
        <Link href="/team/">Go to Dashboard</Link>
      </Button>
    </div>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { CompHidden, useHideComp } from "@/components/c3/comp";
import { Field, MoneyInput } from "@/components/c3/field";
import { formatMoneyInput } from "@/lib/derive";
import { useActions, useDoc } from "@/lib/store/context";

/** Settings: the yearly base the person is aiming for, and the lowest they'd accept. */
export function OfferTargets() {
  const doc = useDoc();
  const hidden = useHideComp();
  if (!doc) return null;
  if (hidden) {
    return (
      <p>
        <CompHidden /> Turn off Hide Comp to see or change your targets.
      </p>
    );
  }
  const pay = doc.workspace.settings.pay;
  return <TargetsForm key={`${pay?.targetBase}-${pay?.walkAwayBase}`} target={pay?.targetBase} walkAway={pay?.walkAwayBase} />;
}

function TargetsForm({ target, walkAway }: { target?: number; walkAway?: number }) {
  const doc = useDoc();
  const { guard } = useActions();
  const [t, setT] = useState(target === undefined ? "" : formatMoneyInput(String(target)));
  const [w, setW] = useState(walkAway === undefined ? "" : formatMoneyInput(String(walkAway)));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const num = (v: string) => (v.trim() === "" ? undefined : Number(v.replace(/[$,\s]/g, "")));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const tv = num(t);
    const wv = num(w);
    const next: Record<string, string> = {};
    if (tv !== undefined && (Number.isNaN(tv) || tv < 0)) next.t = "Enter a yearly amount, like $160,000.";
    if (wv !== undefined && (Number.isNaN(wv) || wv < 0)) next.w = "Enter a yearly amount, like $140,000.";
    if (tv !== undefined && wv !== undefined && wv > tv) next.w = "Your walk-away should be at or below your target.";
    setErrors(next);
    if (Object.keys(next).length || !doc) return;
    const pay = doc.workspace.settings.pay ?? { daysOffPerYear: 20, healthCoverageCost: 0 };
    guard(
      (r) => r.updateSettings({ pay: { ...pay, targetBase: tv, walkAwayBase: wv } }),
      () => "Offer targets saved",
    );
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <div className="field-grid grid gap-x-4 gap-y-4 sm:grid-cols-2">
        <Field label="Target Base (per Year)" hint="What you're aiming for" error={errors.t}>
          {(p) => <MoneyInput {...p} value={t} onValueChange={setT} />}
        </Field>
        <Field label="Walk-Away Base (per Year)" hint="The lowest you'd accept. Accepting below it gets a warning." error={errors.w}>
          {(p) => <MoneyInput {...p} value={w} onValueChange={setW} />}
        </Field>
      </div>
      <div>
        <Button type="submit" variant="outline">
          Save Targets
        </Button>
      </div>
    </form>
  );
}

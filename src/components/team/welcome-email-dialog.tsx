"use client";

import { useRef, useState } from "react";
import { Copy, Mail, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, TextArea, TextInput } from "@/components/c3/field";
import { useC3 } from "@/lib/store/context";
import { canCheckTask } from "@/lib/team/roles";
import type { Hire, OnboardingTask } from "@/lib/team/schema";
import { useTeam } from "@/lib/team/store";
import { buildWelcomeEmail, emailAsText, isEmail, mailtoHref, type WelcomeEmail } from "@/lib/team/welcome-email";

/**
 * Draft the welcome email from the hire's record, then copy it or open it in
 * the person's own email app. The demo has no server, so it never sends
 * email itself; the person reviews and sends it.
 */
export function WelcomeEmailButton({ hire, task }: { hire: Hire; task: OnboardingTask }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="lg" className="w-fit">
          <Mail aria-hidden="true" />
          Draft Welcome Email<span className="sr-only"> for {hire.name}</span>
        </Button>
      </DialogTrigger>
      {/* Mounted only while open, so each opening starts from a fresh draft. */}
      {open ? <WelcomeEmailForm hire={hire} task={task} onClose={() => setOpen(false)} /> : null}
    </Dialog>
  );
}

function WelcomeEmailForm({ hire, task, onClose }: { hire: Hire; task: OnboardingTask; onClose: () => void }) {
  const { fullDoc, viewer, toggleTask } = useTeam();
  const { announce } = useC3();
  const [email, setEmail] = useState<WelcomeEmail>(() => (fullDoc ? buildWelcomeEmail(hire, fullDoc) : { to: "", subject: "", body: "" }));
  const [copyFailed, setCopyFailed] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const set = (patch: Partial<WelcomeEmail>) => setEmail((e) => ({ ...e, ...patch }));
  const toError = email.to.trim() && !isEmail(email.to) ? "Enter an email address, like name@example.com, or leave it empty to add it in your email app." : undefined;
  const canMark = !task.doneAt && canCheckTask(viewer, task);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(emailAsText(email));
      setCopyFailed(false);
      announce("Email copied");
    } catch {
      setCopyFailed(true);
      announce("Couldn't copy. Select the message and copy it.");
      requestAnimationFrame(() => bodyRef.current?.select());
    }
  };

  return (
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle className="pr-8">Welcome email for {hire.name}</DialogTitle>
        <DialogDescription>Drafted from their start date, location and checklist. Edit anything, then copy it or open it in your email app to send.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4">
        <Field label="To" hint={email.to ? undefined : "No email on file. Add one here or in your email app."} error={toError}>
          {(p) => <TextInput {...p} type="email" autoComplete="off" value={email.to} onChange={(e) => set({ to: e.target.value })} />}
        </Field>
        <Field label="Subject">{(p) => <TextInput {...p} value={email.subject} onChange={(e) => set({ subject: e.target.value })} />}</Field>
        <Field label="Message" hint={copyFailed ? "Your browser blocked copying. Select the message and copy it." : undefined}>
          {(p) => <TextArea {...p} ref={bodyRef} rows={14} value={email.body} onChange={(e) => set({ body: e.target.value })} />}
        </Field>
        <p className="flex items-start gap-2 rounded-lg border bg-notice-bg px-4 py-3 text-sm text-notice-fg">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>Keep sensitive details out of email: no Social Security numbers, bank details or document images. Those are collected in the HR system.</span>
        </p>
      </div>
      <DialogFooter className="flex-wrap gap-2">
        <Button type="button" variant="outline" size="lg" onClick={copy}>
          <Copy aria-hidden="true" />
          Copy Email
        </Button>
        <Button asChild variant={canMark ? "outline" : "default"} size="lg">
          <a href={mailtoHref(email)}>
            <Mail aria-hidden="true" />
            Open in Email
          </a>
        </Button>
        {canMark ? (
          <Button
            type="button"
            size="lg"
            onClick={() => {
              const r = toggleTask(hire.id, task.id);
              if (r) announce("Welcome email marked as sent");
              onClose();
            }}
          >
            Mark as Sent
          </Button>
        ) : null}
      </DialogFooter>
    </DialogContent>
  );
}

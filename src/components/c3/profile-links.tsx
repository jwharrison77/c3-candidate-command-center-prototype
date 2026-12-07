"use client";

import { useState, type FormEvent, type RefObject } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, TextInput } from "@/components/c3/field";
import { displayUrl, LINK_HINTS, LINK_KINDS, LINK_LABELS, validateLinks, type LinkKind, type ProfileLink, type ProfileLinks } from "@/lib/links";
import { useC3 } from "@/lib/store/context";
import { cn } from "@/lib/utils";

/**
 * Profile links as real links that open in a new tab. `owner` names whose
 * links they are, for screen readers, when several people's links share a page.
 */
export function ProfileLinkList({ links, owner, showUrl = false, copy = false, className }: { links: ProfileLink[]; owner?: string; showUrl?: boolean; copy?: boolean; className?: string }) {
  const { announce } = useC3();
  if (!links.length) return null;
  return (
    <ul className={cn("flex flex-wrap gap-x-4", showUrl && "grid gap-x-0 gap-y-1", className)} aria-label={owner ? `Links for ${owner}` : "Links"}>
      {links.map((l) => (
        <li key={l.kind} className="flex min-w-0 flex-wrap items-center gap-x-2">
          <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-sm font-medium underline underline-offset-4">
            <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 break-all">
              {LINK_LABELS[l.kind]}
              {showUrl ? <span className="font-normal text-muted-foreground">: {displayUrl(l.url)}</span> : null}
              {owner ? <span className="sr-only">: {owner}</span> : null}
              <span className="sr-only"> (opens in a new tab)</span>
            </span>
          </a>
          {copy ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Copy ${LINK_LABELS[l.kind]} link`}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(l.url);
                  announce(`${LINK_LABELS[l.kind]} link copied`);
                } catch {
                  announce(`Couldn't copy. Select the ${LINK_LABELS[l.kind]} link and copy it.`);
                }
              }}
            >
              <Copy aria-hidden="true" />
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** One web address field per link kind. Field names match the kinds, so a form can focus the first error. */
export function LinkFields({ values, errors, onChange, className }: { values: ProfileLinks; errors: Partial<Record<LinkKind, string>>; onChange: (v: ProfileLinks) => void; className?: string }) {
  return (
    <div className={cn("field-grid grid gap-x-6 gap-y-5 sm:grid-cols-2", className)}>
      {LINK_KINDS.map((kind) => (
        <Field key={kind} label={LINK_LABELS[kind]} hint={LINK_HINTS[kind]} error={errors[kind]}>
          {(p) => (
            <TextInput
              {...p}
              name={`link-${kind}`}
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={values[kind] ?? ""}
              onChange={(e) => onChange({ ...values, [kind]: e.target.value })}
            />
          )}
        </Field>
      ))}
    </div>
  );
}

/** Check link fields on submit. Focuses the first field with an error and returns null, or returns the cleaned links. */
export function submitLinks(form: HTMLFormElement, values: ProfileLinks, setErrors: (e: Partial<Record<LinkKind, string>>) => void): ProfileLinks | null {
  const { links, errors } = validateLinks(values);
  setErrors(errors);
  const first = LINK_KINDS.find((k) => errors[k]);
  if (first) {
    (form.elements.namedItem(`link-${first}`) as HTMLElement | null)?.focus();
    return null;
  }
  return links;
}

/** Edit someone's links in a dialog. Mount it with a key per person so it starts from their saved links. */
export function LinksDialog({
  open,
  name,
  initial,
  returnTo,
  onSave,
  onClose,
}: {
  open: boolean;
  name: string;
  initial: ProfileLinks;
  returnTo?: RefObject<HTMLElement | null>;
  onSave: (links: ProfileLinks) => void;
  onClose: () => void;
}) {
  const [values, setValues] = useState<ProfileLinks>(initial);
  const [errors, setErrors] = useState<Partial<Record<LinkKind, string>>>({});

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const links = submitLinks(e.currentTarget, values, setErrors);
    if (links) onSave(links);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent
        className="sm:max-w-xl"
        onCloseAutoFocus={(e) => {
          if (returnTo?.current?.isConnected) {
            e.preventDefault();
            returnTo.current.focus();
          }
        }}
      >
        <form onSubmit={submit} noValidate className="grid gap-5">
          <DialogHeader>
            <DialogTitle className="pr-8">Links for {name}</DialogTitle>
            <DialogDescription>Add web addresses, like linkedin.com/in/name. Only web links are saved, and they open in a new tab. Leave a field empty to remove it.</DialogDescription>
          </DialogHeader>
          <LinkFields values={values} errors={errors} onChange={setValues} />
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="lg">
              Save Links
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

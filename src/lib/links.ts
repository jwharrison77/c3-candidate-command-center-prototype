/**
 * Profile links (LinkedIn, GitHub, a portfolio, social media), shared by the
 * job search and the Hiring Team demo. Only web addresses are kept: anything
 * that isn't http or https, like a javascript: link, is rejected, so a saved
 * link can't run code when someone opens it.
 */

export const LINK_KINDS = ["linkedin", "github", "portfolio", "other"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

export const LINK_LABELS: Record<LinkKind, string> = {
  linkedin: "LinkedIn",
  github: "GitHub",
  portfolio: "Portfolio",
  other: "Other Link",
};

export const LINK_HINTS: Partial<Record<LinkKind, string>> = {
  other: "Social media, a personal site or anything else",
};

export type ProfileLinks = Partial<Record<LinkKind, string>>;

export interface ProfileLink {
  kind: LinkKind;
  url: string;
}

/**
 * A web address ready to save, or null when it isn't one. Adds https:// when
 * the scheme is missing, so "github.com/name" works.
 */
export function normalizeUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** Saved links in a fixed order, skipping empty or unsafe ones. */
export function linkList(links: ProfileLinks | undefined): ProfileLink[] {
  if (!links) return [];
  return LINK_KINDS.flatMap((kind) => {
    const url = links[kind] ? normalizeUrl(links[kind]!) : null;
    return url ? [{ kind, url }] : [];
  });
}

/** A short form of the address for display, like "github.com/avery". */
export function displayUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/$/, "");
    return `${u.hostname.replace(/^www\./, "")}${path}`;
  } catch {
    return url;
  }
}

/**
 * Check a set of form values. Returns the cleaned links, or an error message
 * per field that isn't a web address.
 */
export function validateLinks(values: ProfileLinks): { links: ProfileLinks; errors: Partial<Record<LinkKind, string>> } {
  const links: ProfileLinks = {};
  const errors: Partial<Record<LinkKind, string>> = {};
  for (const kind of LINK_KINDS) {
    const raw = values[kind]?.trim();
    if (!raw) continue;
    const url = normalizeUrl(raw);
    if (url) links[kind] = url;
    else errors[kind] = `Enter a web address, like ${kind === "github" ? "github.com/name" : kind === "linkedin" ? "linkedin.com/in/name" : "example.com"}.`;
  }
  return { links, errors };
}

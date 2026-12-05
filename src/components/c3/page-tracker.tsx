"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { recordPage } from "@/lib/nav-history";

/**
 * Records each in-app page visited in this tab, so Back links can return to
 * the page the person came from. Renders nothing. Needs a Suspense boundary
 * because it reads the query string in a static export.
 */
export function PageTracker() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => {
    const path = pathname.endsWith("/") ? pathname : `${pathname}/`;
    recordPage(`${path}${search ? `?${search}` : ""}${window.location.hash}`);
  }, [pathname, search]);
  return null;
}

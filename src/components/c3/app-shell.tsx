"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  FileText,
  FlaskConical,
  KanbanSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Sun,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { CommandBar } from "@/components/c3/command-bar";
import { PageTracker } from "@/components/c3/page-tracker";
import { RecoveryScreen } from "@/components/c3/recovery-screen";
import { Wordmark } from "@/components/c3/wordmark";
import { cn } from "@/lib/utils";
import { isTypingTarget } from "@/lib/hooks";
import { useC3 } from "@/lib/store/context";

/**
 * The phone tab bar holds five items at most (six don't fit at 320 to 390px),
 * so Settings moves to a gear in the phone header instead.
 */
const NAV: { href: string; label: string; icon: LucideIcon; inTabBar: boolean }[] = [
  { href: "/", label: "Today", icon: Sun, inTabBar: true },
  { href: "/pipeline/", label: "Pipeline", icon: KanbanSquare, inTabBar: true },
  { href: "/interviews/", label: "Interviews", icon: CalendarDays, inTabBar: true },
  { href: "/pay/", label: "Pay", icon: Wallet, inTabBar: true },
  { href: "/resumes/", label: "Resumes", icon: FileText, inTabBar: true },
  { href: "/settings/", label: "Settings", icon: Settings, inTabBar: false },
];

function normalize(path: string | null): string {
  if (!path) return "/";
  return path.endsWith("/") ? path : `${path}/`;
}

function NavLinks({ variant }: { variant: "side" | "bottom" }) {
  const pathname = normalize(usePathname());
  const { railCollapsed } = useC3();
  const iconOnly = variant === "side" && railCollapsed;
  return (
    <ul className={variant === "side" ? "grid gap-1" : "grid grid-cols-5"}>
      {NAV.filter((n) => variant === "side" || n.inTabBar).map(({ href, label, icon: Icon }) => {
        const current = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <li key={href}>
            <Link
              href={href}
              aria-current={current ? "page" : undefined}
              // Icon-only rail: the browser tooltip shows the name (the link text stays for screen readers).
              title={iconOnly ? label : undefined}
              className={cn(
                "flex items-center font-medium",
                variant === "side"
                  ? "relative min-h-11 gap-3 rounded-lg px-3 rail-collapsed:justify-center rail-collapsed:px-0"
                  : "min-h-14 flex-col justify-center gap-0.5 rounded-md px-1 text-sm",
                variant === "side"
                  ? current
                    ? "bg-rail-active text-rail-fg before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-full before:bg-rail-accent"
                    : "text-rail-muted hover:bg-rail-active hover:text-rail-fg"
                  : current
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon
                aria-hidden="true"
                className={cn("size-4 shrink-0", variant === "bottom" && "size-5", variant === "bottom" && current && "text-primary", variant === "side" && "rail-collapsed:size-5")}
              />
              <span
                className={cn(
                  current && variant === "bottom" && "font-semibold underline underline-offset-4",
                  variant === "side" && "rail-collapsed:sr-only",
                )}
              >
                {label}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Phone only: Settings isn't in the tab bar, so it lives in the header. */
function SettingsLink() {
  const pathname = normalize(usePathname());
  const current = pathname.startsWith("/settings/");
  return (
    <Button asChild variant="ghost" size="icon" className="md:hidden">
      <Link href="/settings/" aria-current={current ? "page" : undefined} aria-label="Settings" title="Settings">
        <Settings aria-hidden="true" className={cn(current && "text-primary")} />
      </Link>
    </Button>
  );
}

/** Collapses the desktop rail to icons, giving the page (and the Pipeline board) more width. */
function RailToggle() {
  const { railCollapsed, setRailCollapsed, announce } = useC3();
  const Icon = railCollapsed ? PanelLeftOpen : PanelLeftClose;
  const label = railCollapsed ? "Expand Sidebar" : "Collapse Sidebar";
  return (
    <button
      type="button"
      title={railCollapsed ? label : undefined}
      onClick={() => {
        setRailCollapsed(!railCollapsed);
        announce(railCollapsed ? "Sidebar expanded" : "Sidebar collapsed");
      }}
      className="flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium text-rail-muted hover:bg-rail-active hover:text-rail-fg rail-collapsed:justify-center rail-collapsed:px-0"
    >
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      <span className="whitespace-nowrap rail-collapsed:sr-only">{label}</span>
    </button>
  );
}

function HideCompToggle() {
  const { repo, state, announce } = useC3();
  const hide = state?.status === "ready" ? state.doc.workspace.settings.hideComp : false;
  return (
    <div className="flex items-center gap-2">
      <Switch
        id="hide-comp"
        checked={hide}
        disabled={state?.status !== "ready"}
        onCheckedChange={(on) => {
          repo?.updateSettings({ hideComp: on });
          announce(on ? "Compensation hidden" : "Compensation shown");
        }}
        aria-keyshortcuts="Shift+H"
      />
      <label htmlFor="hide-comp" className="text-sm font-medium whitespace-nowrap">
        Hide Comp
      </label>
    </div>
  );
}

function DemoBanner() {
  const { isDemo, resetDemo, exitDemo } = useC3();
  if (!isDemo) return null;
  return (
    <section
      aria-label="Demo mode"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-notice-bg px-4 py-2 text-notice-fg md:px-6"
    >
      <p className="flex items-center gap-2 font-medium">
        <FlaskConical aria-hidden="true" className="size-4" />
        Demo data. Changes aren&apos;t saved.
      </p>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={resetDemo}>
          Reset Demo
        </Button>
        <Button size="sm" variant="outline" onClick={exitDemo}>
          Exit Demo
        </Button>
      </div>
    </section>
  );
}

/** Polite live region for moves and saves; doubles as a brief visual status toast. */
function StatusRegion() {
  const { message } = useC3();
  const [dismissedId, setDismissedId] = useState<number | null>(null);
  const visible = !!message && message.id !== dismissedId;
  useEffect(() => {
    if (!message) return;
    const t = window.setTimeout(() => setDismissedId(message.id), 5000);
    return () => window.clearTimeout(t);
  }, [message]);
  return (
    <div
      id="app-live-region"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-20 z-50 mx-auto w-fit max-w-[calc(100%-2rem)] rounded-lg bg-rail px-4 py-2 text-sm text-rail-fg shadow-lg md:bottom-6",
        !visible && "sr-only",
      )}
    >
      {message ? <span key={message.id}>{message.text}</span> : null}
    </div>
  );
}

function useGlobalShortcuts() {
  const { openCommand, command, repo, state, announce } = useC3();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openCommand();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      // Single-key shortcuts stay quiet while any dialog or menu is open.
      if (command.open || document.querySelector('[role="dialog"],[role="alertdialog"],[role="menu"]')) return;
      if (e.key === "n" && !e.shiftKey) {
        e.preventDefault();
        openCommand();
      } else if (e.key === "H" && e.shiftKey && state?.status === "ready") {
        e.preventDefault();
        const on = !state.doc.workspace.settings.hideComp;
        repo?.updateSettings({ hideComp: on });
        announce(on ? "Compensation hidden" : "Compensation shown");
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openCommand, command.open, repo, state, announce]);
}

export function AppShell({ children }: { children: ReactNode }) {
  const { state, isDemo, openCommand } = useC3();
  useGlobalShortcuts();

  return (
    <div className="flex min-h-dvh">
      <Suspense fallback={null}>
        <PageTracker />
      </Suspense>
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to Content
      </a>

      <aside
        id="app-rail"
        className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-8 overflow-hidden bg-rail px-4 py-5 text-rail-fg motion-safe:transition-[width] motion-safe:duration-200 md:flex rail-collapsed:w-[4.5rem] rail-collapsed:px-3 [&_:focus-visible]:outline-rail-accent"
      >
        <div className="grid gap-1.5">
          <Wordmark onRail className="rail-collapsed:justify-self-center" />
          <p className="pl-[2.875rem] text-sm whitespace-nowrap text-rail-muted rail-collapsed:hidden">Your job search, cubed.</p>
        </div>
        <nav aria-label="Main">
          <NavLinks variant="side" />
        </nav>
        <div className="mt-auto grid gap-3 text-sm text-rail-muted">
          <RailToggle />
          <div className="grid gap-3 rail-collapsed:hidden">
            <p>
              Shortcuts: <kbd className="font-mono text-rail-fg">N</kbd> quick add,{" "}
              <kbd className="font-mono text-rail-fg">Ctrl/⌘ K</kbd> search, <kbd className="font-mono text-rail-fg">Shift H</kbd>{" "}
              hide comp.
            </p>
            <p className="border-t border-white/15 pt-3">Design inspired by ADP. Not affiliated with ADP.</p>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 border-b bg-card/95 shadow-xs backdrop-blur supports-[backdrop-filter]:bg-card/85">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 md:px-6">
            <Wordmark compact className="md:hidden" />
            <Button
              variant="outline"
              size="lg"
              onClick={() => openCommand()}
              aria-keyshortcuts="N Control+K Meta+K"
              className="min-w-0 flex-1 justify-start rounded-full bg-background text-muted-foreground sm:max-w-md"
            >
              <Search aria-hidden="true" />
              <span className="truncate">Quick Add or Search</span>
              <kbd aria-hidden="true" className="ml-auto hidden rounded border px-1.5 font-mono text-sm sm:inline">
                N
              </kbd>
            </Button>
            <div className="ml-auto flex items-center gap-3">
              {isDemo ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-notice-bg px-2 py-0.5 text-sm font-medium text-notice-fg">
                  <FlaskConical aria-hidden="true" className="size-3.5" />
                  Demo Mode
                </span>
              ) : null}
              <HideCompToggle />
              <SettingsLink />
            </div>
          </div>
          <DemoBanner />
        </header>

        <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-4 pt-6 pb-24 outline-none md:px-6 md:pt-8 md:pb-12 xl:px-8">
          {state === null ? (
            <p className="text-sm text-muted-foreground" role="status">
              Loading your job search…
            </p>
          ) : state.status === "corrupt" ? (
            <RecoveryScreen raw={state.raw} error={state.error} />
          ) : (
            children
          )}
        </main>
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t bg-card md:hidden">
        <NavLinks variant="bottom" />
      </nav>

      <CommandBar />
      <StatusRegion />
    </div>
  );
}

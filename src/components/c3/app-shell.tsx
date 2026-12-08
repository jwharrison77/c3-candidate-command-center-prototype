"use client";

import { Suspense, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChartColumn,
  BriefcaseBusiness,
  CalendarDays,
  ClipboardCheck,
  Eye,
  EyeOff,
  FileText,
  FlaskConical,
  KanbanSquare,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
  Search,
  Settings,
  Sparkles,
  Sun,
  Users,
  UserSearch,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { CommandBar } from "@/components/c3/command-bar";
import { AskPanel } from "@/components/c3/ask/ask-panel";
import { ShortcutsDialog } from "@/components/c3/shortcuts-dialog";
import { useAi } from "@/lib/ai/context";
import { PageTracker } from "@/components/c3/page-tracker";
import { RecoveryScreen } from "@/components/c3/recovery-screen";
import { Wordmark } from "@/components/c3/wordmark";
import { cn } from "@/lib/utils";
import { isTypingTarget } from "@/lib/hooks";
import { useC3 } from "@/lib/store/context";
import { canSee, readViewer, serverViewer, subscribeViewer, type Area } from "@/lib/team/roles";

/**
 * The phone tab bar holds five items at most (six don't fit at 320 to 390px),
 * so Settings moves to a gear in the phone header instead.
 */
/** `also` lists other routes that count as this item, like a detail page. */
/** `tabLabel` is a shorter name for the phone tab bar, where four labels must fit in 320px. */
type NavItem = { href: string; label: string; tabLabel?: string; icon: LucideIcon; inTabBar: boolean; inRail?: boolean; also?: string[]; area?: Area };

const NAV: NavItem[] = [
  { href: "/", label: "Today", icon: Sun, inTabBar: true },
  { href: "/pipeline/", label: "Pipeline", icon: KanbanSquare, inTabBar: true },
  { href: "/interviews/", label: "Interviews", icon: CalendarDays, inTabBar: true },
  { href: "/pay/", label: "Pay", icon: Wallet, inTabBar: true },
  { href: "/resumes/", label: "Resumes", icon: FileText, inTabBar: true },
  { href: "/reports/", label: "Reports", icon: ChartColumn, inTabBar: false },
  { href: "/settings/", label: "Settings", icon: Settings, inTabBar: false },
];

/**
 * The Hiring Team demo. On phones the tab bar also links back to the job
 * search, since the rail's workspace switch isn't shown there.
 */
const TEAM_NAV: NavItem[] = [
  { href: "/team/", label: "Dashboard", tabLabel: "Home", icon: LayoutDashboard, inTabBar: true },
  { href: "/team/requisitions/", label: "Requisitions", icon: UserSearch, inTabBar: true, also: ["/team/requisition/"], area: "requisitions" },
  { href: "/team/onboarding/", label: "Onboarding", icon: ClipboardCheck, inTabBar: true, area: "onboarding" },
  // Rail only: the phone tab bar fits four tabs. People is linked from the dashboard, and the rules from Onboarding.
  { href: "/team/people/", label: "People", icon: UsersRound, inTabBar: false, area: "people" },
  { href: "/team/state-rules/", label: "State Rules", icon: Scale, inTabBar: false, area: "state-rules" },
  { href: "/", label: "Job Search", icon: BriefcaseBusiness, inTabBar: true, inRail: false },
];

/** Pages under /team/ belong to the Hiring Team demo workspace. */
export function isTeamPath(pathname: string | null): boolean {
  return normalize(pathname).startsWith("/team/");
}

function normalize(path: string | null): string {
  if (!path) return "/";
  return path.endsWith("/") ? path : `${path}/`;
}

function NavLinks({ variant }: { variant: "side" | "bottom" }) {
  const pathname = normalize(usePathname());
  const { railCollapsed } = useC3();
  const iconOnly = variant === "side" && railCollapsed;
  const team = isTeamPath(pathname);
  const viewer = useSyncExternalStore(subscribeViewer, readViewer, serverViewer);
  // Team nav follows the role: a page the role can't open isn't offered.
  const items = (team ? TEAM_NAV.filter((n) => !n.area || canSee(viewer, n.area)) : NAV).filter((n) => (variant === "side" ? n.inRail !== false : n.inTabBar));
  return (
    // Phone tabs size to their labels and share the spare width, so "Interviews" fits at 320px.
    <ul className={variant === "side" ? "grid gap-1" : "flex"}>
      {items.map(({ href, label: fullLabel, tabLabel, icon: Icon, also }) => {
        const label = variant === "bottom" && tabLabel ? tabLabel : fullLabel;
        // "/" and "/team/" are section homes, so they only match exactly.
        const current = href === "/" || href === "/team/" ? pathname === href : [href, ...(also ?? [])].some((h) => pathname.startsWith(h));
        return (
          <li key={href} className={variant === "bottom" ? "flex-auto" : undefined}>
            <Link
              href={href}
              aria-current={current ? "page" : undefined}
              // Icon-only rail: the browser tooltip shows the name (the link text stays for screen readers).
              title={iconOnly ? label : undefined}
              className={cn(
                "flex items-center font-medium",
                variant === "side"
                  ? "relative min-h-11 gap-3 rounded-lg px-3 rail-collapsed:justify-center rail-collapsed:px-0"
                  : "min-h-14 flex-col justify-center gap-0.5 rounded-md px-1 text-sm whitespace-nowrap",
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

/**
 * Hide Comp. On phones it's an icon switch, so the header fits on one row;
 * from md up it's a switch with a visible label. Only one is ever displayed.
 */
function HideCompToggle() {
  const { repo, state, announce } = useC3();
  const hide = state?.status === "ready" ? state.doc.workspace.settings.hideComp : false;
  const disabled = state?.status !== "ready";
  const set = (on: boolean) => {
    repo?.updateSettings({ hideComp: on });
    announce(on ? "Compensation hidden" : "Compensation shown");
  };
  const Icon = hide ? EyeOff : Eye;
  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked={hide}
        aria-label="Hide Comp"
        aria-keyshortcuts="Shift+H"
        title={hide ? "Comp Hidden: Tap to Show" : "Comp Shown: Tap to Hide"}
        disabled={disabled}
        onClick={() => set(!hide)}
        className={cn(
          "inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent disabled:opacity-60 md:hidden",
          hide && "bg-accent text-foreground",
        )}
      >
        <Icon aria-hidden="true" className="size-5" />
      </button>
      <div className="hidden items-center gap-2 md:flex">
        <Switch id="hide-comp" checked={hide} disabled={disabled} onCheckedChange={set} aria-keyshortcuts="Shift+H" />
        <label htmlFor="hide-comp" className="flex min-h-11 cursor-pointer items-center text-sm font-medium whitespace-nowrap">
          Hide Comp
        </label>
      </div>
    </>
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
        "pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto w-fit max-w-[calc(100%-2rem)] rounded-lg bg-rail px-4 py-2 text-sm text-rail-fg shadow-lg md:bottom-6",
        !visible && "sr-only",
      )}
    >
      {message ? <span key={message.id}>{message.text}</span> : null}
    </div>
  );
}

function useGlobalShortcuts() {
  const { openCommand, command, repo, state, announce } = useC3();
  const { openAsk, panelOpen, singleKeyShortcuts, setShortcutsOpen } = useAi();
  // Quick add, search, Ask C3 and Hide Comp act on the job search, so they're off in the Hiring Team demo.
  const team = isTeamPath(usePathname());
  useEffect(() => {
    if (team) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openCommand();
        return;
      }
      // Single-key shortcuts can be turned off in Settings (WCAG 2.1.4).
      if (!singleKeyShortcuts || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      // Single-key shortcuts stay quiet while any dialog or menu is open.
      if (command.open || panelOpen || document.querySelector('[role="dialog"],[role="alertdialog"],[role="menu"]')) return;
      if (e.key === "n" && !e.shiftKey) {
        e.preventDefault();
        openCommand();
      } else if (e.key === "/") {
        e.preventDefault();
        openAsk();
      } else if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (e.key === "H" && e.shiftKey && state?.status === "ready") {
        e.preventDefault();
        const on = !state.doc.workspace.settings.hideComp;
        repo?.updateSettings({ hideComp: on });
        announce(on ? "Compensation hidden" : "Compensation shown");
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [team, openCommand, command.open, repo, state, announce, openAsk, panelOpen, singleKeyShortcuts, setShortcutsOpen]);
}

/** Opens Ask C3. A labelled button from sm up; an icon button on phones, where the header is tight. */
function AskButton() {
  const { openAsk, singleKeyShortcuts } = useAi();
  return (
    <Button
      variant="outline"
      onClick={() => openAsk()}
      aria-keyshortcuts={singleKeyShortcuts ? "/" : undefined}
      className="size-11 shrink-0 px-0 sm:h-11 sm:w-auto sm:px-3"
    >
      <Sparkles aria-hidden="true" className="text-insight" />
      <span className="sr-only sm:not-sr-only">Ask C3</span>
      <kbd aria-hidden="true" className="hidden rounded border px-1.5 font-mono text-sm lg:inline">
        /
      </kbd>
    </Button>
  );
}

function ShortcutsHint() {
  const { singleKeyShortcuts, setShortcutsOpen } = useAi();
  return (
    <div className="grid gap-1">
      {singleKeyShortcuts ? (
        <p>
          Shortcuts: <kbd className="font-mono text-rail-fg">N</kbd> quick add, <kbd className="font-mono text-rail-fg">/</kbd> Ask C3,{" "}
          <kbd className="font-mono text-rail-fg">Ctrl/⌘ K</kbd> search, <kbd className="font-mono text-rail-fg">Shift H</kbd> hide comp.
        </p>
      ) : (
        <p>
          Shortcut: <kbd className="font-mono text-rail-fg">Ctrl/⌘ K</kbd> search. Single-key shortcuts are off.
        </p>
      )}
      <button type="button" onClick={() => setShortcutsOpen(true)} className="flex min-h-11 items-center text-left font-medium text-rail-fg underline underline-offset-2">
        All Keyboard Shortcuts
      </button>
    </div>
  );
}

/**
 * Switches between the person's own job search and the Hiring Team demo.
 * Shown on the desktop rail; phones use the tab bar and the Settings page.
 */
function WorkspaceSwitch() {
  const team = isTeamPath(usePathname());
  const items = [
    { href: "/", label: "My Job Search", icon: BriefcaseBusiness, current: !team },
    { href: "/team/", label: "Hiring Team (Demo)", icon: Users, current: team },
  ];
  return (
    <nav aria-label="Workspace" className="rail-collapsed:hidden">
      <ul className="grid gap-1 rounded-lg bg-white/5 p-1">
        {items.map(({ href, label, icon: Icon, current }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-2 rounded-md px-2.5 text-sm font-medium",
                current ? "bg-rail-active text-rail-fg" : "text-rail-muted hover:bg-rail-active hover:text-rail-fg",
              )}
            >
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { state, isDemo, openCommand } = useC3();
  const team = isTeamPath(usePathname());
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
          <p className="pl-[2.875rem] text-sm whitespace-nowrap text-rail-muted rail-collapsed:hidden">
            {team ? "Hiring, cubed." : "Your job search, cubed."}
          </p>
        </div>
        <WorkspaceSwitch />
        <nav aria-label="Main">
          <NavLinks variant="side" />
        </nav>
        <div className="mt-auto grid gap-3 text-sm text-rail-muted">
          <RailToggle />
          <div className="grid gap-3 rail-collapsed:hidden">
            {team ? null : <ShortcutsHint />}
            <p className="border-t border-white/15 pt-3">Design inspired by ADP. Not affiliated with ADP.</p>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 border-b bg-card/95 shadow-xs backdrop-blur supports-[backdrop-filter]:bg-card/85">
          <div className="flex items-center gap-2 px-4 py-2 md:flex-wrap md:gap-x-3 md:gap-y-2 md:px-6 md:py-2.5">
            <Wordmark compact className="size-11 shrink-0 justify-center md:hidden" />
            {team ? (
              <>
                <p className="flex min-w-0 flex-1 items-center gap-2 font-semibold">
                  <Users aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                  <span className="truncate">Hiring Team</span>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-notice-bg px-2 py-0.5 text-sm font-medium text-notice-fg">
                    <FlaskConical aria-hidden="true" className="size-3.5" />
                    Demo
                  </span>
                </p>
                <div className="ml-auto flex shrink-0 items-center">
                  <SettingsLink />
                </div>
              </>
            ) : (
              <>
              <Button
                variant="outline"
                size="lg"
                onClick={() => openCommand()}
                aria-keyshortcuts="N Control+K Meta+K"
                className="min-w-0 flex-1 justify-start rounded-full bg-background text-muted-foreground sm:max-w-md"
              >
                <Search aria-hidden="true" />
                {/* Phones show "Search"; the full name stays for screen readers. */}
                <span className="truncate">
                  <span className="sr-only sm:not-sr-only">Quick Add or </span>Search
                </span>
                <kbd aria-hidden="true" className="ml-auto hidden rounded border px-1.5 font-mono text-sm sm:inline">
                  N
                </kbd>
              </Button>
              <div className="ml-auto flex shrink-0 items-center gap-1 md:gap-3">
                {isDemo ? (
                  <span className="hidden items-center gap-1 rounded-full md:inline-flex bg-notice-bg px-2 py-0.5 text-sm font-medium text-notice-fg">
                    <FlaskConical aria-hidden="true" className="size-3.5" />
                    Demo Mode
                  </span>
                ) : null}
                <AskButton />
                <HideCompToggle />
                <SettingsLink />
              </div>
              </>
            )}
          </div>
        </header>
        {/* Outside the sticky header, so on phones it scrolls away instead of pinning screen space. */}
        {team ? null : <DemoBanner />}

        <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] outline-none md:px-6 md:pt-8 md:pb-12 xl:px-8">
          {team ? (
            // The Hiring Team demo has its own data, so it doesn't wait on the job search document.
            children
          ) : state === null ? (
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

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
        <NavLinks variant="bottom" />
      </nav>

      <CommandBar />
      {team ? null : <AskPanel />}
      <ShortcutsDialog />
      <StatusRegion />
    </div>
  );
}

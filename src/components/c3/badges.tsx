import {
  AlarmClock,
  ArrowLeftRight,
  AtSign,
  Building2,
  CircleDot,
  Hand,
  Hourglass,
  Link2,
  Network,
  MonitorPlay,
  PartyPopper,
  Pause,
  Phone,
  Send,
  UserRoundCheck,
  Users,
  Video,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { quietLabel } from "@/lib/derive";
import type { BallInCourt, InterviewFormat, Source, StageGroup } from "@/lib/schema";

/**
 * Status indicators. Every one pairs an icon with a text label so meaning
 * never depends on colour alone (WCAG 1.4.1). Colour pairs are measured in
 * docs/a11y-contrast.md.
 */

type Tone = "me" | "them" | "stale" | "hold" | "win" | "chip" | "notice";

const TONES: Record<Tone, string> = {
  me: "bg-me-bg text-me-fg",
  them: "bg-them-bg text-them-fg",
  stale: "bg-stale-bg text-stale-fg",
  hold: "bg-hold-bg text-hold-fg",
  win: "bg-win-bg text-win-fg",
  chip: "bg-chip-bg text-chip-fg",
  notice: "bg-notice-bg text-notice-fg",
};

export function Pill({
  tone,
  icon: Icon,
  children,
  className,
}: {
  tone: Tone;
  icon: LucideIcon;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium leading-5",
        TONES[tone],
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="truncate">{children}</span>
    </span>
  );
}

export function BallBadge({ ball }: { ball: BallInCourt }) {
  return ball === "me" ? (
    <Pill tone="me" icon={Hand}>Your move</Pill>
  ) : (
    <Pill tone="them" icon={Hourglass}>Waiting on them</Pill>
  );
}

export function FreshnessBadge({ days }: { days: number }) {
  return <Pill tone="stale" icon={AlarmClock}>{quietLabel(days)}</Pill>;
}

export function HoldBadge() {
  return <Pill tone="hold" icon={Pause}>On hold</Pill>;
}

export function OverdueBadge() {
  return <Pill tone="stale" icon={AlarmClock}>Overdue</Pill>;
}

export function CelebrationBadge({ stageName }: { stageName: string }) {
  return (
    <Pill tone="win" icon={PartyPopper} className="motion-safe:animate-celebrate">
      Nice! {stageName}
    </Pill>
  );
}

const GROUP_ICONS: Record<StageGroup, LucideIcon> = {
  prospecting: CircleDot,
  active: ArrowLeftRight,
  placed: UserRoundCheck,
  closed: CircleDot,
};

export function StageBadge({ name, group }: { name: string; group: StageGroup }) {
  return <Pill tone="chip" icon={GROUP_ICONS[group]}>{name}</Pill>;
}

const FORMAT_ICONS: Record<InterviewFormat, LucideIcon> = {
  Phone: Phone,
  Recorded: MonitorPlay,
  Zoom: Video,
  Onsite: Building2,
};

export function FormatChip({ format }: { format: InterviewFormat }) {
  return <Pill tone="notice" icon={FORMAT_ICONS[format]}>{format}</Pill>;
}

export const SOURCE_ICONS: Record<Source, LucideIcon> = {
  LinkedIn: Network,
  Email: AtSign,
  ATS: Send,
  Referral: Users,
  Direct: Link2,
  Other: CircleDot,
};

export function SourceLabel({ source, atsName }: { source: Source; atsName?: string }) {
  const Icon = SOURCE_ICONS[source];
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      <span>
        <span className="sr-only">Source: </span>
        {source === "ATS" && atsName ? `ATS · ${atsName}` : source}
      </span>
    </span>
  );
}

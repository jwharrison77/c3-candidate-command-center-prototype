import type { ReactNode } from "react";
import { TeamBanner } from "@/components/team/parts";
import { TeamProvider } from "@/lib/team/store";

export default function TeamLayout({ children }: { children: ReactNode }) {
  return (
    <TeamProvider>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <TeamBanner />
        {children}
      </div>
    </TeamProvider>
  );
}

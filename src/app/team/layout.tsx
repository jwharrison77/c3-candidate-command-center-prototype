import type { ReactNode } from "react";
import { TeamBanner } from "@/components/team/parts";
import { RoleBar } from "@/components/team/role-bar";
import { TeamProvider } from "@/lib/team/store";

export default function TeamLayout({ children }: { children: ReactNode }) {
  return (
    <TeamProvider>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <TeamBanner />
        <RoleBar />
        {children}
      </div>
    </TeamProvider>
  );
}

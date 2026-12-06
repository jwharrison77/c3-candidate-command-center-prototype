import type { Metadata } from "next";
import { RoleGate } from "@/components/team/role-bar";
import { TeamStateRulesView } from "@/components/views/team-state-rules-view";

export const metadata: Metadata = { title: "State Rules" };

export default function Page() {
  return (
    <RoleGate area="state-rules">
      <TeamStateRulesView />
    </RoleGate>
  );
}

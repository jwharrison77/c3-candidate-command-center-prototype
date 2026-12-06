import type { Metadata } from "next";
import { RoleGate } from "@/components/team/role-bar";
import { TeamRequisitionsView } from "@/components/views/team-requisitions-view";

export const metadata: Metadata = { title: "Requisitions" };

export default function Page() {
  return (
    <RoleGate area="requisitions">
      <TeamRequisitionsView />
    </RoleGate>
  );
}

import type { Metadata } from "next";
import { RoleGate } from "@/components/team/role-bar";
import { TeamPeopleView } from "@/components/views/team-people-view";

export const metadata: Metadata = { title: "People" };

export default function Page() {
  return (
    <RoleGate area="people">
      <TeamPeopleView />
    </RoleGate>
  );
}

import type { Metadata } from "next";
import { RoleGate } from "@/components/team/role-bar";
import { TeamOnboardingView } from "@/components/views/team-onboarding-view";

export const metadata: Metadata = { title: "Onboarding" };

export default function Page() {
  return (
    <RoleGate area="onboarding">
      <TeamOnboardingView />
    </RoleGate>
  );
}

import type { Metadata } from "next";
import { TeamOnboardingView } from "@/components/views/team-onboarding-view";

export const metadata: Metadata = { title: "Onboarding" };

export default function Page() {
  return <TeamOnboardingView />;
}

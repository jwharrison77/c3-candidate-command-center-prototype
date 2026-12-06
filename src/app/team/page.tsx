import type { Metadata } from "next";
import { TeamDashboardView } from "@/components/views/team-dashboard-view";

export const metadata: Metadata = { title: "Hiring Dashboard" };

export default function Page() {
  return <TeamDashboardView />;
}

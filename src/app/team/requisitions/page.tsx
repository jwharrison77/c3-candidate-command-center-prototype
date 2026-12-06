import type { Metadata } from "next";
import { TeamRequisitionsView } from "@/components/views/team-requisitions-view";

export const metadata: Metadata = { title: "Requisitions" };

export default function Page() {
  return <TeamRequisitionsView />;
}

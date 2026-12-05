import type { Metadata } from "next";
import { PayView } from "@/components/views/pay-view";

export const metadata: Metadata = { title: "Compare Pay" };

export default function Page() {
  return <PayView />;
}

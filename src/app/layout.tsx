import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/c3/app-shell";
import { C3Provider } from "@/lib/store/context";
import { themeBootScript } from "@/lib/store/storage";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "C3 | Candidate Command Center",
    template: "%s · C3 | Candidate Command Center",
  },
  description: "C³ (Candidate Command Center): your job search, cubed.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The theme class is set before hydration by themeBootScript.
    <html lang="en" suppressHydrationWarning className="h-full antialiased">
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body className="min-h-full">
        <C3Provider>
          <AppShell>{children}</AppShell>
        </C3Provider>
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { AppShell } from "@/components/c3/app-shell";
import { C3Provider } from "@/lib/store/context";
import { AiProvider } from "@/lib/ai/context";
import { themeBootScript } from "@/lib/store/storage";
import "./globals.css";

// Downloaded at build time and served from this site; no runtime font requests.
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });

export const metadata: Metadata = {
  title: {
    default: "C3 | Candidate Command Center",
    template: "%s · C3 | Candidate Command Center",
  },
  description: "C³ (Candidate Command Center): your job search, cubed.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  // Lets the phone tab bar pad itself clear of the home indicator (env(safe-area-inset-bottom)).
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#14233d" },
    { media: "(prefers-color-scheme: dark)", color: "#14233d" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The theme class is set before hydration by themeBootScript.
    <html lang="en" suppressHydrationWarning className={`${inter.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body className="min-h-full">
        <C3Provider>
          <AiProvider>
            <AppShell>{children}</AppShell>
          </AiProvider>
        </C3Provider>
      </body>
    </html>
  );
}

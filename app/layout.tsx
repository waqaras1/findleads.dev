import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { PostHogProvider } from "@/components/analytics/PostHogProvider";
import { SiteTelemetryTracker } from "@/components/telemetry/SiteTelemetryTracker";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const appTitle = "FindLeads.dev — Multi-Platform Buying-Intent Radar";
const appDescription =
  "Surface live buyer threads across 8 founder and tech communities and draft natural replies in seconds.";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  ),
  title: appTitle,
  description: appDescription,
  openGraph: {
    title: appTitle,
    description: appDescription,
    type: "website",
    siteName: "FindLeads.dev",
  },
  twitter: {
    card: "summary_large_image",
    title: appTitle,
    description: appDescription,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark`}
    >
      <body className="min-h-screen bg-[#09090B] text-[#FAFAFA] font-sans antialiased selection:bg-emerald-500/25 selection:text-emerald-200 overflow-x-clip">
        <PostHogProvider>{children}</PostHogProvider>
        <SiteTelemetryTracker />
      </body>
    </html>
  );
}

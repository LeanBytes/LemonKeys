import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { shareImage, SITE_URL, SUMMARY } from "@/lib/site";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "LemonKeys", template: "%s | LemonKeys" },
  description: SUMMARY,
  applicationName: "LemonKeys",
  openGraph: { images: shareImage("home") }, // pages without pageMeta(), such as sign-in
  // Allow full-size image previews and unlimited snippets in search results.
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}

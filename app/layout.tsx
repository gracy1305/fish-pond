import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Fish Pond",
  description: "A calm koi pond. On a good day you leave a fish. On a bad day a fish finds you.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b3b40",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preload" href="/fonts/instrument-serif.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/instrument-serif-italic.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        {/* Right for the hour before anything is drawn, so the page never flashes. */}
        <script dangerouslySetInnerHTML={{ __html: `document.documentElement.dataset.mode=(h=>h>=7&&h<19?"day":"night")(new Date().getHours())` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

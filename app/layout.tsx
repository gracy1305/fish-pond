import type { Metadata, Viewport } from "next";
import "./globals.css";

const title = "gracy's koi pond";
const description = "a quiet pond where strangers leave kind words for each other.";

// The icon and the sharing image are the picture files beside this one.
export const metadata: Metadata = {
  title,
  description,
  // The name under the icon when someone saves the site to their phone. It still opens in the browser, as before.
  applicationName: title,
  appleWebApp: { title, capable: false },
  openGraph: { title, description, siteName: title, type: "website" },
  twitter: { card: "summary_large_image", title, description },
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

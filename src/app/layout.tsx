import type { Metadata, Viewport } from "next";
import { SITE } from "@/lib/site";
import "./globals.css";

// The share image and icons are the files beside this one; tools/share makes them.
export const metadata: Metadata = {
  // The bare domain: Next adds the base path to the image URLs itself.
  metadataBase: new URL("/", SITE.url),
  title: SITE.title,
  description: SITE.description,
  applicationName: SITE.name,
  authors: [SITE.author],
  creator: SITE.author.name,
  alternates: { canonical: SITE.url },
  robots: { "max-image-preview": "large" },
  formatDetection: { telephone: false, date: false, address: false, email: false },
  appleWebApp: { capable: true, title: SITE.name, statusBarStyle: "black-translucent" },
  openGraph: {
    title: SITE.shareTitle,
    description: SITE.description,
    url: SITE.url,
    siteName: SITE.name,
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE.shareTitle,
    description: SITE.description,
    creator: "@maxxxvolz",
  },
};

export const viewport: Viewport = {
  themeColor: SITE.colour,
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className="font-sans antialiased"
      >
        {children}
      </body>
    </html>
  );
}

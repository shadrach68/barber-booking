import type { Metadata, Viewport } from "next";
import { Manrope, Playfair_Display } from "next/font/google";
import type { ReactNode } from "react";
import { motionInitScript } from "@/hooks/motion";
import { SHOP } from "@/lib/config";
import "./globals.css";

const sans = Manrope({ subsets: ["latin"], variable: "--font-sans-next" });
const display = Playfair_Display({ subsets: ["latin"], variable: "--font-display-next" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: `${SHOP.name}: book your chair online`, template: `%s · ${SHOP.name}` },
  description: `${SHOP.tagline} Book a haircut or beard trim online with a small deposit. Demo project.`,
  robots: { index: false }, // a portfolio demo of a fictional shop
};
export const viewport: Viewport = { themeColor: "#0a0908", colorScheme: "dark" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: motionInitScript }} /></head>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-cream focus:px-5 focus:py-3 focus:text-ink">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}

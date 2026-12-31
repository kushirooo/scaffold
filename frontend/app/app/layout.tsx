import type { Metadata } from "next";
import { Crimson_Pro, IBM_Plex_Mono, Inter } from "next/font/google";
import "./globals.css";

// T1: the three brand families, loaded once for every page.
// globals.css builds font-sans / font-mono / font-display from these variables.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const crimson = Crimson_Pro({
  variable: "--font-crimson",
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
});

// W8: browser tabs read "<Page> | RafPMS".
export const metadata: Metadata = {
  title: {
    template: "%s | RafPMS",
    default: "RafPMS",
  },
  description: "RafPMS: project management for Raf Consult.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${plexMono.variable} ${crimson.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}

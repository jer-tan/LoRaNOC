import "@fontsource-variable/ibm-plex-sans";
import "@fontsource-variable/montserrat";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "./globals.css";

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    default: "FCRI Urban Sensing Observatory",
    template: "%s · FCRI Urban Sensing",
  },
  description: "FCRI's authenticated research observatory for LoRaWAN field telemetry.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

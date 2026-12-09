import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GroundTruth Event Agents — Event Manager AI",
  description: "Three AI agents plan your event; a Devil's Advocate checks it against real Indian data: rain records, gazetted holidays and city plate prices.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <a className="skip" href="#main">Skip to main content</a>
        {children}
      </body>
    </html>
  );
}

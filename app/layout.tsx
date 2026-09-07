import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KIPRO · Queens Wharf Hotel",
  description: "Rosters, staff clock, announcements and kitchen operations for Queens Wharf Hotel.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}

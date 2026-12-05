import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WA Transport — Rides in Sydney",
  description:
    "Book a ride across Sydney, Australia. Standard, Comfort, XL and Premium cars. Sign in with email, pay only after your driver accepts.",
  openGraph: {
    title: "WA Transport — Rides in Sydney",
    description: "Book a ride across Sydney. Pay only after your driver accepts.",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full">{children}</body>
    </html>
  );
}

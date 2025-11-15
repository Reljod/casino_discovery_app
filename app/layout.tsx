import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Casino Discovery Dashboard",
  description: "Dashboard with widgets and analytics",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}


import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Veeva Configuration Advisor",
  description: "Best-practice Veeva Vault configuration guidance and automation scripts."
};

export default function RootLayout({
  children
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

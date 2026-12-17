import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { Providers } from "@/components/Providers";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "LendLoop | Neighborhood Tool-Lending Board & Automated Workflows",
  description:
    "Share tools safely across your neighborhood with Clerk + Convex RBAC, data-minimized pickup zones, and HMAC-signed n8n workflows.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={plusJakarta.variable}>
      <body className="antialiased selection:bg-[#1B5E3F] selection:text-white">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
